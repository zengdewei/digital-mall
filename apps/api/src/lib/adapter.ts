/**
 * 供应商适配器工厂：从数据库读取供应商配置（凭据解密 + 能力合并），
 * 构造 SupplierAdapter 实例（带 TTL 缓存）。
 */
import { and, eq } from 'drizzle-orm';
import { supplierCapabilities, supplierConnectors, suppliers } from '@digital-mall/database';
import { getAdapterCtor } from '@digital-mall/providers';
import type { SupplierAdapter, SupplierCredentials, SupplierRuntimeConfig, SupplierCapabilityKey } from '@digital-mall/supplier-sdk';
import { decrypt } from './crypto';
import { db } from './db';
import { ApiError } from './http';
import { ERROR_CODES } from '@digital-mall/shared';

export interface LoadedSupplierConfig {
  supplier: typeof suppliers.$inferSelect;
  runtime: SupplierRuntimeConfig;
}

const adapterCache = new Map<string, { adapter: SupplierAdapter; expireAt: number }>();
const CACHE_TTL = 60_000;

export async function loadSupplierConfig(supplierId: string): Promise<LoadedSupplierConfig> {
  const database = db();
  const [supplier] = await database.select().from(suppliers).where(eq(suppliers.id, supplierId));
  if (!supplier) throw new ApiError(ERROR_CODES.SUPPLIER_NOT_FOUND);
  const [connector] = await database.select().from(supplierConnectors).where(eq(supplierConnectors.supplierId, supplierId));
  const capRows = await database.select().from(supplierCapabilities).where(eq(supplierCapabilities.supplierId, supplierId));

  let credentials: SupplierCredentials = {};
  if (connector?.credentialsEncrypted) {
    try {
      credentials = JSON.parse(decrypt(connector.credentialsEncrypted)) as SupplierCredentials;
    } catch {
      credentials = {};
    }
  }
  const capabilities: Partial<Record<SupplierCapabilityKey, string>> = {};
  for (const row of capRows) capabilities[row.capability as SupplierCapabilityKey] = row.mode;

  const runtime: SupplierRuntimeConfig = {
    supplierId: supplier.id,
    supplierCode: supplier.code,
    supplierName: supplier.name,
    baseUrl: connector?.apiEndpoint ?? supplier.baseUrl ?? undefined,
    credentials,
    headers: connector?.headers ?? undefined,
    params: connector?.params ?? undefined,
    extra: connector?.extra ?? undefined,
    paymentMode: supplier.paymentMode as SupplierRuntimeConfig['paymentMode'],
    capabilities: capabilities as SupplierRuntimeConfig['capabilities'],
  };
  return { supplier, runtime };
}

export async function getSupplierAdapter(supplierId: string): Promise<{ adapter: SupplierAdapter; supplier: typeof suppliers.$inferSelect }> {
  const cached = adapterCache.get(supplierId);
  if (cached && cached.expireAt > Date.now()) return { adapter: cached.adapter, supplier: await reloadSupplier(supplierId) };
  const { supplier, runtime } = await loadSupplierConfig(supplierId);
  const ctor = getAdapterCtor(supplier.adapter);
  if (!ctor) throw new ApiError(ERROR_CODES.SUPPLIER_ADAPTER_ERROR, `未注册的适配器: ${supplier.adapter}`);
  const adapter = new ctor(runtime);
  adapterCache.set(supplierId, { adapter, expireAt: Date.now() + CACHE_TTL });
  return { adapter, supplier };
}

async function reloadSupplier(supplierId: string) {
  const [supplier] = await db().select().from(suppliers).where(eq(suppliers.id, supplierId));
  return supplier!;
}

export function invalidateAdapterCache(supplierId?: string): void {
  if (supplierId) adapterCache.delete(supplierId);
  else adapterCache.clear();
}

export async function checkSupplierCapability(supplierId: string, capability: SupplierCapabilityKey, mode: string): Promise<boolean> {
  const [row] = await db()
    .select()
    .from(supplierCapabilities)
    .where(and(eq(supplierCapabilities.supplierId, supplierId), eq(supplierCapabilities.capability, capability)));
  return row?.mode === mode;
}

/** 判断采购单是否已被供应商收款（付款任务确认时用） */
export async function supplierOrderPaid(supplierId: string, supplierOrderNo: string): Promise<boolean> {
  const { adapter } = await getSupplierAdapter(supplierId);
  const result = await adapter.getPurchaseStatus(supplierOrderNo);
  return result.ok && result.data?.status === 'paid';
}
