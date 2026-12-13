/** 支付服务：支付单创建、模拟支付回调、状态查询、超时过期 */
import { and, desc, eq, or as or_ } from 'drizzle-orm';
import { orders, payments, type Order, type Payment } from '@digital-mall/database';
import { genBizNo, genId, moneyFeeBps, ERROR_CODES } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';
import { getPaymentProvider } from '../lib/payment';
import { markOrderPaid } from './order.service';
import { onOrderPaid } from './procurement.service';
import { getSettings } from '../lib/settings';

/** 为订单创建（或复用）支付单 */
export async function createPaymentForOrder(order: Order, method = 'mock'): Promise<Payment> {
  const [existing] = await db()
    .select()
    .from(payments)
    .where(and(eq(payments.orderId, order.id), eq(payments.status, 'created')))
    .orderBy(desc(payments.createdAt));
  if (existing && existing.expireAt && existing.expireAt > new Date()) return existing;
  if (existing && existing.expireAt && existing.expireAt <= new Date()) {
    await db().update(payments).set({ status: 'expired', updatedAt: new Date() }).where(eq(payments.id, existing.id));
  }

  const provider = getPaymentProvider();
  const { qrTtlMinutes } = await getSettings<{ qrTtlMinutes?: number }>('payment').then((s) => ({ qrTtlMinutes: s.qrTtlMinutes }));
  const ttlMs = (qrTtlMinutes ?? Number(process.env.PAYMENT_MOCK_QR_TTL_MINUTES ?? 15)) * 60_000;
  const feeBps = (await getSettings<{ feeBps: number }>('payment')).feeBps ?? 60;

  const paymentNo = genBizNo('PAY');
  const real = await provider.createPayment({
    paymentNo,
    amount: order.payAmount,
    currency: 'CNY',
    subject: `订单 ${order.orderNo}`,
    ttlMs,
    returnUrl: `/pay/result?orderNo=${order.orderNo}`,
  });

  const payment: Payment = {
    id: genId('pay'),
    paymentNo,
    orderId: order.id,
    userId: order.userId,
    method: 'mock',
    status: 'created',
    amount: order.payAmount,
    feeAmount: moneyFeeBps(order.payAmount, feeBps),
    channelPaymentNo: real.channelPaymentNo ?? null,
    qrCodeUrl: real.qrCodeUrl ?? null,
    qrContent: real.qrContent ?? null,
    payUrl: real.payUrl ?? null,
    expireAt: new Date(real.expireAt),
    paidAt: null,
    raw: { mock: true, ...real.raw },
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await db().insert(payments).values(payment);
  return payment;
}

/** 模拟支付成功（mock 渠道专用入口，接口上明确标注“模拟”） */
export async function simulatePaymentSuccess(paymentNo: string): Promise<Payment> {
  const [payment] = await db().select().from(payments).where(eq(payments.paymentNo, paymentNo));
  if (!payment) throw new ApiError(ERROR_CODES.PAYMENT_NOT_FOUND);
  if (payment.status === 'paid') return payment;
  if (payment.status !== 'created') throw new ApiError(ERROR_CODES.PAYMENT_STATUS_INVALID);
  const provider = getPaymentProvider();
  await provider.simulatePaid?.(paymentNo);
  return handlePaymentSuccess(paymentNo);
}

/** 支付成功统一处理（幂等）：更新支付单 -> 订单已支付 -> 触发采购/交付流水线 */
export async function handlePaymentSuccess(paymentNo: string): Promise<Payment> {
  const [payment] = await db().select().from(payments).where(eq(payments.paymentNo, paymentNo));
  if (!payment) throw new ApiError(ERROR_CODES.PAYMENT_NOT_FOUND);
  if (payment.status === 'paid') return payment;
  await db().transaction(async (tx) => {
    await tx
      .update(payments)
      .set({ status: 'paid', paidAt: new Date(), updatedAt: new Date() })
      .where(eq(payments.id, payment.id));
  });
  await markOrderPaid(payment.orderId, payment.id);
  await onOrderPaid(payment.orderId);
  const [fresh] = await db().select().from(payments).where(eq(payments.id, payment.id));
  return fresh!;
}

export async function getOrderByNo(orderNo: string, userId?: string): Promise<Order> {
  const conditions = [eq(orders.orderNo, orderNo)];
  if (userId) conditions.push(eq(orders.userId, userId));
  const [order] = await db().select().from(orders).where(and(...conditions));
  if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
  return order;
}

/** 按订单号或订单 ID 查询（用于支付入口），可选校验归属 */
export async function getOrderByIdOrNo(idOrNo: string, userId?: string): Promise<Order> {
  const [order] = await db()
    .select()
    .from(orders)
    .where(or_(eq(orders.orderNo, idOrNo), eq(orders.id, idOrNo)));
  if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
  if (userId && order.userId !== userId) throw new ApiError(ERROR_CODES.FORBIDDEN, '无权操作该订单');
  return order;
}

export async function getPaymentByNo(paymentNo: string): Promise<Payment | undefined> {
  const [row] = await db().select().from(payments).where(eq(payments.paymentNo, paymentNo));
  return row;
}

/** 过期未支付支付单（订单取消由 order 超时任务处理） */
export async function expireStalePayments(): Promise<number> {
  const rows = await db().select().from(payments).where(eq(payments.status, 'created'));
  let n = 0;
  for (const p of rows) {
    if (p.expireAt && p.expireAt < new Date()) {
      await db().update(payments).set({ status: 'expired', updatedAt: new Date() }).where(eq(payments.id, p.id));
      n++;
    }
  }
  return n;
}
