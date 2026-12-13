/** 采购体系：采购单 / 采购任务 / 采购日志 / 供应商付款任务 / 付款凭证 */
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
import { procurementStatusEnum, procurementTaskStatusEnum, paymentTaskStatusEnum } from './enums';

/** 采购单：一个订单明细对应一次对供应商的采购 */
export const procurements = pgTable(
  'procurements',
  {
    id: text('id').primaryKey(),
    procurementNo: text('procurement_no').notNull(),
    orderId: text('order_id').notNull(),
    orderItemId: text('order_item_id').notNull(),
    productId: text('product_id').notNull(),
    supplierId: text('supplier_id'),
    supplierOrderNo: text('supplier_order_no'),
    status: procurementStatusEnum('status').notNull().default('pending'),
    costPrice: numeric('cost_price', { precision: 14, scale: 2 }).notNull().default('0'),
    quantity: integer('quantity').notNull().default(1),
    /** 采购时刻的商城商品/供应商商品快照 */
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>(),
    failReason: text('fail_reason'),
    attempts: integer('attempts').notNull().default(0),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('procurements_no_uq').on(t.procurementNo),
    index('procurements_order_idx').on(t.orderId),
    index('procurements_supplier_idx').on(t.supplierId),
    index('procurements_status_idx').on(t.status),
  ],
);

/** 采购任务：驱动采购单状态机的队列任务 */
export const procurementTasks = pgTable(
  'procurement_tasks',
  {
    id: text('id').primaryKey(),
    procurementId: text('procurement_id').notNull(),
    status: procurementTaskStatusEnum('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    maxRetries: integer('max_retries').notNull().default(3),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    lastError: text('last_error'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('proc_tasks_status_idx').on(t.status),
    index('proc_tasks_procurement_idx').on(t.procurementId),
    index('proc_tasks_next_run_idx').on(t.nextRunAt),
  ],
);

export const procurementLogs = pgTable(
  'procurement_logs',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id'),
    procurementId: text('procurement_id'),
    orderId: text('order_id'),
    level: text('level').notNull().default('info'),
    action: text('action').notNull(),
    message: text('message').notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('proc_logs_task_idx').on(t.taskId),
    index('proc_logs_procurement_idx').on(t.procurementId),
    index('proc_logs_order_idx').on(t.orderId),
  ],
);

/**
 * 供应商付款任务（扫码付款工作台核心表）：
 * 供应商不支持 API 付款时，系统向供应商提交采购后生成付款任务，
 * 管理员在工作台扫码付款 → 上传凭证/确认 → 系统继续查询采购状态并交付。
 */
export const procurementPayments = pgTable(
  'procurement_payments',
  {
    id: text('id').primaryKey(),
    paymentNo: text('payment_no').notNull(),
    procurementId: text('procurement_id').notNull(),
    orderId: text('order_id').notNull(),
    supplierId: text('supplier_id').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    currency: text('currency').notNull().default('CNY'),
    qrCodeUrl: text('qr_code_url'),
    qrContent: text('qr_content'),
    payPageUrl: text('pay_page_url'),
    status: paymentTaskStatusEnum('status').notNull().default('pending_qr'),
    expireAt: timestamp('expire_at', { withTimezone: true }),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    payerAccount: text('payer_account'),
    evidenceUrl: text('evidence_url'),
    operatorAdminId: text('operator_admin_id'),
    operatorName: text('operator_name'),
    remark: text('remark'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('proc_payments_no_uq').on(t.paymentNo),
    index('proc_payments_status_idx').on(t.status),
    index('proc_payments_procurement_idx').on(t.procurementId),
    index('proc_payments_supplier_idx').on(t.supplierId),
  ],
);

export const paymentEvidence = pgTable(
  'payment_evidence',
  {
    id: text('id').primaryKey(),
    paymentTaskId: text('payment_task_id').notNull(),
    type: text('type').notNull().default('screenshot'), // screenshot | receipt | other
    fileUrl: text('file_url').notNull(),
    fileName: text('file_name'),
    uploadedBy: text('uploaded_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('evidence_task_idx').on(t.paymentTaskId)],
);
