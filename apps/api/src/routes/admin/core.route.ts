/**
 * /api/admin/* 核心：仪表盘 / 商品 / 分类 / 用户 / 优惠券 / 工单 / 系统管理 / 日志 / 自动化任务
 */
import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env-type';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { categories, coupons, products, productSkus } from '@digital-mall/database';
import { genId, money } from '@digital-mall/shared';
import { getPageQuery, ok, parseBody, parseQuery } from '../../lib/http';
import { attachAdmin, requireAdmin, requirePermission } from '../../lib/auth';
import { db } from '../../lib/db';
import { getDashboardStats } from '../../services/finance.service';
import { getProductProfitTop } from '../../services/finance.service';
import * as catalogService from '../../services/catalog.service';
import * as adminQueries from '../../services/admin-queries.service';
import * as adminService from '../../services/admin.service';
import * as supportService from '../../services/support.service';
import * as automationService from '../../services/automation.service';
import { getSettings, updateSettings } from '../../lib/settings';

export const adminCoreRoute = new Hono<AppEnv>();
adminCoreRoute.use('*', attachAdmin, requireAdmin());

// ---------------- 仪表盘 ----------------
adminCoreRoute.get('/dashboard/stats', requirePermission('dashboard:view'), async (c) => {
  return ok(c, await getDashboardStats());
});

adminCoreRoute.get('/finance/product-profit', requirePermission('finance:view'), async (c) => {
  const limit = Number(new URL(c.req.url).searchParams.get('limit') ?? 10);
  return ok(c, await getProductProfitTop(limit));
});

// ---------------- 商品管理 ----------------
adminCoreRoute.get('/products', requirePermission('product:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ q: z.string().optional(), categoryId: z.string().optional(), status: z.string().optional() }));
  return ok(c, await catalogService.adminListProducts({ page, pageSize, ...q }));
});

adminCoreRoute.get('/products/:id', requirePermission('product:view'), async (c) => {
  const id = c.req.param('id');
  const detail = await catalogService.getProductDetail(id).catch(() => null);
  if (!detail) {
    const [row] = await db().select().from(products).where(eq(products.id, id));
    if (!row) return ok(c, null);
    const skus = await db().select().from(productSkus).where(eq(productSkus.productId, row.id));
    return ok(c, { product: row, skus });
  }
  const [row] = await db().select().from(products).where(eq(products.id, id));
  const skus = await db().select().from(productSkus).where(eq(productSkus.productId, id));
  return ok(c, { product: row, skus });
});

const productUpsertSchema = z.object({
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(120).regex(/^[a-z0-9-]+$/, 'slug 仅限小写字母数字与-'),
  categoryId: z.string().min(1),
  shortDesc: z.string().max(300).optional().nullable(),
  description: z.string().max(60000).optional(),
  image: z.string().max(500).optional().nullable(),
  images: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  status: z.enum(['listed', 'unlisted', 'draft']).default('draft'),
  deliveryType: z.enum(['card', 'text', 'file', 'supplier']).default('supplier'),
  deliveryConfig: z.record(z.unknown()).optional().nullable(),
  buyNotice: z.string().max(2000).optional().nullable(),
  afterSaleNotice: z.string().max(2000).optional().nullable(),
  isHot: z.boolean().optional().default(false),
  isRecommended: z.boolean().optional().default(false),
  sort: z.number().int().optional().default(0),
  skus: z
    .array(
      z.object({
        id: z.string().optional(),
        name: z.string().min(1).max(60),
        price: z.string().min(1),
        originalPrice: z.string().optional().nullable(),
        stock: z.number().int().min(0).default(0),
        status: z.enum(['listed', 'unlisted', 'draft']).default('listed'),
        sort: z.number().int().default(0),
      }),
    )
    .default([]),
});

adminCoreRoute.post('/products', requirePermission('product:manage'), async (c) => {
  const body = await parseBody(c, productUpsertSchema);
  const id = genId('prod');
  const prices = body.skus.map((s) => s.price);
  await db().insert(products).values({
    id,
    categoryId: body.categoryId,
    name: body.name,
    slug: body.slug,
    shortDesc: body.shortDesc ?? null,
    description: body.description ?? '',
    image: body.image ?? null,
    images: body.images ?? [],
    tags: body.tags ?? [],
    status: body.status,
    deliveryType: body.deliveryType,
    deliveryConfig: body.deliveryConfig ?? null,
    buyNotice: body.buyNotice ?? null,
    afterSaleNotice: body.afterSaleNotice ?? null,
    isHot: body.isHot,
    isRecommended: body.isRecommended,
    sales: 0,
    stockTotal: body.skus.reduce((acc, s) => acc + s.stock, 0),
    minPrice: prices.length ? money(prices.reduce((a, b) => (Number(a) < Number(b) ? a : b))) : '0',
    maxPrice: prices.length ? money(prices.reduce((a, b) => (Number(a) > Number(b) ? a : b))) : '0',
    originalPrice: body.skus[0]?.originalPrice ?? null,
    sort: body.sort,
  });
  for (const [i, sku] of body.skus.entries()) {
    await db().insert(productSkus).values({
      id: genId('sku'),
      productId: id,
      name: sku.name,
      price: money(sku.price),
      originalPrice: sku.originalPrice ?? null,
      stock: sku.stock,
      status: sku.status,
      sort: sku.sort || i,
    });
  }
  await adminService.writeAudit({ adminId: (c.get('admin') as { id: string }).id, adminName: (c.get('admin') as { username: string }).username, action: 'create', module: 'product', targetId: id });
  return ok(c, { id });
});

