# API 接口文档

统一约定：

- Base URL：`http://127.0.0.1:3001/api`
- 认证：`Authorization: Bearer <token>`；用户与管理员使用不同密钥签发的 JWT
- 统一响应：`{ "code": number, "message": string, "data": T }`；`code=0` 成功，HTTP 状态码语义（400/401/403/404/409/422/429/500），10xx 为业务错误码
- 分页参数：`?page=1&pageSize=20`（最大 100），返回 `{ items, total, page, pageSize }`
- 参数校验：Zod，失败返回 422/400 与字段级错误

## 用户端

### 认证 `/api/auth`
| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/register` | 注册 `{username, password, email?, nickname?}` → `{token, user}` |
| POST | `/login` | 登录 `{account, password}`（用户名/邮箱/手机号）→ `{token, user}` |
| POST | `/logout` | 登出（吊销会话） |
| GET | `/me` | 当前用户 |
| PUT | `/profile` | 修改昵称/邮箱/手机号 |
| PUT | `/password` | 修改密码 `{oldPassword, newPassword}` |

### 用户中心 `/api/users`（需登录）
| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/transactions` | 账户流水（分页） |
| GET | `/notifications` | 消息通知（返回 unread 数） |
| POST | `/notifications/read` | 标记已读 `{ids?[], all?}` |
| GET | `/coupons` | 我的优惠券 |
| POST | `/coupons/claim` | 领券 `{couponId}` |

### 目录 `/api/home` `/api/categories` `/api/products`（公开）
| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/home` | 首页聚合（banners/categories/hot/recommended/latest/announcements） |
| GET | `/categories` | 分类树（含商品数） |
| GET | `/products` | 商品列表 `?categorySlug&q&tag&sort=newest|sales|price_asc|price_desc&hot&recommended&page&pageSize` |
| GET | `/products/:idOrSlug` | 商品详情（含 SKU 列表、库存聚合） |

### 购物车 `/api/cart`（需登录）
| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/` | 购物车列表 |
| POST | `/` | 加入 `{productId, skuId?, quantity}` |
| PUT | `/:id` | 修改数量 `{quantity}`（0 删除） |
| DELETE | `/:id` | 删除单项 |
| DELETE | `/` | 清空 |

### 订单 `/api/orders` `/api/refunds`（需登录）
| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/orders` | 创建订单 `{items:[{productId,skuId?,quantity}], couponId?, contactEmail?, remark?}` → 返回订单+支付单 |
| GET | `/orders` | 我的订单 `?status&page` |
| GET | `/orders/:id` | 订单详情（含支付/采购/退款记录） |
| GET | `/orders/:id/deliveries` | 交付记录（含解密内容） |
| POST | `/orders/:id/cancel` | 取消待付款订单（释放库存与优惠券） |
| POST | `/orders/:id/refund` | 申请退款 `{reason, amount?}` |
| POST | `/orders/:id/ticket` | 提交关联订单工单 |
| GET | `/refunds` | 我的退款列表 |

### 支付 `/api/payments`（需登录，首期为 mock 模拟渠道）
| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/create` | 创建/复用支付单 `{orderId(orderNo 或 id)}` → 支付单（二维码） |
| GET | `/:paymentNo` | 查询支付状态 |
| POST | `/mock-pay` | **模拟支付成功** `{paymentNo}`（开发/演示用，生产由渠道回调替代） |

### 其他 `/api/coupons` `/api/tickets` `/api/assets`
| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/coupons` | 可领优惠券列表 |
| GET/POST | `/tickets` `/tickets/:id` `/tickets/:id/reply` `/tickets/:id/close` | 工单 |
| GET | `/assets/qr.svg?data=` | 二维码 SVG |
| GET | `/assets/placeholder.svg?icon=&title=` | 占位图 |
| GET | `/assets/files/*` | 文件下载 |
| POST | `/assets/upload` | 文件上传（multipart，≤10MB） |

## 管理端 `/api/admin/*`（JWT + RBAC 权限点）

### 认证与权限
`POST /login` · `GET /me` · `GET /roles` · `GET /permissions`

### 仪表盘 / 财务
`GET /dashboard/stats`（今日订单/销售/采购/利润、总量、待办计数、14 天趋势、热销、供应商表现）
`GET /finance/report?from&to`（每日明细+累计）· `GET /finance/product-profit`

### 商品/分类
`GET/POST/PUT/DELETE /products` · `POST /products/:id/status` · `GET /products/:id`
`GET/POST/PUT/DELETE /categories`

### 用户
`GET /users` · `GET /users/:id`（含订单/流水/券）· `PUT /users/:id`（状态/备注/标签/余额调整）

### 订单
`GET /orders`（筛选：status/q/userId/from/to）· `GET /orders/:id`（含采购与付款任务）
`POST /orders/:id/status`（人工流转，状态机校验）
`GET /refunds` · `POST /refunds/:id/review`（approve/reject）

### 供应商
`GET/POST/PUT/DELETE /suppliers` · `GET /suppliers/:id`（详情+能力+连接器+统计）
`POST /suppliers/:id/test`（连通性/商品/价格/库存测试）· `POST /suppliers/:id/sync`（手动同步）

### 供应商商品 / 映射 / 同步
`GET /supplier-products` · `GET/POST/PUT/DELETE /mappings`
`GET /sync/tasks` · `GET /sync/tasks/:id/logs`

### 采购 / 付款任务（工作台）/ 交付
`GET /procurements` · `GET /procurements/:id/logs` · `POST /procurements/:id/retry` · `POST /procurements/:id/mark-delivered`
`GET /payment-tasks`（工作台队列）· `POST /payment-tasks/:id/confirm`（**确认已付款**）· `POST /payment-tasks/:id/refresh-qr` · `POST /payment-tasks/:id/evidence`
`GET /deliveries` · `GET /deliveries/:id` · `POST /deliveries/:id/redeliver` · `POST /deliveries/manual`

### 优惠券 / 工单
`GET/POST/PUT /coupons` · `GET /tickets` · `GET /tickets/:id` · `POST /tickets/:id/reply` · `POST /tickets/:id/close`

### 系统 / 自动化
`GET /system/settings` · `PUT /system/settings/:key`（site/payment/procurement/sync/automation）
`GET/POST/PUT/DELETE /system/admins` · `POST /system/roles` · `PUT /system/roles/:id/permissions`
`GET /system/logs`（审计）
`GET /automation/jobs` · `GET /automation/health` · `POST /automation/jobs`

## 定时任务端点 `/api/cron/*`（需 `x-cron-token`）

`POST /orders-timeout`（超时取消）· `POST /payments-expire` · `POST /orders-complete`（自动完成）
`POST /sync`（定时同步）· `POST /procurements-rescan`（任务兜底）· `POST /suppliers-reset`（日限额重置）

自托管由内置调度器自动执行；Cloudflare 部署时由 Cron Triggers 调用这些端点。

## 错误码（`@digital-mall/shared/api.ts`）

`0` 成功；`1001-1004` 用户；`2001-2004` 商品/库存；`3001-3005` 订单/优惠券；`4001-4003` 支付/退款；`5001-5006` 供应商/路由；`6001-6002` 采购/付款任务；`7001-7003` 交付/卡密；`8001` 工单；`9001-9002` 自动化。
