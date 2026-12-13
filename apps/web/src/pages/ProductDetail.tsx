/** 商品详情：规格选择 / 购买 / 详情 / 须知 */
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { formatMoney } from '@digital-mall/shared';
import { useProduct, useCartMutations } from '../api/hooks';
import { useAuth } from '../store/auth';
import { Badge, Button, Loading, Toast } from '../components/ui';
import { ProductImage } from '../components/ProductCard';

export default function ProductDetail(): JSX.Element {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: product, isLoading } = useProduct(id);
  const { add } = useCartMutations();
  const user = useAuth((s) => s.user);
  const [skuId, setSkuId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [tab, setTab] = useState<'detail' | 'notice' | 'after'>('detail');
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  if (isLoading) return <Loading />;
  if (!product) return <div className="py-20 text-center text-slate-400">商品不存在或已下架</div>;

  const selectedSku = product.skus.find((s) => s.id === skuId) ?? product.skus[0];
  const price = selectedSku?.price ?? product.minPrice;

  const notify = (msg: string, type: 'success' | 'error' = 'success'): void => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 2200);
  };

  const requireLogin = (): boolean => {
    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(`/products/${product.id}`)}`);
      return true;
    }
    return false;
  };

  const onBuyNow = (): void => {
    if (requireLogin()) return;
    if (!selectedSku) return;
    navigate('/checkout', { state: { items: [{ productId: product.id, skuId: selectedSku.id, quantity }] } });
  };

  const onAddCart = async (): Promise<void> => {
    if (requireLogin()) return;
    if (!selectedSku) return;
    try {
      await add.mutateAsync({ productId: product.id, skuId: selectedSku.id, quantity });
      notify('已加入购物车');
    } catch (err) {
      notify(String((err as { response?: { data?: { message?: string } } }).response?.data?.message ?? '加入失败'), 'error');
    }
  };

  return (
    <div className="space-y-6">
      {toast && <Toast message={toast.msg} type={toast.type} />}
      <div className="grid gap-6 rounded-2xl bg-white p-6 shadow-card md:grid-cols-2">
        <ProductImage src={product.image} name={product.name} className="h-72 w-full rounded-xl" />
        <div>
          <h1 className="text-xl font-bold text-slate-800">{product.name}</h1>
          <p className="mt-2 text-sm text-slate-500">{product.shortDesc}</p>
          <div className="mt-2 flex flex-wrap gap-1">
            <Badge color="indigo">🚀 {product.deliveryTypeLabel}</Badge>
            {(product.tags ?? []).map((t) => (
              <Badge key={t}>{t}</Badge>
            ))}
          </div>
          <div className="mt-4 rounded-xl bg-rose-50 p-4">
            <div className="flex items-end gap-3">
              <span className="text-3xl font-bold text-rose-600">{formatMoney(price)}</span>
              {selectedSku?.originalPrice && Number(selectedSku.originalPrice) > Number(price) && (
                <span className="pb-1 text-sm text-slate-400 line-through">{formatMoney(selectedSku.originalPrice)}</span>
              )}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              已售 {product.sales} · 库存 {product.stockTotal > 999 ? '充足' : product.stockTotal}
            </div>
          </div>

          {product.skus.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 text-sm text-slate-500">选择规格</div>
              <div className="flex flex-wrap gap-2">
                {product.skus.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setSkuId(s.id)}
                    className={`rounded-lg border px-3 py-1.5 text-sm transition ${
                      selectedSku?.id === s.id ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600 hover:border-brand-300'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-4 flex items-center gap-3">
            <span className="text-sm text-slate-500">购买数量</span>
            <div className="flex items-center rounded-lg border border-slate-200">
              <button className="h-9 w-9 text-slate-500 hover:text-brand-600" onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
                −
              </button>
              <input value={quantity} readOnly className="h-9 w-12 border-x border-slate-200 text-center text-sm outline-none" />
              <button className="h-9 w-9 text-slate-500 hover:text-brand-600" onClick={() => setQuantity((q) => Math.min(99, q + 1))}>
                +
              </button>
            </div>
          </div>

          <div className="mt-6 flex gap-3">
            <Button size="lg" onClick={onBuyNow} className="flex-1">
              立即购买
            </Button>
            <Button size="lg" variant="outline" onClick={() => void onAddCart()}>
              加入购物车
            </Button>
          </div>

          <div className="mt-4 space-y-1 text-xs text-slate-400">
            <div>· 付款成功后系统自动采购与发货，无需等待人工</div>
            <div>· 数字商品虚拟属性特殊，交付后请及时保存内容</div>
          </div>
        </div>
      </div>

      {/* 详情选项卡 */}
      <div className="rounded-2xl bg-white shadow-card">
        <div className="flex border-b border-slate-100">
          {(
            [
              { key: 'detail', label: '商品详情' },
              { key: 'notice', label: '购买须知' },
              { key: 'after', label: '售后说明' },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-6 py-3 text-sm font-medium transition ${tab === t.key ? 'border-b-2 border-brand-600 text-brand-600' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="markdown-body p-6">
          {tab === 'detail' && <div dangerouslySetInnerHTML={{ __html: renderMarkdown(product.description) }} />}
          {tab === 'notice' && <div dangerouslySetInnerHTML={{ __html: renderMarkdown(product.buyNotice ?? '请确认购买信息无误后付款。') }} />}
          {tab === 'after' && (
            <div dangerouslySetInnerHTML={{ __html: renderMarkdown(product.afterSaleNotice ?? '如遇问题请提交售后工单。') }} />
          )}
        </div>
      </div>
    </div>
  );
}

/** 极简 Markdown -> HTML（标题/列表/加粗/换行），详情内容由后台维护 */
function renderMarkdown(md: string): string {
  const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escape(md)
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (t.startsWith('### ')) return `<h3>${t.slice(4)}</h3>`;
      if (t.startsWith('## ')) return `<h3 class="mt-5 mb-2 text-xl font-bold text-slate-800">${t.slice(3)}</h3>`;
      if (t.startsWith('- ')) return `<li>${t.slice(2).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</li>`;
      if (t === '') return '';
      return `<p>${t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`;
    })
    .join('\n')
    .replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, '<ul>$1</ul>');
}
