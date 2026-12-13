/** 前后端共享的核心 DTO 类型（与数据库快照字段对应） */
import type {
  DeliveryStatus,
  DeliveryType,
  OrderStatus,
  PaymentTaskStatus,
  PaymentStatus,
  ProcurementStatus,
  ProcurementTaskStatus,
  ProductStatus,
  RefundStatus,
  SyncTaskStatus,
  TicketStatus,
} from './enums';

// ---------------- 商城侧 ----------------
export interface CategoryDTO {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon: string | null;
  sort: number;
  productCount?: number;
  children?: CategoryDTO[];
}

export interface ProductSkuDTO {
  id: string;
  name: string;
  price: string;
  originalPrice: string | null;
  stock: number;
  attributes: Record<string, string> | null;
}

export interface ProductCardDTO {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  categoryName?: string;
  shortDesc: string | null;
  image: string | null;
  tags: string[];
  price: string;
  originalPrice: string | null;
  sales: number;
  status: ProductStatus;
  isHot: boolean;
  isRecommended: boolean;
  stockTotal: number;
  minPrice: string;
  maxPrice: string;
  createdAt: string;
}

export interface ProductDetailDTO extends ProductCardDTO {
  description: string;
  buyNotice: string | null;
  afterSaleNotice: string | null;
  deliveryTypeLabel: string;
  images: string[];
  skus: ProductSkuDTO[];
  minPrice: string;
  maxPrice: string;
}

export interface OrderItemDTO {
  id: string;
  productId: string;
  productName: string;
  skuName: string | null;
  image: string | null;
  unitPrice: string;
  quantity: number;
  subtotal: string;
  costPrice: string | null;
  supplierName: string | null;
  deliveryStatus: 'pending' | 'delivered' | 'failed';
}

export interface OrderDTO {
  id: string;
  orderNo: string;
  userId: string;
  status: OrderStatus;
  statusLabel?: string;
  totalAmount: string;
  discountAmount: string;
  payAmount: string;
  costAmount: string | null;
  couponId: string | null;
  contactEmail: string | null;
  remark: string | null;
  paidAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemDTO[];
}

