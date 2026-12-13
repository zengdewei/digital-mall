/**
 * 模拟供应商适配器（mock adapter）。
 *
 * 外部供应商尚未提供 API 文档/账号时，使用本适配器即可完整跑通：
 * 商品同步 -> 价格/库存 -> 自动采购 -> 供应商付款（余额自动 / 扫码人工）-> 交付。
 *
 * 行为模型：
 * - 采购单创建后，paymentMode=balance/api 时视为自动扣款直接进入 processing；
 *   paymentMode=qr_manual 时返回付款二维码，等待 simulatePaymentReceived() 后继续。
 * - 付款到账后约 2~5 秒模拟处理时间，getPurchaseStatus 由 processing 变为 delivered。
 * - 交付内容：卡密类商品返回 generated 卡密；其余返回账号文本。
 * - extra.failRate（0~1）可模拟采购失败，用于测试失败重试与供应商切换。
 */
import {
  type SupplierAdapter,
  type SupplierAdapterCtor,
  type SupplierResult,
  type SupplierRuntimeConfig,
  type SupplierProductItem,
  type CreatePurchaseParams,
  type SupplierPurchaseOrder,
  type SupplierPurchaseStatus,
  type SupplierDeliveryContent,
  ok,
  fail,
} from '@digital-mall/supplier-sdk';
import { genId, randomCode, sleep } from '@digital-mall/shared';
import { MOCK_CATALOG, mockCatalogItem } from './catalog';
import { generateQrSvg } from '../qr';

interface MockPurchaseOrder {
  supplierOrderNo: string;
  supplierProductId: string;
  quantity: number;
  amount: string;
  status: SupplierPurchaseStatus;
  createdAt: number;
  paidAt?: number;
  delivery?: SupplierDeliveryContent;
  failPlanned: boolean;
}

export class MockSupplierAdapter implements SupplierAdapter {
  readonly adapterId = 'mock';
  readonly displayName = '模拟供应商（内置完整业务模拟）';

  capabilities = {
    productSync: 'api',
    stockSync: 'api',
    priceSync: 'api',
    purchase: 'api',
    payment: 'api',
    orderQuery: 'api',
    delivery: 'api',
  } as const;

  private config: SupplierRuntimeConfig;
  /** 进程内采购单存储（模拟供应商侧订单系统） */
  private orders = new Map<string, MockPurchaseOrder>();
  private failRate: number;

  constructor(config: SupplierRuntimeConfig) {
    this.config = config;
    const extra = (config.extra ?? {}) as Record<string, unknown>;
    const rate = Number(extra.failRate ?? 0);
    this.failRate = Number.isFinite(rate) ? Math.min(1, Math.max(0, rate)) : 0;
    // 多实例共享：进程级缓存，避免 API 与 worker 各建实例导致状态割裂
    const g = globalThis as unknown as { __mockSupplierOrders?: Map<string, MockPurchaseOrder> };
    if (!g.__mockSupplierOrders) g.__mockSupplierOrders = new Map();
    this.orders = g.__mockSupplierOrders;
  }

  private delayBase(): number {
    const extra = (this.config.extra ?? {}) as Record<string, unknown>;
    return Number(extra.latencyMs ?? 150);
  }

  async testConnection(): Promise<SupplierResult<{ latencyMs: number }>> {
    const start = Date.now();
    await sleep(this.delayBase());
    return ok({ latencyMs: Date.now() - start });
  }

  async fetchProducts(): Promise<SupplierResult<SupplierProductItem[]>> {
    await sleep(this.delayBase());
    return ok(MOCK_CATALOG.map((i) => ({ ...i })));
  }

  async fetchProduct(supplierProductId: string): Promise<SupplierResult<SupplierProductItem>> {
    await sleep(this.delayBase());
    const item = mockCatalogItem(supplierProductId);
    if (!item) return fail('PRODUCT_NOT_FOUND', `商品 ${supplierProductId} 不存在`);
    return ok({ ...item });
  }

  async getPrice(supplierProductId: string): Promise<SupplierResult<{ price: string }>> {
    const item = mockCatalogItem(supplierProductId);
    if (!item) return fail('PRODUCT_NOT_FOUND', `商品 ${supplierProductId} 不存在`);
    return ok({ price: item.price });
  }

  async getStock(supplierProductId: string): Promise<SupplierResult<{ stock: number }>> {
    const item = mockCatalogItem(supplierProductId);
    if (!item) return fail('PRODUCT_NOT_FOUND', `商品 ${supplierProductId} 不存在`);
    return ok({ stock: item.stock });
  }

