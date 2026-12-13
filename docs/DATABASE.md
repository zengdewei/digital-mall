# 数据库设计

PostgreSQL + Drizzle ORM。schema 位于 `packages/database/src/schema/`，迁移 SQL 位于 `packages/database/drizzle/`（`drizzle-kit generate` 生成，含完整建表/索引/枚举）。

> 本地开发自动使用内嵌 **PGlite**（真实 PostgreSQL/WASM），生产使用标准 PostgreSQL —— 同一套 schema 与迁移 SQL，业务代码无感。

## 表清单（30 张）

### 认证与权限
| 表 | 说明 | 关键字段 |
|---|---|---|
| `users` | 商城用户 | username/email/phone(唯一)、password_hash、balance、tags、status |
| `user_sessions` | 用户会话（可吊销） | token_hash、expires_at、revoked_at |
| `admins` | 管理员 | username(唯一)、role_code、status |
| `roles` | 角色 | code(唯一)、is_system |
| `permissions` | 权限点目录 | code(唯一)、group |
| `role_permissions` | 角色-权限绑定 | (role_id, permission_id) 唯一 |
| `audit_logs` | 管理操作审计 | module/action/target_id/ip/detail |

### 商品目录
| 表 | 说明 | 关键字段 |
|---|---|---|
| `categories` | 多级分类 | parent_id 自关联、slug(唯一)、icon、sort |
| `products` | 商品 | slug(唯一)、delivery_type(card/text/file/supplier)、delivery_config、快照字段 min/max_price、stock_total、sales |
| `product_skus` | 规格 | price、stock、attributes jsonb |
| `product_images` | 商品图 | sort |
| `inventory` | 卡密库存池 | code（productId+code 唯一）、status(available/sold)、order_id、batch_no |
| `banners` | 轮播广告 | bg_color 渐变、link_url |
| `announcements` | 公告 | pinned |
| `cart_items` | 购物车 | (user_id, product_id, sku_id) |

### 供应商体系
| 表 | 说明 | 关键字段 |
|---|---|---|
| `suppliers` | 供应商 | code(唯一)、adapter(mock/http/csv/manual)、payment_mode(api/balance/qr_manual/monthly)、auto_route、priority、purchase_quota、运行统计(success_rate/avg_delivery_seconds/total/failed/today_purchase_amount) |
| `supplier_capabilities` | 七项能力独立配置 | (supplier_id, capability) 唯一、mode(api/web/csv/manual/none) |
| `supplier_connectors` | 接口连接配置 | api_endpoint、headers、params、credentials_encrypted(AES-GCM) |
| `supplier_products` | 供应商侧商品目录 | (supplier_id, supplier_product_id, supplier_sku_id) 唯一、price、stock、status |
| `supplier_product_mappings` | 商品映射（多供应商） | product_id+sku_id → supplier 侧商品、cost_price、supplier_stock、priority、enabled |
| `supplier_price_logs` | 价格/库存变更日志 | old/new price/stock、source(sync/manual/order) |
| `supplier_sync_tasks` | 同步任务 | type(manual/scheduled/full)、计数(created/updated/removed/failed) |
| `supplier_sync_logs` | 同步日志 | level/action/message/detail |

### 订单交易
| 表 | 说明 | 关键字段 |
|---|---|---|
| `orders` | 订单 | order_no(唯一)、status(pgEnum 12 态)、total/discount/pay/cost/fee_amount、coupon 快照、expire_at |
| `order_items` | 订单明细 | **历史快照**：product_name/sku_name/image/unit_price/quantity/subtotal/cost_price/supplier_name/delivery_type |
| `payments` | 用户支付单 | payment_no(唯一)、method(mock/alipay/wechat/stripe)、status、qr_code_url、channel_payment_no |
| `refunds` | 退款单 | refund_no(唯一)、status(requested/approved/rejected/completed)、admin_remark |
| `coupons` | 优惠券模板 | type(fixed/percent)、amount、percent、min_amount、total_limit、per_user_limit |
| `user_coupons` | 用户持券 | status(unused/used/expired)、used_order_id |
| `account_transactions` | 账户流水 | type(recharge/consume/refund/commission)、balance_after |

### 采购体系
| 表 | 说明 | 关键字段 |
|---|---|---|
| `procurements` | 采购单（1 订单明细 : 1） | procurement_no(唯一)、supplier_id、supplier_order_no、status、cost_price、**snapshot jsonb**（商品/价格/数量快照） |
| `procurement_tasks` | 采购任务（驱动状态机） | status(queued/running/waiting_payment/polling/succeeded/failed)、attempts、max_retries、next_run_at |
| `procurement_logs` | 采购全链路日志 | level/action/message/detail，可按 task/procurement/order 检索 |
| `procurement_payments` | 供应商付款任务（工作台核心表） | payment_no(唯一)、qr_code_url/qr_content、status(pgEnum 8 态)、expire_at、evidence_url、payer_account、operator |
| `payment_evidence` | 付款凭证附件 | type、file_url、uploaded_by |

### 交付体系
| 表 | 说明 | 关键字段 |
|---|---|---|
| `deliveries` | 交付记录（必关联订单） | delivery_no(唯一)、type(card/text/file/api/web/manual)、content_encrypted(AES-GCM)、file_url、supplier_id、method(auto/manual)、operator |
| `delivery_logs` | 交付日志 | action/message/operator_name |

### 售后/通知/系统
| 表 | 说明 |
|---|---|
| `tickets` / `ticket_messages` | 工单与会话消息 |
| `notifications` | 用户站内通知（orderId 关联、已读状态） |
| `automation_jobs` | Playwright 任务（params/result/logs/screenshot_url，自动化服务直接写库） |
| `system_configs` | 系统设置（site/payment/procurement/sync/automation 分组 jsonb） |

## 枚举（pgEnum，与 `@digital-mall/shared` 单一来源）

`order_status`(12 态)、`payment_status`、`payment_method`、`refund_status`、`procurement_status`、`procurement_task_status`、`payment_task_status`(8 态)、`delivery_status`、`delivery_type`、`product_delivery_type`、`supplier_status`、`sync_task_status/type`、`product_status`、`user_status`、`ticket_status`、`account_tx_type`、`automation_job_status`、`coupon_type/status`

## 设计要点

1. **主键**：全部使用应用层生成的带前缀短 ID（`ord_`/`usr_`/`prc_`…），便于跨表追踪与日志关联。
2. **金额**：`numeric(14,2)`，Drizzle 以字符串读写；业务运算统一走 `@digital-mall/shared/money`（bigint 分）。
3. **快照**：订单明细保存商品名/图/单价/规格快照；采购单保存下单时刻的商品与供应商商品快照；订单保存优惠券快照。
4. **索引**：高频查询路径全部覆盖（orders.status/user_id/created_at、procurements.status/supplier_id、procurement_payments.status、inventory.(product,status)、mappings.product_id 等）。
5. **敏感数据加密**：`suppliers.credentials_encrypted`、`deliveries.content_encrypted` AES-256-GCM（密钥 `ENCRYPTION_KEY` SHA-256 派生）。
6. **迁移**：`packages/database/drizzle/0000_*.sql` 完整建库 SQL；`pnpm db:migrate` 执行（PGlite/postgres-js 双 migrator）；支持 `db:reset` 一键重建。
7. **备份恢复**：`scripts/backup-db.sh`（pg_dump，保留 14 份，compose 内置每日 3:00 定时）/ `scripts/restore-db.sh`（pg_restore）。
