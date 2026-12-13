/** 购物车 */
import { useNavigate } from 'react-router-dom';
import { formatMoney, mulMoney } from '@digital-mall/shared';
import { useCart, useCartMutations } from '../api/hooks';
import { useAuth } from '../store/auth';
import { Button, Empty, Input, Loading } from '../components/ui';
import { ProductImage } from '../components/ProductCard';

export default function Cart(): JSX.Element {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();
  const { data: cart, isLoading } = useCart(Boolean(user));
  const { update, remove, clear } = useCartMutations();

  if (!user) {
    return (
      <div className="py-20 text-center">
        <Empty text="请先登录后查看购物车" icon="🔐" />
        <Button onClick={() => navigate('/login?redirect=/cart')}>去登录</Button>
      </div>
    );
  }
  if (isLoading) return <Loading />;
  if ((cart?.length ?? 0) === 0) return <Empty text="购物车是空的，去逛逛吧" icon="🛒" />;

  const total = cart!.reduce((acc, item) => acc + Number(mulMoney(item.price, item.quantity)), 0);

  const onCheckout = (): void => {
    navigate('/checkout', {
      state: { items: cart!.map((i) => ({ productId: i.productId, skuId: i.skuId ?? undefined, quantity: i.quantity })) },
    });
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">购物车（{cart!.length}）</h1>
      <div className="overflow-hidden rounded-2xl bg-white shadow-card">
        {cart!.map((item) => (
          <div key={item.id} className="flex items-center gap-4 border-b border-slate-100 p-4 last:border-0">
            <ProductImage src={item.productImage} name={item.productName} className="h-16 w-16 rounded-lg" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-700">{item.productName}</div>
              {item.skuName && <div className="text-xs text-slate-400">{item.skuName}</div>}
              <div className="mt-1 text-rose-600">{formatMoney(item.price)}</div>
            </div>
            <div className="flex items-center rounded-lg border border-slate-200">
              <button
                className="h-8 w-8 text-slate-500"
                onClick={() => update.mutate({ id: item.id, quantity: item.quantity - 1 })}
                disabled={item.quantity <= 1}
              >
                −
              </button>
              <Input value={item.quantity} readOnly className="h-8 w-12 border-x rounded-none text-center" />
              <button className="h-8 w-8 text-slate-500" onClick={() => update.mutate({ id: item.id, quantity: item.quantity + 1 })}>
                +
              </button>
            </div>
            <div className="hidden w-24 text-right font-semibold text-slate-700 md:block">{mulMoney(item.price, item.quantity)}</div>
            <button className="text-sm text-slate-400 hover:text-rose-500" onClick={() => remove.mutate(item.id)}>
              删除
            </button>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-card">
        <Button variant="ghost" size="sm" onClick={() => clear.mutate()}>
          清空购物车
        </Button>
        <div className="flex items-center gap-4">
          <span className="text-sm text-slate-500">
            合计：<span className="text-xl font-bold text-rose-600">{formatMoney(total)}</span>
          </span>
          <Button size="lg" onClick={onCheckout}>
            去结算
          </Button>
        </div>
      </div>
    </div>
  );
}
