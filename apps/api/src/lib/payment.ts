/** 支付渠道工厂 */
import { getPaymentProviderCtor, registerPaymentProvider, type PaymentProvider } from '@digital-mall/payment-sdk';
import '../payments/register';
import { env } from '@digital-mall/config';
import { ApiError } from './http';
import { ERROR_CODES } from '@digital-mall/shared';

let providerInstance: PaymentProvider | null = null;

export function getPaymentProvider(): PaymentProvider {
  if (providerInstance) return providerInstance;
  // 首期默认 mock 渠道；真实渠道按系统设置中的 payment.method 选择
  const ctor = getPaymentProviderCtor('mock');
  if (!ctor) throw new ApiError(ERROR_CODES.INTERNAL, '支付渠道未注册');
  providerInstance = new ctor({
    config: { mockEnabled: env.paymentMockEnabled },
    apiBaseUrl: `http://127.0.0.1:${env.API_PORT}`,
  });
  return providerInstance;
}

export function resetPaymentProvider(): void {
  providerInstance = null;
}
