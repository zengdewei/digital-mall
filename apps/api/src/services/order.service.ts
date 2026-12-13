/** 订单服务：下单（快照/库存/优惠券）、支付回调、取消、超时、状态机 */
import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import {
  coupons,
  orderItems,
  orders,
  payments,
  productSkus,
  products,
  refunds,
  userCoupons,
  users,
  deliveries,
  procurements,
  type ProductSku,
  type Product,
  type Order,
} from '@digital-mall/database';
import {
  genBizNo,
  genId,
  money,
  mulMoney,
  subMoney,
  addMoney,
  moneyFeeBps,
  isMoneyGe,
  ORDER_STATUSES,
  ORDER_TRANSITIONS,
  type OrderStatus,
  ERROR_CODES,
} from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db, type Executor } from '../lib/db';
import { notifyUser } from '../lib/notify';
import { getSettings } from '../lib/settings';

export interface CreateOrderInput {
  userId: string;
  items: { productId: string; skuId?: string; quantity: number }[];
  couponId?: string | null;
  contactEmail?: string | null;
  remark?: string | null;
  ip?: string | null;
}

interface PricedItem {
  product: Product;
  sku: ProductSku | null;
  quantity: number;
  unitPrice: string;
  subtotal: string;
}

/** 创建订单：库存校验 -> 价格计算 -> 优惠券 -> 快照落库 -> 扣库存 */
export async function createOrder(input: CreateOrderInput): Promise<Order> {
  if (!input.items?.length) throw new ApiError(ERROR_CODES.BAD_REQUEST, '订单明细不能为空');
  // 注意：PGlite 为单连接执行器，事务内不允许再走独立连接，配置读取必须在事务外完成
  const payment = await getSettings<{ feeBps: number }>('payment');
  const siteCfg = await getSettings<{ orderPaymentTimeoutMinutes?: number }>('site');
  const timeoutMinutes = siteCfg.orderPaymentTimeoutMinutes ?? Number(process.env.ORDER_PAYMENT_TIMEOUT_MINUTES ?? 30);

  return db().transaction(async (tx) => {
    const priced: PricedItem[] = [];
    for (const item of input.items) {
      const quantity = Math.trunc(Number(item.quantity) || 0);
      if (quantity <= 0 || quantity > 99) throw new ApiError(ERROR_CODES.BAD_REQUEST, '购买数量不合法');
      const [product] = await tx.select().from(products).where(eq(products.id, item.productId));
      if (!product) throw new ApiError(ERROR_CODES.PRODUCT_NOT_FOUND);
      if (product.status !== 'listed') throw new ApiError(ERROR_CODES.PRODUCT_OFF_SHELF, `「${product.name}」已下架`);
      let sku: ProductSku | null = null;
      if (item.skuId) {
        const [row] = await tx.select().from(productSkus).where(and(eq(productSkus.id, item.skuId), eq(productSkus.productId, product.id)));
        if (!row) throw new ApiError(ERROR_CODES.SKU_NOT_FOUND);
        if (row.status !== 'listed') throw new ApiError(ERROR_CODES.PRODUCT_OFF_SHELF, `「${product.name} - ${row.name}」已下架`);
        if (row.stock < quantity) throw new ApiError(ERROR_CODES.STOCK_INSUFFICIENT, `「${product.name} - ${row.name}」库存不足`);
        sku = row;
      } else {
        const skus = await tx.select().from(productSkus).where(and(eq(productSkus.productId, product.id), eq(productSkus.status, 'listed')));
        sku = skus[0] ?? null;
        if (!sku) throw new ApiError(ERROR_CODES.SKU_NOT_FOUND, `「${product.name}」暂无可售规格`);
        if (sku.stock < quantity) throw new ApiError(ERROR_CODES.STOCK_INSUFFICIENT, `「${product.name} - ${sku.name}」库存不足`);
      }
      const unitPrice = money(sku!.price);
      priced.push({ product, sku, quantity, unitPrice, subtotal: mulMoney(unitPrice, quantity) });
    }

    const totalAmount = addMoney(...priced.map((p) => p.subtotal));
    let discountAmount = '0';
    let couponSnapshot: Record<string, unknown> | null = null;
    let couponRow: typeof coupons.$inferSelect | null = null;

    if (input.couponId) {
      const [uc] = await tx.select().from(userCoupons).where(and(eq(userCoupons.id, input.couponId), eq(userCoupons.userId, input.userId)));
      if (!uc || uc.status !== 'unused') throw new ApiError(ERROR_CODES.COUPON_USED);
      if (uc.expiredAt && uc.expiredAt < new Date()) throw new ApiError(ERROR_CODES.COUPON_INVALID, '优惠券已过期');
      const [cp] = await tx.select().from(coupons).where(eq(coupons.id, uc.couponId));
      if (!cp || cp.status !== 'active') throw new ApiError(ERROR_CODES.COUPON_INVALID);
      if (cp.startTime && cp.startTime > new Date()) throw new ApiError(ERROR_CODES.COUPON_INVALID, '优惠券未开始');
      if (cp.endTime && cp.endTime < new Date()) throw new ApiError(ERROR_CODES.COUPON_INVALID, '优惠券已过期');
      if (cp.usedCount >= cp.totalLimit && cp.totalLimit > 0) throw new ApiError(ERROR_CODES.COUPON_INVALID, '优惠券已领完/用完');
      if (!isMoneyGe(totalAmount, cp.minAmount)) throw new ApiError(ERROR_CODES.COUPON_INVALID, `订单金额需满 ${money(cp.minAmount)} 元才能使用该券`);
      discountAmount = cp.type === 'fixed' ? money(cp.amount) : subMoney(totalAmount, money(((Number(totalAmount) * (cp.percent ?? 100)) / 100).toFixed(2)));
      if (isMoneyGe(discountAmount, totalAmount)) discountAmount = totalAmount;
      couponRow = cp;
      couponSnapshot = { id: cp.id, name: cp.name, type: cp.type, amount: cp.amount, percent: cp.percent, minAmount: cp.minAmount };
    }

    const payAmount = subMoney(totalAmount, discountAmount);
    const feeAmount = moneyFeeBps(payAmount, payment.feeBps ?? 60);

    const order: Order = {
      id: genId('ord'),
      orderNo: genBizNo('DM'),
      userId: input.userId,
      status: 'pending_payment',
      totalAmount,
      discountAmount,
      payAmount,
      costAmount: null,
      feeAmount,
      couponId: couponRow?.id ?? null,
      couponSnapshot,
      contactEmail: input.contactEmail ?? null,
      remark: input.remark ?? null,
      ip: input.ip ?? null,
      paidAt: null,
      completedAt: null,
      cancelledAt: null,
      refundedAt: null,
      cancelReason: null,
      adminRemark: null,
      expireAt: new Date(Date.now() + timeoutMinutes * 60_000),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await tx.insert(orders).values(order);

    for (const item of priced) {
      await tx.insert(orderItems).values({
        id: genId('oi'),
        orderId: order.id,
        productId: item.product.id,
        skuId: item.sku?.id ?? null,
        productName: item.product.name,
        skuName: item.sku?.name ?? null,
        image: item.product.image,
        unitPrice: item.unitPrice,
        originalPrice: item.sku?.originalPrice ?? null,
        quantity: item.quantity,
        subtotal: item.subtotal,
        costPrice: null,
        supplierId: null,
        supplierName: null,
        deliveryType: item.product.deliveryType,
        deliveryStatus: 'pending',
        createdAt: new Date(),
      });
      // 扣库存
      await tx
        .update(productSkus)
        .set({ stock: sql`${productSkus.stock} - ${item.quantity}`, updatedAt: new Date() })
        .where(eq(productSkus.id, item.sku!.id));
      await tx
        .update(products)
        .set({ stockTotal: sql`GREATEST(0, ${products.stockTotal} - ${item.quantity})` })
        .where(eq(products.id, item.product.id));
    }

    if (couponRow) {
      await tx
        .update(userCoupons)
        .set({ status: 'used', usedOrderId: order.id, usedAt: new Date() })
        .where(and(eq(userCoupons.couponId, couponRow.id), eq(userCoupons.userId, input.userId), eq(userCoupons.status, 'unused'), inArray(userCoupons.id, [input.couponId!])));
      await tx.update(coupons).set({ usedCount: sql`${coupons.usedCount} + 1` }).where(eq(coupons.id, couponRow.id));
    }

    return order;
  });
}

/** 支付成功回调：更新支付单与订单状态，并触发采购/本地交付 */
export async function markOrderPaid(orderId: string, paymentId: string, exec?: Executor): Promise<Order> {
  const run = async (tx: Executor): Promise<Order> => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
    if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
    if (order.status === 'paid' || ORDER_STATUSES.indexOf(order.status) > ORDER_STATUSES.indexOf('paid')) {
      // 幂等：已支付后的状态直接返回
      return order;
    }
    await applyStatusTransition(tx, order, 'paid');
    await tx.update(orders).set({ paidAt: new Date() }).where(eq(orders.id, order.id));
    await tx.update(payments).set({ status: 'paid', paidAt: new Date(), updatedAt: new Date() }).where(eq(payments.id, paymentId));
    // 销量
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    for (const item of items) {
      await tx.update(products).set({ sales: sql`${products.sales} + ${item.quantity}` }).where(eq(products.id, item.productId));
    }
    const [user] = await tx.select().from(users).where(eq(users.id, order.userId));
    if (user) {
      await notifyUser(order.userId, 'order', '订单支付成功', `订单 ${order.orderNo} 已支付成功，系统正在为您自动采购发货。`, order.id, tx);
    }
    return { ...order, status: 'paid', paidAt: new Date() };
  };
  return exec ? run(exec) : db().transaction(run);
}

