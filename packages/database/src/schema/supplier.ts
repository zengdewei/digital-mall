/** 供应商体系：供应商 / 能力 / 连接器 / 供应商商品 / 映射 / 价格日志 / 同步任务 */
import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  numeric,
  jsonb,
  real,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { productStatusEnum, supplierStatusEnum, syncTaskStatusEnum, syncTaskTypeEnum } from './enums';

export const suppliers = pgTable(
  'suppliers',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    /** 适配器：mock | http | csv | manual（packages/providers 中注册） */
    adapter: text('adapter').notNull().default('mock'),
    connectorType: text('connector_type').notNull().default('api'),
    status: supplierStatusEnum('status').notNull().default('disabled'),
    baseUrl: text('base_url'),
    contactName: text('contact_name'),
    contactPhone: text('contact_phone'),
    remark: text('remark'),
    /** 付款方式：api 接口 / balance 余额 / qr_manual 扫码人工 / monthly 月结 */
    paymentMode: text('payment_mode').notNull().default('qr_manual'),
    /** 自动路由参与与优先级 */
    autoRoute: boolean('auto_route').notNull().default(true),
    priority: integer('priority').notNull().default(5),
    /** 采购限额（单笔），空表示不限 */
    purchaseQuota: numeric('purchase_quota', { precision: 14, scale: 2 }),
    /** 运行统计（路由评分用） */
    successRate: real('success_rate').notNull().default(1),
    avgDeliverySeconds: integer('avg_delivery_seconds').notNull().default(0),
    totalPurchases: integer('total_purchases').notNull().default(0),
    failedPurchases: integer('failed_purchases').notNull().default(0),
    todayPurchaseAmount: numeric('today_purchase_amount', { precision: 14, scale: 2 }).notNull().default('0'),
    lastErrorAt: timestamp('last_error_at', { withTimezone: true }),
    lastErrorText: text('last_error_text'),
    /** 定时同步周期（分钟），0 表示不自动同步 */
    syncIntervalMinutes: integer('sync_interval_minutes').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('suppliers_code_uq').on(t.code),
    index('suppliers_status_idx').on(t.status),
    index('suppliers_adapter_idx').on(t.adapter),
  ],
);

/** 每个供应商的七项能力独立配置（api/web/csv/manual/none） */
export const supplierCapabilities = pgTable(
  'supplier_capabilities',
  {
    id: text('id').primaryKey(),
    supplierId: text('supplier_id').notNull(),
    capability: text('capability').notNull(), // productSync | stockSync | priceSync | purchase | payment | orderQuery | delivery
    mode: text('mode').notNull().default('none'),
    config: jsonb('config').$type<Record<string, unknown>>(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('supplier_cap_uq').on(t.supplierId, t.capability)],
);

/** 供应商接口连接配置（API 地址 / Key / Token / 请求参数），敏感字段加密存储 */
export const supplierConnectors = pgTable(
  'supplier_connectors',
  {
    id: text('id').primaryKey(),
    supplierId: text('supplier_id').notNull(),
    apiEndpoint: text('api_endpoint'),
    apiVersion: text('api_version'),
    headers: jsonb('headers').$type<Record<string, string>>(),
    params: jsonb('params').$type<Record<string, unknown>>(),
    /** AES-GCM 加密后的凭据 JSON（apiKey/token/账号密码等） */
    credentialsEncrypted: text('credentials_encrypted'),
    extra: jsonb('extra').$type<Record<string, unknown>>(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('supplier_connector_uq').on(t.supplierId)],
);

/** 供应商侧商品目录（同步得到或手工维护） */
export const supplierProducts = pgTable(
  'supplier_products',
  {
    id: text('id').primaryKey(),
    supplierId: text('supplier_id').notNull(),
    supplierProductId: text('supplier_product_id').notNull(),
    supplierSkuId: text('supplier_sku_id'),
    title: text('title').notNull(),
    category: text('category'),
    price: numeric('price', { precision: 14, scale: 2 }).notNull().default('0'),
    stock: integer('stock').notNull().default(0),
    status: text('status').notNull().default('active'), // active | offline
    raw: jsonb('raw').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('supplier_product_uq').on(t.supplierId, t.supplierProductId, t.supplierSkuId),
    index('supplier_products_supplier_idx').on(t.supplierId),
    index('supplier_products_title_idx').on(t.title),
  ],
);

/** 商城商品 <-> 供应商商品 映射（一个商城商品可映射多个供应商商品） */
export const supplierProductMappings = pgTable(
  'supplier_product_mappings',
  {
    id: text('id').primaryKey(),
    productId: text('product_id').notNull(),
    skuId: text('sku_id'),
    supplierId: text('supplier_id').notNull(),
    supplierProductId: text('supplier_product_id').notNull(),
    supplierSkuId: text('supplier_sku_id'),
    costPrice: numeric('cost_price', { precision: 14, scale: 2 }).notNull().default('0'),
    supplierStock: integer('supplier_stock').notNull().default(0),
    supplierStatus: text('supplier_status').notNull().default('active'),
    priority: integer('priority').notNull().default(5),
    enabled: boolean('enabled').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('mapping_product_idx').on(t.productId),
    index('mapping_supplier_idx').on(t.supplierId),
    index('mapping_enabled_idx').on(t.enabled),
  ],
);

/** 供应商价格/库存变更日志 */
export const supplierPriceLogs = pgTable(
  'supplier_price_logs',
  {
    id: text('id').primaryKey(),
    supplierId: text('supplier_id').notNull(),
    supplierProductId: text('supplier_product_id').notNull(),
    oldPrice: numeric('old_price', { precision: 14, scale: 2 }),
    newPrice: numeric('new_price', { precision: 14, scale: 2 }),
    oldStock: integer('old_stock'),
    newStock: integer('new_stock'),
    source: text('source').notNull().default('sync'), // sync | manual | order
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('price_logs_supplier_idx').on(t.supplierId), index('price_logs_created_idx').on(t.createdAt)],
);

export const supplierSyncTasks = pgTable(
  'supplier_sync_tasks',
  {
    id: text('id').primaryKey(),
    supplierId: text('supplier_id').notNull(),
    type: syncTaskTypeEnum('type').notNull().default('manual'),
    status: syncTaskStatusEnum('status').notNull().default('pending'),
    total: integer('total').notNull().default(0),
    createdCount: integer('created_count').notNull().default(0),
    updatedCount: integer('updated_count').notNull().default(0),
    removedCount: integer('removed_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    message: text('message'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sync_tasks_supplier_idx').on(t.supplierId), index('sync_tasks_status_idx').on(t.status)],
);

export const supplierSyncLogs = pgTable(
  'supplier_sync_logs',
  {
    id: text('id').primaryKey(),
    taskId: text('task_id'),
    supplierId: text('supplier_id'),
    level: text('level').notNull().default('info'),
    action: text('action').notNull(),
    message: text('message').notNull(),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sync_logs_task_idx').on(t.taskId), index('sync_logs_supplier_idx').on(t.supplierId)],
);
