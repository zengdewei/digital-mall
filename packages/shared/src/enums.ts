/**
 * 全系统统一状态枚举定义。
 * 前后端共用，数据库 pgEnum 与此保持一致（见 packages/database/src/schema.ts）。
 */

// ---------------- 订单 ----------------
export const ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'pending_purchase',
  'purchasing',
  'pending_delivery',
  'delivered',
  'completed',
  'purchase_failed',
  'refund_pending',
  'refunded',
  'disputed',
  'cancelled',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: '待付款',
  paid: '已付款',
  pending_purchase: '待采购',
  purchasing: '采购中',
  pending_delivery: '待交付',
  delivered: '已交付',
  completed: '已完成',
  purchase_failed: '采购失败',
  refund_pending: '退款中',
  refunded: '已退款',
  disputed: '争议中',
  cancelled: '已取消',
};

/** 订单状态合法流转表（订单状态机唯一入口） */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['paid', 'cancelled', 'disputed'],
  paid: ['pending_purchase', 'pending_delivery', 'refund_pending', 'disputed'],
  pending_purchase: ['purchasing', 'pending_delivery', 'purchase_failed', 'refund_pending', 'disputed'],
  purchasing: ['pending_delivery', 'purchase_failed', 'refund_pending', 'disputed'],
  pending_delivery: ['delivered', 'purchase_failed', 'refund_pending', 'disputed'],
  delivered: ['completed', 'disputed'],
  completed: ['disputed'],
  purchase_failed: ['pending_purchase', 'refund_pending', 'disputed'],
  refund_pending: ['refunded', 'disputed', 'delivered', 'completed', 'purchase_failed', 'pending_purchase', 'paid'],
  refunded: [],
  disputed: ['refund_pending', 'refunded', 'completed'],
  cancelled: [],
};

// ---------------- 支付（用户支付单） ----------------
export const PAYMENT_STATUSES = ['created', 'paid', 'failed', 'expired', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  created: '待支付',
  paid: '已支付',
  failed: '支付失败',
  expired: '已过期',
  refunded: '已退款',
};

export const PAYMENT_METHODS = ['mock', 'alipay', 'wechat', 'stripe'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  mock: '模拟支付',
  alipay: '支付宝',
  wechat: '微信支付',
  stripe: 'Stripe',
};

// ---------------- 退款 ----------------
export const REFUND_STATUSES = ['requested', 'approved', 'rejected', 'completed'] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];
export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  requested: '待审核',
  approved: '已同意',
  rejected: '已拒绝',
  completed: '已退款',
};

// ---------------- 采购单 ----------------
export const PROCUREMENT_STATUSES = [
  'pending',
  'purchasing',
  'awaiting_payment',
  'paid',
  'delivered',
  'failed',
  'cancelled',
] as const;
export type ProcurementStatus = (typeof PROCUREMENT_STATUSES)[number];
export const PROCUREMENT_STATUS_LABELS: Record<ProcurementStatus, string> = {
  pending: '待采购',
  purchasing: '采购中',
  awaiting_payment: '待付款',
  paid: '已付款',
  delivered: '已到货',
  failed: '采购失败',
  cancelled: '已取消',
};

// ---------------- 采购任务 ----------------
export const PROCUREMENT_TASK_STATUSES = [
  'queued',
  'running',
  'waiting_payment',
  'polling',
  'succeeded',
  'failed',
  'cancelled',
] as const;
export type ProcurementTaskStatus = (typeof PROCUREMENT_TASK_STATUSES)[number];
export const PROCUREMENT_TASK_STATUS_LABELS: Record<ProcurementTaskStatus, string> = {
  queued: '排队中',
  running: '执行中',
  waiting_payment: '等待付款',
  polling: '状态查询中',
  succeeded: '已完成',
  failed: '失败',
  cancelled: '已取消',
};