/** 状态机流转（校验合法性） */
export async function applyStatusTransition(tx: Executor, order: Order, next: OrderStatus): Promise<void> {
  const allowed = (await import('@digital-mall/shared')).ORDER_TRANSITIONS[order.status];
  if (!allowed.includes(next)) {
    throw new ApiError(ERROR_CODES.ORDER_STATUS_INVALID, `订单状态 ${order.status} 不允许流转到 ${next}`);
  }
  await tx
    .update(orders)
    .set({
      status: next,
      cancelledAt: next === 'refunded' ? null : order.cancelledAt,
      completedAt: next === 'completed' ? new Date() : order.completedAt,
      refundedAt: next === 'refunded' ? new Date() : order.refundedAt,
      updatedAt: new Date(),
    })
    .where(eq(orders.id, order.id));
}

/** 用户取消未支付订单：释放库存与优惠券 */
export async function cancelOrder(orderId: string, userId: string, reason: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
    if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
    if (order.status !== 'pending_payment') throw new ApiError(ERROR_CODES.ORDER_STATUS_INVALID, '仅待付款订单可以取消');
    await applyStatusTransition(tx, order, 'cancelled');
    await tx
      .update(orders)
      .set({ cancelledAt: new Date(), cancelReason: reason || '用户取消', updatedAt: new Date() })
      .where(eq(orders.id, order.id));
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    for (const item of items) {
      if (item.skuId) {
        await tx.update(productSkus).set({ stock: sql`${productSkus.stock} + ${item.quantity}` }).where(eq(productSkus.id, item.skuId));
      }
      await tx.update(products).set({ stockTotal: sql`${products.stockTotal} + ${item.quantity}` }).where(eq(products.id, item.productId));
    }
    if (order.couponId) {
      await tx
        .update(userCoupons)
        .set({ status: 'unused', usedOrderId: null, usedAt: null })
        .where(and(eq(userCoupons.usedOrderId, order.id), eq(userCoupons.userId, userId)));
      await tx.update(coupons).set({ usedCount: sql`GREATEST(0, ${coupons.usedCount} - 1)` }).where(eq(coupons.id, order.couponId));
    }
    await tx.update(payments).set({ status: 'expired', updatedAt: new Date() }).where(and(eq(payments.orderId, order.id), eq(payments.status, 'created')));
    await notifyUser(order.userId, 'order', '订单已取消', `订单 ${order.orderNo} 已取消。`, order.id, tx);
  });
}

