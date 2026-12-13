/**
 * /api/cron/* 定时任务入口。
 * 自托管：内置 scheduler 直接调用本地函数；本路由供外部 Cron（Cloudflare Cron Triggers / 系统 crontab）触发。
 * 需要携带 x-cron-token（默认取 AUTOMATION_INTERNAL_TOKEN，避免公网随意触发）。
 */
import { Hono } from 'hono';
import { ok } from '../lib/http';
import { env } from '@digital-mall/config';
import { cancelExpiredOrders, autoCompleteDeliveredOrders } from '../services/order.service';
import { expireStalePayments } from '../services/payment.service';
import { scheduledSync } from '../services/sync.service';
import { rescanStuckTasks, resetSupplierDailyAmount } from '../services/procurement.service';

export const cronRoute = new Hono();

async function checkToken(c: import('hono').Context): Promise<boolean> {
  const token = c.req.header('x-cron-token');
  return token === env.AUTOMATION_INTERNAL_TOKEN;
}

cronRoute.post('/orders-timeout', async (c) => {
  if (!(await checkToken(c))) return c.json({ code: 403, message: 'forbidden', data: null }, 403);
  return ok(c, { cancelled: await cancelExpiredOrders() });
});

cronRoute.post('/payments-expire', async (c) => {
  if (!(await checkToken(c))) return c.json({ code: 403, message: 'forbidden', data: null }, 403);
  return ok(c, { expired: await expireStalePayments() });
});

cronRoute.post('/orders-complete', async (c) => {
  if (!(await checkToken(c))) return c.json({ code: 403, message: 'forbidden', data: null }, 403);
  return ok(c, { completed: await autoCompleteDeliveredOrders() });
});

cronRoute.post('/sync', async (c) => {
  if (!(await checkToken(c))) return c.json({ code: 403, message: 'forbidden', data: null }, 403);
  return ok(c, { synced: await scheduledSync() });
});

cronRoute.post('/procurements-rescan', async (c) => {
  if (!(await checkToken(c))) return c.json({ code: 403, message: 'forbidden', data: null }, 403);
  return ok(c, { rescanned: await rescanStuckTasks() });
});

cronRoute.post('/suppliers-reset', async (c) => {
  if (!(await checkToken(c))) return c.json({ code: 403, message: 'forbidden', data: null }, 403);
  await resetSupplierDailyAmount();
  return ok(c, { success: true });
});
