/**
 * 模拟支付渠道（MockPaymentProvider）。
 * 通过 API 暴露的 /api/assets/qr.svg 生成真实样式的支付二维码，
 * 用户端支付页提供“模拟支付成功”按钮调用 simulatePaid，
 * 完整模拟：下单 -> 出二维码 -> 支付 -> 回调 -> 状态查询。
 * 该渠道仅用于开发/演示/测试，页面与接口都会明确标注“模拟支付”。
 */
import {
  type PaymentProvider,
  type PaymentProviderCtor,
  type PaymentProviderConfig,
  type CreatePaymentParams,
  type CreatedPayment,
  type ChannelPaymentStatus,
  type RefundParams,
} from './index';

export class MockPaymentProvider implements PaymentProvider {
  readonly methodId = 'mock';
  readonly displayName = '模拟支付';
  readonly isMock = true;

  private config: PaymentProviderConfig;
  private paid = new Set<string>();

  constructor(providerConfig: PaymentProviderConfig) {
    this.config = providerConfig;
    const g = globalThis as unknown as { __mockPaidSet?: Set<string> };
    if (!g.__mockPaidSet) g.__mockPaidSet = new Set();
    this.paid = g.__mockPaidSet;
  }

  async createPayment(params: CreatePaymentParams): Promise<CreatedPayment> {
    const qrContent = `digitalmall://mockpay/${params.paymentNo}?amount=${params.amount}`;
    const base = this.config.apiBaseUrl.replace(/\/$/, '');
    return {
      qrContent,
      qrCodeUrl: `${base}/api/assets/qr.svg?data=${encodeURIComponent(qrContent)}`,
      payUrl: params.returnUrl,
      channelPaymentNo: `MOCKCH${Date.now()}`,
      expireAt: new Date(Date.now() + params.ttlMs).toISOString(),
      raw: { mock: true },
    };
  }

  async queryStatus(paymentNo: string): Promise<ChannelPaymentStatus> {
    if (this.paid.has(paymentNo)) {
      return { status: 'paid', channelPaymentNo: `MOCKCH-${paymentNo}`, paidAt: new Date().toISOString() };
    }
    return { status: 'created' };
  }

  async simulatePaid(paymentNo: string): Promise<ChannelPaymentStatus> {
    this.paid.add(paymentNo);
    return { status: 'paid', channelPaymentNo: `MOCKCH-${paymentNo}`, paidAt: new Date().toISOString() };
  }

  async refund(params: RefundParams): Promise<{ ok: boolean; message?: string }> {
    return { ok: true, message: `模拟退款 ${params.refundNo} 成功` };
  }
}

export const MockPaymentProviderCtor: PaymentProviderCtor = MockPaymentProvider;
