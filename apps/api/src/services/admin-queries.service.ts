/** 管理后台查询服务：订单/用户/供应商/供应商商品/映射/采购/付款任务 */
import { and, asc, desc, eq, gte, inArray, like, or, sql } from 'drizzle-orm';
import {
  orderItems,
  orders,
  procurementPayments,
  procurementTasks,
  procurements,
  suppliers,
  supplierCapabilities,
  supplierConnectors,
  supplierProductMappings,
  supplierProducts,
  users,
  products,
  accountTransactions,
  coupons,
  userCoupons,
  type Supplier,
} from '@digital-mall/database';
import { ERROR_CODES, type OrderStatus } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';
import { decrypt } from '../lib/crypto';
import { maskSecret } from '../lib/crypto';

// ---------------- 订单 ----------------
export async function adminListOrders(opts: { page: number; pageSize: number; status?: OrderStatus; q?: string; userId?: string; from?: string; to?: string }) {
  const conditions = [];
  if (opts.status) conditions.push(eq(orders.status, opts.status));
  if (opts.q) conditions.push(or(like(orders.orderNo, `%${opts.q}%`), like(orders.contactEmail, `%${opts.q}%`))!);
  if (opts.userId) conditions.push(eq(orders.userId, opts.userId));
  if (opts.from) conditions.push(gte(orders.createdAt, new Date(`${opts.from}T00:00:00`)));
  if (opts.to) conditions.push(sql`${orders.createdAt} <= ${`${opts.to}T23:59:59`}`);
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select({ order: orders, username: users.username, nickname: users.nickname })
    .from(orders)
    .leftJoin(users, eq(users.id, orders.userId))
    .where(where)
    .orderBy(desc(orders.createdAt))
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(orders).where(where);
  const itemRows = rows.length ? await db().select().from(orderItems).where(inArray(orderItems.orderId, rows.map((r) => r.order.id))) : [];
  return {
    items: rows.map((r) => ({ ...r.order, username: r.username, nickname: r.nickname, items: itemRows.filter((i) => i.orderId === r.order.id) })),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function adminOrderDetail(orderId: string) {
  const [order] = await db().select({ order: orders, username: users.username }).from(orders).leftJoin(users, eq(users.id, orders.userId)).where(eq(orders.id, orderId));
  if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
  const items = await db().select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const procRows = await db().select().from(procurements).where(eq(procurements.orderId, orderId));
  const taskRows = procRows.length ? await db().select().from(procurementTasks).where(inArray(procurementTasks.procurementId, procRows.map((p) => p.id))) : [];
  const payTaskRows = await db().select().from(procurementPayments).where(eq(procurementPayments.orderId, orderId));
  return { order: { ...order.order, username: order.username }, items, procurements: procRows, tasks: taskRows, paymentTasks: payTaskRows };
}

// ---------------- 用户 ----------------
export async function adminListUsers(opts: { page: number; pageSize: number; q?: string; status?: string }) {
  const conditions = [];
  if (opts.q) conditions.push(or(like(users.username, `%${opts.q}%`), like(users.email, `%${opts.q}%`), like(users.phone, `%${opts.q}%`))!);
  if (opts.status) conditions.push(eq(users.status, opts.status as never));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db().select().from(users).where(where).orderBy(desc(users.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(users).where(where);
  return { items: rows.map(maskUserSecrets), total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}

function maskUserSecrets(u: typeof users.$inferSelect) {
  return { ...u, passwordHash: undefined };
}

export async function adminUserDetail(userId: string) {
  const [user] = await db().select().from(users).where(eq(users.id, userId));
  if (!user) throw new ApiError(ERROR_CODES.USER_NOT_FOUND);
  const orderRows = await db().select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt)).limit(20);
  const txRows = await db().select().from(accountTransactions).where(eq(accountTransactions.userId, userId)).orderBy(desc(accountTransactions.createdAt)).limit(20);
  const couponRows = await db()
    .select({ uc: userCoupons, coupon: coupons })
    .from(userCoupons)
    .innerJoin(coupons, eq(coupons.id, userCoupons.couponId))
    .where(eq(userCoupons.userId, userId));
  return { user: maskUserSecrets(user), orders: orderRows, transactions: txRows, coupons: couponRows.map((r) => ({ ...r.uc, coupon: r.coupon })) };
}

export async function adminUpdateUser(userId: string, patch: { status?: string; remark?: string; tags?: string[]; balanceDelta?: string }) {
  const [user] = await db().select().from(users).where(eq(users.id, userId));
  if (!user) throw new ApiError(ERROR_CODES.USER_NOT_FOUND);
  const newBalance = patch.balanceDelta ? sql`${users.balance} + ${patch.balanceDelta}` : undefined;
  await db()
    .update(users)
    .set({
      status: (patch.status as 'active' | 'disabled') ?? user.status,
      remark: patch.remark ?? user.remark,
      tags: patch.tags ?? user.tags,
      ...(newBalance ? { balance: newBalance } : {}),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
  if (patch.balanceDelta) {
    await db().insert(accountTransactions).values({
      id: `atx_${Date.now()}${Math.random().toString(36).slice(2, 8)}`,
      userId,
      type: patch.balanceDelta.startsWith('-') ? 'consume' : 'recharge',
      amount: patch.balanceDelta.replace('-', ''),
      balanceAfter: null,
      orderId: null,
      remark: '管理员调整余额',
      createdAt: new Date(),
    });
  }
}

// ---------------- 供应商 ----------------
export function toSupplierDTO(row: Supplier, capabilities?: Record<string, string>) {
  return { ...row, capabilities };
}

export async function adminListSuppliers(opts: { page: number; pageSize: number; status?: string; q?: string }) {
  const conditions = [];
  if (opts.status) conditions.push(eq(suppliers.status, opts.status as never));
  if (opts.q) conditions.push(or(like(suppliers.name, `%${opts.q}%`), like(suppliers.code, `%${opts.q}%`))!);
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db().select().from(suppliers).where(where).orderBy(desc(suppliers.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(suppliers).where(where);
  const capRows = rows.length ? await db().select().from(supplierCapabilities).where(inArray(supplierCapabilities.supplierId, rows.map((r) => r.id))) : [];
  return {
    items: rows.map((r) => toSupplierDTO(r, Object.fromEntries(capRows.filter((c) => c.supplierId === r.id).map((c) => [c.capability, c.mode])))),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function adminSupplierDetail(supplierId: string) {
  const [supplier] = await db().select().from(suppliers).where(eq(suppliers.id, supplierId));
  if (!supplier) throw new ApiError(ERROR_CODES.SUPPLIER_NOT_FOUND);
  const caps = await db().select().from(supplierCapabilities).where(eq(supplierCapabilities.supplierId, supplierId));
  const [connector] = await db().select().from(supplierConnectors).where(eq(supplierConnectors.supplierId, supplierId));
  const spCount = await db().select({ c: sql<number>`count(*)::int` }).from(supplierProducts).where(eq(supplierProducts.supplierId, supplierId));
  const mapCount = await db().select({ c: sql<number>`count(*)::int` }).from(supplierProductMappings).where(eq(supplierProductMappings.supplierId, supplierId));
  const procRows = await db().select().from(procurements).where(eq(procurements.supplierId, supplierId)).orderBy(desc(procurements.createdAt)).limit(20);
  let credentialsMasked: Record<string, unknown> | null = null;
  if (connector?.credentialsEncrypted) {
    try {
      const parsed = JSON.parse(decrypt(connector.credentialsEncrypted)) as Record<string, unknown>;
      credentialsMasked = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, typeof v === 'string' ? maskSecret(v) : v]));
    } catch {
      credentialsMasked = null;
    }
  }
  return {
    supplier,
    capabilities: caps,
    connector: connector
      ? { ...connector, credentialsEncrypted: undefined, hasCredentials: Boolean(connector.credentialsEncrypted), credentialsMasked }
      : null,
    stats: { products: Number(spCount[0]?.c ?? 0), mappings: Number(mapCount[0]?.c ?? 0) },
    recentProcurements: procRows,
  };
}

export async function updateSupplierCapabilities(supplierId: string, capabilities: Record<string, string>): Promise<void> {
  for (const [capability, mode] of Object.entries(capabilities)) {
    await db()
      .insert(supplierCapabilities)
      .values({ id: `cap_${Date.now()}${Math.random().toString(36).slice(2, 6)}`, supplierId, capability, mode, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [supplierCapabilities.supplierId, supplierCapabilities.capability], set: { mode, updatedAt: new Date() } });
  }
}

// ---------------- 供应商商品 / 映射 ----------------
export async function adminListSupplierProducts(opts: { page: number; pageSize: number; supplierId?: string; q?: string }) {
  const conditions = [];
  if (opts.supplierId) conditions.push(eq(supplierProducts.supplierId, opts.supplierId));
  if (opts.q) conditions.push(like(supplierProducts.title, `%${opts.q}%`));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select({ sp: supplierProducts, supplierName: suppliers.name })
    .from(supplierProducts)
    .leftJoin(suppliers, eq(suppliers.id, supplierProducts.supplierId))
    .where(where)
    .orderBy(desc(supplierProducts.updatedAt))
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(supplierProducts).where(where);
  return {
    items: rows.map((r) => ({ ...r.sp, supplierName: r.supplierName })),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function adminListMappings(opts: { page: number; pageSize: number; productId?: string; supplierId?: string }) {
  const conditions = [];
  if (opts.productId) conditions.push(eq(supplierProductMappings.productId, opts.productId));
  if (opts.supplierId) conditions.push(eq(supplierProductMappings.supplierId, opts.supplierId));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select({
      mapping: supplierProductMappings,
      productName: products.name,
      supplierName: suppliers.name,
      spTitle: supplierProducts.title,
    })
    .from(supplierProductMappings)
    .leftJoin(products, eq(products.id, supplierProductMappings.productId))
    .leftJoin(suppliers, eq(suppliers.id, supplierProductMappings.supplierId))
    .leftJoin(supplierProducts, and(eq(supplierProducts.supplierId, supplierProductMappings.supplierId), eq(supplierProducts.supplierProductId, supplierProductMappings.supplierProductId)))
    .where(where)
    .orderBy(desc(supplierProductMappings.updatedAt))
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(supplierProductMappings).where(where);
  return {
    items: rows.map((r) => ({
      ...r.mapping,
      productName: r.productName,
      supplierName: r.supplierName,
      supplierProductTitle: r.spTitle,
    })),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function upsertMapping(input: {
  id?: string;
  productId: string;
  skuId?: string | null;
  supplierId: string;
  supplierProductId: string;
  supplierSkuId?: string | null;
  costPrice: string;
  priority?: number;
  enabled?: boolean;
}) {
  const values = {
    id: input.id ?? `map_${Date.now()}${Math.random().toString(36).slice(2, 8)}`,
    productId: input.productId,
    skuId: input.skuId ?? null,
    supplierId: input.supplierId,
    supplierProductId: input.supplierProductId,
    supplierSkuId: input.supplierSkuId ?? null,
    costPrice: input.costPrice,
    priority: input.priority ?? 5,
    enabled: input.enabled ?? true,
    updatedAt: new Date(),
  };
  await db()
    .insert(supplierProductMappings)
    .values(values)
    .onConflictDoNothing();
  if (input.id) {
    await db().update(supplierProductMappings).set(values).where(eq(supplierProductMappings.id, input.id));
  }
  return values;
}

export async function deleteMapping(mappingId: string): Promise<void> {
  await db().delete(supplierProductMappings).where(eq(supplierProductMappings.id, mappingId));
}

// ---------------- 采购 / 付款任务 ----------------
export async function adminListProcurements(opts: { page: number; pageSize: number; status?: string; supplierId?: string; orderId?: string }) {
  const conditions = [];
  if (opts.status) conditions.push(eq(procurements.status, opts.status as never));
  if (opts.supplierId) conditions.push(eq(procurements.supplierId, opts.supplierId));
  if (opts.orderId) conditions.push(eq(procurements.orderId, opts.orderId));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select({ procurement: procurements, supplierName: suppliers.name, orderNo: orders.orderNo })
    .from(procurements)
    .leftJoin(suppliers, eq(suppliers.id, procurements.supplierId))
    .leftJoin(orders, eq(orders.id, procurements.orderId))
    .where(where)
    .orderBy(desc(procurements.createdAt))
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(procurements).where(where);
  const taskRows = rows.length ? await db().select().from(procurementTasks).where(inArray(procurementTasks.procurementId, rows.map((r) => r.procurement.id))) : [];
  return {
    items: rows.map((r) => {
      const task = taskRows.find((t) => t.procurementId === r.procurement.id);
      return { ...r.procurement, supplierName: r.supplierName, orderNo: r.orderNo, taskStatus: task?.status, attempts: task?.attempts, lastError: task?.lastError };
    }),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function adminListPaymentTasks(opts: { page: number; pageSize: number; status?: string; supplierId?: string }) {
  const conditions = [];
  if (opts.status) conditions.push(eq(procurementPayments.status, opts.status as never));
  if (opts.supplierId) conditions.push(eq(procurementPayments.supplierId, opts.supplierId));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select({ task: procurementPayments, supplierName: suppliers.name, orderNo: orders.orderNo, procurementNo: procurements.procurementNo })
    .from(procurementPayments)
    .leftJoin(suppliers, eq(suppliers.id, procurementPayments.supplierId))
    .leftJoin(orders, eq(orders.id, procurementPayments.orderId))
    .leftJoin(procurements, eq(procurements.id, procurementPayments.procurementId))
    .where(where)
    .orderBy(desc(procurementPayments.createdAt))
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(procurementPayments).where(where);
  return {
    items: rows.map((r) => ({ ...r.task, supplierName: r.supplierName, orderNo: r.orderNo, procurementNo: r.procurementNo })),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export { asc };
