/** /api/users/* 用户中心：资料、流水、通知、我的优惠券 */
import { Hono } from 'hono';
import type { AppEnv } from '../lib/env-type';
import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { accountTransactions, notifications } from '@digital-mall/database';
import { getPageQuery, ok, parseBody } from '../lib/http';
import { requireUser } from '../lib/auth';
import { db } from '../lib/db';
import * as couponService from '../services/coupon.service';

export const usersRoute = new Hono<AppEnv>();

usersRoute.use('*', requireUser());

/** 账户流水 */
usersRoute.get('/transactions', async (c) => {
  const user = c.get('user');
  const { page, pageSize } = getPageQuery(c);
  const rows = await db()
    .select()
    .from(accountTransactions)
    .where(eq(accountTransactions.userId, user.id))
    .orderBy(desc(accountTransactions.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(accountTransactions).where(eq(accountTransactions.userId, user.id));
  return ok(c, { items: rows, total: Number(cnt?.c ?? 0), page, pageSize });
});

/** 消息通知列表 */
usersRoute.get('/notifications', async (c) => {
  const user = c.get('user');
  const { page, pageSize } = getPageQuery(c);
  const rows = await db()
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(notifications).where(eq(notifications.userId, user.id));
  const [unread] = await db().select({ c: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, user.id), eq(notifications.read, false)));
  return ok(c, { items: rows, total: Number(cnt?.c ?? 0), unread: Number(unread?.c ?? 0), page, pageSize });
});

usersRoute.post('/notifications/read', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ ids: z.array(z.string()).optional(), all: z.boolean().optional() }));
  if (body.all) {
    await db().update(notifications).set({ read: true }).where(eq(notifications.userId, user.id));
  } else if (body.ids?.length) {
    for (const id of body.ids) {
      await db().update(notifications).set({ read: true }).where(and(eq(notifications.id, id), eq(notifications.userId, user.id)));
    }
  }
  return ok(c, { success: true });
});

/** 我的优惠券 */
usersRoute.get('/coupons', async (c) => {
  const user = c.get('user');
  return ok(c, await couponService.listMyCoupons(user.id));
});

/** 领取优惠券 */
usersRoute.post('/coupons/claim', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ couponId: z.string().min(1) }));
  await couponService.claimCoupon(user.id, body.couponId);
  return ok(c, { success: true });
});
