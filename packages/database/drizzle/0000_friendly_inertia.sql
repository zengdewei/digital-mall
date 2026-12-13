CREATE TYPE "public"."account_tx_type" AS ENUM('recharge', 'consume', 'refund', 'commission');--> statement-breakpoint
CREATE TYPE "public"."automation_job_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."coupon_status" AS ENUM('active', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."coupon_type" AS ENUM('fixed', 'percent');--> statement-breakpoint
CREATE TYPE "public"."delivery_status" AS ENUM('pending', 'processing', 'delivered', 'failed');--> statement-breakpoint
CREATE TYPE "public"."delivery_type" AS ENUM('card', 'text', 'file', 'api', 'web', 'manual');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending_payment', 'paid', 'pending_purchase', 'purchasing', 'pending_delivery', 'delivered', 'completed', 'purchase_failed', 'refund_pending', 'refunded', 'disputed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('mock', 'alipay', 'wechat', 'stripe');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('created', 'paid', 'failed', 'expired', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."payment_task_status" AS ENUM('pending_qr', 'awaiting_payment', 'payment_submitted', 'paid', 'payment_unknown', 'payment_failed', 'qr_expired', 'manual_review');--> statement-breakpoint
CREATE TYPE "public"."procurement_status" AS ENUM('pending', 'purchasing', 'awaiting_payment', 'paid', 'delivered', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."procurement_task_status" AS ENUM('queued', 'running', 'waiting_payment', 'polling', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."product_delivery_type" AS ENUM('card', 'text', 'file', 'supplier');--> statement-breakpoint
CREATE TYPE "public"."product_status" AS ENUM('listed', 'unlisted', 'draft');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('requested', 'approved', 'rejected', 'completed');--> statement-breakpoint
CREATE TYPE "public"."supplier_status" AS ENUM('enabled', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."sync_task_status" AS ENUM('pending', 'running', 'success', 'failed');--> statement-breakpoint
CREATE TYPE "public"."sync_task_type" AS ENUM('manual', 'scheduled', 'full');--> statement-breakpoint
CREATE TYPE "public"."ticket_status" AS ENUM('open', 'pending_user', 'closed');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('active', 'disabled');--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "admins" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"real_name" text,
	"role_code" text NOT NULL,
	"status" "user_status" DEFAULT 'active' NOT NULL,
	"last_login_at" timestamp with time zone,
	"last_login_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admins_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "audit_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"admin_id" text,
	"admin_name" text,
	"action" text NOT NULL,
	"module" text NOT NULL,
	"target_id" text,
	"detail" jsonb,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "permissions" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"group" text NOT NULL,
	CONSTRAINT "permissions_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_permissions" (
	"role_id" text NOT NULL,
	"permission_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "roles" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"remark" text,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roles_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "system_configs" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"group" text DEFAULT 'site' NOT NULL,
	"remark" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"token_hash" text NOT NULL,
	"ip" text,
	"user_agent" text,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"email" text,
	"phone" text,
	"password_hash" text NOT NULL,
	"nickname" text,
	"avatar" text,
	"status" "user_status" DEFAULT 'active' NOT NULL,
	"balance" numeric(14, 2) DEFAULT '0' NOT NULL,
	"remark" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"last_login_at" timestamp with time zone,
	"last_login_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "announcements" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"status" "product_status" DEFAULT 'listed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "banners" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"image" text,
	"link_url" text,
	"bg_color" text,
	"sort" integer DEFAULT 0 NOT NULL,
	"status" "product_status" DEFAULT 'listed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "cart_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"product_id" text NOT NULL,
	"sku_id" text,
	"quantity" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "categories" (
	"id" text PRIMARY KEY NOT NULL,
	"parent_id" text,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"icon" text,
	"sort" integer DEFAULT 0 NOT NULL,
	"status" "product_status" DEFAULT 'listed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "inventory" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"sku_id" text,
	"code" text NOT NULL,
	"secret" text,
	"status" text DEFAULT 'available' NOT NULL,
	"order_id" text,
	"batch_no" text,
	"note" text,
	"imported_by" text,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "product_images" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"url" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "product_skus" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"name" text NOT NULL,
	"price" numeric(14, 2) NOT NULL,
	"original_price" numeric(14, 2),
	"stock" integer DEFAULT 0 NOT NULL,
	"attributes" jsonb,
	"status" "product_status" DEFAULT 'listed' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "products" (
	"id" text PRIMARY KEY NOT NULL,
	"category_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"short_desc" text,
	"description" text DEFAULT '' NOT NULL,
	"image" text,
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "product_status" DEFAULT 'draft' NOT NULL,
	"delivery_type" "product_delivery_type" DEFAULT 'supplier' NOT NULL,
	"delivery_config" jsonb,
	"buy_notice" text,
	"after_sale_notice" text,
	"is_hot" boolean DEFAULT false NOT NULL,
	"is_recommended" boolean DEFAULT false NOT NULL,
	"sales" integer DEFAULT 0 NOT NULL,
	"stock_total" integer DEFAULT 0 NOT NULL,
	"min_price" numeric(14, 2) DEFAULT '0' NOT NULL,
	"max_price" numeric(14, 2) DEFAULT '0' NOT NULL,
	"original_price" numeric(14, 2),
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_capabilities" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"capability" text NOT NULL,
	"mode" text DEFAULT 'none' NOT NULL,
	"config" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_connectors" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"api_endpoint" text,
	"api_version" text,
	"headers" jsonb,
	"params" jsonb,
	"credentials_encrypted" text,
	"extra" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_price_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"supplier_product_id" text NOT NULL,
	"old_price" numeric(14, 2),
	"new_price" numeric(14, 2),
	"old_stock" integer,
	"new_stock" integer,
	"source" text DEFAULT 'sync' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_product_mappings" (
	"id" text PRIMARY KEY NOT NULL,
	"product_id" text NOT NULL,
	"sku_id" text,
	"supplier_id" text NOT NULL,
	"supplier_product_id" text NOT NULL,
	"supplier_sku_id" text,
	"cost_price" numeric(14, 2) DEFAULT '0' NOT NULL,
	"supplier_stock" integer DEFAULT 0 NOT NULL,
	"supplier_status" text DEFAULT 'active' NOT NULL,
	"priority" integer DEFAULT 5 NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_products" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"supplier_product_id" text NOT NULL,
	"supplier_sku_id" text,
	"title" text NOT NULL,
	"category" text,
	"price" numeric(14, 2) DEFAULT '0' NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"raw" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_sync_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text,
	"supplier_id" text,
	"level" text DEFAULT 'info' NOT NULL,
	"action" text NOT NULL,
	"message" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "supplier_sync_tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text NOT NULL,
	"type" "sync_task_type" DEFAULT 'manual' NOT NULL,
	"status" "sync_task_status" DEFAULT 'pending' NOT NULL,
	"total" integer DEFAULT 0 NOT NULL,
	"created_count" integer DEFAULT 0 NOT NULL,
	"updated_count" integer DEFAULT 0 NOT NULL,
	"removed_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"message" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "suppliers" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"adapter" text DEFAULT 'mock' NOT NULL,
	"connector_type" text DEFAULT 'api' NOT NULL,
	"status" "supplier_status" DEFAULT 'disabled' NOT NULL,
	"base_url" text,
	"contact_name" text,
	"contact_phone" text,
	"remark" text,
	"payment_mode" text DEFAULT 'qr_manual' NOT NULL,
	"auto_route" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 5 NOT NULL,
	"purchase_quota" numeric(14, 2),
	"success_rate" real DEFAULT 1 NOT NULL,
	"avg_delivery_seconds" integer DEFAULT 0 NOT NULL,
	"total_purchases" integer DEFAULT 0 NOT NULL,
	"failed_purchases" integer DEFAULT 0 NOT NULL,
	"today_purchase_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"last_error_at" timestamp with time zone,
	"last_error_text" text,
	"sync_interval_minutes" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "account_transactions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" "account_tx_type" NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"balance_after" numeric(14, 2),
	"order_id" text,
	"remark" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "coupons" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" "coupon_type" DEFAULT 'fixed' NOT NULL,
	"amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"percent" integer,
	"min_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"total_limit" integer DEFAULT 0 NOT NULL,
	"used_count" integer DEFAULT 0 NOT NULL,
	"per_user_limit" integer DEFAULT 1 NOT NULL,
	"start_time" timestamp with time zone,
	"end_time" timestamp with time zone,
	"status" "coupon_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "order_items" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"product_id" text NOT NULL,
	"sku_id" text,
	"product_name" text NOT NULL,
	"sku_name" text,
	"image" text,
	"unit_price" numeric(14, 2) NOT NULL,
	"original_price" numeric(14, 2),
	"quantity" integer DEFAULT 1 NOT NULL,
	"subtotal" numeric(14, 2) NOT NULL,
	"cost_price" numeric(14, 2),
	"supplier_id" text,
	"supplier_name" text,
	"delivery_type" "product_delivery_type",
	"delivery_status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "orders" (
	"id" text PRIMARY KEY NOT NULL,
	"order_no" text NOT NULL,
	"user_id" text NOT NULL,
	"status" "order_status" DEFAULT 'pending_payment' NOT NULL,
	"total_amount" numeric(14, 2) NOT NULL,
	"discount_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"pay_amount" numeric(14, 2) NOT NULL,
	"cost_amount" numeric(14, 2),
	"fee_amount" numeric(14, 2),
	"coupon_id" text,
	"coupon_snapshot" jsonb,
	"contact_email" text,
	"remark" text,
	"ip" text,
	"paid_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"cancel_reason" text,
	"admin_remark" text,
	"expire_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payments" (
	"id" text PRIMARY KEY NOT NULL,
	"payment_no" text NOT NULL,
	"order_id" text NOT NULL,
	"user_id" text NOT NULL,
	"method" "payment_method" DEFAULT 'mock' NOT NULL,
	"status" "payment_status" DEFAULT 'created' NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"fee_amount" numeric(14, 2) DEFAULT '0' NOT NULL,
	"channel_payment_no" text,
	"qr_code_url" text,
	"qr_content" text,
	"pay_url" text,
	"expire_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"raw" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "refunds" (
	"id" text PRIMARY KEY NOT NULL,
	"refund_no" text NOT NULL,
	"order_id" text NOT NULL,
	"order_item_id" text,
	"user_id" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"reason" text NOT NULL,
	"status" "refund_status" DEFAULT 'requested' NOT NULL,
	"admin_id" text,
	"admin_remark" text,
	"refunded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "user_coupons" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"coupon_id" text NOT NULL,
	"status" text DEFAULT 'unused' NOT NULL,
	"used_order_id" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used_at" timestamp with time zone,
	"expired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "payment_evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"payment_task_id" text NOT NULL,
	"type" text DEFAULT 'screenshot' NOT NULL,
	"file_url" text NOT NULL,
	"file_name" text,
	"uploaded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "procurement_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"task_id" text,
	"procurement_id" text,
	"order_id" text,
	"level" text DEFAULT 'info' NOT NULL,
	"action" text NOT NULL,
	"message" text NOT NULL,
	"detail" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "procurement_payments" (
	"id" text PRIMARY KEY NOT NULL,
	"payment_no" text NOT NULL,
	"procurement_id" text NOT NULL,
	"order_id" text NOT NULL,
	"supplier_id" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"currency" text DEFAULT 'CNY' NOT NULL,
	"qr_code_url" text,
	"qr_content" text,
	"pay_page_url" text,
	"status" "payment_task_status" DEFAULT 'pending_qr' NOT NULL,
	"expire_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"payer_account" text,
	"evidence_url" text,
	"operator_admin_id" text,
	"operator_name" text,
	"remark" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "procurement_tasks" (
	"id" text PRIMARY KEY NOT NULL,
	"procurement_id" text NOT NULL,
	"status" "procurement_task_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_retries" integer DEFAULT 3 NOT NULL,
	"next_run_at" timestamp with time zone,
	"last_error" text,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "procurements" (
	"id" text PRIMARY KEY NOT NULL,
	"procurement_no" text NOT NULL,
	"order_id" text NOT NULL,
	"order_item_id" text NOT NULL,
	"product_id" text NOT NULL,
	"supplier_id" text,
	"supplier_order_no" text,
	"status" "procurement_status" DEFAULT 'pending' NOT NULL,
	"cost_price" numeric(14, 2) DEFAULT '0' NOT NULL,
	"quantity" integer DEFAULT 1 NOT NULL,
	"snapshot" jsonb,
	"fail_reason" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "deliveries" (
	"id" text PRIMARY KEY NOT NULL,
	"delivery_no" text NOT NULL,
	"order_id" text NOT NULL,
	"order_item_id" text NOT NULL,
	"type" "delivery_type" NOT NULL,
	"status" "delivery_status" DEFAULT 'pending' NOT NULL,
	"content_encrypted" text,
	"file_url" text,
	"file_name" text,
	"file_size" integer,
	"download_expire_at" timestamp with time zone,
	"supplier_id" text,
	"supplier_order_no" text,
	"procurement_id" text,
	"method" text DEFAULT 'auto' NOT NULL,
	"operator_admin_id" text,
	"operator_name" text,
	"fail_reason" text,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "delivery_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"delivery_id" text NOT NULL,
	"level" text DEFAULT 'info' NOT NULL,
	"action" text NOT NULL,
	"message" text NOT NULL,
	"detail" jsonb,
	"operator_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notifications" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"type" text DEFAULT 'system' NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"order_id" text,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_id" text NOT NULL,
	"sender_type" text NOT NULL,
	"sender_id" text,
	"sender_name" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tickets" (
	"id" text PRIMARY KEY NOT NULL,
	"ticket_no" text NOT NULL,
	"user_id" text NOT NULL,
	"order_id" text,
	"type" text DEFAULT 'other' NOT NULL,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"status" "ticket_status" DEFAULT 'open' NOT NULL,
	"admin_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "automation_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"supplier_id" text,
	"supplier_code" text,
	"action" text NOT NULL,
	"status" "automation_job_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_retries" integer DEFAULT 2 NOT NULL,
	"params" jsonb,
	"result" jsonb,
	"error" text,
	"screenshot_url" text,
	"logs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admins_role_idx" ON "admins" USING btree ("role_code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_admin_idx" ON "audit_logs" USING btree ("admin_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "role_perm_uq" ON "role_permissions" USING btree ("role_id","permission_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_sessions_user_idx" ON "user_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_sessions_expires_idx" ON "user_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_username_uq" ON "users" USING btree ("username");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_uq" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "users_phone_uq" ON "users" USING btree ("phone");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_status_idx" ON "users" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "users_created_idx" ON "users" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "cart_user_idx" ON "cart_items" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "categories_slug_uq" ON "categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "categories_parent_idx" ON "categories" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inventory_product_status_idx" ON "inventory" USING btree ("product_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inventory_order_idx" ON "inventory" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_code_uq" ON "inventory" USING btree ("product_id","code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_images_product_idx" ON "product_images" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_skus_product_idx" ON "product_skus" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "products_slug_uq" ON "products" USING btree ("slug");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_category_idx" ON "products" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_status_idx" ON "products" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_hot_idx" ON "products" USING btree ("is_hot");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_created_idx" ON "products" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "supplier_cap_uq" ON "supplier_capabilities" USING btree ("supplier_id","capability");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "supplier_connector_uq" ON "supplier_connectors" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "price_logs_supplier_idx" ON "supplier_price_logs" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "price_logs_created_idx" ON "supplier_price_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mapping_product_idx" ON "supplier_product_mappings" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mapping_supplier_idx" ON "supplier_product_mappings" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mapping_enabled_idx" ON "supplier_product_mappings" USING btree ("enabled");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "supplier_product_uq" ON "supplier_products" USING btree ("supplier_id","supplier_product_id","supplier_sku_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_products_supplier_idx" ON "supplier_products" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "supplier_products_title_idx" ON "supplier_products" USING btree ("title");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_logs_task_idx" ON "supplier_sync_logs" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_logs_supplier_idx" ON "supplier_sync_logs" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_tasks_supplier_idx" ON "supplier_sync_tasks" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sync_tasks_status_idx" ON "supplier_sync_tasks" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "suppliers_code_uq" ON "suppliers" USING btree ("code");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "suppliers_status_idx" ON "suppliers" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "suppliers_adapter_idx" ON "suppliers" USING btree ("adapter");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_tx_user_idx" ON "account_transactions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_tx_created_idx" ON "account_transactions" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "coupons_status_idx" ON "coupons" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_items_product_idx" ON "order_items" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "orders_no_uq" ON "orders" USING btree ("order_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_user_idx" ON "orders" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_status_idx" ON "orders" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_created_idx" ON "orders" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_expire_idx" ON "orders" USING btree ("expire_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payments_no_uq" ON "payments" USING btree ("payment_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_order_idx" ON "payments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payments_status_idx" ON "payments" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "refunds_no_uq" ON "refunds" USING btree ("refund_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "refunds_order_idx" ON "refunds" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "refunds_status_idx" ON "refunds" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_coupons_user_idx" ON "user_coupons" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "user_coupons_status_idx" ON "user_coupons" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "evidence_task_idx" ON "payment_evidence" USING btree ("payment_task_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_logs_task_idx" ON "procurement_logs" USING btree ("task_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_logs_procurement_idx" ON "procurement_logs" USING btree ("procurement_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_logs_order_idx" ON "procurement_logs" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "proc_payments_no_uq" ON "procurement_payments" USING btree ("payment_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_payments_status_idx" ON "procurement_payments" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_payments_procurement_idx" ON "procurement_payments" USING btree ("procurement_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_payments_supplier_idx" ON "procurement_payments" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_tasks_status_idx" ON "procurement_tasks" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_tasks_procurement_idx" ON "procurement_tasks" USING btree ("procurement_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proc_tasks_next_run_idx" ON "procurement_tasks" USING btree ("next_run_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "procurements_no_uq" ON "procurements" USING btree ("procurement_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procurements_order_idx" ON "procurements" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procurements_supplier_idx" ON "procurements" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "procurements_status_idx" ON "procurements" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "deliveries_no_uq" ON "deliveries" USING btree ("delivery_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deliveries_order_idx" ON "deliveries" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deliveries_status_idx" ON "deliveries" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_logs_delivery_idx" ON "delivery_logs" USING btree ("delivery_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_user_idx" ON "notifications" USING btree ("user_id","read");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "notifications_created_idx" ON "notifications" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_messages_ticket_idx" ON "ticket_messages" USING btree ("ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tickets_no_uq" ON "tickets" USING btree ("ticket_no");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_user_idx" ON "tickets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tickets_status_idx" ON "tickets" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "automation_status_idx" ON "automation_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "automation_supplier_idx" ON "automation_jobs" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "automation_created_idx" ON "automation_jobs" USING btree ("created_at");