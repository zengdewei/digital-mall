/**
 * 智能供应商路由：按价格/库存/成功率/交付速度/优先级综合评分选择供应商。
 * 策略：balanced 综合评分 | lowest_price 最低价 | priority 指定优先级 | specified 指定供应商
 */
import { and, eq, inArray } from 'drizzle-orm';
import { supplierProductMappings, suppliers } from '@digital-mall/database';
import { compareMoney, ERROR_CODES, toCents } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';
import { getSettings } from '../lib/settings';

export interface RouteCandidate {
  mappingId: string;
  supplierId: string;
  supplierName: string;
  supplierProductId: string;
  supplierSkuId: string | null;
  costPrice: string;
  supplierStock: number;
  priority: number;
  successRate: number;
  avgDeliverySeconds: number;
  score: number;
}

export interface RouteOptions {
  productId: string;
  skuId?: string | null;
  quantity: number;
  excludeSupplierIds?: string[];
  strategyOverride?: string;
  specifiedSupplierId?: string;
}

interface RouteWeights {
  price: number;
  successRate: number;
  deliverySpeed: number;
  priority: number;
  stability: number;
}

async function loadConfig(): Promise<{ weights: RouteWeights; strategy: string }> {
  const cfg = await getSettings<{ weights?: RouteWeights; strategy?: string }>('procurement');
  return {
    weights: { price: 45, successRate: 25, deliverySpeed: 15, priority: 10, stability: 5, ...(cfg.weights ?? {}) },
    strategy: cfg.strategy ?? 'balanced',
  };
}

/** 选择供应商，返回按分数降序的候选列表 */
export async function routeSuppliers(opts: RouteOptions): Promise<RouteCandidate[]> {
  const { weights } = await loadConfig();
  const conditions = [eq(supplierProductMappings.productId, opts.productId), eq(supplierProductMappings.enabled, true)];
  if (opts.skuId) conditions.push(eq(supplierProductMappings.skuId, opts.skuId));
  const rows = await db()
    .select({
      mapping: supplierProductMappings,
      supplier: suppliers,
    })
    .from(supplierProductMappings)
    .innerJoin(suppliers, eq(suppliers.id, supplierProductMappings.supplierId))
    .where(and(...conditions));

  const excluded = new Set(opts.excludeSupplierIds ?? []);
  const candidates = rows.filter((r) => {
    const s = r.supplier;
    const m = r.mapping;
    if (excluded.has(s.id)) return false;
    if (s.status !== 'enabled') return false;
    if (!s.autoRoute) return false;
    if (m.supplierStatus !== 'active') return false;
    if (m.supplierStock < opts.quantity) return false;
    if (opts.specifiedSupplierId && s.id !== opts.specifiedSupplierId) return false;
    // 单笔采购限额检查（purchaseQuota 为空表示不限）
    if (s.purchaseQuota) {
      const cost = toCents(m.costPrice) * BigInt(Math.max(1, opts.quantity));
      if (cost > toCents(s.purchaseQuota)) return false;
    }
    return true;
  });

  if (candidates.length === 0) return [];

  const minCost = candidates.reduce((min, r) => (compareMoney(r.mapping.costPrice, min) < 0 ? r.mapping.costPrice : min), candidates[0].mapping.costPrice);
  const maxPriority = Math.max(...candidates.map((r) => r.supplier.priority));

  const scored: RouteCandidate[] = candidates.map((r) => {
    const { mapping, supplier } = r;
    const priceScore = toCents(mapping.costPrice) === 0n ? 1 : (toCents(minCost) / toCents(mapping.costPrice));
    const successScore = supplier.successRate;
    const speedScore = supplier.avgDeliverySeconds <= 0 ? 1 : Math.max(0, 1 - supplier.avgDeliverySeconds / 3600);
    const priorityScore = maxPriority === 0 ? 1 : supplier.priority / maxPriority;
    const stabilityScore = supplier.lastErrorAt && Date.now() - supplier.lastErrorAt.getTime() < 3600_000 ? 0.3 : 1;
    const score =
      weights.price * Number(priceScore) +
      weights.successRate * successScore +
      weights.deliverySpeed * speedScore +
      weights.priority * priorityScore +
      weights.stability * stabilityScore;
    return {
      mappingId: mapping.id,
      supplierId: supplier.id,
      supplierName: supplier.name,
      supplierProductId: mapping.supplierProductId,
      supplierSkuId: mapping.supplierSkuId,
      costPrice: mapping.costPrice,
      supplierStock: mapping.supplierStock,
      priority: supplier.priority,
      successRate: supplier.successRate,
      avgDeliverySeconds: supplier.avgDeliverySeconds,
      score,
    };
  });
  return scored.sort((a, b) => b.score - a.score);
}

/** 选择最优供应商（含策略处理），无可供应商抛错 */
export async function chooseSupplier(opts: RouteOptions): Promise<RouteCandidate> {
  const { strategy } = await loadConfig();
  let candidates = await routeSuppliers(opts);
  if (candidates.length === 0) throw new ApiError(ERROR_CODES.NO_AVAILABLE_SUPPLIER);
  const strategyUsed = opts.strategyOverride ?? strategy;
  if (strategyUsed === 'lowest_price') {
    candidates = [...candidates].sort((a, b) => compareMoney(a.costPrice, b.costPrice));
  } else if (strategyUsed === 'priority') {
    candidates = [...candidates].sort((a, b) => b.priority - a.priority);
  }
  return candidates[0];
}
