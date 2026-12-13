/** 商品列表页：搜索 / 分类筛选 / 排序 / 分页 */
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useProducts, useCategories } from '../api/hooks';
import ProductCard from '../components/ProductCard';
import { Empty, Input, Loading, Pagination, Select } from '../components/ui';

export default function Products(): JSX.Element {
  const { slug } = useParams();
  const [search, setSearch] = useSearchParams();
  const { data: categories } = useCategories();
  const q = search.get('q') ?? '';
  const sort = search.get('sort') ?? 'newest';
  const page = Number(search.get('page') ?? '1');
  const [keyword, setKeyword] = useState(q);

  const { data, isLoading } = useProducts({ categorySlug: slug, q, sort, page, pageSize: 20 });

  const update = (patch: Record<string, string | null>): void => {
    const next = new URLSearchParams(search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in patch)) next.set('page', '1');
    setSearch(next);
  };

  const activeCategory = categories?.find((c) => c.slug === slug);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-4 shadow-card">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            update({ q: keyword.trim() || null });
          }}
          className="flex min-w-[240px] flex-1 gap-2"
        >
          <Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="搜索商品..." />
          <button type="submit" className="rounded-lg bg-brand-600 px-4 text-sm text-white hover:bg-brand-700">
            搜索
          </button>
        </form>
        <div className="w-40">
          <Select value={sort} onChange={(e) => update({ sort: e.target.value })}>
            <option value="newest">最新上架</option>
            <option value="sales">销量优先</option>
            <option value="price_asc">价格从低到高</option>
            <option value="price_desc">价格从高到低</option>
          </Select>
        </div>
      </div>

      {q || slug ? (
        <div className="text-sm text-slate-500">
          {slug ? (
            <span>
              分类「{activeCategory?.name ?? slug}」
              {activeCategory?.children && activeCategory.children.length > 0 && (
                <span className="ml-3 inline-flex gap-2">
                  {activeCategory.children.map((child) => (
                    <button key={child.id} onClick={() => update({ categorySlug: child.slug, page: null })} className="text-brand-600 hover:underline">
                      {child.name}
                    </button>
                  ))}
                </span>
              )}
            </span>
          ) : (
            <span>搜索「{q}」</span>
          )}
          {q && (
            <button onClick={() => { setKeyword(''); update({ q: null }); }} className="ml-3 text-brand-600 hover:underline">
              清除搜索
            </button>
          )}
          <button onClick={() => update({ categorySlug: null, page: null })} className="ml-3 text-brand-600 hover:underline">
            查看全部分类
          </button>
        </div>
      ) : null}

      {isLoading ? (
        <Loading />
      ) : (data?.items?.length ?? 0) === 0 ? (
        <Empty text="没有找到相关商品" icon="🔍" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {data!.items.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
          <Pagination page={data!.page} pageSize={data!.pageSize} total={data!.total} onChange={(p) => update({ page: String(p) })} />
        </>
      )}
    </div>
  );
}