adminCoreRoute.put('/products/:id', requirePermission('product:manage'), async (c) => {
  const id = c.req.param('id');
  const body = await parseBody(c, productUpsertSchema);
  const prices = body.skus.map((s) => s.price);
  await db()
    .update(products)
    .set({
      categoryId: body.categoryId,
      name: body.name,
      slug: body.slug,
      shortDesc: body.shortDesc ?? null,
      description: body.description ?? '',
      image: body.image ?? null,
      images: body.images ?? [],
      tags: body.tags ?? [],
      status: body.status,
      deliveryType: body.deliveryType,
      deliveryConfig: body.deliveryConfig ?? null,
      buyNotice: body.buyNotice ?? null,
      afterSaleNotice: body.afterSaleNotice ?? null,
      isHot: body.isHot,
      isRecommended: body.isRecommended,
      sort: body.sort,
      minPrice: prices.length ? money(prices.reduce((a, b) => (Number(a) < Number(b) ? a : b))) : '0',
      maxPrice: prices.length ? money(prices.reduce((a, b) => (Number(a) > Number(b) ? a : b))) : '0',
      originalPrice: body.skus[0]?.originalPrice ?? null,
      updatedAt: new Date(),
    })
    .where(eq(products.id, id));
  // 同步 SKU（全量替换策略：未带 id 的新建，带 id 的更新；数据库中不存在于提交列表的删除）
  const existingSkus = await db().select().from(productSkus).where(eq(productSkus.productId, id));
  const keptIds = new Set<string>();
  for (const [i, sku] of body.skus.entries()) {
    if (sku.id && existingSkus.some((e) => e.id === sku.id)) {
      keptIds.add(sku.id);
      await db()
        .update(productSkus)
        .set({ name: sku.name, price: money(sku.price), originalPrice: sku.originalPrice ?? null, stock: sku.stock, status: sku.status, sort: sku.sort || i, updatedAt: new Date() })
        .where(eq(productSkus.id, sku.id));
    } else {
      const newId = genId('sku');
      keptIds.add(newId);
      await db().insert(productSkus).values({
        id: newId,
        productId: id,
        name: sku.name,
        price: money(sku.price),
        originalPrice: sku.originalPrice ?? null,
        stock: sku.stock,
        status: sku.status,
        sort: sku.sort || i,
      });
    }
  }
  for (const old of existingSkus) {
    if (!keptIds.has(old.id)) await db().delete(productSkus).where(eq(productSkus.id, old.id));
  }
  await adminService.writeAudit({ adminId: (c.get('admin') as { id: string }).id, adminName: (c.get('admin') as { username: string }).username, action: 'update', module: 'product', targetId: id });
  return ok(c, { id });
});

adminCoreRoute.post('/products/:id/status', requirePermission('product:manage'), async (c) => {
  const id = c.req.param('id');
  const body = await parseBody(c, z.object({ status: z.enum(['listed', 'unlisted', 'draft']) }));
  await db().update(products).set({ status: body.status, updatedAt: new Date() }).where(eq(products.id, id));
  return ok(c, { success: true });
});

adminCoreRoute.delete('/products/:id', requirePermission('product:manage'), async (c) => {
  const id = c.req.param('id');
  await db().delete(productSkus).where(eq(productSkus.productId, id));
  await db().delete(products).where(eq(products.id, id));
  return ok(c, { success: true });
});

// ---------------- 分类管理 ----------------
adminCoreRoute.get('/categories', requirePermission('product:view'), async (c) => {
  return ok(c, await catalogService.getCategoriesAll());
});

