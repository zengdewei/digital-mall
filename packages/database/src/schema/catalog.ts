/** 商品目录：分类 / 商品 / 图片 / SKU / 卡密库存 / 轮播 / 公告 / 购物车 */
import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  numeric,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { productStatusEnum, productDeliveryTypeEnum } from './enums';

export const categories = pgTable(
  'categories',
  {
    id: text('id').primaryKey(),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    icon: text('icon'),
    sort: integer('sort').notNull().default(0),
    status: productStatusEnum('status').notNull().default('listed'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('categories_slug_uq').on(t.slug), index('categories_parent_idx').on(t.parentId)],
);

export const products = pgTable(
  'products',
  {
    id: text('id').primaryKey(),
    categoryId: text('category_id').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    shortDesc: text('short_desc'),
    description: text('description').notNull().default(''),
    image: text('image'),
    images: jsonb('images').$type<string[]>().notNull().default([]),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    status: productStatusEnum('status').notNull().default('draft'),
    /** 本地交付方式：card 卡密 / text 固定文本 / file 文件 / supplier 供应商交付 */
    deliveryType: productDeliveryTypeEnum('delivery_type').notNull().default('supplier'),
    /** text 交付的内容模板、file 交付的下载地址等配置 */
    deliveryConfig: jsonb('delivery_config').$type<Record<string, unknown>>(),
    buyNotice: text('buy_notice'),
    afterSaleNotice: text('after_sale_notice'),
    isHot: boolean('is_hot').notNull().default(false),
    isRecommended: boolean('is_recommended').notNull().default(false),
    sales: integer('sales').notNull().default(0),
    /** 本地库存（卡密为可用卡数量；supplier 交付由供应商映射库存聚合） */
    stockTotal: integer('stock_total').notNull().default(0),
    minPrice: numeric('min_price', { precision: 14, scale: 2 }).notNull().default('0'),
    maxPrice: numeric('max_price', { precision: 14, scale: 2 }).notNull().default('0'),
    originalPrice: numeric('original_price', { precision: 14, scale: 2 }),
    sort: integer('sort').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('products_slug_uq').on(t.slug),
    index('products_category_idx').on(t.categoryId),
    index('products_status_idx').on(t.status),
    index('products_hot_idx').on(t.isHot),
    index('products_created_idx').on(t.createdAt),
  ],
);

export const productImages = pgTable(
  'product_images',
  {
    id: text('id').primaryKey(),
    productId: text('product_id').notNull(),
    url: text('url').notNull(),
    sort: integer('sort').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('product_images_product_idx').on(t.productId)],
);

export const productSkus = pgTable(
  'product_skus',
  {
    id: text('id').primaryKey(),
    productId: text('product_id').notNull(),
    name: text('name').notNull(),
    price: numeric('price', { precision: 14, scale: 2 }).notNull(),
    originalPrice: numeric('original_price', { precision: 14, scale: 2 }),
    stock: integer('stock').notNull().default(0),
    attributes: jsonb('attributes').$type<Record<string, string>>(),
    status: productStatusEnum('status').notNull().default('listed'),
    sort: integer('sort').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('product_skus_product_idx').on(t.productId)],
);

/**
 * 卡密库存池（inventory）：
 * 商品交付方式为 card 时，发货即从该池分配一条未使用卡密并绑定订单。
 */
export const inventory = pgTable(
  'inventory',
  {
    id: text('id').primaryKey(),
    productId: text('product_id').notNull(),
    skuId: text('sku_id'),
    code: text('code').notNull(),
    secret: text('secret'),
    status: text('status').notNull().default('available'), // available | sold | disabled
    orderId: text('order_id'),
    batchNo: text('batch_no'),
    note: text('note'),
    importedBy: text('imported_by'),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('inventory_product_status_idx').on(t.productId, t.status),
    index('inventory_order_idx').on(t.orderId),
    uniqueIndex('inventory_code_uq').on(t.productId, t.code),
  ],
);

export const banners = pgTable('banners', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  image: text('image'),
  linkUrl: text('link_url'),
  bgColor: text('bg_color'),
  sort: integer('sort').notNull().default(0),
  status: productStatusEnum('status').notNull().default('listed'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const announcements = pgTable('announcements', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  pinned: boolean('pinned').notNull().default(false),
  status: productStatusEnum('status').notNull().default('listed'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    productId: text('product_id').notNull(),
    skuId: text('sku_id'),
    quantity: integer('quantity').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('cart_user_idx').on(t.userId)],
);
