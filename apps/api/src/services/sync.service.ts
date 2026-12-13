/** 商品同步服务：手动/定时/批量同步供应商商品目录，更新价格库存与映射 */
import { and, eq, sql } from 'drizzle-orm';
import {
  supplierPriceLogs,
  supplierProductMappings,
  supplierProducts,
  supplierSyncLogs,
  supplierSyncTasks,
  suppliers,
} from '@digital-mall/database';
import { genId, ERROR_CODES } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';
import { getSupplierAdapter } from '../lib/adapter';
import { getQueue, getCache } from '@digital-mall/queue-sdk';

async function syncLog(taskId: string | null, supplierId: string | null, level: string, action: string, message: string, detail?: Record<string, unknown>): Promise<void> {
  await db().insert(supplierSyncLogs).values({
    id: genId('slog'),
    taskId,
    supplierId,
    level,
    action,
    message,
    detail: detail ?? null,
    createdAt: new Date(),
  });
}

/** 创建并执行一次同步任务 */
export async function runSync(supplierId: string, type: 'manual' | 'scheduled' | 'full' = 'manual'): Promise<{ taskId: string; result: { total: number; created: number; updated: number; removed: number; failed: number } }> {
  const [supplier] = await db().select().from(suppliers).where(eq(suppliers.id, supplierId));
  if (!supplier) throw new ApiError(ERROR_CODES.SUPPLIER_NOT_FOUND);
  const taskId = genId('synct');
  await db().insert(supplierSyncTasks).values({
    id: taskId,
    supplierId,
    type,
    status: 'running',
    startedAt: new Date(),
  });
  await syncLog(taskId, supplierId, 'info', 'start', `开始同步供应商「${supplier.name}」商品目录`);

  const stats = { total: 0, created: 0, updated: 0, removed: 0, failed: 0 };
  try {
    const { adapter } = await getSupplierAdapter(supplierId);
    const result = await adapter.fetchProducts();
    if (!result.ok || !result.data) throw new ApiError(ERROR_CODES.SUPPLIER_ADAPTER_ERROR, `拉取商品失败: ${result.message}`);

    const items = result.data;
    stats.total = items.length;
    const seenIds = new Set<string>();
    const existing = await db().select().from(supplierProducts).where(eq(supplierProducts.supplierId, supplierId));
    const existingMap = new Map(existing.map((e) => [`${e.supplierProductId}:${e.supplierSkuId ?? ''}`, e]));

    for (const item of items) {
      try {
        seenIds.add(`${item.supplierProductId}:${item.supplierSkuId ?? ''}`);
        const key = `${item.supplierProductId}:${item.supplierSkuId ?? ''}`;
        const old = existingMap.get(key);
        if (!old) {
          await db().insert(supplierProducts).values({
            id: genId('sp'),
            supplierId,
            supplierProductId: item.supplierProductId,
            supplierSkuId: item.supplierSkuId ?? null,
            title: item.title,
            category: item.category ?? null,
            price: item.price,
            stock: item.stock,
            status: item.status,
            raw: item.raw ?? null,
          }).onConflictDoNothing();
          stats.created++;
        } else {
          if (old.price !== item.price || old.stock !== item.stock || old.status !== item.status || old.title !== item.title) {
            if (old.price !== item.price || old.stock !== item.stock) {
              await db().insert(supplierPriceLogs).values({
                id: genId('spl'),
                supplierId,
                supplierProductId: item.supplierProductId,
                oldPrice: old.price,
                newPrice: item.price,
                oldStock: old.stock,
                newStock: item.stock,
                source: 'sync',
                createdAt: new Date(),
              });
            }
            await db()
              .update(supplierProducts)
              .set({ title: item.title, category: item.category ?? null, price: item.price, stock: item.stock, status: item.status, raw: item.raw ?? null, updatedAt: new Date() })
              .where(eq(supplierProducts.id, old.id));
            stats.updated++;
          }
        }
        // 同步映射表的价格/库存/状态
        await db()
          .update(supplierProductMappings)
          .set({
            costPrice: item.price,
            supplierStock: item.stock,
            supplierStatus: item.status,
            lastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(and(eq(supplierProductMappings.supplierId, supplierId), eq(supplierProductMappings.supplierProductId, item.supplierProductId)));
      } catch (err) {
        stats.failed++;
        await syncLog(taskId, supplierId, 'error', 'item_failed', `商品 ${item.supplierProductId} 同步失败: ${err instanceof Error ? err.message : err}`);
      }
    }

    // 下架同步：供应商目录中消失的商品标记 offline，映射 supplierStatus 置 offline
    for (const old of existing) {
      const key = `${old.supplierProductId}:${old.supplierSkuId ?? ''}`;
      if (!seenIds.has(key) && old.status !== 'offline') {
        await db().update(supplierProducts).set({ status: 'offline', updatedAt: new Date() }).where(eq(supplierProducts.id, old.id));
        await db()
          .update(supplierProductMappings)
          .set({ supplierStatus: 'offline', updatedAt: new Date() })
          .where(and(eq(supplierProductMappings.supplierId, supplierId), eq(supplierProductMappings.supplierProductId, old.supplierProductId)));
        stats.removed++;
      }
    }

    await db()
      .update(supplierSyncTasks)
      .set({
        status: 'success',
        total: stats.total,
        createdCount: stats.created,
        updatedCount: stats.updated,
        removedCount: stats.removed,
        failedCount: stats.failed,
        finishedAt: new Date(),
        message: `新增 ${stats.created}，更新 ${stats.updated}，下架 ${stats.removed}，失败 ${stats.failed}`,
      })
      .where(eq(supplierSyncTasks.id, taskId));
    await syncLog(taskId, supplierId, 'info', 'done', `同步完成：新增 ${stats.created}，更新 ${stats.updated}，下架 ${stats.removed}，失败 ${stats.failed}`);
    await getCache().del(`supplier:${supplierId}:last_sync`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    stats.failed = Math.max(stats.failed, 1);
    await db()
      .update(supplierSyncTasks)
      .set({ status: 'failed', message: message.slice(0, 500), finishedAt: new Date(), failedCount: stats.failed })
      .where(eq(supplierSyncTasks.id, taskId));
    await syncLog(taskId, supplierId, 'error', 'failed', `同步失败: ${message}`);
    throw err;
  }
  return { taskId, result: stats };
}

/** 定时同步：syncIntervalMinutes > 0 且距上次同步超过周期的供应商 */
export async function scheduledSync(): Promise<string[]> {
  const rows = await db().select().from(suppliers).where(and(eq(suppliers.status, 'enabled'), sql`${suppliers.syncIntervalMinutes} > 0`));
  const ran: string[] = [];
  for (const supplier of rows) {
    const last = await getCache().get<string>(`supplier:${supplier.id}:last_sync`);
    if (last && Date.now() - Number(last) < supplier.syncIntervalMinutes * 60_000) continue;
    try {
      await runSync(supplier.id, 'scheduled');
      ran.push(supplier.id);
    } catch (err) {
      console.error('[sync] 定时同步失败', supplier.code, err instanceof Error ? err.message : err);
    }
  }
  return ran;
}

export async function listSyncTasks(opts: { page: number; pageSize: number; supplierId?: string }) {
  const conditions = [];
  if (opts.supplierId) conditions.push(eq(supplierSyncTasks.supplierId, opts.supplierId));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db()
    .select()
    .from(supplierSyncTasks)
    .where(where)
    .orderBy(sql`${supplierSyncTasks.createdAt} DESC`)
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(supplierSyncTasks).where(where);
  const supplierRows = await db().select({ id: suppliers.id, name: suppliers.name }).from(suppliers);
  const nameMap = new Map(supplierRows.map((s) => [s.id, s.name]));
  return {
    items: rows.map((r) => ({ ...r, supplierName: nameMap.get(r.supplierId) ?? '' })),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function getSyncLogs(taskId: string) {
  return db().select().from(supplierSyncLogs).where(eq(supplierSyncLogs.taskId, taskId)).orderBy(supplierSyncLogs.createdAt);
}

/** 供应商连通性测试（连接/商品/价格/库存） */
export async function testSupplier(supplierId: string): Promise<Record<string, { ok: boolean; message: string; data?: unknown }>> {
  const { adapter } = await getSupplierAdapter(supplierId);
  const results: Record<string, { ok: boolean; message: string; data?: unknown }> = {};
  const conn = await adapter.testConnection();
  results.connection = { ok: conn.ok, message: conn.message, data: conn.data };
  const productsResult = await adapter.fetchProducts();
  results.products = { ok: productsResult.ok, message: productsResult.message, data: productsResult.data?.length };
  if (productsResult.ok && productsResult.data?.[0]) {
    const first = productsResult.data[0];
    const price = await adapter.getPrice(first.supplierProductId);
    results.price = { ok: price.ok, message: price.message, data: price.data };
    const stock = await adapter.getStock(first.supplierProductId);
    results.stock = { ok: stock.ok, message: stock.message, data: stock.data };
  }
  await syncLog(null, supplierId, 'info', 'test', '供应商连通性测试完成', results as Record<string, unknown>);
  return results;
}
