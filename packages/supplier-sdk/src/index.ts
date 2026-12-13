/**
 * 统一供应商接入接口（Supplier Adapter 架构核心）。
 * 所有供应商（官方 API / 网页自动化 / CSV / 手工）都通过本接口接入，
 * 业务代码只依赖此抽象，不依赖任何具体供应商。
 */
import type {
  CapabilityMode,
  SupplierCapabilityKey,
  SupplierPaymentMode,
} from '@digital-mall/shared';

export type { CapabilityMode, SupplierCapabilityKey, SupplierPaymentMode };

// ---------------- 统一返回格式 ----------------
export interface SupplierResult<T> {
  ok: boolean;
  code: string;
  message: string;
  data?: T;
  /** 适配器原始返回，便于排查 */
  raw?: unknown;
}

export function ok<T>(data: T, raw?: unknown): SupplierResult<T> {
  return { ok: true, code: 'OK', message: 'success', data, raw };
}

export function fail<T = never>(code: string, message: string, raw?: unknown): SupplierResult<T> {
  return { ok: false, code, message, raw };
}

// ---------------- 能力声明 ----------------
/** 适配器声明自身支持的能力与实现方式（api/web/csv/manual） */
export type AdapterCapabilities = Partial<Record<SupplierCapabilityKey, CapabilityMode>>;

export interface SupplierCredentials {
  apiKey?: string;
  apiSecret?: string;
  token?: string;
  username?: string;
  password?: string;
  [key: string]: unknown;
}

export interface SupplierRuntimeConfig {
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  baseUrl?: string;
  credentials: SupplierCredentials;
  headers?: Record<string, string>;
  params?: Record<string, unknown>;
  extra?: Record<string, unknown>;
  paymentMode: SupplierPaymentMode;
  capabilities: Partial<Record<SupplierCapabilityKey, CapabilityMode>>;
}

// ---------------- 领域模型 ----------------
export interface SupplierProductItem {
  supplierProductId: string;
  supplierSkuId?: string | null;
  title: string;
  category?: string | null;
  price: string; // 元，字符串两位小数
  stock: number;
  status: 'active' | 'offline';
  raw?: Record<string, unknown>;
}

export interface CreatePurchaseParams {
  /** 商城采购单号（透传给供应商便于对账） */
  procurementNo: string;
  supplierProductId: string;
  supplierSkuId?: string | null;
  quantity: number;
  /** 单价（用于核对） */
  unitPrice: string;
  /** 交付收件信息（邮箱等） */
  notifyEmail?: string;
  remark?: string;
}

export interface SupplierPurchaseOrder {
  supplierOrderNo: string;
  /** 供应商扣款金额 */
  amount: string;
  status: SupplierPurchaseStatus;
  /** 需要人工付款时返回二维码/收银台 */
  payment?: {
    qrCodeUrl?: string;
    qrContent?: string;
    payPageUrl?: string;
    expireAt?: string;
  };
  raw?: Record<string, unknown>;
}

export type SupplierPurchaseStatus =
  | 'created' // 已创建待付款
  | 'paid' // 已付款处理中
  | 'processing' // 采购处理中
  | 'delivered' // 已交付
  | 'failed' // 失败
  | 'refunded' // 已退款
  | 'unknown';

export interface SupplierDeliveryContent {
  type: 'card' | 'text' | 'file';
  /** 卡密：多条以换行分隔；文本：交付内容 */
  content?: string;
  fileUrl?: string;
  fileName?: string;
  expireAt?: string;
  raw?: Record<string, unknown>;
}

// ---------------- 统一适配器接口 ----------------
export interface SupplierAdapter {
  readonly adapterId: string;
  readonly displayName: string;
  capabilities: AdapterCapabilities;

  testConnection(): Promise<SupplierResult<{ latencyMs: number }>>;

  /** 商品目录同步 */
  fetchProducts(): Promise<SupplierResult<SupplierProductItem[]>>;
  fetchProduct(supplierProductId: string): Promise<SupplierResult<SupplierProductItem>>;

  /** 实时价格（元字符串） */
  getPrice(supplierProductId: string): Promise<SupplierResult<{ price: string }>>;
  /** 实时库存 */
  getStock(supplierProductId: string): Promise<SupplierResult<{ stock: number }>>;

  /** 创建采购订单（可能返回需人工付款的二维码） */
  createPurchase(params: CreatePurchaseParams): Promise<SupplierResult<SupplierPurchaseOrder>>;

  /** 查询采购单状态 */
  getPurchaseStatus(supplierOrderNo: string): Promise<SupplierResult<{ status: SupplierPurchaseStatus; message?: string }>>;

  /** 获取交付内容（采购完成后调用） */
  getDelivery(supplierOrderNo: string): Promise<SupplierResult<SupplierDeliveryContent>>;
}

export interface SupplierAdapterCtor {
  new (config: SupplierRuntimeConfig): SupplierAdapter;
}

export class SupplierAdapterError extends Error {
  constructor(
    public code: string,
    message: string,
    public raw?: unknown,
  ) {
    super(message);
    this.name = 'SupplierAdapterError';
  }
}

/** 将 SupplierResult 解包，失败时抛出 SupplierAdapterError */
export function unwrap<T>(result: SupplierResult<T>): T {
  if (!result.ok) throw new SupplierAdapterError(result.code, result.message, result.raw);
  return result.data as T;
}
