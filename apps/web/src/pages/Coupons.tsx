/** 领券中心 */
import { useNavigate } from 'react-router-dom';
import { useAvailableCoupons, useClaimCoupon, useMyCoupons } from '../api/hooks';
import { useAuth } from '../store/auth';
import { apiErrorMessage } from '../api/client';
import { Button, Empty, Loading } from '../components/ui';

export default function CouponsPage(): JSX.Element {
  const { data: coupons, isLoading } = useAvailableCoupons();
  const { data: mine } = useMyCoupons(Boolean(useAuth((s) => s.user)));
  const claim = useClaimCoupon();
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();

  const claimed = new Set((mine ?? []).filter((m) => m.coupon).map((m) => m.coupon!.id));

  const onClaim = async (id: string): Promise<void> => {
    if (!user) {
      navigate('/login?redirect=/coupons');
      return;
    }
    try {
      await claim.mutateAsync(id);
    } catch {
      /* 领取失败静默（重复领取等） */
    }
  };

  if (isLoading) return <Loading />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">领券中心</h1>
      {(coupons?.length ?? 0) === 0 ? (
        <Empty text="暂无可领取的优惠券" icon="🎫" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {coupons!.map((coupon) => {
            const isClaimed = claimed.has(coupon.id);
            return (
              <div key={coupon.id} className="flex items-center overflow-hidden rounded-xl bg-white shadow-card">
                <div className={`w-32 shrink-0 p-5 text-center text-white ${coupon.type === 'percent' ? 'bg-gradient-to-br from-purple-500 to-fuchsia-500' : 'bg-gradient-to-br from-rose-500 to-orange-500'}`}>
                  <div className="text-2xl font-bold">{coupon.type === 'fixed' ? `¥${coupon.amount}` : `${100 - (coupon.percent ?? 100)}折`}</div>
                  <div className="mt-1 text-xs opacity-90">满 {coupon.minAmount} 可用</div>
                </div>
                <div className="flex-1 p-4">
                  <div className="font-semibold text-slate-700">{coupon.name}</div>
                  <div className="mt-1 text-xs text-slate-400">
                    {coupon.endTime ? `有效期至 ${new Date(coupon.endTime).toLocaleDateString()}` : '长期有效'} · 每人限领 {coupon.perUserLimit} 张
                  </div>
                  <Button size="sm" className="mt-3" disabled={isClaimed || claim.isPending} onClick={() => void onClaim(coupon.id)}>
                    {isClaimed ? '已领取' : '立即领取'}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="text-xs text-slate-400">提示：领取后在下单结算时自动展示可用优惠券。{claim.isError ? `（${apiErrorMessage(claim.error)}）` : ''}</div>
    </div>
  );
}
