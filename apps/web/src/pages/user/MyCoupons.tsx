/** 我的优惠券 */
import { useMyCoupons } from '../../api/hooks';
import { Badge, Empty, Loading } from '../../components/ui';

export default function UserCoupons(): JSX.Element {
  const { data, isLoading } = useMyCoupons(true);
  if (isLoading) return <Loading />;
  if ((data?.length ?? 0) === 0) return <Empty text="暂无优惠券，去领券中心看看" icon="🧧" />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">我的优惠券</h1>
      <div className="grid gap-3 md:grid-cols-2">
        {data!.map((uc) => (
          <div key={uc.id} className={`flex items-center overflow-hidden rounded-xl shadow-card ${uc.status === 'unused' ? 'bg-white' : 'bg-slate-100 opacity-70'}`}>
            <div className={`w-28 shrink-0 p-4 text-center text-white ${uc.coupon!.type === 'percent' ? 'bg-gradient-to-br from-purple-500 to-fuchsia-500' : 'bg-gradient-to-br from-rose-500 to-orange-500'}`}>
              <div className="text-xl font-bold">{uc.coupon!.type === 'fixed' ? `¥${uc.coupon!.amount}` : `${100 - (uc.coupon!.percent ?? 100)}折`}</div>
              <div className="mt-0.5 text-[10px] opacity-90">满 {uc.coupon!.minAmount} 可用</div>
            </div>
            <div className="flex-1 p-3">
              <div className="text-sm font-medium text-slate-700">{uc.coupon!.name}</div>
              <div className="mt-1 text-xs text-slate-400">
                {uc.expiredAt ? `有效期至 ${new Date(uc.expiredAt).toLocaleDateString()}` : '长期有效'}
              </div>
              <div className="mt-1">
                <Badge color={uc.status === 'unused' ? 'green' : uc.status === 'used' ? 'slate' : 'amber'}>
                  {{ unused: '可使用', used: '已使用', expired: '已过期' }[uc.status] ?? uc.status}
                </Badge>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