/** 超时未支付订单自动取消（定时任务调用） */
export async function cancelExpiredOrders(): Promise<number> {
  const expired = await db()
    .select()
    .from(orders)
    .where(and(eq(orders.status, 'pending_payment'), lt(orders.expireAt, new Date())));
  let count = 0;
  for (const order of expired) {
    try {
      await cancelOrder(order.id, order.userId, '超时未支付，系统自动取消');
      count++;
    } catch (err) {
      console.error('[order] 自动取消失败', order.orderNo, err);
    }
  }
  return count;
}

// ---------------- 查询 ----------------
export async function listUserOrders(userId: string, opts: { status?: OrderStatus | 'all'; page: number; pageSize: number }) {
  const conditions = [eq(orders.userId, userId)];
  if (opts.status && opts.status !== 'all') conditions.push(eq(orders.status, opts.status));
  const where = and(...conditions);
  const rows = await db()
    .select()
    .from(orders)
    .where(where)
    .orderBy(desc(orders.createdAt))
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [{ c: total }] = await db().select({ c: sql<number>`count(*)::int` }).from(orders).where(where);
  const items = rows.length ? await db().select().from(orderItems).where(inArray(orderItems.orderId, rows.map((r) => r.id))) : [];
  return { items: rows.map((o) => ({ ...o, items: items.filter((i) => i.orderId === o.id) })), total: Number(total), page: opts.page, pageSize: opts.pageSize };
}

