/** 商品映射管理：商城商品 <-> 供应商商品映射（多供应商） */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, apiDelete, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { Button, Card, Input, Modal, Pagination, Select, Table, Td, useFlash } from '../components/ui';

interface MappingRow {
  id: string;
  productName?: string;
  supplierName?: string;
  supplierProductTitle?: string;
  supplierProductId: string;
  costPrice: string;
  supplierStock: number;
  supplierStatus: string;
  priority: number;
  enabled: boolean;
  lastSyncedAt: string | null;
}

interface ProductOption {
  id: string;
  name: string;
}

interface SupplierOption {
  id: string;
  name: string;
}

export default function Mappings(): JSX.Element {
  const [page, setPage] = useState(1);
  const [productId, setProductId] = useState('');
  const [form, setForm] = useState<{ productId: string; skuId: string; supplierId: string; supplierProductId: string; costPrice: string; priority: number } | null>(null);
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading } = useAdminPage<MappingRow>('mappings', '/api/admin/mappings', { page, pageSize: 20, productId: productId || undefined });
  const { data: products } = useQuery({ queryKey: ['mapping-products'], queryFn: () => apiGet<{ items: ProductOption[] }>('/api/admin/products', { page: 1, pageSize: 100 }) });
  const { data: suppliers } = useQuery({ queryKey: ['mapping-suppliers'], queryFn: () => apiGet<SupplierOption[]>('/api/admin/suppliers/all') });

  const refresh = (): void => void qc.invalidateQueries({ queryKey: ['mappings'] });

  const onCreate = async (): Promise<void> => {
    if (!form) return;
    try {
      await apiPost('/api/admin/mappings', { ...form, skuId: form.skuId || null });
      flash('映射已创建');
      setForm(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onToggle = async (row: MappingRow): Promise<void> => {
    try {
      await apiPut(`/api/admin/mappings/${row.id}`, { enabled: !row.enabled });
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onDelete = async (row: MappingRow): Promise<void> => {
    if (!confirm('确认删除该映射？')) return;
    try {
      await apiDelete(`/api/admin/mappings/${row.id}`);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="商品映射（一个商城商品可映射多个供应商商品，自动采购按评分路由）"
        extra={<Button onClick={() => setForm({ productId: '', skuId: '', supplierId: '', supplierProductId: '', costPrice: '', priority: 5 })}>+ 新增映射</Button>}
      >
        <div className="mb-3">
          <Input className="max-w-xs" placeholder="按商城商品 ID 过滤（可选）" value={productId} onChange={(e) => setProductId(e.target.value)} />
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['商城商品', '供应商', '供应商商品', '成本价', '供应商库存', '状态', '优先级', '操作']}>
              {data?.items.map((m) => (
                <tr key={m.id} className="border-b border-slate-50 last:border-0">
                  <Td className="max-w-[180px] truncate">{m.productName ?? m.id}</Td>
                  <Td>{m.supplierName}</Td>
                  <Td>
                    <div className="max-w-[180px] truncate">{m.supplierProductTitle ?? m.supplierProductId}</div>
                    <div className="text-xs text-slate-400">{m.supplierProductId}</div>
                  </Td>
                  <Td>¥{m.costPrice}</Td>
                  <Td>{m.supplierStock}</Td>
                  <Td>
                    <span className={m.enabled ? 'text-emerald-600' : 'text-slate-400'}>{m.enabled ? '启用' : '停用'}</span>
                    <span className={`ml-1 text-xs ${m.supplierStatus === 'active' ? 'text-slate-400' : 'text-rose-500'}`}>/{m.supplierStatus}</span>
                  </Td>
                  <Td>{m.priority}</Td>
                  <Td>
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => void onToggle(m)}>
                        {m.enabled ? '停用' : '启用'}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => void onDelete(m)}>
                        删除
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>

      <Modal open={form !== null} onClose={() => setForm(null)} title="新增商品映射">
        {form && (
          <div className="space-y-3">
            <Select value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}>
              <option value="">选择商城商品</option>
              {(products?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Input placeholder="SKU ID（可选，留空匹配默认规格）" value={form.skuId} onChange={(e) => setForm({ ...form, skuId: e.target.value })} />
            <Select value={form.supplierId} onChange={(e) => setForm({ ...form, supplierId: e.target.value })}>
              <option value="">选择供应商</option>
              {(suppliers ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Input placeholder="供应商商品 ID" value={form.supplierProductId} onChange={(e) => setForm({ ...form, supplierProductId: e.target.value })} />
            <div className="flex gap-2">
              <Input placeholder="采购成本价 ¥" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} />
              <Input type="number" placeholder="优先级" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) || 0 })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setForm(null)}>
                取消
              </Button>
              <Button onClick={() => void onCreate()} disabled={!form.productId || !form.supplierId || !form.supplierProductId || !form.costPrice}>
                创建映射
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
