# 供应商接入指南

平台与供应商之间通过统一的 **SupplierAdapter** 接口交互。任何供应商——无论是提供 API、提供 CSV 报价表、还是只能人工网页采购——都能以四种方式之一接入，且不影响上层采购流水线。

## 1. 接入方式总览

| 方式 | 适用场景 | 实现位置 |
| --- | --- | --- |
| `mock` | 演示/开发/压测 | `packages/providers/src/mock/adapter.ts` |
| `http` | 供应商提供 REST API | `packages/providers/src/http/adapter.ts` |
| `csv` | 供应商只提供商品/库存 CSV | `packages/providers/src/csv/adapter.ts` |
| `automation` | 无 API、需浏览器自动化（网页代采购） | `apps/automation`（Playwright 独立服务） |

对应枚举 `SupplierConnectorType`（`packages/shared/src/enums.ts`）。供应商的七项能力以 `CapabilityMode`（`api` / `automation` / `csv` / `none`）声明：

```
productSync 商品同步 | stockSync 库存同步 | priceSync 价格同步
purchase 商品采购   | payment 供应商付款 | orderQuery 订单查询 | delivery 商品交付
```

付款方式 `SupplierPaymentMode`：`balance`（供应商余额预存，扣款自动付款）、`api`（接口代付）、`qr_manual`（扫码付款，人工确认）、`offline`（线下转账）。

## 2. 后台添加一家供应商（管理员操作）

管理后台 → 供应商管理 → 新建供应商，填写：

- **基础信息**：名称、编码、联系方式、状态、优先级（路由权重之一）。
- **连接方式**：`http` / `csv` / `automation` / `mock` + 连接参数（base URL、鉴权方式）。
- **凭据**：API Key/Secret 等，保存时使用 AES-256-GCM 加密落库（`ENCRYPTION_KEY`），运行时解密注入 Adapter。
- **能力矩阵**：按供应商实际情况勾选七项能力的接入方式。
- **付款方式**：`balance` 需要在供应商余额中充值（财务模块记录流水）；`qr_manual` 则采购后进入「扫码付款工作台」。

保存后点击「测试连通」（调用 Adapter 的 `ping()`），再执行一次「商品同步」验证取货。

## 3. HTTP 供应商协议（推荐真实供应商使用）

`HttpSupplierAdapter` 约定供应商实现以下 REST 端点（JSON，UTF-8）：

```
GET  {base}/products                     -> 商品列表 SupplierProductItem[]
GET  {base}/products/{supplierProductId} -> 单个商品
POST {base}/purchases                    -> 创建采购单
GET  {base}/purchases/{supplierOrderNo}  -> 查询采购状态
GET  {base}/purchases/{supplierOrderNo}/delivery -> 获取交付内容
```

统一响应包络与平台一致：`{"code": 0, "message": "ok", "data": ...}`，非 0 视为业务失败。Adapter 内置 15 秒超时与错误包装（`SupplierAdapterError`）。

关键数据结构（`packages/supplier-sdk`）：

```ts
interface SupplierProductItem {
  supplierProductId: string;   // 供应商商品唯一号
  name: string;
  shortDesc?: string;
  price: string;               // 采购价（字符串金额，两位小数）
  stock: number;
  status: 'active' | 'inactive';
  deliveryType?: 'card' | 'text' | 'file' | 'none';
}

interface CreatePurchaseParams {
  supplierProductId: string;
  quantity: number;
  customerOrderNo: string;     // 平台订单号（幂等键，供应商需按此去重）
  contact?: { email?: string };
  notifyUrl?: string;          // 可选回调
}

interface SupplierPurchaseOrder {
  supplierOrderNo: string;
  status: SupplierPurchaseStatus; // pending | paid | processing | delivered | failed | closed | cancelled | refunded
  payAmount?: string;
  message?: string;
}

interface SupplierDeliveryContent {
  type: 'card' | 'text' | 'file';
  content: string;             // 卡密文本 / 自定义文本模板
  fileUrl?: string;
  remark?: string;
}
```

> 若供应商的接口风格不同（路径、包络、签名不一致），不必改造供应商——写一个薄 Adapter 做字段映射即可，见第 5 节。

## 4. CSV 供应商协议

适合只提供表格的供货商。连接参数里配置 CSV URL（或直接粘贴内容），列约定：

