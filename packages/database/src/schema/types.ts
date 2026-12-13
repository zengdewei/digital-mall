/** 全部表的行类型（$inferSelect）与插入类型（$inferInsert）集中导出 */
import type { users, admins, roles, permissions, rolePermissions, userSessions, auditLogs, systemConfigs } from './auth';
import type { categories, products, productImages, productSkus, inventory, banners, announcements, cartItems } from './catalog';
import type { suppliers, supplierCapabilities, supplierConnectors, supplierProducts, supplierProductMappings, supplierPriceLogs, supplierSyncTasks, supplierSyncLogs } from './supplier';
import type { orders, orderItems, payments, refunds, coupons, userCoupons, accountTransactions } from './order';
import type { procurements, procurementTasks, procurementLogs, procurementPayments, paymentEvidence } from './procurement';
import type { deliveries, deliveryLogs } from './delivery';
import type { tickets, ticketMessages, notifications } from './support';
import type { automationJobs } from './system';

// 用户/权限
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Admin = typeof admins.$inferSelect;
export type Role = typeof roles.$inferSelect;
export type Permission = typeof permissions.$inferSelect;
export type RolePermission = typeof rolePermissions.$inferSelect;
export type UserSession = typeof userSessions.$inferSelect;
export type AuditLog = typeof auditLogs.$inferSelect;
export type SystemConfig = typeof systemConfigs.$inferSelect;

// 目录
export type Category = typeof categories.$inferSelect;
export type Product = typeof products.$inferSelect;
export type NewProduct = typeof products.$inferInsert;
export type ProductImage = typeof productImages.$inferSelect;
export type ProductSku = typeof productSkus.$inferSelect;
export type InventoryItem = typeof inventory.$inferSelect;
export type Banner = typeof banners.$inferSelect;
export type Announcement = typeof announcements.$inferSelect;
export type CartItem = typeof cartItems.$inferSelect;

// 供应商
export type Supplier = typeof suppliers.$inferSelect;
export type NewSupplier = typeof suppliers.$inferInsert;
export type SupplierCapability = typeof supplierCapabilities.$inferSelect;
export type SupplierConnector = typeof supplierConnectors.$inferSelect;
export type SupplierProduct = typeof supplierProducts.$inferSelect;
export type SupplierProductMapping = typeof supplierProductMappings.$inferSelect;
export type SupplierPriceLog = typeof supplierPriceLogs.$inferSelect;
export type SupplierSyncTask = typeof supplierSyncTasks.$inferSelect;
export type SupplierSyncLog = typeof supplierSyncLogs.$inferSelect;

// 订单
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Refund = typeof refunds.$inferSelect;
export type Coupon = typeof coupons.$inferSelect;
export type UserCoupon = typeof userCoupons.$inferSelect;
export type AccountTransaction = typeof accountTransactions.$inferSelect;

// 采购
export type Procurement = typeof procurements.$inferSelect;
export type ProcurementTask = typeof procurementTasks.$inferSelect;
export type ProcurementLog = typeof procurementLogs.$inferSelect;
export type ProcurementPayment = typeof procurementPayments.$inferSelect;
export type PaymentEvidence = typeof paymentEvidence.$inferSelect;

// 交付
export type Delivery = typeof deliveries.$inferSelect;
export type DeliveryLog = typeof deliveryLogs.$inferSelect;

// 售后/通知/自动化
export type Ticket = typeof tickets.$inferSelect;
export type TicketMessage = typeof ticketMessages.$inferSelect;
export type Notification = typeof notifications.$inferSelect;
export type AutomationJob = typeof automationJobs.$inferSelect;
