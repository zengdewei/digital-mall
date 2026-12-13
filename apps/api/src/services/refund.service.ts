/** 退款服务：用户申请 / 管理员审核 / 模拟渠道退款 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { orders, orderItems as orderItemsLite, refunds, payments } from '@digital-mall/database';
import { genBizNo, genId, ERROR_CODES, type RefundStatus } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db, type Executor } from '../lib/db';
import { applyStatusTransition } from './order.service';
import { getPaymentProvider } from '../lib/payment';
import { notifyUser } from '../lib/notify';

export async function requestRefund(userId: string, orderId: string, amount: string, reason: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
    if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
    if (!['pending_payment', 'paid', 'pending_purchase', 'purchase_failed', 'disputed'].includes(order.status)) {
      throw new ApiError(ERROR_CODES.REFUND_INVALID, '当前订单状态不支持退款申请');
    }
    const refundAmount = amount || order.payAmount;
    if (Number(refundAmount) <= 0 || Number(refundAmount) > Number(order.payAmount)) {
      throw new ApiError(ERROR_CODES.VALIDATION, '退款金额不合法');
    }
    const existing = await tx.select().from(refunds).where(and(eq(refunds.orderId, orderId), inArrayStatus()));
    if (existing.length > 0) throw new ApiError(ERROR_CODES.REFUND_INVALID, '已有进行中的退款申请');
    await tx.insert(refunds).values({
      id: genId('rf'),
      refundNo: genBizNo('RF'),
      orderId,
      orderItemId: null,
      userId,
      amount: refundAmount,
      reason,
      status: 'requested',
    });
    if (order.status !== 'pending_payment') {
      await applyStatusTransition(tx, order, 'refund_pending');
    }
  });
  await notifyUser(userId, 'refund', '退款申请已提交', `订单 ${orderId} 的退款申请已提交，等待客服审核。`, orderId);
}

function inArrayStatus() {
  return sql`${refunds.status} IN ('requested', 'approved')`;
}

export async function adminReviewRefund(refundId: string, admin: { id: string; username: string }, action: 'approve' | 'reject', remark?: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [refund] = await tx.select().from(refunds).where(eq(refunds.id, refundId));
    if (!refund) throw new ApiError(ERROR_CODES.NOT_FOUND, '退款单不存在');
    if (refund.status !== 'requested') throw new ApiError(ERROR_CODES.REFUND_INVALID);
    const [order] = await tx.select().from(orders).where(eq(orders.id, refund.orderId));
    if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);

    if (action === 'reject') {
      await tx
        .update(refunds)
        .set({ status: 'rejected', adminId: admin.id, adminRemark: remark ?? null, updatedAt: new Date() })
        .where(eq(refunds.id, refundId));
      // 拒绝退款：回退到合理的业务状态
      if (order.status === 'refund_pending') {
        const itemRows = await tx.select().from(orderItemsLite).where(eq(orderItemsLite.orderId, order.id));
        const allDelivered = itemRows.length > 0 && itemRows.every((i) => i.deliveryStatus === 'delivered');
        const anyFailed = itemRows.some((i) => i.deliveryStatus === 'failed');
        const next = allDelivered ? 'delivered' : anyFailed ? 'purchase_failed' : 'pending_purchase';
        await applyStatusTransition(tx, order, next);
      }
      await notifyUser(refund.userId, 'refund', '退款申请未通过', `您的退款申请未通过审核：${remark ?? '不符合退款条件'}`, order.id, tx);
      return;
    }

    // 同意退款：调用支付渠道退款（mock 渠道直接成功）
    const [payment] = await tx.select().from(payments).where(and(eq(payments.orderId, order.id), eq(payments.status, 'paid')));
    const provider = getPaymentProvider();
    if (payment) {
      await provider.refund?.({ paymentNo: payment.paymentNo, channelPaymentNo: payment.channelPaymentNo ?? undefined, refundNo: refund.refundNo, amount: refund.amount, reason: remark });
    }
    await tx
      .update(refunds)
      .set({ status: 'completed', adminId: admin.id, adminRemark: remark ?? '已同意退款', refundedAt: new Date(), updatedAt: new Date() })
      .where(eq(refunds.id, refundId));
    if (order.status === 'refund_pending') {
      await applyStatusTransition(tx, order, 'refunded');
    } else {
      await tx.update(orders).set({ status: 'refunded', refundedAt: new Date(), updatedAt: new Date() }).where(eq(orders.id, order.id));
    }
    await notifyUser(refund.userId, 'refund', '退款成功', `订单退款 ${refund.amount} 元已原路退回。`, order.id, tx);
  });
}

export async function listUserRefunds(userId: string, opts: { page: number; pageSize: number }) {
  const rows = await db().select().from(refunds).where(eq(refunds.userId, userId)).orderBy(desc(refunds.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(refunds).where(eq(refunds.userId, userId));
  return { items: rows, total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}

export async function adminListRefunds(opts: { page: number; pageSize: number; status?: string }) {
  const where = opts.status ? eq(refunds.status, opts.status as RefundStatus) : undefined;
  const rows = await db().select().from(refunds).where(where).orderBy(desc(refunds.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(refunds).where(where);
  return { items: rows, total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}

export type { Executor };