// ---------------- 供应商付款任务 ----------------
export const PAYMENT_TASK_STATUSES = [
  'pending_qr',
  'awaiting_payment',
  'payment_submitted',
  'paid',
  'payment_unknown',
  'payment_failed',
  'qr_expired',
  'manual_review',
] as const;
export type PaymentTaskStatus = (typeof PAYMENT_TASK_STATUSES)[number];
export const PAYMENT_TASK_STATUS_LABELS: Record<PaymentTaskStatus, string> = {
  pending_qr: '待获取二维码',
  awaiting_payment: '待扫码付款',
  payment_submitted: '已提交凭证',
  paid: '已付款',
  payment_unknown: '支付状态未知',
  payment_failed: '支付失败',
  qr_expired: '二维码过期',
  manual_review: '人工复核',
};

/** 工作台待处理的付款任务状态 */
export const PAYMENT_TASK_ACTIVE_STATUSES: PaymentTaskStatus[] = [
  'pending_qr',
  'awaiting_payment',
  'payment_submitted',
  'payment_unknown',
  'qr_expired',
  'manual_review',
];

// ---------------- 交付 ----------------
export const DELIVERY_STATUSES = ['pending', 'processing', 'delivered', 'failed'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  pending: '待交付',
  processing: '交付中',
  delivered: '已交付',
  failed: '交付失败',
};

export const DELIVERY_TYPES = ['card', 'text', 'file', 'api', 'web', 'manual'] as const;
export type DeliveryType = (typeof DELIVERY_TYPES)[number];
export const DELIVERY_TYPE_LABELS: Record<DeliveryType, string> = {
  card: '卡密',
  text: '文本/账号',
  file: '文件',
  api: 'API 自动',
  web: '网页自动化',
  manual: '人工',
};

/** 商城商品交付方式（本地交付能力） */
export const PRODUCT_DELIVERY_TYPES = ['card', 'text', 'file', 'supplier'] as const;
export type ProductDeliveryType = (typeof PRODUCT_DELIVERY_TYPES)[number];
export const PRODUCT_DELIVERY_TYPE_LABELS: Record<ProductDeliveryType, string> = {
  card: '卡密库存自动发卡',
  text: '固定文本/账号',
  file: '文件下载',
  supplier: '供应商自动交付',
};

// ---------------- 供应商 ----------------
export const SUPPLIER_STATUSES = ['enabled', 'disabled'] as const;
export type SupplierStatus = (typeof SUPPLIER_STATUSES)[number];
export const SUPPLIER_STATUS_LABELS: Record<SupplierStatus, string> = {
  enabled: '已启用',
  disabled: '已禁用',
};

/** 供应商接入类型 */
export const SUPPLIER_CONNECTOR_TYPES = ['api', 'web', 'csv', 'manual'] as const;
export type SupplierConnectorType = (typeof SUPPLIER_CONNECTOR_TYPES)[number];
export const SUPPLIER_CONNECTOR_TYPE_LABELS: Record<SupplierConnectorType, string> = {
  api: '官方 API',
  web: '网页自动化',
  csv: 'CSV 导入',
  manual: '手工维护',
};

/** 供应商付款方式 */
export const SUPPLIER_PAYMENT_MODES = ['api', 'balance', 'qr_manual', 'monthly'] as const;
export type SupplierPaymentMode = (typeof SUPPLIER_PAYMENT_MODES)[number];
export const SUPPLIER_PAYMENT_MODE_LABELS: Record<SupplierPaymentMode, string> = {
  api: '接口自动付款',
  balance: '供应商余额',
  qr_manual: '扫码人工付款',
  monthly: '月结',
};

/** 供应商单能力配置：api / web / csv / manual / none */
export type CapabilityMode = SupplierConnectorType | 'none';
export const CAPABILITY_MODE_LABELS: Record<CapabilityMode, string> = {
  api: 'API',
  web: '网页',
  csv: 'CSV',
  manual: '人工',
  none: '不支持',
};

export const SUPPLIER_CAPABILITY_KEYS = [
  'productSync',
  'stockSync',
  'priceSync',
  'purchase',
  'payment',
  'orderQuery',
  'delivery',
] as const;
export type SupplierCapabilityKey = (typeof SUPPLIER_CAPABILITY_KEYS)[number];
export const SUPPLIER_CAPABILITY_LABELS: Record<SupplierCapabilityKey, string> = {
  productSync: '商品同步',
  stockSync: '库存同步',
  priceSync: '价格同步',
  purchase: '商品采购',
  payment: '供应商付款',
  orderQuery: '订单查询',
  delivery: '商品交付',
};

