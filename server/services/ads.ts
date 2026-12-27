import { and, eq, gt, lte } from 'drizzle-orm'
import { attributionCookie, parseAttribution, retention, type Attribution } from '../../ads/shared/attribution'
import type { ConversionReceipt, ServerEventName } from '../../ads/shared/events'
import { serverManager } from '../../ads/server/manager'
import type { DeliveryStore } from '../../ads/server/deduplication'
import { getDatabase, type Database } from '../database/client'
import { adsDeliveries, adsOrderLinks, billingOrders } from '../database/schema'

type RequestEvent = Parameters<typeof getRequestURL>[0]
type Manager = NonNullable<ReturnType<typeof serverManager>>

function ledger(db: Database): DeliveryStore {
  return {
    async claim(receipt) {
      const rows = await db.insert(adsDeliveries).values({
        id: receipt.conversion_id, occurred: receipt.conversion_time,
        state: 'claimed', expires: Date.now() + 86400000,
      }).onConflictDoNothing().returning({ id: adsDeliveries.id })
      return rows.length === 1
    },
    async finish(id, result) {
      await db.update(adsDeliveries).set({ state: result.status, attempts: result.attempts })
        .where(eq(adsDeliveries.id, id))
    },
  }
}

async function cleanup(db: Database) {
  const now = Date.now()
  await db.batch([
    db.delete(adsOrderLinks).where(lte(adsOrderLinks.expires, now)),
    db.delete(adsDeliveries).where(lte(adsDeliveries.expires, now)),
  ])
}

export async function revokeAttribution(db: Database, token: string) {
  const now = Date.now()
  // A short-lived opt-out marker covers in-flight checkouts and retries.
  await db.batch([
    db.insert(adsDeliveries).values({
      id: 'revoke:' + token, occurred: new Date(now).toISOString(), state: 'revoked', expires: now + retention + 60000,
    }).onConflictDoNothing(),
    db.delete(adsOrderLinks).where(eq(adsOrderLinks.token, token)),
    db.delete(adsDeliveries).where(lte(adsDeliveries.expires, now)),
  ])
}

async function permitted(db: Database, source: Pick<Attribution, 'token' | 'expires'>) {
  if (source.expires <= Date.now()) return false
  const rows = await db.select({ id: adsDeliveries.id }).from(adsDeliveries)
    .where(eq(adsDeliveries.id, 'revoke:' + source.token)).limit(1)
  return rows.length === 0
}

function background(event: RequestEvent, work: (db: Database, manager: Manager) => Promise<void>) {
  try {
    const env = event.context.cloudflare?.env as Record<string, unknown> | undefined
    if (import.meta.dev || import.meta.test || env?.APP_ENVIRONMENT !== 'production' || env.X_CAPI_ENABLED !== 'true') return
    const { ads, siteUrl } = useRuntimeConfig(event).public
    const request = event.context.cloudflare?.request
    if ((request ? new URL(request.url) : getRequestURL(event)).origin !== siteUrl) return
    const manager = serverManager(ads, env)
    if (!manager) return
    const task = async () => {
      const db = getDatabase(event)
      await work(db, manager)
      await cleanup(db)
    }
    event.waitUntil(task().catch(() => { console.warn('[X CAPI] background delivery unavailable') }))
  }
  catch { console.warn('[X CAPI] initialization unavailable') }
}

export function recordConversion(event: RequestEvent, name: Exclude<ServerEventName, 'purchase'>, receipt: ConversionReceipt, orderId?: string) {
  background(event, async (db, manager) => {
    const source = parseAttribution(getCookie(event, attributionCookie))
    if (!source?.twclid || !await permitted(db, source)) return
    if (orderId && manager.enabled.includes('purchase')) {
      await db.insert(adsOrderLinks).values({
        orderId, token: source.token, clickId: source.twclid, expires: Math.min(source.expires, Date.now() + retention),
      }).onConflictDoNothing()
      if (!await permitted(db, source)) {
        await db.delete(adsOrderLinks).where(eq(adsOrderLinks.token, source.token))
        return
      }
    }
    await manager.track({ name, ...receipt, twclid: source.twclid }, ledger(db), () => permitted(db, source))
  })
}

// Only invoked after both fulfillment verification and the processed marker.
// The browser never supplies the paid state, time, amount or matching fields.
export function recordPaidOrder(event: RequestEvent, checkoutId: string) {
  background(event, async (db, manager) => {
    const [row] = await db.select({
      id: billingOrders.id, paidAt: billingOrders.paidAt, amount: billingOrders.amount,
      currency: billingOrders.currency, source: adsOrderLinks,
    }).from(billingOrders).innerJoin(adsOrderLinks, eq(adsOrderLinks.orderId, billingOrders.id))
      .where(and(eq(billingOrders.providerCheckoutId, checkoutId), eq(billingOrders.status, 'paid'),
        gt(adsOrderLinks.expires, Date.now()))).limit(1)
    if (!row?.paidAt) return
    await manager.track({
      name: 'purchase', conversion_id: row.id, conversion_time: row.paidAt.toISOString(),
      twclid: row.source.clickId, ...(row.currency === 'USD' && { value: row.amount / 100 }),
    }, ledger(db), () => permitted(db, row.source))
  })
}
