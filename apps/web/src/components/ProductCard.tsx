/** 商品卡片 */
import { Link } from 'react-router-dom';
import { formatMoney } from '@digital-mall/shared';
import type { ProductCardDTO } from '@digital-mall/shared';
import { Badge } from './ui';

export function ProductImage({ src, name, className = '' }: { src: string | null; name: string; className?: string }) {
  if (src) return <img src={src} alt={name} className={`object-cover ${className}`} loading="lazy" />;
  const hue = Math.abs([...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 360);
  return (
    <div
      className={`flex items-center justify-center bg-gradient-to-br text-3xl ${className}`}
      style={{ backgroundImage: `linear-gradient(135deg, hsl(${hue},70%,58%), hsl(${(hue + 50) % 360},70%,45%))` }}
    >
      <span className="opacity-90">{name.slice(0, 2)}</span>
    </div>
  );
}

export default function ProductCard({ product }: { product: ProductCardDTO }) {
  return (
    <Link
      to={`/products/${product.id}`}
      className="group block overflow-hidden rounded-xl border border-slate-100 bg-white shadow-card transition hover:-translate-y-0.5 hover:border-brand-200"
    >
      <div className="relative">
        <ProductImage src={product.image} name={product.name} className="h-40 w-full" />
        {product.isHot && (
          <span className="absolute left-2 top-2 rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-medium text-white">HOT</span>
        )}
        {product.isRecommended && !product.isHot && (
          <span className="absolute left-2 top-2 rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-medium text-white">推荐</span>
        )}
      </div>
      <div className="p-3">
        <div className="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-slate-800 group-hover:text-brand-600">{product.name}</div>
        <div className="mt-1 flex items-center gap-1">
          {(product.tags ?? []).slice(0, 2).map((t) => (
            <Badge key={t} color="indigo">
              {t}
            </Badge>
          ))}
        </div>
        <div className="mt-2 flex items-end justify-between">
          <div className="text-lg font-bold text-rose-600">{formatMoney(product.price)}</div>
          <div className="text-xs text-slate-400">已售 {product.sales}</div>
        </div>
        {product.originalPrice && Number(product.originalPrice) > Number(product.price) && (
          <div className="text-xs text-slate-400 line-through">{formatMoney(product.originalPrice)}</div>
        )}
      </div>
    </Link>
  );
}
