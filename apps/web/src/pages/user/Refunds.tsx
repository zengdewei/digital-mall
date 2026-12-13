/** 退款/售后列表 */
import { formatMoney } from '@digital-mall/shared';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../../api/client';
import { Badge, Empty, Loading } from '../../components/ui';

export default function UserRefunds(): JSX.Element {
  const { data, isLoading } = useQuery({
    queryKey: ['my-refunds'],
    queryFn: () => apiGet<{ items: { id: string; refundNo: string; orderId: string; amount: string; reason: string; status: string; adminRemark: string | null; createdAt: string }[]; total: number }>('/api/refunds', { page: 1, pageSize: 50 }),
  });

  if (isLoading) return <Loading />;
  if ((data?.items?.length ?? 0) === 0) return <Empty text="暂无退款记录" icon="↩️" />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">退款/售后</h1>
      <div className="overflow-hidden rounded-2xl bg-white shadow-card">
        {data!.items.map((r) => (
          <div key={r.id} className="flex items-center justify-between border-b border-slate-50 p-4 last:border-0">
            <div className="min-w-0 flex-1">
              <div className="text-sm text-slate-700">
                {r.refundNo} · {r.reason}
              </div>
              <div className="mt-1 text-xs text-slate-400">
                {new Date(r.createdAt).toLocaleString()}
                {r.adminRemark ? ` · 客服备注：${r.adminRemark}` : ''}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-semibold text-rose-600">{formatMoney(r.amount)}</span>
              <Badge color={r.status === 'completed' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}>
                {{ requested: '待审核', approved: '已同意', rejected: '已拒绝', completed: '已退款' }[r.status] ?? r.status}
              </Badge>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
