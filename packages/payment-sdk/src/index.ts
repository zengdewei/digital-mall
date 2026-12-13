/**
 * 统一支付渠道接口（PaymentProvider Adapter 架构）。
 *
 * 首期内置 mock（模拟支付）渠道用于完整闭环联调；
 * 微信支付 / 支付宝 / Stripe 等真实渠道实现本接口后即可接入，
 * 绝不将模拟支付伪装为真实支付（mock 渠道在 UI 与文档中均明确标注“模拟”）。
 */

export interface CreatePaymentParams {
  paymentNo: string;
  amount: string; // 元字符串
  currency: string;
  subject: string;
  /** 支付二维码有效期（毫秒） */
  ttlMs: number;
  /** 支付完成后回跳地址 */
  returnUrl?: string;
  /** 异步通知地址（真实渠道用） */
  notifyUrl?: string;
  attach?: Record<string, unknown>;
}

export interface CreatedPayment {
  qrCodeUrl?: string; // 二维码图片地址
  qrContent?: string; // 二维码内容
  payUrl?: string; // 收银台跳转地址
  channelPaymentNo?: string;
  expireAt: string;
  raw?: Record<string, unknown>;
}

export interface ChannelPaymentStatus {
  status: 'created' | 'paid' | 'failed' | 'expired';
  channelPaymentNo?: string;
  paidAt?: string;
  raw?: Record<string, unknown>;
}

export interface RefundParams {
  paymentNo: string;
  channelPaymentNo?: string;
  refundNo: string;
  amount: string;
  reason?: string;
}

export interface PaymentProvider {
  readonly methodId: string;
  readonly displayName: string;
  /** 是否为模拟渠道（UI 明确提示用） */
  readonly isMock: boolean;

  createPayment(params: CreatePaymentParams): Promise<CreatedPayment>;
  queryStatus(paymentNo: string): Promise<ChannelPaymentStatus>;
  /** 模拟渠道：直接将支付单置为已支付（测试/演示用） */
  simulatePaid?(paymentNo: string): Promise<ChannelPaymentStatus>;
  refund?(params: RefundParams): Promise<{ ok: boolean; message?: string }>;
}

export interface PaymentProviderConfig {
  /** 渠道配置（后台系统设置中维护，如 appid/密钥/网关地址） */
  config: Record<string, unknown>;
  /** API 对外基地址（用于构造回调/跳转） */
  apiBaseUrl: string;
}

export interface PaymentProviderCtor {
  new (providerConfig: PaymentProviderConfig): PaymentProvider;
}

const registry = new Map<string, PaymentProviderCtor>();

export function registerPaymentProvider(id: string, ctor: PaymentProviderCtor): void {
  registry.set(id, ctor);
}

export function getPaymentProviderCtor(id: string): PaymentProviderCtor | undefined {
  return registry.get(id);
}

export function listPaymentProviders(): string[] {
  return [...registry.keys()];
}
