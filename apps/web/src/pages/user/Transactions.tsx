/** 账户流水 */
import { useQuery } from '@tanstack/react-query';
import { formatMoney } from '@digital-mall/shared';
import { apiGet } from '../../api/client';
import { Badge, Empty, Loading } from '../../components/ui';

export default function Transactions(): JSX.Element {
  const { data, isLoading } = useQuery({
    queryKey: ['my-transactions'],
    queryFn: () =>
      apiGet<{ items: { id: string; type: string; amount: string; balanceAfter: string | null; remark: string | null; createdAt: string }[]; total: number }>('/api/users/transactions', {
        page: 1,
        pageSize: 50,
      }),
  });

  if (isLoading) return <Loading />;
  if ((data?.items?.length ?? 0) === 0) return <Empty text="暂无账户流水" icon="📒" />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">账户流水</h1>
      <div className="overflow-hidden rounded-2xl bg-white shadow-card">
        {data!.items.map((tx) => (
          <div key={tx.id} className="flex items-center justify-between border-b border-slate-50 p-4 last:border-0">
            <div>
              <div className="text-sm text-slate-700">{tx.remark ?? '账户变动'}</div>
              <div className="mt-0.5 text-xs text-slate-400">{new Date(tx.createdAt).toLocaleString()}</div>
            </div>
            <div className="flex items-center gap-3">
              <Badge color="slate">{{ recharge: '充值', consume: '消费', refund: '退款', commission: '佣金' }[tx.type] ?? tx.type}</Badge>
              <span className={`font-semibold ${tx.type === 'consume' ? 'text-slate-700' : 'text-emerald-600'}`}>
                {tx.type === 'consume' ? '-' : '+'}
                {formatMoney(tx.amount)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
