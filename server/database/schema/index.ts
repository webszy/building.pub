import type { FollowUp } from '../../../shared/submissions'
import { sql, type SQLWrapper } from 'drizzle-orm'
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core'
import { builderTypes, type BuilderProfile } from '../../../shared/builders'
import type { EntitlementSnapshot } from '../../types/billing'
import {
  billingDisputeStatuses,
  billingIntervals,
  billingOrderStatuses,
  billingProductKinds,
  billingProviders,
  billingRefundStatuses,
  billingSubscriptionStatuses,
  billingTypes,
  billingWebhookEventStatuses,
  entitlementGrantStatuses,
  entitlementSourceTypes,
  entitlementTransactionTypes,
  entitlementTypes,
  expirationPolicies,
  grantCadences,
} from '../../types/billing'
import {
  projectCategories,
  projectKinds,
  projectStages,
  submissionStatuses,
} from '../../../shared/projects'

export const userRoles = ['user', 'admin'] as const
export type UserRole = (typeof userRoles)[number]

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    clerkUserId: text('clerk_user_id').notNull(),
    agentDisabledAt: integer('agent_disabled_at'),
    disabledAt: integer('disabled_at'),
    primaryEmail: text('primary_email'),
    emailVerified: integer('email_verified', {
      mode: 'boolean',
    }).notNull().default(false),
    firstName: text('first_name'),
    lastName: text('last_name'),
    displayName: text('display_name'),
    username: text('username'),
    avatarUrl: text('avatar_url'),
    clerkCreatedAt: integer('clerk_created_at', {
      mode: 'timestamp',
    }),
    clerkUpdatedAt: integer('clerk_updated_at', {
      mode: 'timestamp',
    }),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
    lastSeenAt: integer('last_seen_at', {
      mode: 'timestamp',
    }).notNull(),
    lastLoginAt: integer('last_login_at', {
      mode: 'timestamp',
    }),
    role: text('role', {
      enum: userRoles,
    }).notNull().default('user'),
  },
  table => [
    uniqueIndex('users_clerk_user_id_unique').on(table.clerkUserId),
    check(
      'users_role_check',
      sql`${table.role} in ('user', 'admin')`,
    ),
  ],
)

export const billingProducts = sqliteTable(
  'billing_products',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    productKind: text('product_kind', {
      enum: billingProductKinds,
    }).notNull(),
    active: integer('active', {
      mode: 'boolean',
    }).notNull().default(false),
    metadata: text('metadata', {
      mode: 'json',
    }).$type<Record<string, unknown>>(),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('billing_products_code_unique').on(table.code),
    check(
      'billing_products_product_kind_check',
      sql`${table.productKind} in ('credit_pack', 'subscription')`,
    ),
  ],
)

export const billingPrices = sqliteTable(
  'billing_prices',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => billingProducts.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    code: text('code').notNull(),
    billingType: text('billing_type', {
      enum: billingTypes,
    }).notNull(),
    billingInterval: text('billing_interval', {
      enum: billingIntervals,
    }),
    intervalCount: integer('interval_count'),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    provider: text('provider', {
      enum: billingProviders,
    }).notNull(),
    providerProductId: text('provider_product_id'),
    providerPriceId: text('provider_price_id'),
    active: integer('active', {
      mode: 'boolean',
    }).notNull().default(false),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('billing_prices_code_unique').on(table.code),
    uniqueIndex('billing_prices_provider_price_id_unique')
      .on(table.provider, table.providerPriceId)
      .where(sql`${table.providerPriceId} is not null`),
    index('billing_prices_product_id_idx').on(table.productId),
    check(
      'billing_prices_billing_type_check',
      sql`${table.billingType} in ('one_time', 'recurring')`,
    ),
    check(
      'billing_prices_interval_check',
      sql`(
        (${table.billingType} = 'one_time'
          and ${table.billingInterval} is null
          and ${table.intervalCount} is null)
        or (${table.billingType} = 'recurring'
          and ${table.billingInterval} in ('month', 'year')
          and ${table.intervalCount} >= 1)
      )`,
    ),
    check(
      'billing_prices_amount_check',
      sql`${table.amount} > 0`,
    ),
    check(
      'billing_prices_currency_check',
      sql`length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency})`,
    ),
    check(
      'billing_prices_provider_check',
      sql`${table.provider} in ('creem')`,
    ),
  ],
)

export const billingCustomers = sqliteTable(
  'billing_customers',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    provider: text('provider', {
      enum: billingProviders,
    }).notNull(),
    providerCustomerId: text('provider_customer_id').notNull(),
    emailSnapshot: text('email_snapshot'),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('billing_customers_user_provider_unique')
      .on(table.userId, table.provider),
    uniqueIndex('billing_customers_provider_customer_id_unique')
      .on(table.provider, table.providerCustomerId),
    index('billing_customers_user_id_idx').on(table.userId),
    check(
      'billing_customers_provider_check',
      sql`${table.provider} in ('creem')`,
    ),
  ],
)

