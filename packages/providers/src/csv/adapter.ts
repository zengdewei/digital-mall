/**
 * CSV 商品导入适配器。
 * 适用于仅提供商品表 CSV 的供应商：productSync=csv，其余能力按人工处理。
 * CSV 来源：credentials.csvUrl（http 地址）或 credentials.csvContent（直接粘贴内容）。
 * 列定义（首行为表头）：supplierProductId,title,category,price,stock,status[,supplierSkuId]
 */
import {
  type SupplierAdapter,
  type SupplierAdapterCtor,
  type SupplierResult,
  type SupplierRuntimeConfig,
  type SupplierProductItem,
  ok,
  fail,
} from '@digital-mall/supplier-sdk';
import { parseCsvLine } from '@digital-mall/shared';

export class CsvSupplierAdapter implements SupplierAdapter {
  readonly adapterId = 'csv';
  readonly displayName = 'CSV 商品导入';

  capabilities: SupplierAdapter['capabilities'] = {
    productSync: 'csv',
    stockSync: 'csv',
    priceSync: 'csv',
    purchase: 'manual',
    payment: 'manual',
    orderQuery: 'manual',
    delivery: 'manual',
  };

  constructor(private config: SupplierRuntimeConfig) {}

  private async loadCsv(): Promise<SupplierResult<string>> {
    const creds = this.config.credentials as Record<string, unknown>;
    const content = creds.csvContent as string | undefined;
    if (content) return ok(content);
    const url = (creds.csvUrl as string) || (this.config.extra?.csvUrl as string | undefined);
    if (!url) return fail('CSV_SOURCE_MISSING', '未配置 CSV 来源（csvUrl 或 csvContent）');
    try {
      const resp = await fetch(url);
      if (!resp.ok) return fail('CSV_FETCH_FAILED', `CSV 下载失败 HTTP ${resp.status}`);
      return ok(await resp.text());
    } catch (err) {
      return fail('CSV_FETCH_FAILED', `CSV 下载失败: ${err instanceof Error ? err.message : err}`);
    }
  }

  private parse(csv: string): SupplierProductItem[] {
    const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) return [];
    const header = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const idx = (name: string, fallback: number) => {
      const i = header.indexOf(name);
      return i >= 0 ? i : fallback;
    };
    const items: SupplierProductItem[] = [];
    for (const line of lines.slice(1)) {
      const cols = parseCsvLine(line);
      const id = cols[idx('supplierproductid', 0)]?.trim();
      const title = cols[idx('title', 1)]?.trim();
      if (!id || !title) continue;
      items.push({
        supplierProductId: id,
        supplierSkuId: cols[idx('supplierskuid', 6)]?.trim() || null,
        title,
        category: cols[idx('category', 2)]?.trim() || null,
        price: cols[idx('price', 3)]?.trim() || '0',
        stock: Number(cols[idx('stock', 4)]?.trim() || 0) || 0,
        status: (cols[idx('status', 5)]?.trim() || 'active') === 'offline' ? 'offline' : 'active',
      });
    }
    return items;
  }

  async testConnection(): Promise<SupplierResult<{ latencyMs: number }>> {
    const r = await this.loadCsv();
    if (!r.ok) return r as SupplierResult<never>;
    return ok({ latencyMs: 0 });
  }

  async fetchProducts(): Promise<SupplierResult<SupplierProductItem[]>> {
    const r = await this.loadCsv();
    if (!r.ok) return r as SupplierResult<never>;
    return ok(this.parse(r.data!));
  }

  async fetchProduct(supplierProductId: string): Promise<SupplierResult<SupplierProductItem>> {
    const r = await this.fetchProducts();
    if (!r.ok) return r as SupplierResult<never>;
    const item = r.data!.find((i) => i.supplierProductId === supplierProductId);
    return item ? ok(item) : fail('PRODUCT_NOT_FOUND', `CSV 中未找到商品 ${supplierProductId}`);
  }

  async getPrice(supplierProductId: string): Promise<SupplierResult<{ price: string }>> {
    const r = await this.fetchProduct(supplierProductId);
    return r.ok ? ok({ price: r.data!.price }) : (r as SupplierResult<never>);
  }

  async getStock(supplierProductId: string): Promise<SupplierResult<{ stock: number }>> {
    const r = await this.fetchProduct(supplierProductId);
    return r.ok ? ok({ stock: r.data!.stock }) : (r as SupplierResult<never>);
  }

  async createPurchase(): Promise<SupplierResult<never>> {
    return fail('CAPABILITY_MANUAL', 'CSV 供应商不支持自动采购，请在后台人工完成采购');
  }

  async getPurchaseStatus(): Promise<SupplierResult<never>> {
    return fail('CAPABILITY_MANUAL', 'CSV 供应商不支持订单查询，请在后台人工确认采购结果');
  }

  async getDelivery(): Promise<SupplierResult<never>> {
    return fail('CAPABILITY_MANUAL', 'CSV 供应商不支持自动交付，请在交付管理中人工录入交付内容');
  }
}

export const CsvSupplierAdapterCtor: SupplierAdapterCtor = CsvSupplierAdapter;
