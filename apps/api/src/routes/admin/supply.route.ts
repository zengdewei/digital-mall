/** /api/admin/* 供应商管理：供应商 CRUD / 能力 / 连接器 / 测试 / 供应商商品 / 映射 / 同步 */
import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env-type';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { suppliers, supplierConnectors, supplierProductMappings, supplierCapabilities } from '@digital-mall/database';
import { genId } from '@digital-mall/shared';
import { getPageQuery, ok, parseBody, parseQuery } from '../../lib/http';
import { attachAdmin, requireAdmin, requirePermission } from '../../lib/auth';
import { db } from '../../lib/db';
import { encrypt } from '../../lib/crypto';
import { invalidateAdapterCache } from '../../lib/adapter';
import * as adminQueries from '../../services/admin-queries.service';
import * as syncService from '../../services/sync.service';
import { runSync } from '../../services/sync.service';

export const adminSupplyRoute = new Hono<AppEnv>();
adminSupplyRoute.use('*', attachAdmin, requireAdmin());

// ---------------- 供应商 ----------------
adminSupplyRoute.get('/suppliers', requirePermission('supplier:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ status: z.string().optional(), q: z.string().optional() }));
  return ok(c, await adminQueries.adminListSuppliers({ page, pageSize, ...q }));
});

adminSupplyRoute.get('/suppliers/all', requirePermission('supplier:view'), async (c) => {
  const result = await adminQueries.adminListSuppliers({ page: 1, pageSize: 100 });
  return ok(c, result.items);
});

adminSupplyRoute.get('/suppliers/:id', requirePermission('supplier:view'), async (c) => {
  return ok(c, await adminQueries.adminSupplierDetail(c.req.param('id')));
});

adminSupplyRoute.post('/suppliers', requirePermission('supplier:manage'), async (c) => {
  const body = await parseBody(
    c,
    z.object({
      code: z.string().min(2).max(40).regex(/^[a-z0-9-]+$/),
      name: z.string().min(1).max(60),
      adapter: z.enum(['mock', 'http', 'csv', 'manual']).default('mock'),
      connectorType: z.enum(['api', 'web', 'csv', 'manual']).default('api'),
      baseUrl: z.string().max(300).optional().nullable(),
      contactName: z.string().max(30).optional().nullable(),
      contactPhone: z.string().max(30).optional().nullable(),
      paymentMode: z.enum(['api', 'balance', 'qr_manual', 'monthly']).default('qr_manual'),
      priority: z.number().int().min(0).max(99).default(5),
      purchaseQuota: z.string().optional().nullable(),
      syncIntervalMinutes: z.number().int().min(0).max(1440).default(0),
      autoRoute: z.boolean().default(true),
      remark: z.string().max(300).optional().nullable(),
      status: z.enum(['enabled', 'disabled']).default('disabled'),
      capabilities: z.record(z.string()).optional(),
      credentials: z.record(z.unknown()).optional().nullable(),
      apiEndpoint: z.string().max(300).optional().nullable(),
    }),
  );
  const existing = await db().select().from(suppliers).where(eq(suppliers.code, body.code));
  if (existing.length) return ok(c, { success: false, message: '供应商编码已存在' });
  const id = genId('sup');
  await db().insert(suppliers).values({
    id,
    code: body.code,
    name: body.name,
    adapter: body.adapter,
    connectorType: body.connectorType,
    status: body.status,
    baseUrl: body.baseUrl ?? null,
    contactName: body.contactName ?? null,
    contactPhone: body.contactPhone ?? null,
    paymentMode: body.paymentMode,
    priority: body.priority,
    purchaseQuota: body.purchaseQuota ?? null,
    syncIntervalMinutes: body.syncIntervalMinutes,
    autoRoute: body.autoRoute,
    remark: body.remark ?? null,
  });
  await db().insert(supplierConnectors).values({
    id: genId('conn'),
    supplierId: id,
    apiEndpoint: body.apiEndpoint ?? body.baseUrl ?? null,
    headers: null,
    params: null,
    credentialsEncrypted: body.credentials ? encrypt(JSON.stringify(body.credentials)) : null,
    extra: null,
  });
  if (body.capabilities) await adminQueries.updateSupplierCapabilities(id, body.capabilities);
  invalidateAdapterCache(id);
  return ok(c, { id });
});

