/** 我的订单列表 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ORDER_STATUS_LABELS, formatMoney, type OrderStatus } from '@digital-mall/shared';
import { useOrders } from '../../api/hooks';
import { Badge, Empty, Loading } from '../../components/ui';

const TABS: { key: string; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'pending_payment', label: '待付款' },
  { key: 'pending_purchase', label: '采购中' },
  { key: 'delivered', label: '已交付' },
  { key: 'completed', label: '已完成' },
  { key: 'refunded', label: '已退款' },
];

export default function UserOrders(): JSX.Element {
  const [status, setStatus] = useState('all');
  const { data, isLoading } = useOrders(status);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">我的订单</h1>
      <div className="flex gap-1 overflow-x-auto rounded-2xl bg-white p-2 shadow-card">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setStatus(tab.key)}
            className={`whitespace-nowrap rounded-lg px-4 py-1.5 text-sm transition ${status === tab.key ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {isLoading ? (
        <Loading />
      ) : (data?.items?.length ?? 0) === 0 ? (
        <Empty text="暂无相关订单" icon="📦" />
      ) : (
        <div className="space-y-3">
          {data!.items.map((order) => (
            <Link key={order.id} to={`/user/orders/${order.id}`} className="block rounded-2xl bg-white p-4 shadow-card transition hover:border-brand-200">
              <div className="flex items-center justify-between border-b border-slate-50 pb-2">
                <span className="text-xs text-slate-400">订单号：{order.orderNo}</span>
                <StatusBadge status={order.status as OrderStatus} />
              </div>
              <div className="mt-3 space-y-2">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1 truncate text-sm text-slate-700">{item.productName}</div>
                    <div className="text-xs text-slate-400">× {item.quantity}</div>
                    <div className="w-20 text-right text-sm text-slate-600">{formatMoney(item.subtotal)}</div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="text-xs text-slate-400">{new Date(order.createdAt).toLocaleString()}</span>
                <span>
                  实付 <span className="font-bold text-rose-600">{formatMoney(order.payAmount)}</span>
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: OrderStatus }): JSX.Element {
  const color = (
    {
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
    } as const
  )[status] ?? 'slate';
  return <Badge color={color}>{ORDER_STATUS_LABELS[status]}</Badge>;
}
