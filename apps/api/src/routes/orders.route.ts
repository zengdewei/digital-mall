/** /api/orders/* /api/refunds/* 用户订单与退款 */
import { Hono } from 'hono';
import type { AppEnv } from '../lib/env-type';
import { z } from 'zod';
import { ApiError, getPageQuery, ok, parseBody } from '../lib/http';
import { ERROR_CODES, ORDER_STATUSES } from '@digital-mall/shared';
import { requireUser } from '../lib/auth';
import * as orderService from '../services/order.service';
import * as refundService from '../services/refund.service';
import { getOrderDeliveriesForUser } from '../services/delivery.service';
import { createPaymentForOrder } from '../services/payment.service';
import { createTicket } from '../services/support.service';

export const ordersRoute = new Hono<AppEnv>();

ordersRoute.use('*', requireUser());

/** 创建订单（返回订单号，跳转支付） */
ordersRoute.post('/', async (c) => {
  const user = c.get('user');
  const body = await parseBody(
    c,
    z.object({
      items: z.array(z.object({ productId: z.string(), skuId: z.string().optional(), quantity: z.number().int().min(1).max(99) })).min(1),
      couponId: z.string().optional().nullable(),
      contactEmail: z.string().email().optional().nullable(),
      remark: z.string().max(200).optional().nullable(),
    }),
  );
  const order = await orderService.createOrder({
    userId: user.id,
    items: body.items,
    couponId: body.couponId ?? null,
    contactEmail: body.contactEmail ?? user.email ?? null,
    remark: body.remark ?? null,
    ip: c.req.header('x-forwarded-for') ?? null,
  });
  // 同步生成支付单
  const payment = await createPaymentForOrder(order);
  return ok(c, { order, payment });
});

/** 我的订单列表 */
ordersRoute.get('/', async (c) => {
  const user = c.get('user');
  const { page, pageSize } = getPageQuery(c);
  const statusParam = new URL(c.req.url).searchParams.get('status');
  const status = statusParam && ORDER_STATUSES.includes(statusParam as never) ? (statusParam as (typeof ORDER_STATUSES)[number]) : undefined;
  return ok(c, await orderService.listUserOrders(user.id, { status, page, pageSize }));
});

ordersRoute.get('/:id', async (c) => {
  const user = c.get('user');
  return ok(c, await orderService.getOrderDetail(c.req.param('id'), { userId: user.id }));
});

/** 交付记录（含解密内容） */
ordersRoute.get('/:id/deliveries', async (c) => {
  const user = c.get('user');
  return ok(c, await getOrderDeliveriesForUser(c.req.param('id'), user.id));
});

/** 取消订单 */
ordersRoute.post('/:id/cancel', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ reason: z.string().max(200).optional() }));
  await orderService.cancelOrder(c.req.param('id'), user.id, body.reason ?? '用户取消');
  return ok(c, { success: true });
});

/** 申请退款 */
ordersRoute.post('/:id/refund', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ amount: z.string().optional(), reason: z.string().min(2).max(300) }));
  await refundService.requestRefund(user.id, c.req.param('id'), body.amount ?? '', body.reason);
  return ok(c, { success: true });
});

/** 提交售后工单（关联订单快捷入口） */
ordersRoute.post('/:id/ticket', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ title: z.string().min(2).max(80), content: z.string().min(2).max(1000), type: z.string().default('order') }));
  const ticket = await createTicket(user.id, { orderId: c.req.param('id'), type: body.type, title: body.title, content: body.content });
  return ok(c, ticket);
});

// ---------------- /api/refunds/* ----------------
export const refundsRoute = new Hono<AppEnv>();
refundsRoute.use('*', requireUser());

refundsRoute.get('/', async (c) => {
  const user = c.get('user');
  const { page, pageSize } = getPageQuery(c);
  return ok(c, await refundService.listUserRefunds(user.id, { page, pageSize }));
});

refundsRoute.get('/:id', async (c) => {
  const user = c.get('user');
  const result = await refundService.listUserRefunds(user.id, { page: 1, pageSize: 100 });
  const refund = result.items.find((r) => r.id === c.req.param('id'));
  if (!refund) throw new ApiError(ERROR_CODES.NOT_FOUND, '退款单不存在');
  return ok(c, refund);
});
