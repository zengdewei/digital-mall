/** /api/payments/* 支付（首期为 mock 模拟渠道，接口与页面均明确标注“模拟支付”） */
import { Hono } from 'hono';
import type { AppEnv } from '../lib/env-type';
import { z } from 'zod';
import { ApiError, ok, parseBody } from '../lib/http';
import { ERROR_CODES } from '@digital-mall/shared';
import { requireUser } from '../lib/auth';
import { createPaymentForOrder, getOrderByIdOrNo, getPaymentByNo, simulatePaymentSuccess } from '../services/payment.service';

export const paymentsRoute = new Hono<AppEnv>();

paymentsRoute.use('*', requireUser());

/** 创建/获取订单支付单 */
paymentsRoute.post('/create', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ orderId: z.string().min(1) }));
  const order = await getOrderByIdOrNo(body.orderId, user.id);
  const payment = await createPaymentForOrder(order);
  return ok(c, { payment, order });
});

/** 查询支付状态 */
paymentsRoute.get('/:paymentNo', async (c) => {
  const user = c.get('user');
  const payment = await getPaymentByNo(c.req.param('paymentNo'));
  if (!payment || payment.userId !== user.id) {
    return ok(c, { status: 'not_found' });
  }
  return ok(c, payment);
});

/** 模拟支付成功（开发/演示专用；生产环境由真实支付渠道异步回调替代） */
paymentsRoute.post('/mock-pay', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ paymentNo: z.string().min(1) }));
  const payment = await getPaymentByNo(body.paymentNo);
  if (!payment || payment.userId !== user.id) {
    throw new ApiError(ERROR_CODES.PAYMENT_NOT_FOUND);
  }
  const result = await simulatePaymentSuccess(body.paymentNo);
  return ok(c, { payment: result, mock: true });
});