adminCoreRoute.post('/categories', requirePermission('category:manage'), async (c) => {
  const body = await parseBody(
    c,
    z.object({
      name: z.string().min(1).max(30),
      slug: z.string().min(1).max(40).regex(/^[a-z0-9-]+$/),
      parentId: z.string().optional().nullable(),
      icon: z.string().max(8).optional().nullable(),
      sort: z.number().int().default(0),
    }),
  );
  await db().insert(categories).values({
    id: genId('cat'),
    name: body.name,
    slug: body.slug,
    parentId: body.parentId ?? null,
    icon: body.icon ?? null,
    sort: body.sort,
    status: 'listed',
  });
  return ok(c, { success: true });
});

adminCoreRoute.put('/categories/:id', requirePermission('category:manage'), async (c) => {
  const body = await parseBody(
    c,
    z.object({
      name: z.string().min(1).max(30).optional(),
      slug: z.string().min(1).max(40).optional(),
      parentId: z.string().optional().nullable(),
      icon: z.string().max(8).optional().nullable(),
      sort: z.number().int().optional(),
      status: z.enum(['listed', 'unlisted', 'draft']).optional(),
    }),
  );
  const [cat] = await db().select().from(categories).where(eq(categories.id, c.req.param('id')));
  if (!cat) return ok(c, { success: false });
  await db()
    .update(categories)
    .set({
      name: body.name ?? cat.name,
      slug: body.slug ?? cat.slug,
      parentId: body.parentId !== undefined ? body.parentId : cat.parentId,
      icon: body.icon !== undefined ? body.icon : cat.icon,
      sort: body.sort ?? cat.sort,
      status: body.status ?? cat.status,
      updatedAt: new Date(),
    })
    .where(eq(categories.id, cat.id));
  return ok(c, { success: true });
});

adminCoreRoute.delete('/categories/:id', requirePermission('category:manage'), async (c) => {
  await db().delete(categories).where(eq(categories.id, c.req.param('id')));
  return ok(c, { success: true });
});

// ---------------- 用户管理 ----------------
adminCoreRoute.get('/users', requirePermission('user:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ q: z.string().optional(), status: z.string().optional() }));
  return ok(c, await adminQueries.adminListUsers({ page, pageSize, ...q }));
});

adminCoreRoute.get('/users/:id', requirePermission('user:view'), async (c) => {
  return ok(c, await adminQueries.adminUserDetail(c.req.param('id')));
});

adminCoreRoute.put('/users/:id', requirePermission('user:manage'), async (c) => {
  const body = await parseBody(c, z.object({ status: z.enum(['active', 'disabled']).optional(), remark: z.string().max(500).optional(), tags: z.array(z.string()).optional(), balanceDelta: z.string().optional() }));
  await adminQueries.adminUpdateUser(c.req.param('id'), body);
  await adminService.writeAudit({ adminId: (c.get('admin') as { id: string }).id, adminName: (c.get('admin') as { username: string }).username, action: 'update', module: 'user', targetId: c.req.param('id'), detail: body });
  return ok(c, { success: true });
});

// ---------------- 优惠券管理 ----------------
adminCoreRoute.get('/coupons', requirePermission('coupon:manage'), async (c) => {
  const rows = await db().select().from(coupons).orderBy(coupons.createdAt);
  return ok(c, rows);
});

adminCoreRoute.post('/coupons', requirePermission('coupon:manage'), async (c) => {
  const body = await parseBody(
    c,
    z.object({
      name: z.string().min(1).max(50),
      type: z.enum(['fixed', 'percent']),
      amount: z.string().default('0'),
      percent: z.number().int().min(1).max(99).optional().nullable(),
      minAmount: z.string().default('0'),
      totalLimit: z.number().int().min(0).default(0),
      perUserLimit: z.number().int().min(1).default(1),
      startTime: z.string().optional().nullable(),
      endTime: z.string().optional().nullable(),
    }),
  );
  await db().insert(coupons).values({
    id: genId('cpn'),
    name: body.name,
    type: body.type,
    amount: money(body.amount),
    percent: body.percent ?? null,
    minAmount: money(body.minAmount),
    totalLimit: body.totalLimit,
    perUserLimit: body.perUserLimit,
    startTime: body.startTime ? new Date(body.startTime) : null,
    endTime: body.endTime ? new Date(body.endTime) : null,
    status: 'active',
  });
  return ok(c, { success: true });
});

adminCoreRoute.put('/coupons/:id', requirePermission('coupon:manage'), async (c) => {
  const body = await parseBody(c, z.object({ status: z.enum(['active', 'disabled']).optional(), name: z.string().optional() }));
  const [row] = await db().select().from(coupons).where(eq(coupons.id, c.req.param('id')));
  if (!row) return ok(c, { success: false });
  await db().update(coupons).set({ status: body.status ?? row.status, name: body.name ?? row.name, updatedAt: new Date() }).where(eq(coupons.id, row.id));
  return ok(c, { success: true });
});