adminSupplyRoute.put('/suppliers/:id', requirePermission('supplier:manage'), async (c) => {
  const id = c.req.param('id');
  const body = await parseBody(
    c,
    z.object({
      name: z.string().max(60).optional(),
      adapter: z.enum(['mock', 'http', 'csv', 'manual']).optional(),
      connectorType: z.enum(['api', 'web', 'csv', 'manual']).optional(),
      baseUrl: z.string().max(300).optional().nullable(),
      contactName: z.string().max(30).optional().nullable(),
      contactPhone: z.string().max(30).optional().nullable(),
      paymentMode: z.enum(['api', 'balance', 'qr_manual', 'monthly']).optional(),
      priority: z.number().int().min(0).max(99).optional(),
      purchaseQuota: z.string().optional().nullable(),
      syncIntervalMinutes: z.number().int().min(0).max(1440).optional(),
      autoRoute: z.boolean().optional(),
      remark: z.string().max(300).optional().nullable(),
      status: z.enum(['enabled', 'disabled']).optional(),
      capabilities: z.record(z.string()).optional(),
      credentials: z.record(z.unknown()).optional().nullable(),
      apiEndpoint: z.string().max(300).optional().nullable(),
      headers: z.record(z.string()).optional().nullable(),
    }),
  );
  const [supplier] = await db().select().from(suppliers).where(eq(suppliers.id, id));
  if (!supplier) return ok(c, { success: false, message: '供应商不存在' });
  await db()
    .update(suppliers)
    .set({
      name: body.name ?? supplier.name,
      adapter: body.adapter ?? supplier.adapter,
      connectorType: body.connectorType ?? supplier.connectorType,
      baseUrl: body.baseUrl !== undefined ? body.baseUrl : supplier.baseUrl,
      contactName: body.contactName !== undefined ? body.contactName : supplier.contactName,
      contactPhone: body.contactPhone !== undefined ? body.contactPhone : supplier.contactPhone,
      paymentMode: body.paymentMode ?? supplier.paymentMode,
      priority: body.priority ?? supplier.priority,
      purchaseQuota: body.purchaseQuota !== undefined ? body.purchaseQuota : supplier.purchaseQuota,
      syncIntervalMinutes: body.syncIntervalMinutes ?? supplier.syncIntervalMinutes,
      autoRoute: body.autoRoute ?? supplier.autoRoute,
      remark: body.remark !== undefined ? body.remark : supplier.remark,
      status: body.status ?? supplier.status,
      updatedAt: new Date(),
    })
    .where(eq(suppliers.id, id));
  // 连接器配置
  const [connector] = await db().select().from(supplierConnectors).where(eq(supplierConnectors.supplierId, id));
  const connectorPatch: Partial<typeof supplierConnectors.$inferInsert> = { updatedAt: new Date() };
  if (body.apiEndpoint !== undefined) connectorPatch.apiEndpoint = body.apiEndpoint;
  if (body.headers !== undefined) connectorPatch.headers = body.headers ?? null;
  if (body.credentials !== undefined) connectorPatch.credentialsEncrypted = body.credentials ? encrypt(JSON.stringify(body.credentials)) : null;
  if (connector) {
    await db().update(supplierConnectors).set(connectorPatch).where(eq(supplierConnectors.id, connector.id));
  } else {
    await db().insert(supplierConnectors).values({
      id: genId('conn'),
      supplierId: id,
      apiEndpoint: (connectorPatch.apiEndpoint as string) ?? null,
      headers: null,
      params: null,
      credentialsEncrypted: (connectorPatch.credentialsEncrypted as string) ?? null,
    });
  }
  if (body.capabilities) await adminQueries.updateSupplierCapabilities(id, body.capabilities);
  invalidateAdapterCache(id);
  return ok(c, { success: true });
});

