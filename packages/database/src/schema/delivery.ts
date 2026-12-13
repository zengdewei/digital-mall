/** 交付体系：交付记录 / 交付日志 */
import { pgTable, text, integer, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { deliveryStatusEnum, deliveryTypeEnum } from './enums';

/**
 * 交付记录：所有交付内容必须关联商城订单。
 * content 存放敏感交付内容（卡密/账号文本），使用 AES-GCM 加密后存储，读取时按权限解密。
 */
export const deliveries = pgTable(
  'deliveries',
  {
    id: text('id').primaryKey(),
    deliveryNo: text('delivery_no').notNull(),
    orderId: text('order_id').notNull(),
    orderItemId: text('order_item_id').notNull(),
    type: deliveryTypeEnum('type').notNull(),
    status: deliveryStatusEnum('status').notNull().default('pending'),
    /** 加密后的交付内容（卡密 / 文本 / 账号信息 / JSON） */
    contentEncrypted: text('content_encrypted'),
    fileUrl: text('file_url'),
    fileName: text('file_name'),
    fileSize: integer('file_size'),
    downloadExpireAt: timestamp('download_expire_at', { withTimezone: true }),
    supplierId: text('supplier_id'),
    supplierOrderNo: text('supplier_order_no'),
    procurementId: text('procurement_id'),
    /** auto 系统自动 / manual 人工 */
    method: text('method').notNull().default('auto'),
    operatorAdminId: text('operator_admin_id'),
    operatorName: text('operator_name'),
    failReason: text('fail_reason'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('deliveries_no_uq').on(t.deliveryNo),
    index('deliveries_order_idx').on(t.orderId),
    index('deliveries_status_idx').on(t.status),
  ],
);

export const deliveryLogs = pgTable(
  'delivery_logs',
  {
    id: text('id').primaryKey(),
    deliveryId: text('delivery_id').notNull(),
    level: text('level').notNull().default('info'),
    action: text('action').notNull(),
    message: text('message').notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    operatorName: text('operator_name'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('delivery_logs_delivery_idx').on(t.deliveryId)],
);
