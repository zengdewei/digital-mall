/** 内置支付渠道注册 */
import { registerPaymentProvider } from './index';
import { MockPaymentProviderCtor } from './mock';

registerPaymentProvider('mock', MockPaymentProviderCtor);
// 真实渠道接入示例（实现 PaymentProvider 后取消注释）：
// registerPaymentProvider('wechat', WechatPayProviderCtor);
// registerPaymentProvider('alipay', AlipayProviderCtor);
// registerPaymentProvider('stripe', StripeProviderCtor);
