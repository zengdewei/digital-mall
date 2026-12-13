/** 路由聚合 */
import { Hono } from 'hono';
import type { AppEnv } from '../lib/env-type';
import { authRoute } from './auth.route';
import { usersRoute } from './users.route';
import { catalogRoute } from './catalog.route';
import { cartRoute } from './cart.route';
import { ordersRoute, refundsRoute } from './orders.route';
import { paymentsRoute } from './payments.route';
import { couponsRoute, ticketsRoute } from './coupons.tickets.route';
import { assetsRoute } from './assets.route';
import { adminAuthRoute } from './admin/auth.route';
import { adminCoreRoute } from './admin/core.route';
import { adminSupplyRoute } from './admin/supply.route';
import { adminFulfillRoute } from './admin/fulfill.route';
import { cronRoute } from './cron.route';

export function registerRoutes(app: Hono<AppEnv>): void {
  app.route('/api/assets', assetsRoute);
  app.route('/api/auth', authRoute);
  app.route('/api/users', usersRoute);
  // catalogRoute 内部定义了 /categories /products /home 三个完整路径
  app.route('/', catalogRoute);
  app.route('/api/cart', cartRoute);
  app.route('/api/orders', ordersRoute);
  app.route('/api/refunds', refundsRoute);
  app.route('/api/payments', paymentsRoute);
  app.route('/api/coupons', couponsRoute);
  app.route('/api/tickets', ticketsRoute);

  app.route('/api/admin', adminAuthRoute);
  app.route('/api/admin', adminCoreRoute);
  app.route('/api/admin', adminSupplyRoute);
  app.route('/api/admin', adminFulfillRoute);

  app.route('/api/cron', cronRoute);
}
