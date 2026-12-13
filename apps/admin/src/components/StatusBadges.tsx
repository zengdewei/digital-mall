/** 统一状态 -> 徽章颜色映射 */
import { StatusBadge } from './ui';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_TASK_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  PROCUREMENT_STATUS_LABELS,
  PROCUREMENT_TASK_STATUS_LABELS,
  DELIVERY_STATUS_LABELS,
  SYNC_TASK_STATUS_LABELS,
  REFUND_STATUS_LABELS,
  SUPPLIER_STATUS_LABELS,
  PRODUCT_STATUS_LABELS,
  USER_STATUS_LABELS,
  type OrderStatus,
  type PaymentTaskStatus,
  type PaymentStatus,
  type ProcurementStatus,
  type ProcurementTaskStatus,
  type DeliveryStatus,
  type SyncTaskStatus,
  type RefundStatus,
  type SupplierStatus,
  type ProductStatus,
  type UserStatus,
} from '@digital-mall/shared';

type Color = 'slate' | 'green' | 'blue' | 'amber' | 'red' | 'purple' | 'indigo';

function colorFor(label: string, map: Record<string, Color>, fallback = 'slate'): Color {
  return map[label] ?? (fallback as Color);
}

export function OrderStatusBadge({ status }: { status: OrderStatus }): JSX.Element {
  const map: Partial<Record<OrderStatus, Color>> = {
    pending_payment: 'amber',
    paid: 'blue',
    pending_purchase: 'blue',
    purchasing: 'blue',
    pending_delivery: 'indigo',
    delivered: 'green',
    completed: 'green',
    purchase_failed: 'red',
    refund_pending: 'amber',
    refunded: 'slate',
    disputed: 'red',
    cancelled: 'slate',
  };
  return <StatusBadge label={ORDER_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function PaymentTaskBadge({ status }: { status: PaymentTaskStatus }): JSX.Element {
  const map: Partial<Record<PaymentTaskStatus, Color>> = {
    pending_qr: 'slate',
    awaiting_payment: 'amber',
    payment_submitted: 'blue',
    paid: 'green',
    payment_unknown: 'amber',
    payment_failed: 'red',
    qr_expired: 'red',
    manual_review: 'purple',
  };
  return <StatusBadge label={PAYMENT_TASK_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }): JSX.Element {
  const map: Partial<Record<PaymentStatus, Color>> = { created: 'amber', paid: 'green', failed: 'red', expired: 'slate', refunded: 'purple' };
  return <StatusBadge label={PAYMENT_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function ProcurementStatusBadge({ status }: { status: ProcurementStatus }): JSX.Element {
  const map: Partial<Record<ProcurementStatus, Color>> = {
    pending: 'slate',
    purchasing: 'blue',
    awaiting_payment: 'amber',
    paid: 'blue',
    delivered: 'green',
    failed: 'red',
    cancelled: 'slate',
  };
  return <StatusBadge label={PROCUREMENT_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function ProcurementTaskBadge({ status }: { status: ProcurementTaskStatus }): JSX.Element {
  const map: Partial<Record<ProcurementTaskStatus, Color>> = {
    queued: 'slate',
    running: 'blue',
    waiting_payment: 'amber',
    polling: 'blue',
    succeeded: 'green',
    failed: 'red',
    cancelled: 'slate',
  };
  return <StatusBadge label={PROCUREMENT_TASK_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }): JSX.Element {
  const map: Partial<Record<DeliveryStatus, Color>> = { pending: 'slate', processing: 'blue', delivered: 'green', failed: 'red' };
  return <StatusBadge label={DELIVERY_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function SyncTaskBadge({ status }: { status: SyncTaskStatus }): JSX.Element {
  const map: Partial<Record<SyncTaskStatus, Color>> = { pending: 'slate', running: 'blue', success: 'green', failed: 'red' };
  return <StatusBadge label={SYNC_TASK_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function RefundStatusBadge({ status }: { status: RefundStatus }): JSX.Element {
  const map: Partial<Record<RefundStatus, Color>> = { requested: 'amber', approved: 'blue', rejected: 'red', completed: 'green' };
  return <StatusBadge label={REFUND_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function SupplierStatusBadge({ status }: { status: SupplierStatus }): JSX.Element {
  const map: Partial<Record<SupplierStatus, Color>> = { enabled: 'green', disabled: 'slate' };
  return <StatusBadge label={SUPPLIER_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function ProductStatusBadge({ status }: { status: ProductStatus }): JSX.Element {
  const map: Partial<Record<ProductStatus, Color>> = { listed: 'green', unlisted: 'slate', draft: 'amber' };
  return <StatusBadge label={PRODUCT_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}

export function UserStatusBadge({ status }: { status: UserStatus }): JSX.Element {
  const map: Partial<Record<UserStatus, Color>> = { active: 'green', disabled: 'red' };
  return <StatusBadge label={USER_STATUS_LABELS[status]} color={colorFor(status, map)} />;
}