  async createPurchase(params: CreatePurchaseParams): Promise<SupplierResult<SupplierPurchaseOrder>> {
    await sleep(this.delayBase());
    const item = mockCatalogItem(params.supplierProductId);
    if (!item) return fail('PRODUCT_NOT_FOUND', `商品 ${params.supplierProductId} 不存在`);
    if (item.stock <= 0) return fail('OUT_OF_STOCK', `商品 ${params.supplierProductId} 库存不足`);

    const supplierOrderNo = `MS${Date.now()}${randomCode(4)}`;
    const failPlanned = Math.random() < this.failRate;
    const order: MockPurchaseOrder = {
      supplierOrderNo,
      supplierProductId: params.supplierProductId,
      quantity: params.quantity,
      amount: item.price,
      status: 'created',
      createdAt: Date.now(),
      failPlanned,
    };
    this.orders.set(supplierOrderNo, order);

    const paymentMode = this.config.paymentMode;
    if (paymentMode === 'balance' || paymentMode === 'api') {
      // 余额/接口付款：模拟自动扣款成功
      order.status = 'processing';
      order.paidAt = Date.now();
      return ok({
        supplierOrderNo,
        amount: order.amount,
        status: order.status,
        raw: { payType: paymentMode },
      });
    }

    // qr_manual / monthly：返回收款二维码，等待人工付款
    order.status = 'created';
    const qrContent = `mocksupplier://pay/${supplierOrderNo}/${order.amount}`;
    return ok({
      supplierOrderNo,
      amount: order.amount,
      status: order.status,
      payment: {
        qrContent,
        qrCodeUrl: `/api/assets/qr.svg?data=${encodeURIComponent(qrContent)}`,
        payPageUrl: `#/mock-supplier-pay/${supplierOrderNo}`,
        expireAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      },
    });
  }

  /** 人工扫码付款到账后由系统调用（真实供应商中对应“供应商已收款”状态） */
  async simulatePaymentReceived(supplierOrderNo: string): Promise<SupplierResult<{ status: SupplierPurchaseStatus }>> {
    const order = this.orders.get(supplierOrderNo);
    if (!order) return fail('ORDER_NOT_FOUND', `供应商订单 ${supplierOrderNo} 不存在`);
    if (order.failPlanned) {
      order.status = 'failed';
      return ok({ status: order.status });
    }
    order.status = 'processing';
    order.paidAt = Date.now();
    return ok({ status: order.status });
  }

  async getPurchaseStatus(supplierOrderNo: string): Promise<SupplierResult<{ status: SupplierPurchaseStatus; message?: string }>> {
    await sleep(Math.max(30, this.delayBase() / 2));
    const order = this.orders.get(supplierOrderNo);
    if (!order) return fail('ORDER_NOT_FOUND', `供应商订单 ${supplierOrderNo} 不存在`);
    if (order.status === 'processing' && order.paidAt && Date.now() - order.paidAt > 2500) {
      // 模拟处理时间约 2.5 秒后交付就绪
      if (order.failPlanned) {
        order.status = 'failed';
      } else {
        order.status = 'delivered';
        order.delivery = this.buildDelivery(order);
      }
    }
    return ok({ status: order.status, message: order.status });
  }

  async getDelivery(supplierOrderNo: string): Promise<SupplierResult<SupplierDeliveryContent>> {
    const order = this.orders.get(supplierOrderNo);
    if (!order) return fail('ORDER_NOT_FOUND', `供应商订单 ${supplierOrderNo} 不存在`);
    if (order.status !== 'delivered' || !order.delivery) {
      return fail('NOT_DELIVERED', '供应商尚未交付，请稍后再试');
    }
    return ok(order.delivery);
  }

  private buildDelivery(order: MockPurchaseOrder): SupplierDeliveryContent {
    const item = mockCatalogItem(order.supplierProductId);
    const isCardLike = ['game', 'video', 'music', 'software', 'ai'].includes(item?.category ?? '');
    if (isCardLike) {
      const lines: string[] = [];
      for (let i = 0; i < order.quantity; i++) {
        lines.push(`MOCK-${randomCode(4)}-${randomCode(4)}-${randomCode(6)}`);
      }
      return { type: 'card', content: lines.join('\n'), expireAt: new Date(Date.now() + 86400_000).toISOString() };
    }
    return {
      type: 'text',
      content: `充值订单 ${order.supplierOrderNo} 已完成，充值数量 ${order.quantity}，感谢使用模拟供应商供货。`,
    };
  }
}

export const MockSupplierAdapterCtor: SupplierAdapterCtor = MockSupplierAdapter;
