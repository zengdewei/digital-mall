/** 商品管理：列表 + 新增/编辑（SKU 动态表单）+ 上下架 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, apiDelete, errMsg } from '../api/client';
import { useAdminPage, type PageData } from '../api/hooks';
import type { ProductCardDTO, CategoryDTO } from '@digital-mall/shared';
import { Button, Card, Input, Modal, Select, Pagination, Textarea, useFlash } from '../components/ui';
import { ProductStatusBadge } from '../components/StatusBadges';

interface SkuForm {
  id?: string;
  name: string;
  price: string;
  originalPrice: string;
  stock: number;
  sort: number;
}

interface ProductForm {
  name: string;
  slug: string;
  categoryId: string;
  shortDesc: string;
  description: string;
  status: 'listed' | 'unlisted' | 'draft';
  deliveryType: 'card' | 'text' | 'file' | 'supplier';
  buyNotice: string;
  afterSaleNotice: string;
  isHot: boolean;
  isRecommended: boolean;
  skus: SkuForm[];
}

const emptyForm = (): ProductForm => ({
  name: '',
  slug: '',
  categoryId: '',
  shortDesc: '',
  description: '',
  status: 'draft',
  deliveryType: 'supplier',
  buyNotice: '',
  afterSaleNotice: '',
  isHot: false,
  isRecommended: false,
  skus: [{ name: '默认规格', price: '', originalPrice: '', stock: 999, sort: 0 }],
});

export default function Products(): JSX.Element {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<ProductForm | null>(null);
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading } = useAdminPage<ProductCardDTO>('admin-products', '/api/admin/products', { page, pageSize: 20, q: q || undefined, status: status || undefined });
  const { data: categories } = useQuery({ queryKey: ['admin-categories'], queryFn: () => apiGet<CategoryDTO[]>('/api/admin/categories') });

  const refresh = (): void => {
    void qc.invalidateQueries({ queryKey: ['admin-products'] });
  };

  const openNew = (): void => {
    setEditing(null);
    setForm(emptyForm());
  };

  const openEdit = async (id: string): Promise<void> => {
    try {
      const detail = await apiGet<{ product: Record<string, unknown>; skus: { id: string; name: string; price: string; originalPrice: string | null; stock: number; sort: number }[] }>(`/api/admin/products/${id}`);
      const p = detail.product as Record<string, never>;
      setEditing(id);
      setForm({
        name: String(p.name ?? ''),
        slug: String(p.slug ?? ''),
        categoryId: String(p.categoryId ?? ''),
        shortDesc: String(p.shortDesc ?? ''),
        description: String(p.description ?? ''),
        status: (p.status as ProductForm['status']) ?? 'draft',
        deliveryType: (p.deliveryType as ProductForm['deliveryType']) ?? 'supplier',
        buyNotice: String(p.buyNotice ?? ''),
        afterSaleNotice: String(p.afterSaleNotice ?? ''),
        isHot: Boolean(p.isHot),
        isRecommended: Boolean(p.isRecommended),
        skus: detail.skus.map((s) => ({ id: s.id, name: s.name, price: s.price, originalPrice: s.originalPrice ?? '', stock: s.stock, sort: s.sort })),
      });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onSave = async (): Promise<void> => {
    if (!form) return;
    try {
      const body = {
        ...form,
        shortDesc: form.shortDesc || null,
        skus: form.skus.map((s) => ({ ...s, originalPrice: s.originalPrice || null })),
      };
      if (editing) await apiPut(`/api/admin/products/${editing}`, body);
      else await apiPost('/api/admin/products', body);
      flash('保存成功');
      setForm(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onToggleStatus = async (row: ProductCardDTO): Promise<void> => {
    const next = row.status === 'listed' ? 'unlisted' : 'listed';
    try {
      await apiPost(`/api/admin/products/${row.id}/status`, { status: next });
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onDelete = async (row: ProductCardDTO): Promise<void> => {
    if (!confirm(`确认删除商品「${row.name}」？该操作不可恢复`)) return;
    try {
      await apiDelete(`/api/admin/products/${row.id}`);
      flash('已删除');
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="商品管理"
        extra={
          <Button onClick={openNew}>+ 新增商品</Button>
        }
      >
        <div className="mb-3 flex gap-2">
          <Input className="max-w-xs" placeholder="搜索商品名称" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select className="max-w-[140px]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            <option value="listed">已上架</option>
            <option value="unlisted">已下架</option>
            <option value="draft">草稿</option>
          </Select>
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-400">
                  <th className="px-3 py-2">商品</th>
                  <th className="px-3 py-2">分类</th>
                  <th className="px-3 py-2">交付方式</th>
                  <th className="px-3 py-2">价格区间</th>
                  <th className="px-3 py-2">销量</th>
                  <th className="px-3 py-2">状态</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {(data as PageData<ProductCardDTO> | undefined)?.items.map((p) => (
                  <tr key={p.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-700">{p.name}</div>
                      <div className="text-xs text-slate-400">{p.slug}</div>
                    </td>
                    <td className="px-3 py-2.5">{p.categoryName}</td>
                    <td className="px-3 py-2.5">{p.isHot ? '🔥 ' : ''}{p.isRecommended ? '⭐ ' : ''}</td>
                    <td className="px-3 py-2.5">
                      ¥{p.minPrice}
                      {p.maxPrice !== p.minPrice ? ` ~ ¥${p.maxPrice}` : ''}
                    </td>
                    <td className="px-3 py-2.5">{p.sales}</td>
                    <td className="px-3 py-2.5">
                      <ProductStatusBadge status={p.status} />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => void openEdit(p.id)}>
                          编辑
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void onToggleStatus(p)}>
                          {p.status === 'listed' ? '下架' : '上架'}
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void onDelete(p)}>
                          删除
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>

      <Modal open={form !== null} onClose={() => setForm(null)} title={editing ? '编辑商品' : '新增商品'} width="max-w-3xl">
        {form && (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">商品名称</label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">Slug（URL 标识）</label>
                <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="如 iqiyi-vip-month" />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">分类</label>
                <Select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
                  <option value="">请选择分类</option>
                  {(categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parentId ? '└ ' : ''}
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">交付方式</label>
                <Select value={form.deliveryType} onChange={(e) => setForm({ ...form, deliveryType: e.target.value as ProductForm['deliveryType'] })}>
                  <option value="supplier">供应商自动交付</option>
                  <option value="card">卡密库存自动发卡</option>
                  <option value="text">固定文本/账号</option>
                  <option value="file">文件下载</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">状态</label>
                <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProductForm['status'] })}>
                  <option value="draft">草稿</option>
                  <option value="listed">上架</option>
                  <option value="unlisted">下架</option>
                </Select>
              </div>
              <div className="flex items-end gap-4 pb-1">
                <label className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={form.isHot} onChange={(e) => setForm({ ...form, isHot: e.target.checked })} /> 热门
                </label>
                <label className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={form.isRecommended} onChange={(e) => setForm({ ...form, isRecommended: e.target.checked })} /> 推荐
                </label>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">简短描述</label>
              <Input value={form.shortDesc} onChange={(e) => setForm({ ...form, shortDesc: e.target.value })} />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">商品详情（支持简单 Markdown）</label>
              <Textarea rows={6} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs text-slate-500">购买须知</label>
                <Textarea rows={3} value={form.buyNotice} onChange={(e) => setForm({ ...form, buyNotice: e.target.value })} />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-500">售后说明</label>
                <Textarea rows={3} value={form.afterSaleNotice} onChange={(e) => setForm({ ...form, afterSaleNotice: e.target.value })} />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs text-slate-500">SKU 规格与价格</label>
                <Button size="sm" variant="outline" onClick={() => setForm({ ...form, skus: [...form.skus, { name: '', price: '', originalPrice: '', stock: 999, sort: form.skus.length }] })}>
                  + 添加规格
                </Button>
              </div>
              <div className="space-y-2">
                {form.skus.map((sku, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Input className="flex-1" placeholder="规格名" value={sku.name} onChange={(e) => setForm({ ...form, skus: form.skus.map((s, j) => (j === i ? { ...s, name: e.target.value } : s)) })} />
                    <Input className="w-28" placeholder="售价 ¥" value={sku.price} onChange={(e) => setForm({ ...form, skus: form.skus.map((s, j) => (j === i ? { ...s, price: e.target.value } : s)) })} />
                    <Input className="w-28" placeholder="原价 ¥" value={sku.originalPrice} onChange={(e) => setForm({ ...form, skus: form.skus.map((s, j) => (j === i ? { ...s, originalPrice: e.target.value } : s)) })} />
                    <Input className="w-24" placeholder="库存" value={sku.stock} onChange={(e) => setForm({ ...form, skus: form.skus.map((s, j) => (j === i ? { ...s, stock: Number(e.target.value) || 0 } : s)) })} />
                    <Button size="sm" variant="ghost" onClick={() => setForm({ ...form, skus: form.skus.filter((_, j) => j !== i) })} disabled={form.skus.length <= 1}>
                      删除
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setForm(null)}>
                取消
              </Button>
              <Button onClick={() => void onSave()}>保存商品</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
