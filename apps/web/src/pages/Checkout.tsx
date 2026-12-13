/** 结算页：确认明细 / 选择优惠券 / 创建订单并跳转支付 */
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { mulMoney, formatMoney } from '@digital-mall/shared';
import { useProduct, useMyCoupons } from '../api/hooks';
import { useAuth } from '../store/auth';
import { apiPost, apiErrorMessage } from '../api/client';
import { Button, Input, Loading } from '../components/ui';

interface CheckoutItem {
  productId: string;
  skuId?: string;
  quantity: number;
}

export default function Checkout(): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuth((s) => s.user);
  const items = (location.state as { items?: CheckoutItem[] } | null)?.items ?? [];
  const [contactEmail, setContactEmail] = useState(user?.email ?? '');
  const [remark, setRemark] = useState('');
  const [couponId, setCouponId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const products = items.map((item) => useProduct(item.productId));
  const loading = products.some((p) => p.isLoading);
  const { data: myCoupons } = useMyCoupons(Boolean(user));

  const lines = useMemo(() => {
    return items.map((item, idx) => {
      const product = products[idx]?.data;
      const sku = product?.skus.find((s) => s.id === item.skuId) ?? product?.skus[0];
      return { item, product, sku };
    });
  }, [items, products]);

  const total = lines.reduce((acc, l) => acc + Number(mulMoney(l.sku?.price ?? '0', l.item.quantity)), 0);
  const usableCoupons = (myCoupons ?? []).filter((uc) => uc.status === 'unused' && uc.coupon && Number(total) >= Number(uc.coupon.minAmount));
  const selectedCoupon = usableCoupons.find((uc) => uc.id === couponId);
  const discount = selectedCoupon
    ? selectedCoupon.coupon!.type === 'fixed'
      ? Number(selectedCoupon.coupon!.amount)
      : Math.max(0, total - Math.floor((total * (selectedCoupon.coupon!.percent ?? 100)) / 100))
    : 0;
  const payAmount = Math.max(0, total - discount);

  const onSubmit = async (): Promise<void> => {
    if (lines.some((l) => !l.product || !l.sku)) {
      setError('商品信息加载中或已失效');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const data = await apiPost<{ order: { id: string; orderNo: string }; payment: { paymentNo: string } }>('/api/orders', {
        items: items.map((i) => ({ productId: i.productId, skuId: i.skuId, quantity: i.quantity })),
        couponId: couponId || null,
        contactEmail: contactEmail || null,
        remark: remark || null,
      });
      navigate(`/pay/${data.order.orderNo}`);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (!user) {
    return (
      <div className="py-20 text-center">
        <div className="mb-4 text-slate-400">请先登录</div>
        <Button onClick={() => navigate('/login?redirect=/checkout')}>去登录</Button>
      </div>
    );
  }
  if (items.length === 0) {
    return <div className="py-20 text-center text-slate-400">未选择商品，请从商品页重新下单</div>;
  }
  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-xl font-bold text-slate-800">确认订单</h1>
      <div className="rounded-2xl bg-white p-5 shadow-card">
        {lines.map(({ item, product, sku }) => (
          <div key={`${item.productId}-${item.skuId ?? ''}`} className="flex items-center gap-4 border-b border-slate-100 py-3 last:border-0">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-700">{product?.name}</div>
              <div className="text-xs text-slate-400">{sku?.name}</div>
            </div>
            <div className="text-sm text-slate-500">× {item.quantity}</div>
            <div className="w-24 text-right font-medium text-slate-700">{mulMoney(sku?.price ?? '0', item.quantity)}</div>
          </div>
        ))}
      </div>

      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-card">
        <div>
          <label className="mb-1 block text-sm text-slate-600">联系邮箱（接收发货通知）</label>
          <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="选填" />
        </div>
        <div>
          <label className="mb-1 block text-sm text-slate-600">订单备注</label>
          <Input value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="选填" />
        </div>
        <div>
          <label className="mb-1 block text-sm text-slate-600">优惠券</label>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setCouponId('')}
              className={`rounded-lg border px-3 py-1.5 text-sm ${couponId === '' ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}`}
            >
              不使用
            </button>
            {usableCoupons.map((uc) => (
              <button
                key={uc.id}
                onClick={() => setCouponId(uc.id)}
                className={`rounded-lg border px-3 py-1.5 text-sm ${couponId === uc.id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-500'}`}
              >
                {uc.coupon!.name}
                （{uc.coupon!.type === 'fixed' ? `-¥${uc.coupon!.amount}` : `${100 - (uc.coupon!.percent ?? 100)}% 折扣`}，满 {uc.coupon!.minAmount} 可用）
              </button>
            ))}
            {usableCoupons.length === 0 && <span className="text-sm text-slate-400">暂无可用优惠券</span>}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-card">
        <div className="flex justify-between py-1 text-sm text-slate-500">
          <span>商品总额</span>
          <span>{formatMoney(total)}</span>
        </div>
        <div className="flex justify-between py-1 text-sm text-slate-500">
          <span>优惠券抵扣</span>
          <span>-{formatMoney(discount)}</span>
        </div>
        <div className="mt-2 flex justify-between border-t border-slate-100 pt-3 text-base font-bold">
          <span>应付金额</span>
          <span className="text-rose-600">{formatMoney(payAmount)}</span>
        </div>
        {error && <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
        <Button size="lg" className="mt-4 w-full" onClick={() => void onSubmit()} disabled={submitting}>
          {submitting ? '提交中...' : '提交订单，去支付'}
        </Button>
        <div className="mt-2 text-center text-xs text-slate-400">支付方式：模拟支付（演示环境）· 付款成功后自动采购发货</div>
      </div>
    </div>
  );
}
