/** 数据库 pgEnum 定义，与 @digital-mall/shared 枚举保持单一来源 */
import { pgEnum } from 'drizzle-orm/pg-core';
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  PAYMENT_METHODS,
  REFUND_STATUSES,
  PROCUREMENT_STATUSES,
  PROCUREMENT_TASK_STATUSES,
  PAYMENT_TASK_STATUSES,
  DELIVERY_STATUSES,
  DELIVERY_TYPES,
  PRODUCT_DELIVERY_TYPES,
  SUPPLIER_STATUSES,
  SYNC_TASK_STATUSES,
  SYNC_TASK_TYPES,
  PRODUCT_STATUSES,
  USER_STATUSES,
  TICKET_STATUSES,
  ACCOUNT_TX_TYPES,
  AUTOMATION_JOB_STATUSES,
  COUPON_TYPES,
  COUPON_STATUSES,
} from '@digital-mall/shared';

export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);
export const paymentStatusEnum = pgEnum('payment_status', PAYMENT_STATUSES);
export const paymentMethodEnum = pgEnum('payment_method', PAYMENT_METHODS);
export const refundStatusEnum = pgEnum('refund_status', REFUND_STATUSES);
export const procurementStatusEnum = pgEnum('procurement_status', PROCUREMENT_STATUSES);
export const procurementTaskStatusEnum = pgEnum('procurement_task_status', PROCUREMENT_TASK_STATUSES);
export const paymentTaskStatusEnum = pgEnum('payment_task_status', PAYMENT_TASK_STATUSES);
export const deliveryStatusEnum = pgEnum('delivery_status', DELIVERY_STATUSES);
export const deliveryTypeEnum = pgEnum('delivery_type', DELIVERY_TYPES);
export const productDeliveryTypeEnum = pgEnum('product_delivery_type', PRODUCT_DELIVERY_TYPES);
export const supplierStatusEnum = pgEnum('supplier_status', SUPPLIER_STATUSES);
export const syncTaskStatusEnum = pgEnum('sync_task_status', SYNC_TASK_STATUSES);
export const syncTaskTypeEnum = pgEnum('sync_task_type', SYNC_TASK_TYPES);
export const productStatusEnum = pgEnum('product_status', PRODUCT_STATUSES);
export const userStatusEnum = pgEnum('user_status', USER_STATUSES);
export const ticketStatusEnum = pgEnum('ticket_status', TICKET_STATUSES);
export const accountTxTypeEnum = pgEnum('account_tx_type', ACCOUNT_TX_TYPES);
export const automationJobStatusEnum = pgEnum('automation_job_status', AUTOMATION_JOB_STATUSES);
export const couponTypeEnum = pgEnum('coupon_type', COUPON_TYPES);
export const couponStatusEnum = pgEnum('coupon_status', COUPON_STATUSES);
