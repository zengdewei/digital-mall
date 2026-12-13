/**
 * /api/admin/* 履约：订单 / 退款 / 采购 / 付款任务（扫码工作台）/ 交付 / 财务
 */
import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env-type';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { orders as ordersTable } from '@digital-mall/database';
import { getPageQuery, ok, parseBody, parseQuery } from '../../lib/http';
import { ORDER_STATUSES } from '@digital-mall/shared';
import { attachAdmin, requireAdmin, requirePermission, type AdminContextUser } from '../../lib/auth';
import { db } from '../../lib/db';
import * as adminQueries from '../../services/admin-queries.service';
import * as orderService from '../../services/order.service';
import * as refundService from '../../services/refund.service';
import * as deliveryService from '../../services/delivery.service';
import * as procurementService from '../../services/procurement.service';
import { adminReviewRefund } from '../../services/refund.service';
import { getFinanceReport, getFinanceTotals } from '../../services/finance.service';
import { writeAudit } from '../../services/admin.service';

export const adminFulfillRoute = new Hono<AppEnv>();
adminFulfillRoute.use('*', attachAdmin, requireAdmin());

// ---------------- 订单 ----------------
adminFulfillRoute.get('/orders', requirePermission('order:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(
    c,
    z.object({
      status: z
        .string()
        .optional()
        .transform((v) => (v && ORDER_STATUSES.includes(v as never) ? (v as never) : undefined)),
      q: z.string().optional(),
      userId: z.string().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
    }),
  );
  return ok(c, await adminQueries.adminListOrders({ page, pageSize, ...q }));
});

adminFulfillRoute.get('/orders/:id', requirePermission('order:view'), async (c) => {
  return ok(c, await adminQueries.adminOrderDetail(c.req.param('id')));
});

/** 订单状态管理（人工流转） */
adminFulfillRoute.post('/orders/:id/status', requirePermission('order:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  const body = await parseBody(c, z.object({ status: z.enum(ORDER_STATUSES), remark: z.string().max(200).optional() }));
  const detail = await adminQueries.adminOrderDetail(c.req.param('id'));
  await orderService.applyStatusTransition(db(), detail.order, body.status);
  await db().update(ordersTable).set({ adminRemark: body.remark ?? detail.order.adminRemark, updatedAt: new Date() }).where(eq(ordersTable.id, detail.order.id));
  await writeAudit({ adminId: admin.id, adminName: admin.username, action: 'order_status', module: 'order', targetId: detail.order.id, detail: body as unknown as Record<string, unknown> });
  return ok(c, { success: true });
});

// ---------------- 退款 ----------------
adminFulfillRoute.get('/refunds', requirePermission('finance:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const status = new URL(c.req.url).searchParams.get('status') ?? undefined;
  return ok(c, await refundService.adminListRefunds({ page, pageSize, status }));
});

adminFulfillRoute.post('/refunds/:id/review', requirePermission('refund:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  const body = await parseBody(c, z.object({ action: z.enum(['approve', 'reject']), remark: z.string().max(300).optional() }));
  await adminReviewRefund(c.req.param('id'), admin, body.action, body.remark);
  await writeAudit({ adminId: admin.id, adminName: admin.username, action: `refund_${body.action}`, module: 'refund', targetId: c.req.param('id'), detail: body as unknown as Record<string, unknown> });
  return ok(c, { success: true });
});

// ---------------- 采购 ----------------
adminFulfillRoute.get('/procurements', requirePermission('procurement:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ status: z.string().optional(), supplierId: z.string().optional(), orderId: z.string().optional() }));
  return ok(c, await adminQueries.adminListProcurements({ page, pageSize, ...q }));
});

adminFulfillRoute.get('/procurements/:id/logs', requirePermission('procurement:view'), async (c) => {
  return ok(c, await procurementService.getProcurementLogs(c.req.param('id')));
});

adminFulfillRoute.post('/procurements/:id/retry', requirePermission('procurement:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  await procurementService.retryProcurement(c.req.param('id'));
  await writeAudit({ adminId: admin.id, adminName: admin.username, action: 'procurement_retry', module: 'procurement', targetId: c.req.param('id') });
  return ok(c, { success: true });
});

adminFulfillRoute.post('/procurements/:id/mark-delivered', requirePermission('procurement:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  await procurementService.markProcurementDeliveredManually(c.req.param('id'), admin);
  return ok(c, { success: true });
});

// ---------------- 付款任务（扫码付款工作台） ----------------
adminFulfillRoute.get('/payment-tasks', requirePermission('payment-task:manage'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ status: z.string().optional(), supplierId: z.string().optional() }));
  return ok(c, await adminQueries.adminListPaymentTasks({ page, pageSize, ...q }));
});

/** 确认已付款（工作台核心按钮，可携带凭证） */
adminFulfillRoute.post('/payment-tasks/:id/confirm', requirePermission('payment-task:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  const body = await parseBody(c, z.object({ evidenceUrl: z.string().optional(), payerAccount: z.string().max(100).optional(), remark: z.string().max(200).optional() }));
  await procurementService.confirmPaymentTask(c.req.param('id'), admin, body);
  await writeAudit({ adminId: admin.id, adminName: admin.username, action: 'payment_confirm', module: 'payment_task', targetId: c.req.param('id'), detail: body as unknown as Record<string, unknown> });
  return ok(c, { success: true });
});

/** 刷新二维码 */
adminFulfillRoute.post('/payment-tasks/:id/refresh-qr', requirePermission('payment-task:manage'), async (c) => {
  await procurementService.refreshPaymentQr(c.req.param('id'));
  return ok(c, { success: true });
});

/** 提交付款凭证（待复核） */
adminFulfillRoute.post('/payment-tasks/:id/evidence', requirePermission('payment-task:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  const body = await parseBody(c, z.object({ evidenceUrl: z.string().min(1), payerAccount: z.string().max(100).optional(), remark: z.string().max(200).optional() }));
  await procurementService.submitPaymentEvidence(c.req.param('id'), admin, body);
  return ok(c, { success: true });
});

// ---------------- 交付 ----------------
adminFulfillRoute.get('/deliveries', requirePermission('delivery:manage'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ orderId: z.string().optional(), status: z.string().optional() }));
  return ok(c, await deliveryService.listDeliveries({ page, pageSize, ...q }));
});

adminFulfillRoute.get('/deliveries/:id', requirePermission('delivery:manage'), async (c) => {
  return ok(c, await deliveryService.getDeliveryDetail(c.req.param('id')));
});

adminFulfillRoute.post('/deliveries/:id/redeliver', requirePermission('delivery:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  const body = await parseBody(c, z.object({ content: z.string().optional() }));
  await deliveryService.redeliver(c.req.param('id'), admin, body.content);
  return ok(c, { success: true });
});

adminFulfillRoute.post('/deliveries/manual', requirePermission('delivery:manage'), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  const body = await parseBody(c, z.object({ orderId: z.string(), orderItemId: z.string(), type: z.enum(['card', 'text', 'file']), content: z.string().min(1), fileName: z.string().optional() }));
  await deliveryService.manualDeliver(admin, body);
  return ok(c, { success: true });
});

// ---------------- 财务 ----------------
adminFulfillRoute.get('/finance/report', requirePermission('finance:view'), async (c) => {
  const q = parseQuery(c, z.object({ from: z.string().optional(), to: z.string().optional() }));
  return ok(c, { report: await getFinanceReport(q.from, q.to), totals: await getFinanceTotals() });
});
