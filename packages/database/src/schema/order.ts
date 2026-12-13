/** 订单 / 支付 / 退款 / 优惠券 / 账户流水 */
import {
  pgTable,
  text,
  integer,
  timestamp,
  numeric,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import {
  orderStatusEnum,
  paymentStatusEnum,
  paymentMethodEnum,
  refundStatusEnum,
  couponTypeEnum,
  couponStatusEnum,
  accountTxTypeEnum,
  productDeliveryTypeEnum,
} from './enums';

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    orderNo: text('order_no').notNull(),
    userId: text('user_id').notNull(),
    status: orderStatusEnum('status').notNull().default('pending_payment'),
    totalAmount: numeric('total_amount', { precision: 14, scale: 2 }).notNull(),
    discountAmount: numeric('discount_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    payAmount: numeric('pay_amount', { precision: 14, scale: 2 }).notNull(),
    /** 采购成本汇总（采购完成后回填） */
    costAmount: numeric('cost_amount', { precision: 14, scale: 2 }),
    feeAmount: numeric('fee_amount', { precision: 14, scale: 2 }),
    couponId: text('coupon_id'),
    /** 优惠券快照（下单时刻的面额/门槛） */
    couponSnapshot: jsonb('coupon_snapshot').$type<Record<string, unknown>>(),
    contactEmail: text('contact_email'),
    remark: text('remark'),
    ip: text('ip'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    adminRemark: text('admin_remark'),
    expireAt: timestamp('expire_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('orders_no_uq').on(t.orderNo),
    index('orders_user_idx').on(t.userId),
    index('orders_status_idx').on(t.status),
    index('orders_created_idx').on(t.createdAt),
    index('orders_expire_idx').on(t.expireAt),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id').notNull(),
    productId: text('product_id').notNull(),
    skuId: text('sku_id'),
    /** 以下均为下单时刻历史快照 */
    productName: text('product_name').notNull(),
    skuName: text('sku_name'),
    image: text('image'),
    unitPrice: numeric('unit_price', { precision: 14, scale: 2 }).notNull(),
    originalPrice: numeric('original_price', { precision: 14, scale: 2 }),
    quantity: integer('quantity').notNull().default(1),
    subtotal: numeric('subtotal', { precision: 14, scale: 2 }).notNull(),
    /** 采购成本快照（创建采购后回填） */
    costPrice: numeric('cost_price', { precision: 14, scale: 2 }),
    supplierId: text('supplier_id'),
    supplierName: text('supplier_name'),
    deliveryType: productDeliveryTypeEnum('delivery_type'),
    deliveryStatus: text('delivery_status').notNull().default('pending'), // pending | delivered | failed
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('order_items_order_idx').on(t.orderId), index('order_items_product_idx').on(t.productId)],
);

export const payments = pgTable(
  'payments',
  {
    id: text('id').primaryKey(),
    paymentNo: text('payment_no').notNull(),
    orderId: text('order_id').notNull(),
    userId: text('user_id').notNull(),
    method: paymentMethodEnum('method').notNull().default('mock'),
    status: paymentStatusEnum('status').notNull().default('created'),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    feeAmount: numeric('fee_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    channelPaymentNo: text('channel_payment_no'),
    qrCodeUrl: text('qr_code_url'),
    qrContent: text('qr_content'),
    payUrl: text('pay_url'),
    expireAt: timestamp('expire_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    raw: jsonb('raw').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('payments_no_uq').on(t.paymentNo),
    index('payments_order_idx').on(t.orderId),
    index('payments_status_idx').on(t.status),
  ],
);

export const refunds = pgTable(
  'refunds',
  {
    id: text('id').primaryKey(),
    refundNo: text('refund_no').notNull(),
    orderId: text('order_id').notNull(),
    orderItemId: text('order_item_id'),
    userId: text('user_id').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    reason: text('reason').notNull(),
    status: refundStatusEnum('status').notNull().default('requested'),
    adminId: text('admin_id'),
    adminRemark: text('admin_remark'),
    refundedAt: timestamp('refunded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('refunds_no_uq').on(t.refundNo),
    index('refunds_order_idx').on(t.orderId),
    index('refunds_status_idx').on(t.status),
  ],
);

export const coupons = pgTable(
  'coupons',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    type: couponTypeEnum('type').notNull().default('fixed'),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull().default('0'),
    percent: integer('percent'),
    minAmount: numeric('min_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    totalLimit: integer('total_limit').notNull().default(0),
    usedCount: integer('used_count').notNull().default(0),
    perUserLimit: integer('per_user_limit').notNull().default(1),
    startTime: timestamp('start_time', { withTimezone: true }),
    endTime: timestamp('end_time', { withTimezone: true }),
    status: couponStatusEnum('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('coupons_status_idx').on(t.status)],
);

export const userCoupons = pgTable(
  'user_coupons',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    couponId: text('coupon_id').notNull(),
    status: text('status').notNull().default('unused'), // unused | used | expired
    usedOrderId: text('used_order_id'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    expiredAt: timestamp('expired_at', { withTimezone: true }),
  },
  (t) => [index('user_coupons_user_idx').on(t.userId), index('user_coupons_status_idx').on(t.status)],
);

export const accountTransactions = pgTable(
  'account_transactions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    type: accountTxTypeEnum('type').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 14, scale: 2 }),
    orderId: text('order_id'),
    remark: text('remark'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('account_tx_user_idx').on(t.userId), index('account_tx_created_idx').on(t.createdAt)],
);
