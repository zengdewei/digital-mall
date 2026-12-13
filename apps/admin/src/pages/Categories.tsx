/** 分类管理：树形列表 + 新增/编辑/删除 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, apiDelete, errMsg } from '../api/client';
import type { CategoryDTO } from '@digital-mall/shared';
import { Button, Card, Input, Modal, Select, useFlash } from '../components/ui';

export default function Categories(): JSX.Element {
  const qc = useQueryClient();
  const flash = useFlash();
  const { data } = useQuery({ queryKey: ['admin-categories'], queryFn: () => apiGet<CategoryDTO[]>('/api/admin/categories') });
  const [form, setForm] = useState<{ id?: string; name: string; slug: string; parentId: string; icon: string; sort: number } | null>(null);

  const flat = (cats: CategoryDTO[], parent: CategoryDTO | null = null, depth = 0): { cat: CategoryDTO; depth: number }[] =>
    cats.flatMap((c) => [{ cat: c, depth }, ...flat(c.children ?? [], c, depth + 1)]);

  const onSave = async (): Promise<void> => {
    if (!form) return;
    try {
      const body = { name: form.name, slug: form.slug, parentId: form.parentId || null, icon: form.icon || null, sort: form.sort };
      if (form.id) await apiPut(`/api/admin/categories/${form.id}`, body);
      else await apiPost('/api/admin/categories', body);
      flash('保存成功');
      setForm(null);
      void qc.invalidateQueries({ queryKey: ['admin-categories'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onDelete = async (cat: CategoryDTO): Promise<void> => {
    if (!confirm(`确认删除分类「${cat.name}」？`)) return;
    try {
      await apiDelete(`/api/admin/categories/${cat.id}`);
      flash('已删除');
      void qc.invalidateQueries({ queryKey: ['admin-categories'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="商品分类"
        extra={
          <Button onClick={() => setForm({ name: '', slug: '', parentId: '', icon: '', sort: 0 })}>+ 新增分类</Button>
        }
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-xs text-slate-400">
              <th className="px-3 py-2">分类</th>
              <th className="px-3 py-2">Slug</th>
              <th className="px-3 py-2">商品数</th>
              <th className="px-3 py-2">排序</th>
              <th className="px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {flat(data ?? []).map(({ cat, depth }) => (
              <tr key={cat.id} className="border-b border-slate-50 last:border-0">
                <td className="px-3 py-2.5" style={{ paddingLeft: 12 + depth * 24 }}>
                  {cat.icon} {cat.name}
                </td>
                <td className="px-3 py-2.5 text-slate-400">{cat.slug}</td>
                <td className="px-3 py-2.5">{cat.productCount}</td>
                <td className="px-3 py-2.5">{cat.sort}</td>
                <td className="px-3 py-2.5">
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setForm({ id: cat.id, name: cat.name, slug: cat.slug, parentId: cat.parentId ?? '', icon: cat.icon ?? '', sort: cat.sort })}>
                      编辑
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => void onDelete(cat)}>
                      删除
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Modal open={form !== null} onClose={() => setForm(null)} title={form?.id ? '编辑分类' : '新增分类'}>
        {form && (
          <div className="space-y-3">
            <Input placeholder="分类名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input placeholder="slug（小写字母-数字）" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
            <Select value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
              <option value="">作为顶级分类</option>
              {(data ?? []).filter((c) => c.id !== form.id).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <div className="flex gap-2">
              <Input placeholder="图标 emoji" value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} className="w-28" />
              <Input type="number" placeholder="排序值" value={form.sort} onChange={(e) => setForm({ ...form, sort: Number(e.target.value) || 0 })} className="w-28" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setForm(null)}>
                取消
              </Button>
              <Button onClick={() => void onSave()}>保存</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
