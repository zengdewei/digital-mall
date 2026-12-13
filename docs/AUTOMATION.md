# Playwright 自动化服务（apps/automation）

面向「没有 API、只有网页后台」的供应商，平台提供独立的浏览器自动化服务：接收 API 的指令，用 Playwright（Chromium）模拟人工在供应商网页上完成登录、搜索、下单、付款、取货。服务与 API 同构 TypeScript，但独立进程部署（Workers 环境无法运行浏览器）。

## 1. 服务概览

| 项 | 值 |
| --- | --- |
| 端口 | `3010`（`AUTOMATION_PORT` 可改） |
| 健康检查 | `GET /health` |
| 鉴权 | 内部令牌头 `x-automation-token`，须与 API 侧 `AUTOMATION_INTERNAL_TOKEN` 一致 |
| 驱动 | `PlaywrightDriver`（真实 Chromium）；`AUTOMATION_MOCK_BROWSER=true` 时用 `MockDriver`（无浏览器环境开发/CI 用） |
| 凭据 | 从数据库读取供应商加密凭据（AES-256-GCM），仅在服务内存中解密，`crypto.ts` 与 API 共用同一套加解密 |

## 2. HTTP 接口

```
POST /jobs        创建自动化任务 { supplierId, script, params } → { jobId }
GET  /jobs/:id    查询任务状态 { status, steps, screenshotUrls, result }
GET  /health      存活检查
```

任务生命周期由 `TaskManager`（`runner.ts`）管理，每个任务落库 `automation_jobs`：

- `status`：queued → running → succeeded / failed
- 每一步动作记录耗时与结果；关键节点截图并上传对象存储（`screenshotUrls`），管理后台 → 自动化任务 可回放查看。
- 失败任务保留完整步骤日志，便于排查选择器变更。

## 3. 脚本体系

### 3.1 generic 通用脚本（内置）

七个标准动作，用 JSON 配置选择器即可适配大多数供应商站点，无需写代码：

| 动作 | 说明 | 关键配置 |
| --- | --- | --- |
| `login` | 打开登录页填账号密码提交 | 用户名/密码选择器、提交按钮 |
| `search` | 搜索商品 | 搜索框/提交选择器、关键词来源 |
| `addToCart` | 加入购物车 | 按钮/数量选择器 |
| `checkout` | 结算 | 提交订单选择器 |
| `pay` | 打开付款（生成收款码/跳转支付） | 支付方式选择器 |
| `fetchResult` | 抓取采购结果（订单号/状态/收款码图片） | 结果提取选择器 |
| `pollStatus` | 轮询状态直至完成或超时 | 轮询间隔/超时/完成态匹配 |

选择器配置存放在供应商记录的 `automationConfig`（JSON），后台可改，无需重新部署。

### 3.2 自定义脚本注册

复杂供应商可通过 `registerSupplierScript` 注册专用脚本（Node 函数式，拿到 `driver` 与 `ctx`）：

```ts
import { registerSupplierScript } from './scripts';

registerSupplierScript('mySupplier', async (driver, ctx) => {
  await driver.goto('https://supplier.example.com/login');
  await driver.fill('#username', ctx.credentials.username);
  await driver.fill('#password', ctx.credentials.password);
  await driver.click('button[type=submit]');
  // ... 下单/支付/取货，返回 SupplierDeliveryContent 结构
});
```

脚本里**只能**通过 `ctx.credentials` 拿到本次解密凭据；截图、日志由 TaskManager 统一收集。

## 4. 与采购流水线的协作

```
API 采购任务（能力=automation）
  └─ POST automation:/jobs  （带 x-automation-token）
      └─ 服务执行脚本 → 供应商网页下单成功（pending）
          ├─ 付款方式 qr_manual：返回收款码 → API 生成付款任务 → 扫码付款工作台
          └─ 付款方式 balance：脚本内完成站内余额支付
      └─ API 轮询 /jobs/:id + getPurchase → delivered → 自动交付
```

API 侧 `automation.service.ts` 封装了调用细节（令牌、超时、降级：自动化服务不可达时任务转入失败并按路由重试其他供应商）。

## 5. 部署与运维

```bash
# Docker（推荐，镜像含 Chromium 依赖）
docker build -f deploy/self-hosted/Dockerfile.automation -t dm-automation .
docker run -d -p 3010:3010 \
  -e DATABASE_URL="postgres://..." \
  -e AUTOMATION_INTERNAL_TOKEN="..." \
  -e ENCRYPTION_KEY="..." \
  -e AUTOMATION_MOCK_BROWSER=false \
  dm-automation
```

- 开发调试：`pnpm --filter @digital-mall/automation dev`（默认 `AUTOMATION_MOCK_BROWSER=true`，无需浏览器）。
- 真实浏览器：宿主机需安装 Chromium 依赖（镜像内已含）；无头模式默认开启。
- 并发控制：TaskManager 默认串行队列，可通过 `AUTOMATION_CONCURRENCY` 提升并发；建议一台服务器 ≤ 5 并发以防网页风控。
- 反爬建议：为供应商配置独立出口 IP（容器代理）、控制操作节奏（脚本内置随机延迟），遵守供应商服务条款。