adminSupplyRoute.delete('/suppliers/:id', requirePermission('supplier:manage'), async (c) => {
  const id = c.req.param('id');
  await db().delete(supplierCapabilities).where(eq(supplierCapabilities.supplierId, id));
  await db().delete(supplierConnectors).where(eq(supplierConnectors.supplierId, id));
  await db().delete(suppliers).where(eq(suppliers.id, id));
  invalidateAdapterCache();
  return ok(c, { success: true });
});

/** 供应商连通性与能力测试 */
adminSupplyRoute.post('/suppliers/:id/test', requirePermission('supplier:manage'), async (c) => {
  return ok(c, await syncService.testSupplier(c.req.param('id')));
});

/** 手动同步供应商商品 */
adminSupplyRoute.post('/suppliers/:id/sync', requirePermission('sync:manage'), async (c) => {
  const body = await parseBody(c, z.object({ type: z.enum(['manual', 'full']).default('manual') }));
  return ok(c, await runSync(c.req.param('id'), body.type));
});

// ---------------- 供应商商品 ----------------
adminSupplyRoute.get('/supplier-products', requirePermission('supplier:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ supplierId: z.string().optional(), q: z.string().optional() }));
  return ok(c, await adminQueries.adminListSupplierProducts({ page, pageSize, ...q }));
});

// ---------------- 商品映射 ----------------
adminSupplyRoute.get('/mappings', requirePermission('supplier:view'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const q = parseQuery(c, z.object({ productId: z.string().optional(), supplierId: z.string().optional() }));
  return ok(c, await adminQueries.adminListMappings({ page, pageSize, ...q }));
});

adminSupplyRoute.post('/mappings', requirePermission('supplier-product:manage'), async (c) => {
  const body = await parseBody(
    c,
    z.object({
      productId: z.string(),
      skuId: z.string().optional().nullable(),
      supplierId: z.string(),
      supplierProductId: z.string(),
      supplierSkuId: z.string().optional().nullable(),
      costPrice: z.string().min(1),
      priority: z.number().int().min(0).max(99).default(5),
      enabled: z.boolean().default(true),
    }),
  );
  return ok(c, await adminQueries.upsertMapping(body));
});

adminSupplyRoute.put('/mappings/:id', requirePermission('supplier-product:manage'), async (c) => {
  const body = await parseBody(
    c,
    z.object({
      costPrice: z.string().optional(),
      priority: z.number().int().optional(),
      enabled: z.boolean().optional(),
      supplierProductId: z.string().optional(),
      supplierSkuId: z.string().optional().nullable(),
    }),
  );
  const [mapping] = await db().select().from(supplierProductMappings).where(eq(supplierProductMappings.id, c.req.param('id')));
  if (!mapping) return ok(c, { success: false, message: '映射不存在' });
  await db()
    .update(supplierProductMappings)
    .set({
      costPrice: body.costPrice ?? mapping.costPrice,
      priority: body.priority ?? mapping.priority,
      enabled: body.enabled ?? mapping.enabled,
      supplierProductId: body.supplierProductId ?? mapping.supplierProductId,
      supplierSkuId: body.supplierSkuId !== undefined ? body.supplierSkuId : mapping.supplierSkuId,
      updatedAt: new Date(),
    })
    .where(eq(supplierProductMappings.id, mapping.id));
  return ok(c, { success: true });
});

adminSupplyRoute.delete('/mappings/:id', requirePermission('supplier-product:manage'), async (c) => {
  await adminQueries.deleteMapping(c.req.param('id'));
  return ok(c, { success: true });
});

// ---------------- 同步任务 ----------------
adminSupplyRoute.get('/sync/tasks', requirePermission('sync:manage'), async (c) => {
  const { page, pageSize } = getPageQuery(c);
  const supplierId = new URL(c.req.url).searchParams.get('supplierId') ?? undefined;
  return ok(c, await syncService.listSyncTasks({ page, pageSize, supplierId }));
});

adminSupplyRoute.get('/sync/tasks/:id/logs', requirePermission('sync:manage'), async (c) => {
  return ok(c, await syncService.getSyncLogs(c.req.param('id')));
});