// ---------------- 商品同步 ----------------
export const SYNC_TASK_STATUSES = ['pending', 'running', 'success', 'failed'] as const;
export type SyncTaskStatus = (typeof SYNC_TASK_STATUSES)[number];
export const SYNC_TASK_STATUS_LABELS: Record<SyncTaskStatus, string> = {
  pending: '待执行',
  running: '同步中',
  success: '成功',
  failed: '失败',
};

export const SYNC_TASK_TYPES = ['manual', 'scheduled', 'full'] as const;
export type SyncTaskType = (typeof SYNC_TASK_TYPES)[number];
export const SYNC_TASK_TYPE_LABELS: Record<SyncTaskType, string> = {
  manual: '手动',
  scheduled: '定时',
  full: '全量',
};

// ---------------- 商品 ----------------
export const PRODUCT_STATUSES = ['listed', 'unlisted', 'draft'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  listed: '已上架',
  unlisted: '已下架',
  draft: '草稿',
};

export const USER_STATUSES = ['active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];
export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  active: '正常',
  disabled: '已禁用',
};

// ---------------- 工单 ----------------
export const TICKET_STATUSES = ['open', 'pending_user', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  open: '处理中',
  pending_user: '待用户回复',
  closed: '已关闭',
};

export const TICKET_TYPES = ['order', 'delivery', 'refund', 'other'] as const;
export type TicketType = (typeof TICKET_TYPES)[number];
export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  order: '订单问题',
  delivery: '交付问题',
  refund: '退款问题',
  other: '其他',
};

// ---------------- 账户流水 ----------------
export const ACCOUNT_TX_TYPES = ['recharge', 'consume', 'refund', 'commission'] as const;
export type AccountTxType = (typeof ACCOUNT_TX_TYPES)[number];
export const ACCOUNT_TX_TYPE_LABELS: Record<AccountTxType, string> = {
  recharge: '充值',
  consume: '消费',
  refund: '退款',
  commission: '佣金',
};

// ---------------- 自动化任务 ----------------
export const AUTOMATION_JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed'] as const;
export type AutomationJobStatus = (typeof AUTOMATION_JOB_STATUSES)[number];
export const AUTOMATION_JOB_STATUS_LABELS: Record<AutomationJobStatus, string> = {
  queued: '排队中',
  running: '执行中',
  succeeded: '成功',
  failed: '失败',
};

export const AUTOMATION_ACTIONS = [
  'login',
  'fetch_products',
  'get_price',
  'get_stock',
  'create_purchase',
  'query_order',
  'get_delivery',
] as const;
export type AutomationAction = (typeof AUTOMATION_ACTIONS)[number];
export const AUTOMATION_ACTION_LABELS: Record<AutomationAction, string> = {
  login: '供应商登录',
  fetch_products: '读取商品',
  get_price: '读取价格',
  get_stock: '读取库存',
  create_purchase: '创建采购',
  query_order: '订单查询',
  get_delivery: '获取交付',
};

// ---------------- 优惠券 ----------------
export const COUPON_TYPES = ['fixed', 'percent'] as const;
export type CouponType = (typeof COUPON_TYPES)[number];
export const COUPON_TYPE_LABELS: Record<CouponType, string> = {
  fixed: '满减',
  percent: '折扣',
};

export const COUPON_STATUSES = ['active', 'disabled'] as const;
export type CouponStatus = (typeof COUPON_STATUSES)[number];
export const COUPON_STATUS_LABELS: Record<CouponStatus, string> = {
  active: '生效中',
  disabled: '已停用',
};

// ---------------- 供应商路由策略 ----------------
export const ROUTE_STRATEGIES = ['balanced', 'lowest_price', 'priority', 'specified'] as const;
export type RouteStrategy = (typeof ROUTE_STRATEGIES)[number];
export const ROUTE_STRATEGY_LABELS: Record<RouteStrategy, string> = {
  balanced: '综合评分',
  lowest_price: '最低价优先',
  priority: '优先级优先',
  specified: '指定供应商',
};