export async function getOrderDetail(orderIdOrNo: string, opts: { userId?: string } = {}) {
  // 支持订单 ID 与业务订单号（DM...）两种查询方式（支付结果页按 orderNo 查询）
  const conditions = [or(eq(orders.id, orderIdOrNo), eq(orders.orderNo, orderIdOrNo))!];
  if (opts.userId) conditions.push(eq(orders.userId, opts.userId));
  const [order] = await db().select().from(orders).where(and(...conditions));
  if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
  const items = await db().select().from(orderItems).where(eq(orderItems.orderId, order.id));
  const payRows = await db().select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.createdAt));
  const deliveryRows = await db().select().from(deliveries).where(eq(deliveries.orderId, order.id));
  const procRows = await db().select().from(procurements).where(eq(procurements.orderId, order.id));
  const refundRows = await db().select().from(refunds).where(eq(refunds.orderId, order.id));
  return { order, items, payments: payRows, deliveries: deliveryRows, procurements: procRows, refunds: refundRows };
}

/** 交付完成后推进订单状态（全部明细交付 -> delivered；autoCompleteHours=0 时立即 completed） */
export async function progressOrderAfterDelivery(orderId: string, exec?: Executor): Promise<void> {
  // 配置在事务外读取（PGlite 单连接约束）
  const site = await getSettings<{ autoCompleteHours?: number }>('site');
  const run = async (tx: Executor): Promise<void> => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId));
    if (!order) return;
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    const allDelivered = items.every((i) => i.deliveryStatus === 'delivered');
    if (!allDelivered) return;
    // 并发窗口下订单可能仍处于 paid（onOrderPaid 尚未提交 pending_purchase），同样允许推进
    if (['paid', 'pending_purchase', 'purchasing'].includes(order.status)) {
      await applyStatusTransition(tx, order, 'pending_delivery');
    }
    const [fresh] = await tx.select().from(orders).where(eq(orders.id, orderId));
    if (fresh && fresh.status === 'pending_delivery') {
      if ((site.autoCompleteHours ?? 24) === 0) {
        await applyStatusTransition(tx, fresh, 'delivered');
        const [fresh2] = await tx.select().from(orders).where(eq(orders.id, orderId));
        if (fresh2) await applyStatusTransition(tx, fresh2, 'completed');
        await notifyUser(order.userId, 'order', '订单已完成', `订单 ${order.orderNo} 已交付完成，感谢您的购买。`, order.id, tx);
      } else {
        await applyStatusTransition(tx, fresh, 'delivered');
        await notifyUser(order.userId, 'order', '商品已交付', `订单 ${order.orderNo} 已交付完成，请及时查看并保存交付内容。`, order.id, tx);
      }
    }
  };
  return exec ? run(exec) : db().transaction(run);
}

/** 定时：已交付订单超时自动完成 */
export async function autoCompleteDeliveredOrders(): Promise<number> {
  const site = await getSettings<{ autoCompleteHours?: number }>('site');
  const hours = site.autoCompleteHours ?? 24;
  if (hours <= 0) return 0;
  const rows = await db()
    .select()
    .from(orders)
    .where(and(eq(orders.status, 'delivered'), lt(orders.updatedAt, new Date(Date.now() - hours * 3600_000))));
  let n = 0;
  for (const order of rows) {
    await db().transaction(async (tx) => {
      const [fresh] = await tx.select().from(orders).where(eq(orders.id, order.id));
      if (fresh?.status === 'delivered') {
        await applyStatusTransition(tx, fresh, 'completed');
        await tx.update(orders).set({ completedAt: new Date() }).where(eq(orders.id, order.id));
        n++;
      }
    });
  }
  return n;
}

export function assertOrderExists(id: string): Promise<Order | undefined> {
  return db().select().from(orders).where(eq(orders.id, id)).then((r) => r[0]);
}

export { genId };
