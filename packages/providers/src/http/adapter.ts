/**
 * 通用 HTTP 供应商适配器（官方 API 接入模板）。
 *
 * 约定的 REST 接口（见 docs/SUPPLIER_INTEGRATION.md）：
 *   GET  {base}/products                    -> 商品列表
 *   GET  {base}/products/{id}               -> 单个商品
 *   POST {base}/purchases                   -> 创建采购
 *   GET  {base}/purchases/{no}              -> 采购状态
 *   GET  {base}/purchases/{no}/delivery     -> 交付内容
 * 认证：Authorization: Bearer {apiKey}（可在 headers 中覆盖）。
 * 真实供应商接口差异通过 adapterId 或自定义子类覆盖即可，不影响业务层。
 */
import {
  type SupplierAdapter,
  type SupplierAdapterCtor,
  type SupplierResult,
  type SupplierRuntimeConfig,
  type SupplierProductItem,
  type CreatePurchaseParams,
  type SupplierPurchaseOrder,
  type SupplierDeliveryContent,
  ok,
  fail,
} from '@digital-mall/supplier-sdk';

const TIMEOUT_MS = 15_000;

export class HttpSupplierAdapter implements SupplierAdapter {
  readonly adapterId = 'http';
  readonly displayName = 'HTTP API 供应商';

  capabilities: SupplierAdapter['capabilities'];

  constructor(protected config: SupplierRuntimeConfig) {
    const caps = (config.extra?.capabilities ?? {}) as Record<string, string>;
    this.capabilities = {
      productSync: (caps.productSync as never) ?? 'api',
      stockSync: (caps.stockSync as never) ?? 'api',
      priceSync: (caps.priceSync as never) ?? 'api',
      purchase: (caps.purchase as never) ?? 'api',
      payment: (caps.payment as never) ?? (config.paymentMode === 'qr_manual' ? 'manual' : 'api'),
      orderQuery: (caps.orderQuery as never) ?? 'api',
      delivery: (caps.delivery as never) ?? 'api',
    };
  }

  private headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${this.config.credentials.apiKey ?? this.config.credentials.token ?? ''}`,
      ...(this.config.headers ?? {}),
    };
  }

  private url(pathname: string): string {
    const base = (this.config.baseUrl ?? '').replace(/\/$/, '');
    if (!base) throw new Error('供应商 baseUrl 未配置');
    return `${base}${pathname}`;
  }

  private async request<T>(method: string, pathname: string, body?: unknown): Promise<SupplierResult<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const resp = await fetch(this.url(pathname), {
        method,
        headers: this.headers(),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      const text = await resp.text();
      let json: Record<string, unknown> = {};
      try {
        json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        return fail('BAD_RESPONSE', `供应商返回非 JSON：${text.slice(0, 200)}`);
      }
      if (!resp.ok) {
        return fail('HTTP_ERROR', `HTTP ${resp.status}: ${(json.message as string) ?? text.slice(0, 200)}`, json);
      }
      return ok(json.data as T, json);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return fail('NETWORK_ERROR', `供应商请求失败: ${msg}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async testConnection(): Promise<SupplierResult<{ latencyMs: number }>> {
    const start = Date.now();
    const r = await this.request<unknown>('GET', '/ping');
    if (!r.ok) return r as SupplierResult<never>;
    return ok({ latencyMs: Date.now() - start });
  }

  async fetchProducts(): Promise<SupplierResult<SupplierProductItem[]>> {
    const r = await this.request<{ items: SupplierProductItem[] }>('GET', '/products');
    if (!r.ok) return r as SupplierResult<never>;
    return ok(r.data?.items ?? []);
  }

  async fetchProduct(supplierProductId: string): Promise<SupplierResult<SupplierProductItem>> {
    return this.request<SupplierProductItem>('GET', `/products/${encodeURIComponent(supplierProductId)}`);
  }

  async getPrice(supplierProductId: string): Promise<SupplierResult<{ price: string }>> {
    const r = await this.fetchProduct(supplierProductId);
    if (!r.ok) return r as SupplierResult<never>;
    return ok({ price: r.data!.price });
  }

  async getStock(supplierProductId: string): Promise<SupplierResult<{ stock: number }>> {
    const r = await this.fetchProduct(supplierProductId);
    if (!r.ok) return r as SupplierResult<never>;
    return ok({ stock: r.data!.stock });
  }

  async createPurchase(params: CreatePurchaseParams): Promise<SupplierResult<SupplierPurchaseOrder>> {
    return this.request<SupplierPurchaseOrder>('POST', '/purchases', params);
  }

  async getPurchaseStatus(supplierOrderNo: string): Promise<SupplierResult<{ status: SupplierPurchaseOrder['status']; message?: string }>> {
    return this.request('GET', `/purchases/${encodeURIComponent(supplierOrderNo)}`);
  }

  async getDelivery(supplierOrderNo: string): Promise<SupplierResult<SupplierDeliveryContent>> {
    return this.request('GET', `/purchases/${encodeURIComponent(supplierOrderNo)}/delivery`);
  }
}

export const HttpSupplierAdapterCtor: SupplierAdapterCtor = HttpSupplierAdapter;
