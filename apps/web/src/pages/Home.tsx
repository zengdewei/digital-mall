/** 首页：轮播 / 分类 / 公告 / 热门 / 推荐 / 最新 / 平台优势 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useHome } from '../api/hooks';
import ProductCard from '../components/ProductCard';
import { Empty, Loading } from '../components/ui';

function BannerCarousel() {
  const { data } = useHome();
  const banners = data?.banners ?? [];
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % banners.length), 4000);
    return () => clearInterval(timer);
  }, [banners.length]);
  if (banners.length === 0) return null;
  const banner = banners[index % banners.length]!;
  const bg = banner.bgColor ?? 'from-brand-600 to-cyan-500';
  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div className={`bg-gradient-to-r ${bg} px-10 py-16 text-white transition-all md:py-20`}>
        <div className="text-2xl font-bold md:text-4xl">{banner.title}</div>
        <div className="mt-3 text-sm opacity-90 md:text-base">{banner.subtitle}</div>
        {banner.linkUrl && (
          <Link
            to={banner.linkUrl}
            className="mt-6 inline-block rounded-full bg-white/95 px-6 py-2 text-sm font-medium text-slate-800 hover:bg-white"
          >
            立即购买 →
          </Link>
        )}
      </div>
      {banners.length > 1 && (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2">
          {banners.map((_, i) => (
            <button
              key={i}
              onClick={() => setIndex(i)}
              aria-label={`第${i + 1}张`}
              className={`h-1.5 rounded-full transition-all ${i === index % banners.length ? 'w-6 bg-white' : 'w-2 bg-white/50'}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function Home(): JSX.Element {
  const { data, isLoading } = useHome();

  if (isLoading) return <Loading text="正在加载商城..." />;

  return (
    <div className="space-y-8">
      <BannerCarousel />

      {/* 公告 */}
      {(data?.announcements?.length ?? 0) > 0 && (
        <div className="flex items-center gap-3 overflow-hidden rounded-xl border border-amber-100 bg-amber-50/60 px-4 py-2.5 text-sm">
          <span className="shrink-0 font-medium text-amber-700">📢 公告</span>
          <div className="flex gap-6 overflow-x-auto">
            {data!.announcements.map((a) => (
              <span key={a.id} className="whitespace-nowrap text-slate-600" title={a.content}>
                【{a.title}】{a.content}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 分类导航 */}
      <section>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
          {(data?.categories ?? []).map((cat) => (
            <Link
              key={cat.id}
              to={`/category/${cat.slug}`}
              className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-3 shadow-card transition hover:border-brand-200"
            >
              <span className="text-2xl">{cat.icon}</span>
              <div>
                <div className="text-sm font-medium text-slate-700">{cat.name}</div>
                <div className="text-xs text-slate-400">{cat.productCount ?? 0} 件商品</div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <Section title="🔥 热门商品" subtitle="大家都在买" items={data?.hot ?? []} />
      <Section title="⭐ 推荐商品" subtitle="精选好货" items={data?.recommended ?? []} />
      <Section title="🆕 最新上架" subtitle="新品首发" items={data?.latest ?? []} />

      {/* 平台优势 */}
      <section className="rounded-2xl bg-white p-6 shadow-card">
        <h2 className="mb-5 text-center text-xl font-bold text-slate-800">平台优势</h2>
        <div className="grid gap-6 md:grid-cols-4">
          {[
            { icon: '⚡', title: '极速自动发货', desc: '付款成功系统自动采购交付，秒级到账' },
            { icon: '🔒', title: '货源保障', desc: '多家供应商聚合，库存充足价格实惠' },
            { icon: '🛡️', title: '售后无忧', desc: '交付失败自动退款，7×24 客服支持' },
            { icon: '💰', title: '价格实惠', desc: '智能比价路由，始终为您选择最优渠道' },
          ].map((item) => (
            <div key={item.title} className="text-center">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-2xl">{item.icon}</div>
              <div className="text-sm font-semibold text-slate-700">{item.title}</div>
              <div className="mt-1 text-xs leading-5 text-slate-400">{item.desc}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Section({ title, subtitle, items }: { title: string; subtitle: string; items: Parameters<typeof ProductCard>[0]['product'][] }) {
  if (items.length === 0) return <Empty text="即将上架" icon="🏷️" />;
  return (
    <section>
      <div className="mb-4 flex items-end justify-between">
        <h2 className="text-xl font-bold text-slate-800">{title}</h2>
        <Link to="/products" className="text-sm text-slate-400 hover:text-brand-600">
          {subtitle} · 查看更多 →
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {items.slice(0, 8).map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </section>
  );
}