export interface DeliveryDTO {
  id: string;
  orderId: string;
  orderNo?: string;
  orderItemId: string | null;
  type: DeliveryType;
  status: DeliveryStatus;
  content: string | null; // 用户端查看（卡密/文本内容）
  fileUrl: string | null;
  fileName: string | null;
  downloadExpireAt: string | null;
  supplierName: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export interface RefundDTO {
  id: string;
  refundNo: string;
  orderId: string;
  orderNo?: string;
  userId: string;
  amount: string;
  reason: string;
  status: RefundStatus;
  adminRemark: string | null;
  createdAt: string;
}

export interface TicketMessageDTO {
  id: string;
  ticketId: string;
  senderType: 'user' | 'admin';
  senderName: string;
  content: string;
  createdAt: string;
}

export interface TicketDTO {
  id: string;
  ticketNo: string;
  userId: string;
  orderId: string | null;
  type: string;
  title: string;
  content: string;
  status: TicketStatus;
  createdAt: string;
  messages?: TicketMessageDTO[];
}

export interface CouponDTO {
  id: string;
  name: string;
  type: string;
  amount: string;
  percent: number | null;
  minAmount: string;
  totalLimit: number;
  usedCount: number;
  perUserLimit: number;
  startTime: string | null;
  endTime: string | null;
  status: string;
}

export interface UserCouponDTO {
  id: string;
  couponId: string;
  coupon?: CouponDTO;
  status: string;
  usedOrderId: string | null;
  expiredAt: string | null;
  receivedAt: string;
}

export interface AccountTxDTO {
  id: string;
  userId: string;
  type: string;
  amount: string;
  balanceAfter: string | null;
  orderId: string | null;
  remark: string | null;
  createdAt: string;
}

// ---------------- 管理后台侧 ----------------
export interface SupplierDTO {
  id: string;
  code: string;
  name: string;
  connectorType: string;
  adapter: string;
  status: string;
  baseUrl: string | null;
  contactName: string | null;
  contactPhone: string | null;
  remark: string | null;
  paymentMode: string;
  successRate: number;
  avgDeliverySeconds: number;
  totalPurchases: number;
  failedPurchases: number;
  priority: number;
  purchaseQuota: string | null;
  todayPurchaseAmount: string | null;
  createdAt: string;
  capabilities?: Record<string, string>;
}

export interface SupplierProductDTO {
  id: string;
  supplierId: string;
  supplierName?: string;
  supplierProductId: string;
  skuId: string | null;
  title: string;
  price: string;
  stock: number;
  status: string;
  category: string | null;
  updatedAt: string;
  mappingCount?: number;
}

export interface SupplierMappingDTO {
  id: string;
  productId: string;
  productName?: string;
  skuId: string | null;
  supplierId: string;
  supplierName?: string;
  supplierProductId: string;
  supplierSkuId: string | null;
  costPrice: string;
  supplierStock: number;
  supplierStatus: string;
  priority: number;
  enabled: boolean;
  lastSyncedAt: string | null;
}

export interface SyncTaskDTO {
  id: string;
  supplierId: string;
  supplierName?: string;
  type: string;
  status: SyncTaskStatus;
  total: number;
  created: number;
  updated: number;
  removed: number;
  failed: number;
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface ProcurementDTO {
  id: string;
  procurementNo: string;
  orderId: string;
  orderNo?: string;
  orderItemId: string;
  supplierId: string | null;
  supplierName: string | null;
  status: ProcurementStatus;
  costPrice: string;
  supplierOrderNo: string | null;
  failReason: string | null;
  attempts: number;
  snapshot: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProcurementTaskDTO {
  id: string;
  procurementId: string;
  status: ProcurementTaskStatus;
  attempts: number;
  maxRetries: number;
  lastError: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  logs?: ProcurementLogDTO[];
}

export interface ProcurementLogDTO {
  id: string;
  taskId: string | null;
  procurementId: string | null;
  level: string;
  action: string;
  message: string;
  detail: Record<string, unknown> | null;
  createdAt: string;
}

export interface PaymentTaskDTO {
  id: string;
  paymentNo: string;
  procurementId: string;
  procurementNo?: string;
  orderId?: string;
  orderNo?: string;
  supplierId: string;
  supplierName?: string;
  amount: string;
  currency: string;
  qrCodeUrl: string | null;
  qrContent: string | null;
  payPageUrl: string | null;
  status: PaymentTaskStatus;
  expireAt: string | null;
  paidAt: string | null;
  payerAccount: string | null;
  evidenceUrl: string | null;
  operatorName: string | null;
  remark: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryAdminDTO extends DeliveryDTO {
  operatorName: string | null;
  logs?: { action: string; message: string; createdAt: string; operatorName: string | null }[];
}

export interface PaymentDTO {
  id: string;
  paymentNo: string;
  orderId: string;
  orderNo?: string;
  userId: string;
  method: string;
  status: PaymentStatus;
  amount: string;
  feeAmount: string;
  channelPaymentNo: string | null;
  qrCodeUrl: string | null;
  payUrl: string | null;
  expireAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface DashboardStatsDTO {
  todayOrders: number;
  todaySales: string;
  todayProcurementCost: string;
  todayProfit: string;
  totalUsers: number;
  totalProducts: number;
  totalSuppliers: number;
  pendingPurchaseOrders: number;
  pendingPaymentTasks: number;
  pendingDeliveryOrders: number;
  abnormalOrders: number;
  salesTrend: { date: string; orders: number; sales: string; profit: string }[];
  topProducts: { name: string; sales: number; revenue: string }[];
  supplierPerformance: {
    id: string;
    name: string;
    total: number;
    failed: number;
    successRate: number;
    avgDeliverySeconds: number;
  }[];
}

export interface AutomationJobDTO {
  id: string;
  supplierId: string | null;
  supplierCode: string | null;
  action: string;
  status: string;
  attempts: number;
  params: Record<string, unknown> | null;
  result: Record<string, unknown> | null;
  error: string | null;
  screenshotUrl: string | null;
  logs: string[];
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export interface AuditLogDTO {
  id: string;
  adminId: string | null;
  adminName: string | null;
  action: string;
  module: string;
  targetId: string | null;
  detail: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export interface AdminUserDTO {
  id: string;
  username: string;
  realName: string | null;
  roleCode: string;
  roleName: string | null;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminProfile {
  id: string;
  username: string;
  realName: string | null;
  roleCode: string;
  roleName: string;
  permissions: string[];
}
