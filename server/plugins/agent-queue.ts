import { drizzle } from 'drizzle-orm/d1'
import * as schema from '../database/schema'
import { deliverPublicationEmail, maintainNotifications } from '../services/publication-email'
import { deliver, expireIntake, type Delivery } from '../services/agent/intake'

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook('cloudflare:scheduled', async ({ env }) => {
    const bindings = env as Parameters<typeof deliverPublicationEmail>[1] & { DB: Parameters<typeof drizzle>[0] }
    const db = drizzle(bindings.DB, { schema })
    await expireIntake(db)
    await maintainNotifications(db, bindings)
  })
  nitro.hooks.hook('cloudflare:queue', async ({ batch, env }) => {
    const bindings = env as Parameters<typeof deliverPublicationEmail>[1] & { DB: Parameters<typeof drizzle>[0] }
    const db = drizzle(bindings.DB, { schema })
    for (const message of batch.messages) {
      if ((message.body as { v?: unknown } | null)?.v === 3) await deliverPublicationEmail(db, bindings, message as Delivery)
      else await deliver(db, message as Delivery)
    }
  })
})