```csv
supplierProductId,name,shortDesc,price,stock,status
NP-001,爱奇艺月卡,黄金会员月卡,18.50,120,active
NP-002,腾讯视频月卡,VIP月卡,19.00,80,active
```

`productSync/stockSync/priceSync` 能力标记为 `csv`，采购能力若供应商无 API，可配合 `automation`（浏览器代下单）或人工线下处理。

## 5. 编写自定义 Adapter（代码级接入）

1. 在 `packages/providers/src/<your>/adapter.ts` 实现 `SupplierAdapter` 接口：

```ts
import { ok, fail, unwrap, SupplierAdapterError, type SupplierAdapter, ... } from '@digital-mall/supplier-sdk';

export class YourSupplierAdapter implements SupplierAdapter {
  readonly connectorType = 'http' as const;
  constructor(readonly config: SupplierRuntimeConfig) {}   // 含解密后的凭据
  async ping(): Promise<SupplierResult<true>> { ... }
  async fetchProducts(): Promise<SupplierResult<SupplierProductItem[]>> { ... }
  async createPurchase(params: CreatePurchaseParams): Promise<SupplierResult<SupplierPurchaseOrder>> { ... }
  async getPurchase(supplierOrderNo: string): Promise<SupplierResult<SupplierPurchaseOrder>> { ... }
  async getDelivery(supplierOrderNo: string): Promise<SupplierResult<SupplierDeliveryContent>> { ... }
  async cancelPurchase?(supplierOrderNo: string) { ... }
}
```

2. 在 `packages/providers/src/registry.ts` 注册：`registry.register('your', YourSupplierAdapter)`。
3. 后台把供应商连接方式设为 `your` 并配置凭据。采购流水线无需任何改动。

接口契约要点：

- **幂等**：`createPurchase` 以 `customerOrderNo` 为幂等键，重复调用必须返回同一采购单。
- **金额**：一律字符串两位小数（`'18.50'`），平台侧统一按分运算（`packages/shared/src/money.ts`）。
- **超时**：外部调用务必设置超时并包装为 `fail()`，禁止抛裸异常。
- **凭据安全**：凭据只经 `SupplierRuntimeConfig` 拿到解密值，禁止写日志。

## 6. 浏览器自动化接入（无 API 的供应商）

连接方式为 `automation` 的供应商，采购动作由 Playwright 独立服务执行。平台内置通用脚本 `generic`（7 个动作：login / search / addToCart / checkout / pay / fetchResult / pollStatus，可用 JSON 配置选择器）与脚本注册接口（详见 `docs/AUTOMATION.md`）。能力矩阵中把 `purchase/payment/orderQuery/delivery` 标记为 `automation`，付款方式选 `qr_manual` 即可完整走通「自动下单 → 生成收款二维码 → 人工扫码付款 → 工作台确认 → 自动收货交付」链路。

## 7. 商品映射与定价

同步回来的供应商商品不会直接上架，而是进入映射表 `supplier_product_mappings`：

```
supplier_id + supplier_product_id  <->  product_id + sku_id
enabled / supplierStatus / supplierPrice(costPrice) / supplierStock / lastSyncAt
```

- 管理后台 → 商品映射：把供应商商品绑定到商城商品/SKU，`costPrice` 即采购成本快照来源。
- 定价策略：商城售价 = 供应商成本 × 加价率（种子数据为 ×1.05），可按商品调整。
- 智能选供应商（`packages/api route.service`）按权重评分，默认：价格 45%、成功率 25%、交付速度 15%、优先级 10%、稳定性 5%（`DEFAULT_ROUTE_WEIGHTS` 可在系统设置中调整）。评分并列时优先级高者胜出；采购失败自动换下一候选重试。

## 8. 同步与监控

- 手动同步：管理后台 → 供应商 → 同步商品（全量比对：新增映射、价格/库存更新、供应商下架则平台自动下架）。
- 定时同步：`*/30 * * * *` cron（`apps/api/src/jobs`），可在系统设置调整频率。
- 每次同步生成 `sync_tasks` 记录（类型/状态/数量/耗时），异常会出现在管理后台任务列表。
- 真实供应商接入前后都用「测试连通 + 单品试采购」验证，采购日志（`procurement_logs`）会记录每一步的实时价格与供应商决策依据。
