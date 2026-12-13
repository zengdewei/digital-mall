/** 优惠券管理 */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut, errMsg } from '../api/client';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, Modal, Select, Table, Td, useFlash } from '../components/ui';

interface CouponRow {
  id: string;
  name: string;
  type: string;
  amount: string;
  percent: number | null;
  minAmount: string;
  totalLimit: number;
  usedCount: number;
  perUserLimit: number;
  status: string;
}

export default function Coupons(): JSX.Element {
  const qc = useQueryClient();
  const flash = useFlash();
  const [form, setForm] = useState<{ name: string; type: 'fixed' | 'percent'; amount: string; percent: number; minAmount: string; totalLimit: number; perUserLimit: number } | null>(null);
  const { data } = useQuery({ queryKey: ['admin-coupons'], queryFn: () => apiGet<CouponRow[]>('/api/admin/coupons') });

  const onCreate = async (): Promise<void> => {
    if (!form) return;
    try {
      await apiPost('/api/admin/coupons', form);
      flash('优惠券已创建');
      setForm(null);
      void qc.invalidateQueries({ queryKey: ['admin-coupons'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onToggle = async (row: CouponRow): Promise<void> => {
    try {
      await apiPut(`/api/admin/coupons/${row.id}`, { status: row.status === 'active' ? 'disabled' : 'active' });
      void qc.invalidateQueries({ queryKey: ['admin-coupons'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card title="优惠券管理" extra={<Button onClick={() => setForm({ name: '', type: 'fixed', amount: '5', percent: 90, minAmount: '30', totalLimit: 100, perUserLimit: 1 })}>+ 新增优惠券</Button>}>
        <Table head={['名称', '类型', '面额', '门槛', '总量', '已用', '状态', '操作']}>
          {(data ?? []).map((c) => (
            <tr key={c.id} className="border-b border-slate-50 last:border-0">
              <Td>{c.name}</Td>
              <Td>{c.type === 'fixed' ? '满减' : '折扣'}</Td>
              <Td>{c.type === 'fixed' ? `¥${c.amount}` : `${100 - (c.percent ?? 100)}% 折扣`}</Td>
              <Td>满 ¥{c.minAmount}</Td>
              <Td>{c.totalLimit}</Td>
              <Td>{c.usedCount}</Td>
              <Td>
                <span className={c.status === 'active' ? 'text-emerald-600' : 'text-slate-400'}>{c.status === 'active' ? '生效中' : '已停用'}</span>
              </Td>
              <Td>
                <Button size="sm" variant="ghost" onClick={() => void onToggle(c)}>
                  {c.status === 'active' ? '停用' : '启用'}
                </Button>
              </Td>
            </tr>
          ))}
        </Table>
        {(data?.length ?? 0) === 0 && <div className="py-8 text-center text-sm text-slate-400">暂无优惠券</div>}
      </Card>

      <Modal open={form !== null} onClose={() => setForm(null)} title="新增优惠券">
        {form && (
          <div className="space-y-3">
            <Input placeholder="优惠券名称" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as 'fixed' | 'percent' })}>
              <option value="fixed">满减（固定金额）</option>
              <option value="percent">折扣（百分比）</option>
            </Select>
            {form.type === 'fixed' ? (
              <Input placeholder="优惠金额 ¥" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            ) : (
              <Input type="number" placeholder="折扣百分比（如 95 表示 95 折）" value={form.percent} onChange={(e) => setForm({ ...form, percent: Number(e.target.value) || 100 })} />
            )}
            <Input placeholder="使用门槛 ¥" value={form.minAmount} onChange={(e) => setForm({ ...form, minAmount: e.target.value })} />
            <div className="flex gap-2">
              <Input type="number" placeholder="发放总量（0 不限）" value={form.totalLimit} onChange={(e) => setForm({ ...form, totalLimit: Number(e.target.value) || 0 })} />
              <Input type="number" placeholder="每人限领" value={form.perUserLimit} onChange={(e) => setForm({ ...form, perUserLimit: Number(e.target.value) || 1 })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setForm(null)}>
                取消
              </Button>
              <Button onClick={() => void onCreate()} disabled={!form.name}>
                创建
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
