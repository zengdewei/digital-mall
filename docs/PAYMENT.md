# 支付体系与扫码付款工作台

本项目内置统一的 **PaymentProvider** 抽象与完整的模拟支付渠道，并重点实现了「供应商扫码付款工作台」。本文说明支付链路、模拟渠道边界、真实渠道接入步骤与工作台运作方式。

## 1. 架构总览

```
用户下单 ──► 支付单 payments（pending）
             │  PaymentProvider.createPayment()
             ▼
      用户付款（模拟/真实渠道）
             │  回调或轮询 confirm
             ▼
      markOrderPaid()（幂等）──► 采购流水线 onOrderPaid()
                                    ├── 供应商商品 → 自动采购（含供应商付款）
                                    └── 本地卡密   → 直接交付
```

- 支付单与订单 1:N（每次尝试生成一条支付记录），状态机见 `PAYMENT_TASK_STATUSES`（`pending → paid / failed / expired / refunded ...`）。
- 手续费按支付渠道 `feeBps`（万分比）计算，向上取整，写入 `payments.feeAmount`，利润 = 销售额 − 采购成本 − 手续费 − 退款（财务报表已体现）。
- 所有支付回调/确认入口均做**幂等保护**：订单已 `paid` 后重复回调不会重复触发采购。

## 2. 模拟支付渠道（当前内置，明确标注）

`packages/payment-sdk/src/mock.ts` 提供 `MockPaymentProvider`：

- 支付页/支付结果页均明确显示「**模拟支付成功（演示按钮）**」与提示条：“本站为演示环境，支付环节使用模拟渠道完成…生产接入微信/支付宝/Stripe 后，由支付渠道异步回调驱动同样的自动履约流程。”
- `PAYMENT_MOCK_ENABLED=true`（默认开启）时商城展示演示按钮；设为 `false` 即可在不删除代码的情况下隐藏演示入口，为真实渠道让路。
- **模拟渠道不会伪装成真实支付**：不产生任何真实资金操作，二维码为平台自绘 SVG（`/api/assets/qr.svg?data=`），仅用于链路演示。

## 3. 真实渠道接入步骤

实现 `PaymentProvider` 接口（`packages/payment-sdk`）：

```ts
interface PaymentProvider {
  readonly key: string;                    // 'wechat_native' / 'alipay_qr' / 'stripe' ...
  createPayment(order): Promise<{ payUrl?: string; qrCode?: string; providerPaymentId: string }>;
  queryPayment(providerPaymentId): Promise<{ status: 'pending' | 'paid' | 'failed' }>;
  verifyCallback(req): Promise<{ providerPaymentId: string; paidAmount: string }>;  // 验签
}
```

在 `packages/payment-sdk/src/register.ts` 注册后，管理后台 → 支付渠道中启用。接入清单：

| 渠道 | 建议方式 | 回调要点 |
| --- | --- | --- |
| 微信支付 | Native（扫码）/ JSAPI | 回调验签 → `markOrderPaid` 幂等；金额单位分 |
| 支付宝 | 当面付 qrCode（预授权下单生成 qrcode） | 异步通知 RSA2 验签 |
| USDT/虚拟币 | 三方聚合（如 epay 类） | 严格校验回调金额 ≥ 应付金额 |
| Stripe | PaymentIntent + webhook | `payment_intent.succeeded` 事件验签 |

通用要求（代码已预留）：

1. 回调处理必须幂等（`markOrderPaid` 以订单状态守卫，可放心重试投递）。
2. 金额校验：回调金额与 `payments.amount` 不符时拒绝并入账失败告警。
3. 退款：调用渠道退款接口成功后走平台 `refund.service` 统一记账（自动扣回供应商成本分账逻辑在 `finance.service`）。

## 4. 供应商扫码付款工作台（qr_manual 链路重点）

当路由选中的供应商付款方式为 `qr_manual`（例如供应商只支持个人收款码转账）时，采购任务进入 `waiting_payment`，并生成 **采购付款任务**（`procurement_payments`）：

```
executeProcurementTask
  └─ 供应商 createPurchase 成功（status=pending）
      └─ 生成付款任务：金额=实时采购价、供应商收款码、二维码 URL、10 分钟倒计时
          ▼
   管理后台「付款工作台」卡片队列（状态筛选 8 种）
      ├── 刷新二维码（重新生成/放大）
      ├── 确认付款（人工核对转账后点击）
      │     └─ adapter.simulatePaymentReceived() → 供应商侧订单置 paid
      │        → 任务转 polling → 轮询 getPurchase 直至 delivered
      │        → 自动交付卡密 → 订单完成
      └── 上传付款凭证（截图存对象存储，写 task 凭证字段，可追溯）
```

- 倒计时到期未确认的任务标记过期，可在工作台重新发起；采购任务级联失败并按路由重试下一供应商。
- 「确认付款」动作要求 `finance.payment.confirm` 权限（RBAC），操作人与时间全部落库（审计）。
- E2E 已验证完整链路：下单 → 工作台出现含二维码任务卡 → 确认付款 → 订单完成（见 `docs/TEST_REPORT.md` 第 5 节）。

> 接入供应商开放的付款 API（如余额代扣）后，同一工作台只需处理真正需要人工的 `qr_manual/offline` 任务；`balance` 付款方式则在采购时直接从供应商余额扣款并自动记录流水。

## 5. 用户端支付页面

- `/pay/:orderNo`：收银台。模拟渠道显示演示按钮；真实渠道显示二维码或跳转链接。订单 30 分钟未支付自动取消（`AUTO_CANCEL_MINUTES`，cron 扫描）。
- `/pay/result?orderNo=`：支付结果页，展示五步履约进度（支付成功 → 自动采购 → 待交付 → 已交付 → 完成）与当前状态徽章，支持按订单号或订单 ID 查询。
- 订单详情页展示「交付内容」卡片：卡密全文、复制全部按钮、交付时间与保密提示。