// ---------------- 工单管理 ----------------
adminCoreRoute.get('/tickets', requirePermission('ticket:manage'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ status: z.string().optional(), q: z.string().optional() }));
  return ok(c, await supportService.adminListTickets({ page, pageSize, ...q }));
});

adminCoreRoute.get('/tickets/:id', requirePermission('ticket:manage'), async (c) => {
  return ok(c, await supportService.getTicketDetail(c.req.param('id')));
});

adminCoreRoute.post('/tickets/:id/reply', requirePermission('ticket:manage'), async (c) => {
  const admin = c.get('admin') as { id: string; username: string };
  const body = await parseBody(c, z.object({ content: z.string().min(1).max(1000) }));
  return ok(c, await supportService.replyTicket(c.req.param('id'), { type: 'admin', id: admin.id, name: admin.username }, body.content));
});

adminCoreRoute.post('/tickets/:id/close', requirePermission('ticket:manage'), async (c) => {
  await supportService.closeTicket(c.req.param('id'));
  return ok(c, { success: true });
});

// ---------------- 系统管理 ----------------
adminCoreRoute.get('/system/settings', requirePermission('system:manage'), async (c) => {
  const keys = ['site', 'payment', 'procurement', 'sync', 'automation'];
  const result: Record<string, unknown> = {};
  for (const key of keys) result[key] = await getSettings(key);
  return ok(c, result);
});

adminCoreRoute.put('/system/settings/:key', requirePermission('system:manage'), async (c) => {
  const key = c.req.param('key');
  const body = await parseBody(c, z.record(z.unknown()));
  const merged = await updateSettings(key, body as Record<string, unknown>);
  await adminService.writeAudit({ adminId: (c.get('admin') as { id: string }).id, adminName: (c.get('admin') as { username: string }).username, action: 'update', module: 'system', targetId: key, detail: body });
  return ok(c, merged);
});

adminCoreRoute.get('/system/admins', requirePermission('admin:manage'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  return ok(c, await adminService.listAdmins({ page, pageSize }));
});

adminCoreRoute.post('/system/admins', requirePermission('admin:manage'), async (c) => {
  const body = await parseBody(c, z.object({ username: z.string().min(3).max(32), password: z.string().min(6).max(64), realName: z.string().max(30).optional(), roleCode: z.string().min(2) }));
  await adminService.createAdmin(body);
  return ok(c, { success: true });
});

adminCoreRoute.put('/system/admins/:id', requirePermission('admin:manage'), async (c) => {
  const body = await parseBody(c, z.object({ realName: z.string().max(30).optional(), roleCode: z.string().optional(), status: z.enum(['active', 'disabled']).optional(), password: z.string().min(6).optional() }));
  await adminService.updateAdmin(c.req.param('id'), body);
  return ok(c, { success: true });
});

adminCoreRoute.delete('/system/admins/:id', requirePermission('admin:manage'), async (c) => {
  await adminService.deleteAdmin(c.req.param('id'));
  return ok(c, { success: true });
});

adminCoreRoute.post('/system/roles', requirePermission('admin:manage'), async (c) => {
  const body = await parseBody(c, z.object({ code: z.string().min(2).max(32), name: z.string().min(1).max(30), remark: z.string().max(100).optional(), permissions: z.array(z.string()).default([]) }));
  await adminService.createRole(body);
  return ok(c, { success: true });
});

adminCoreRoute.put('/system/roles/:id/permissions', requirePermission('admin:manage'), async (c) => {
  const body = await parseBody(c, z.object({ permissions: z.array(z.string()) }));
  await adminService.updateRolePermissions(c.req.param('id'), body.permissions);
  return ok(c, { success: true });
});

adminCoreRoute.get('/system/logs', requirePermission('log:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const module = new URL(c.req.url).searchParams.get('module') ?? undefined;
  return ok(c, await adminService.listAuditLogs({ page, pageSize, module }));
});

// ---------------- 自动化任务 ----------------
adminCoreRoute.get('/automation/jobs', requirePermission('automation:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ supplierId: z.string().optional(), status: z.string().optional(), action: z.string().optional() }));
  return ok(c, await automationService.listAutomationJobs({ page, pageSize, ...q }));
});

adminCoreRoute.get('/automation/health', requirePermission('automation:view'), async (c) => {
  return ok(c, await automationService.getAutomationHealth());
});

adminCoreRoute.post('/automation/jobs', requirePermission('automation:manage'), async (c) => {
  const body = await parseBody(c, z.object({ supplierId: z.string().optional().nullable(), supplierCode: z.string().optional().nullable(), action: z.string().min(2), params: z.record(z.unknown()).optional() }));
  return ok(c, await automationService.submitAutomationJob(body));
});
