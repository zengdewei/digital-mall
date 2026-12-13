/** /api/coupons /api/tickets 公开优惠券列表 + 工单 */
import { Hono } from 'hono';
import type { AppEnv } from '../lib/env-type';
import { z } from 'zod';
import { getPageQuery, ok, parseBody } from '../lib/http';
import { requireUser } from '../lib/auth';
import * as couponService from '../services/coupon.service';
import * as supportService from '../services/support.service';

export const couponsRoute = new Hono<AppEnv>();

couponsRoute.get('/', async (c) => {
  return ok(c, await couponService.listAvailableCoupons());
});

export const ticketsRoute = new Hono<AppEnv>();
ticketsRoute.use('*', requireUser());

ticketsRoute.get('/', async (c) => {
  const user = c.get('user');
  const { page, pageSize } = getPageQuery(c);
  const status = new URL(c.req.url).searchParams.get('status') ?? undefined;
  return ok(c, await supportService.listUserTickets(user.id, { page, pageSize, status }));
});

ticketsRoute.post('/', async (c) => {
  const user = c.get('user');
  const body = await parseBody(
    c,
    z.object({
      orderId: z.string().optional().nullable(),
      type: z.enum(['order', 'delivery', 'refund', 'other']).default('other'),
      title: z.string().min(2).max(80),
      content: z.string().min(2).max(1000),
    }),
  );
  return ok(c, await supportService.createTicket(user.id, body));
});

ticketsRoute.get('/:id', async (c) => {
  const user = c.get('user');
  return ok(c, await supportService.getTicketDetail(c.req.param('id'), user.id));
});

ticketsRoute.post('/:id/reply', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ content: z.string().min(1).max(1000) }));
  const message = await supportService.replyTicket(c.req.param('id'), { type: 'user', id: user.id, name: user.nickname ?? user.username }, body.content);
  return ok(c, message);
});

ticketsRoute.post('/:id/close', async (c) => {
  await supportService.closeTicket(c.req.param('id'));
  return ok(c, { success: true });
});