export const productEntitlements = sqliteTable(
  'product_entitlements',
  {
    id: text('id').primaryKey(),
    productId: text('product_id')
      .notNull()
      .references(() => billingProducts.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    entitlementKey: text('entitlement_key').notNull(),
    entitlementType: text('entitlement_type', {
      enum: entitlementTypes,
    }).notNull(),
    quantity: integer('quantity'),
    grantCadence: text('grant_cadence', {
      enum: grantCadences,
    }).notNull(),
    expirationPolicy: text('expiration_policy', {
      enum: expirationPolicies,
    }).notNull(),
    durationDays: integer('duration_days'),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('product_entitlements_product_key_unique')
      .on(table.productId, table.entitlementKey),
    index('product_entitlements_product_id_idx').on(table.productId),
    check(
      'product_entitlements_type_check',
      sql`${table.entitlementType} in ('consumable', 'feature', 'limit')`,
    ),
    check(
      'product_entitlements_quantity_check',
      sql`(
        (${table.entitlementType} = 'feature' and ${table.quantity} is null)
        or (${table.entitlementType} in ('consumable', 'limit')
          and ${table.quantity} > 0)
      )`,
    ),
    check(
      'product_entitlements_cadence_check',
      sql`${table.grantCadence} in ('purchase', 'monthly', 'subscription')`,
    ),
    check(
      'product_entitlements_expiration_check',
      sql`${table.expirationPolicy} in ('fixed_duration', 'grant_period_end', 'subscription_end')`,
    ),
    check(
      'product_entitlements_pattern_check',
      sql`(
        (${table.grantCadence} = 'purchase'
          and ${table.expirationPolicy} = 'fixed_duration'
          and ${table.durationDays} > 0)
        or (${table.grantCadence} = 'monthly'
          and ${table.expirationPolicy} = 'grant_period_end'
          and ${table.durationDays} is null)
        or (${table.grantCadence} = 'subscription'
          and ${table.expirationPolicy} = 'subscription_end'
          and ${table.durationDays} is null)
      )`,
    ),
  ],
)

export const billingSubscriptions = sqliteTable(
  'billing_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    productId: text('product_id')
      .notNull()
      .references(() => billingProducts.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    priceId: text('price_id')
      .notNull()
      .references(() => billingPrices.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    customerId: text('customer_id')
      .notNull()
      .references(() => billingCustomers.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    status: text('status', {
      enum: billingSubscriptionStatuses,
    }).notNull(),
    provider: text('provider', {
      enum: billingProviders,
    }).notNull(),
    providerSubscriptionId: text('provider_subscription_id'),
    currentPeriodStart: integer('current_period_start', {
      mode: 'timestamp',
    }),
    currentPeriodEnd: integer('current_period_end', {
      mode: 'timestamp',
    }),
    billingInterval: text('billing_interval', {
      enum: billingIntervals,
    }).notNull(),
    intervalCount: integer('interval_count').notNull(),
    entitlementSnapshot: text('entitlement_snapshot', {
      mode: 'json',
    }).$type<EntitlementSnapshot>().notNull(),
    cancelAtPeriodEnd: integer('cancel_at_period_end', {
      mode: 'boolean',
    }).notNull().default(false),
    canceledAt: integer('canceled_at', {
      mode: 'timestamp',
    }),
    endedAt: integer('ended_at', {
      mode: 'timestamp',
    }),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('billing_subscriptions_provider_subscription_id_unique')
      .on(table.provider, table.providerSubscriptionId)
      .where(sql`${table.providerSubscriptionId} is not null`),
    index('billing_subscriptions_user_id_idx').on(table.userId),
    index('billing_subscriptions_product_id_idx').on(table.productId),
    index('billing_subscriptions_price_id_idx').on(table.priceId),
    index('billing_subscriptions_customer_id_idx').on(table.customerId),
    index('billing_subscriptions_status_idx').on(table.status),
    check(
      'billing_subscriptions_status_check',
      sql`${table.status} in ('pending', 'trialing', 'active', 'past_due', 'paused', 'canceled', 'expired')`,
    ),
    check(
      'billing_subscriptions_provider_check',
      sql`${table.provider} in ('creem')`,
    ),
    check(
      'billing_subscriptions_interval_check',
      sql`${table.billingInterval} in ('month', 'year') and ${table.intervalCount} >= 1`,
    ),
    check(
      'billing_subscriptions_period_check',
      sql`(
        ${table.currentPeriodStart} is null
        or ${table.currentPeriodEnd} is null
        or ${table.currentPeriodEnd} > ${table.currentPeriodStart}
      )`,
    ),
  ],
)

export const billingOrders = sqliteTable(
  'billing_orders',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    productId: text('product_id')
      .notNull()
      .references(() => billingProducts.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    priceId: text('price_id')
      .notNull()
      .references(() => billingPrices.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    // Nullable until Checkout-completed Webhook creates billing_customers.
    customerId: text('customer_id')
      .references(() => billingCustomers.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    subscriptionId: text('subscription_id')
      .references(() => billingSubscriptions.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    status: text('status', {
      enum: billingOrderStatuses,
    }).notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    /**
     * Immutable provider gross paid amount used as the refund-ratio denominator.
     * Populated once from a verified refund/paid fixture; never overwrite after set.
     * Do not fall back to catalog `amount` when the values differ.
     */
    providerPaidAmount: integer('provider_paid_amount'),
    /** Incremented for every applied refund to serialize cumulative refund math. */
    refundVersion: integer('refund_version').notNull().default(0),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    priceCodeSnapshot: text('price_code_snapshot').notNull(),
    entitlementSnapshot: text('entitlement_snapshot', {
      mode: 'json',
    }).$type<EntitlementSnapshot>().notNull(),
    provider: text('provider', {
      enum: billingProviders,
    }).notNull(),
    providerCheckoutId: text('provider_checkout_id'),
    providerCheckoutUrl: text('provider_checkout_url'),
    providerOrderId: text('provider_order_id'),
    checkoutIdempotencyKey: text('checkout_idempotency_key'),
    failureCode: text('failure_code'),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
    paidAt: integer('paid_at', {
      mode: 'timestamp',
    }),
    failedAt: integer('failed_at', {
      mode: 'timestamp',
    }),
    expiredAt: integer('expired_at', {
      mode: 'timestamp',
    }),
    refundedAt: integer('refunded_at', {
      mode: 'timestamp',
    }),
  },
  table => [
    uniqueIndex('billing_orders_provider_checkout_id_unique')
      .on(table.provider, table.providerCheckoutId)
      .where(sql`${table.providerCheckoutId} is not null`),
    uniqueIndex('billing_orders_provider_order_id_unique')
      .on(table.provider, table.providerOrderId)
      .where(sql`${table.providerOrderId} is not null`),
    // SQLite UNIQUE allows multiple NULLs; only keyed Checkout rows are unique.
    uniqueIndex('billing_orders_user_checkout_idempotency_key_unique')
      .on(table.userId, table.checkoutIdempotencyKey)
      .where(sql`${table.checkoutIdempotencyKey} is not null`),
    index('billing_orders_user_id_idx').on(table.userId),
    index('billing_orders_product_id_idx').on(table.productId),
    index('billing_orders_price_id_idx').on(table.priceId),
    index('billing_orders_customer_id_idx').on(table.customerId),
    index('billing_orders_subscription_id_idx').on(table.subscriptionId),
    index('billing_orders_status_idx').on(table.status),
    check(
      'billing_orders_status_check',
      sql`${table.status} in ('pending', 'paid', 'failed', 'expired', 'refunded', 'partially_refunded')`,
    ),
    check(
      'billing_orders_amount_check',
      sql`${table.amount} > 0`,
    ),
    check(
      'billing_orders_provider_paid_amount_check',
      sql`${table.providerPaidAmount} is null or ${table.providerPaidAmount} > 0`,
    ),
    check(
      'billing_orders_refund_version_check',
      sql`${table.refundVersion} >= 0`,
    ),
    check(
      'billing_orders_currency_check',
      sql`length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency})`,
    ),
    check(
      'billing_orders_provider_check',
      sql`${table.provider} in ('creem')`,
    ),
  ],
)

export const billingRefunds = sqliteTable(
  'billing_refunds',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => billingOrders.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    provider: text('provider', {
      enum: billingProviders,
    }).notNull(),
    providerRefundId: text('provider_refund_id'),
    status: text('status', {
      enum: billingRefundStatuses,
    }).notNull(),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    reasonCode: text('reason_code'),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
    succeededAt: integer('succeeded_at', {
      mode: 'timestamp',
    }),
    failedAt: integer('failed_at', {
      mode: 'timestamp',
    }),
  },
  table => [
    uniqueIndex('billing_refunds_provider_refund_id_unique')
      .on(table.provider, table.providerRefundId)
      .where(sql`${table.providerRefundId} is not null`),
    index('billing_refunds_order_id_idx').on(table.orderId),
    index('billing_refunds_status_idx').on(table.status),
    check(
      'billing_refunds_status_check',
      sql`${table.status} in ('pending', 'succeeded', 'failed', 'canceled')`,
    ),
    check(
      'billing_refunds_amount_check',
      sql`${table.amount} > 0`,
    ),
    check(
      'billing_refunds_currency_check',
      sql`length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency})`,
    ),
    check(
      'billing_refunds_provider_check',
      sql`${table.provider} in ('creem')`,
    ),
  ],
)

export const billingWebhookEvents = sqliteTable(
  'billing_webhook_events',
  {
    id: text('id').primaryKey(),
    provider: text('provider', {
      enum: billingProviders,
    }).notNull(),
    providerEventId: text('provider_event_id').notNull(),
    eventType: text('event_type').notNull(),
    status: text('status', {
      enum: billingWebhookEventStatuses,
    }).notNull(),
    payloadHash: text('payload_hash').notNull(),
    attemptCount: integer('attempt_count').notNull().default(0),
    errorCode: text('error_code'),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    processedAt: integer('processed_at', {
      mode: 'timestamp',
    }),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('billing_webhook_events_provider_event_id_unique')
      .on(table.provider, table.providerEventId),
    index('billing_webhook_events_status_idx').on(table.status),
    check(
      'billing_webhook_events_provider_check',
      sql`${table.provider} in ('creem')`,
    ),
    check(
      'billing_webhook_events_status_check',
      sql`${table.status} in ('received', 'processing', 'processed', 'failed')`,
    ),
    check(
      'billing_webhook_events_attempt_count_check',
      sql`${table.attemptCount} >= 0`,
    ),
  ],
)

export const entitlementGrants = sqliteTable(
  'entitlement_grants',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    entitlementKey: text('entitlement_key').notNull(),
    entitlementType: text('entitlement_type', {
      enum: entitlementTypes,
    }).notNull(),
    sourceType: text('source_type', {
      enum: entitlementSourceTypes,
    }).notNull(),
    sourceId: text('source_id').notNull(),
    periodKey: text('period_key').notNull(),
    grantedQuantity: integer('granted_quantity'),
    remainingQuantity: integer('remaining_quantity'),
    effectiveAt: integer('effective_at', {
      mode: 'timestamp',
    }).notNull(),
    expiresAt: integer('expires_at', {
      mode: 'timestamp',
    }),
    status: text('status', {
      enum: entitlementGrantStatuses,
    }).notNull(),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('entitlement_grants_source_period_unique')
      .on(
        table.sourceType,
        table.sourceId,
        table.entitlementKey,
        table.periodKey,
      ),
    index('entitlement_grants_user_lookup_idx').on(
      table.userId,
      table.entitlementKey,
      table.status,
      table.expiresAt,
      table.effectiveAt,
    ),
    index('entitlement_grants_user_id_idx').on(table.userId),
    check(
      'entitlement_grants_type_check',
      sql`${table.entitlementType} in ('consumable', 'feature', 'limit')`,
    ),
    check(
      'entitlement_grants_source_type_check',
      sql`${table.sourceType} in ('order', 'subscription_cycle', 'admin', 'migration', 'promotion')`,
    ),
    check(
      'entitlement_grants_status_check',
      sql`${table.status} in ('active', 'expired', 'revoked')`,
    ),
    check(
      'entitlement_grants_quantity_check',
      sql`(
        (${table.entitlementType} = 'feature'
          and ${table.grantedQuantity} is null
          and ${table.remainingQuantity} is null)
        or (${table.entitlementType} in ('consumable', 'limit')
          and ${table.grantedQuantity} >= 0
          and ${table.remainingQuantity} >= 0
          and ${table.remainingQuantity} <= ${table.grantedQuantity})
      )`,
    ),
  ],
)

export const entitlementTransactions = sqliteTable(
  'entitlement_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    grantId: text('grant_id')
      .notNull()
      .references(() => entitlementGrants.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    transactionType: text('transaction_type', {
      enum: entitlementTransactionTypes,
    }).notNull(),
    quantity: integer('quantity').notNull(),
    sourceType: text('source_type').notNull(),
    sourceId: text('source_id').notNull(),
    balanceBefore: integer('balance_before').notNull(),
    balanceAfter: integer('balance_after').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('entitlement_transactions_idempotency_key_unique')
      .on(table.idempotencyKey),
    index('entitlement_transactions_user_id_idx').on(table.userId),
    index('entitlement_transactions_grant_id_idx').on(table.grantId),
    check(
      'entitlement_transactions_type_check',
      sql`${table.transactionType} in ('grant', 'consume', 'refund', 'expire', 'adjustment', 'revoke')`,
    ),
    check(
      'entitlement_transactions_quantity_sign_check',
      sql`(
        (${table.transactionType} in ('grant', 'refund') and ${table.quantity} > 0)
        or (${table.transactionType} in ('consume', 'expire', 'revoke')
          and ${table.quantity} < 0)
        or (${table.transactionType} = 'adjustment' and ${table.quantity} != 0)
      )`,
    ),
    check(
      'entitlement_transactions_balance_check',
      sql`${table.balanceAfter} = ${table.balanceBefore} + ${table.quantity}`,
    ),
  ],
)

export const billingRefundCreditAdjustments = sqliteTable(
  'billing_refund_credit_adjustments',
  {
    id: text('id').primaryKey(),
    refundId: text('refund_id')
      .notNull()
      .references(() => billingRefunds.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    grantId: text('grant_id')
      .notNull()
      .references(() => entitlementGrants.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    targetQuantity: integer('target_quantity').notNull(),
    appliedQuantity: integer('applied_quantity').notNull(),
    shortfallQuantity: integer('shortfall_quantity').notNull(),
    entitlementTransactionId: text('entitlement_transaction_id')
      .references(() => entitlementTransactions.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('billing_refund_credit_adjustments_refund_grant_unique')
      .on(table.refundId, table.grantId),
    index('billing_refund_credit_adjustments_refund_id_idx').on(table.refundId),
    index('billing_refund_credit_adjustments_grant_id_idx').on(table.grantId),
    check(
      'billing_refund_credit_adjustments_quantity_check',
      sql`${table.targetQuantity} >= 0
        and ${table.appliedQuantity} >= 0
        and ${table.shortfallQuantity} >= 0
        and ${table.targetQuantity} = ${table.appliedQuantity} + ${table.shortfallQuantity}`,
    ),
  ],
)

/**
 * Opened dispute audit only (Phase 1). Not a financial reversal command.
 */
export const billingDisputes = sqliteTable(
  'billing_disputes',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => billingOrders.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    provider: text('provider', {
      enum: billingProviders,
    }).notNull(),
    providerDisputeId: text('provider_dispute_id').notNull(),
    providerTransactionId: text('provider_transaction_id'),
    status: text('status', {
      enum: billingDisputeStatuses,
    }).notNull(),
    amount: integer('amount'),
    currency: text('currency'),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('billing_disputes_provider_dispute_id_unique')
      .on(table.provider, table.providerDisputeId),
    index('billing_disputes_order_id_idx').on(table.orderId),
    check(
      'billing_disputes_status_check',
      sql`${table.status} in ('opened')`,
    ),
    check(
      'billing_disputes_provider_check',
      sql`${table.provider} in ('creem')`,
    ),
    check(
      'billing_disputes_amount_check',
      sql`${table.amount} is null or ${table.amount} > 0`,
    ),
    check(
      'billing_disputes_currency_check',
      sql`${table.currency} is null
        or (length(${table.currency}) = 3 and ${table.currency} = upper(${table.currency}))`,
    ),
  ],
)

const slugCheck = (column: SQLWrapper) => sql`length(${column}) between 1 and 80
  and ${column} not glob '*[^a-z0-9-]*'
  and ${column} not like '-%'
  and ${column} not like '%-'
  and ${column} not like '%--%'`

/**
 * Published directory projects. A null published_at stays out of public reads.
 * stage is the product's build stage and does not control visibility.
 */
export const projects = sqliteTable(
  'projects',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    websiteUrl: text('website_url').notNull(),
    normalizedUrl: text('normalized_url').notNull(),
    tagline: text('tagline'),
    description: text('description'),
    logoUrl: text('logo_url'),
    previewImageUrl: text('preview_image_url'),
    category: text('category', {
      enum: projectCategories,
    }).notNull(),
    kind: text('kind', {
      enum: projectKinds,
    }),
    stage: text('stage', {
      enum: projectStages,
    }).notNull(),
    isOpenSource: integer('is_open_source', {
      mode: 'boolean',
    }).notNull().default(false),
    publishedAt: integer('published_at', {
      mode: 'timestamp',
    }),
    firstPublishedAt: integer('first_published_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
    updatedAt: integer('updated_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    uniqueIndex('projects_slug_unique').on(table.slug),
    uniqueIndex('projects_normalized_url_unique').on(table.normalizedUrl),
    index('projects_published_at_idx').on(table.publishedAt),
    index('projects_category_idx').on(table.category),
    index('projects_stage_idx').on(table.stage),
    check('projects_slug_check', slugCheck(table.slug)),
    check('projects_name_check', sql`length(${table.name}) between 1 and 80`),
    check(
      'projects_tagline_check',
      sql`${table.tagline} is null or length(${table.tagline}) between 1 and 140`,
    ),
    check(
      'projects_description_check',
      sql`${table.description} is null or length(${table.description}) between 1 and 2000`,
    ),
    check(
      'projects_website_url_check',
      sql`length(${table.websiteUrl}) between 1 and 2000`,
    ),
    check(
      'projects_normalized_url_check',
      sql`length(${table.normalizedUrl}) between 1 and 2000`,
    ),
    check(
      'projects_logo_url_check',
      sql`${table.logoUrl} is null or length(${table.logoUrl}) between 1 and 2000`,
    ),
    check(
      'projects_preview_image_url_check',
      sql`${table.previewImageUrl} is null or length(${table.previewImageUrl}) between 1 and 2000`,
    ),
    check(
      'projects_category_check',
      sql`${table.category} in ('Developer Tools', 'AI & Agents', 'Web Apps', 'Mobile Apps', 'Design')`,
    ),
    check(
      'projects_kind_check',
      sql`${table.kind} is null or ${table.kind} in ('SaaS', 'Web App', 'CLI', 'Extension', 'Desktop')`,
    ),
    check(
      'projects_stage_check',
      sql`${table.stage} in ('Building', 'Launched', 'Experiment')`,
    ),
  ],
)

/** Historical issuance records only. No active Agent credential flow. */
export const agentTokens = sqliteTable('agent_tokens', {
  id: text('id').primaryKey(),
  owner: text('owner').notNull().references(() => users.id),
  name: text('name').notNull(),
  digest: text('digest').notNull().unique(),
  scopes: text('scopes').notNull(),
  created: integer('created').notNull(),
  expires: integer('expires').notNull(),
  revoked: integer('revoked'),
  lastUsed: integer('last_used'),
}, table => [index('agent_tokens_owner').on(table.owner)])

export const agentJobs = sqliteTable('agent_jobs', {
  id: text('id').primaryKey(),
  owner: text('owner').references(() => users.id),
  tokenId: text('token_id').references(() => agentTokens.id),
  operation: text('operation', { enum: ['project', 'builder', 'supplement'] }).notNull(),
  key: text('idem_key').notNull(),
  payload: text('payload').notNull(),
  entity: text('entity').unique(),
  credit: text('credit').unique(),
  batchId: text('batch_id'),
  state: text('state', { enum: ['unsent', 'queued', 'succeeded', 'failed'] }).notNull(),
  error: text('error'),
  created: integer('created').notNull(),
  sent: integer('sent'),
  commitId: text('commit_id'),
  builderResultId: text('builder_result_id').unique(),
}, table => [
  uniqueIndex('agent_idempotency').on(table.owner, table.operation, table.key),
  uniqueIndex('agent_anonymous_idempotency').on(table.operation, table.key).where(sql`${table.owner} is null`),
  check('agent_origin', sql`(${table.owner} is null and ${table.tokenId} is null and ${table.operation} in ('project','builder')) or (${table.owner} is not null and ${table.tokenId} is not null)`),
  index('agent_jobs_quota').on(table.owner, table.operation, table.created),
  index('agent_jobs_batch').on(table.owner, table.batchId),
  index('agent_jobs_state').on(table.state),
  check('agent_state', sql`${table.state} in ('unsent','queued','succeeded','failed')`),
])

// Private, one-time publication notices. An identifier can also be a joint builder result.
export const submissionNotifications = sqliteTable('submission_notifications', {
  id: text('id').primaryKey(),
  jobId: text('job_id').notNull().references(() => agentJobs.id),
  email: text('email'),
  projectContactEmail: text('project_contact_email'),
  contactSourceUrl: text('contact_source_url'),
  confirmedBy: text('confirmed_by'),
  verifiedId: text('verified_id'),
  target: text('target').unique(),
  state: text('state', { enum: ['waiting', 'queued', 'sending', 'sent', 'closed', 'disabled', 'failed'] }).notNull().default('waiting'),
  error: text('error'),
  updatedAt: integer('updated_at').notNull(),
}, table => [
  index('notice_job').on(table.jobId),
  check('notice_state', sql`${table.state} in ('waiting','queued','sending','sent','closed','disabled','failed')`),
  check('notice_source', sql`(${table.projectContactEmail} is null) = (${table.contactSourceUrl} is null)`),
])

// Short-lived, per-recipient challenges. The winning address moves to the
// notice only when confirmed. Neither credential ever enters D1 in plaintext.
export const noticeConfirmations = sqliteTable('notice_confirmations', {
  id: text('id').primaryKey(),
  noticeId: text('notice_id').notNull().references(() => submissionNotifications.id, { onDelete: 'cascade' }),
  addressHash: text('address_hash').notNull(),
  email: text('email'),
  official: integer('official', { mode: 'boolean' }).notNull(),
  confirmHash: text('confirm_hash'),
  declineHash: text('decline_hash'),
  expires: integer('expires').notNull(),
}, table => [
  uniqueIndex('notice_recipient').on(table.noticeId, table.addressHash),
  index('notice_expiry').on(table.expires),
])

export const submissions = sqliteTable(
  'submissions',
  {
    id: text('id').primaryKey(),
    url: text('url').notNull(),
    normalizedUrl: text('normalized_url').notNull(),
    // Nullable for URL-only submissions created before the structured form.
    name: text('name'),
    tagline: text('tagline'),
    description: text('description'),
    logoUrl: text('logo_url'),
    previewImageUrl: text('preview_image_url'),
    category: text('category', { enum: projectCategories }),
    stage: text('stage', { enum: projectStages }),
    kind: text('kind', { enum: projectKinds }),
    sourceUrl: text('source_url'),
    builderReceiptId: text('builder_receipt_id').references(() => agentJobs.id),
    suggestedBuilderId: text('suggested_builder_id').references(() => builders.id),
    evidence: text('evidence'),
    submittedBy: text('submitted_by'),
    institutional: integer('institutional', { mode: 'boolean' }).notNull().default(false),
    followUp: text('follow_up', { mode: 'json' }).$type<FollowUp>(),
    revision: integer('revision').notNull().default(0),
    status: text('status', {
      enum: submissionStatuses,
    }).notNull(),
    projectId: text('project_id')
      .references(() => projects.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    reviewedBy: text('reviewed_by'),
    reviewNote: text('review_note'),
    submittedAt: integer('submitted_at', {
      mode: 'timestamp',
    }).notNull(),
    reviewedAt: integer('reviewed_at', {
      mode: 'timestamp',
    }),
  },
  table => [
    uniqueIndex('submissions_pending_normalized_url_unique')
      .on(table.normalizedUrl)
      .where(sql`${table.status} = 'pending'`),
    index('submissions_normalized_url_idx').on(table.normalizedUrl),
    index('submissions_status_idx').on(table.status),
    index('submissions_project_id_idx').on(table.projectId),
    check(
      'submissions_url_check',
      sql`length(${table.url}) between 1 and 2000`,
    ),
    check(
      'submissions_normalized_url_check',
      sql`length(${table.normalizedUrl}) between 1 and 2000`,
    ),
    check(
      'submissions_status_check',
      sql`${table.status} in ('pending', 'approved', 'rejected')`,
    ),
    check(
      'submissions_reviewed_by_check',
      sql`${table.reviewedBy} is null or length(${table.reviewedBy}) between 1 and 200`,
    ),
    check(
      'submissions_review_note_check',
      sql`${table.reviewNote} is null or length(${table.reviewNote}) between 1 and 2000`,
    ),
  ],
)

/** Per-client submission window. The key is a hash, not a raw address. */
export const submissionRateLimits = sqliteTable(
  'submission_rate_limits',
  {
    bucketKey: text('bucket_key').primaryKey(),
    windowStartedAt: integer('window_started_at').notNull(),
    attemptCount: integer('attempt_count').notNull(),
  },
  table => [
    check(
      'submission_rate_limits_count_check',
      sql`${table.attemptCount} >= 0`,
    ),
  ],
)

/** Public builder profile. Not a Clerk user. */
export const builders = sqliteTable(
  'builders',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    type: text('type', { enum: builderTypes }),
    headline: text('headline'),
    bio: text('bio'),
    websiteUrl: text('website_url'),
    githubUrl: text('github_url'),
    xUrl: text('x_url'),
    linkedinUrl: text('linkedin_url'),
    updatedAt: integer('updated_at', { mode: 'timestamp' }),
    publishedAt: integer('published_at', { mode: 'timestamp' }),
    firstPublishedAt: integer('first_published_at', { mode: 'timestamp' }),
    createdAt: integer('created_at', {
      mode: 'timestamp',
    }).notNull(),
  },
  table => [
    index('builders_published_at_idx').on(table.publishedAt),
    check('builders_type_check', sql`${table.type} is null or ${table.type} in ('Person', 'Team', 'Company', 'Organization')`),
    uniqueIndex('builders_slug_unique').on(table.slug),
    check('builders_slug_check', slugCheck(table.slug)),
    check('builders_name_check', sql`length(${table.name}) between 1 and 80`),
    check(
      'builders_avatar_url_check',
      sql`${table.avatarUrl} is null or length(${table.avatarUrl}) between 1 and 2000`,
    ),
  ],
)

// A proposed credit only. Neither approval creates a verified attribution.
export const builderSubmissions = sqliteTable(
  'builder_submissions',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    profile: text('profile', { mode: 'json' }).$type<BuilderProfile>().notNull(),
    sourceUrl: text('source_url').notNull(),
    evidence: text('evidence'),
    projectId: text('project_id').references(() => projects.id),
    projectSubmissionId: text('project_submission_id').references(() => submissions.id),
    builderId: text('builder_id').references(() => builders.id),
    status: text('status', { enum: submissionStatuses }).notNull(),
    submittedBy: text('submitted_by'),
    institutional: integer('institutional', { mode: 'boolean' }).notNull().default(false),
    followUp: text('follow_up', { mode: 'json' }).$type<FollowUp>(),
    revision: integer('revision').notNull().default(0),
    submittedAt: integer('submitted_at', { mode: 'timestamp' }).notNull(),
    reviewedBy: text('reviewed_by'),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    reviewNote: text('review_note'),
  },
  table => [
    uniqueIndex('builder_pending_slug_unique').on(table.slug).where(sql`${table.status} = 'pending'`),
    uniqueIndex('builder_project_submission_unique').on(table.projectSubmissionId),
    index('builder_submission_status_idx').on(table.status, table.submittedAt),
    check('builder_submission_slug_check', slugCheck(table.slug)),
    check('builder_submission_target', sql`${table.projectId} is null or ${table.projectSubmissionId} is null`),
    check('builder_submission_status', sql`${table.status} in ('pending', 'approved', 'rejected') and (${table.status} = 'approved') = (${table.builderId} is not null)`),
  ],
)

export const projectBuilders = sqliteTable(
  'project_builders',
  {
    creditId: text('credit_id'),
    publicName: text('public_name'),
    publicSource: text('public_source'),
    verifiedAt: integer('verified_at', { mode: 'timestamp' }),
    verifiedBy: text('verified_by'),
    evidence: text('evidence'),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
    builderId: text('builder_id')
      .notNull()
      .references(() => builders.id, {
        onDelete: 'restrict',
        onUpdate: 'cascade',
      }),
  },
  table => [
    primaryKey({ columns: [table.projectId, table.builderId] }),
    uniqueIndex('project_credit_id').on(table.creditId),
    uniqueIndex('project_builders_verified_project_unique')
      .on(table.projectId)
      .where(sql`${table.verifiedAt} is not null`),
    index('project_builders_builder_id_idx').on(table.builderId),
  ],
)


// Independent of billing and identity tables. No advertising writes participate
// in checkout, submission, or webhook transactions.
export const adsOrderLinks = sqliteTable('ads_order_links', {
  orderId: text('order_id').primaryKey(),
  token: text('token').notNull(),
  clickId: text('click_id').notNull(),
  expires: integer('expires').notNull(),
}, table => [
  index('ads_links_token').on(table.token),
  index('ads_links_expiry').on(table.expires),
])

export const adsDeliveries = sqliteTable('ads_deliveries', {
  id: text('id').primaryKey(),
  occurred: text('occurred').notNull(),
  state: text('state').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expires: integer('expires').notNull(),
}, table => [index('ads_delivery_expiry').on(table.expires)])

export const discoverImpressions = sqliteTable('discover_impressions', {
  sessionHash: text('session_hash').notNull(),
  projectId: text('project_id').notNull().references(() => projects.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  seenAt: integer('seen_at').notNull().default(sql`(unixepoch())`),
}, table => [
  primaryKey({ columns: [table.sessionHash, table.projectId] }),
  index('discover_recent_idx').on(table.seenAt, table.projectId),
  index('discover_project_idx').on(table.projectId),
])

// The receipt ID is the original review ID. Batch references never grant read access.
export const webReceipts = sqliteTable('web_receipts', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['project', 'builder', 'credit', 'update', 'removal'] }).notNull(),
  batchId: text('batch_id').notNull(),
  position: integer('position').notNull(),
  fingerprint: text('fingerprint').notNull(),
  owner: text('owner').references(() => users.id),
  codeHash: text('code_hash'),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  relationship: text('relationship').notNull(),
  contact: text('contact'),
  openSource: integer('open_source', { mode: 'boolean' }),
  detached: integer('detached', { mode: 'boolean' }).notNull().default(false),
  decidedAt: integer('decided_at'),
  // Only correction/removal requests have their own decision.
  targetType: text('target_type', { enum: ['project', 'builder', 'credit'] }),
  targetId: text('target_id'),
  reason: text('reason'),
  sourceUrl: text('source_url'),
  decision: text('decision', { enum: ['pending', 'approved', 'rejected', 'withdrawn'] }),
  reviewedBy: text('reviewed_by'),
  feedback: text('feedback'),
}, t => [
  uniqueIndex('web_batch_position').on(t.batchId, t.position),
  index('web_owner_created').on(t.owner, t.createdAt),
  check('web_authority', sql`(${t.detached}=0 and ((${t.owner} is null) <> (${t.codeHash} is null)))
    or (${t.detached}=1 and ${t.kind}='removal' and ${t.owner} is null and ${t.codeHash} is null
      and ${t.contact} is null and ${t.decision} is not null and ${t.targetType} is not null and ${t.targetId} is not null)`),
])

// An approved row is the grant. Attribution and submission records confer no access.
export const claimRequests = sqliteTable('claim_requests', {
  id: text('id').primaryKey(),
  identityVerifiedBy: text('identity_verified_by').references(() => users.id),
  profileConsentedAt: integer('profile_consented_at'),
  userId: text('user_id').notNull().references(() => users.id),
  projectId: text('project_id').references(() => projects.id),
  builderId: text('builder_id').references(() => builders.id),
  status: text('status', { enum: ['pending', 'needs_info', 'approved', 'rejected', 'revoked'] }).notNull().default('pending'),
  revision: integer('revision').notNull().default(0),
  evidence: text('evidence'),
  sourceUrl: text('source_url'),
  feedback: text('feedback'),
  note: text('note'),
  reviewer: text('reviewer').references(() => users.id),
  reviewed: integer('reviewed'),
  created: integer('created').notNull().default(sql`(unixepoch())`),
  revokedBy: text('revoked_by').references(() => users.id),
  revoked: integer('revoked'),
}, t => [
  check('claim_one_target', sql`(${t.projectId} is null) <> (${t.builderId} is null)`),
  check('claim_state', sql`${t.status} in ('pending','needs_info','approved','rejected','revoked')`),
  uniqueIndex('claim_project_owner').on(t.projectId).where(sql`${t.status} = 'approved'`),
  uniqueIndex('claim_builder_owner').on(t.builderId).where(sql`${t.status} = 'approved'`),
  uniqueIndex('claim_one_builder').on(t.userId).where(sql`${t.status} = 'approved' and ${t.builderId} is not null`),
  uniqueIndex('claim_open_project').on(t.userId, t.projectId).where(sql`${t.status} in ('pending','needs_info')`),
  uniqueIndex('claim_open_builder').on(t.userId, t.builderId).where(sql`${t.status} in ('pending','needs_info')`),
  index('claim_history').on(t.userId, t.created),
])

export const publicationChanges = sqliteTable('publication_changes', {
  id: text('id').primaryKey(),
  claimId: text('claim_id').references(() => claimRequests.id),
  kind: text('kind', { enum: ['project', 'builder'] }).notNull(),
  target: text('target').notNull(),
  operation: text('operation', { enum: ['edit', 'withdraw', 'restore'] }).notNull(),
  patch: text('patch', { mode: 'json' }).$type<{ name: string, summary: string | null, description: string | null }>(),
  status: text('status', { enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
  author: text('author').notNull(),
  created: integer('created').notNull().default(sql`(unixepoch())`),
  reviewer: text('reviewer'),
  reviewed: integer('reviewed'),
  decisionId: text('decision_id'),
}, t => [
  uniqueIndex('publication_pending').on(t.kind, t.target).where(sql`${t.status} = 'pending'`),
  index('publication_history').on(t.kind, t.target, t.reviewed),
])

export const discoveryEvents = sqliteTable('discovery_events', {
  id: text('id').primaryKey(),
  sessionHash: text('session_hash').notNull(),
  kind: text('kind', { enum: ['project_card_click', 'project_view', 'builder_view', 'outbound_click', 'page_view'] }).notNull(),
  resource: text('resource').notNull(),
  source: text('source').notNull(),
  via: text('via'),
  occurred: integer('occurred').notNull().default(sql`(unixepoch())`),
}, t => [index('discovery_time').on(t.occurred), index('discovery_session').on(t.sessionHash, t.occurred)])

/** Verified signals only. One monotonic record per subject, never a webhook payload. */
export const accountCleanup = sqliteTable('account_cleanup', {
  subject: text('subject').primaryKey(),
  deleted: integer('deleted', { mode: 'boolean' }).notNull(),
  received: integer('received').notNull(),
  completed: integer('completed'),
  attempts: integer('attempts').notNull().default(0),
  attempted: integer('attempted'),
}, t => [index('cleanup_due').on(t.completed, t.attempted)])

/** A verified credit does not establish consent for every profile field. */
export const builderPrivacyReviews = sqliteTable('builder_privacy_reviews', {
  id: text('id').primaryKey(),
  builderId: text('builder_id').notNull().references(() => builders.id),
  created: integer('created').notNull(),
  reviewed: integer('reviewed'),
  reviewer: text('reviewer'),
}, t => [uniqueIndex('builder_privacy_open').on(t.builderId).where(sql`${t.reviewed} is null`)])
