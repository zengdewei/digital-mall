/**
 * 扫码付款工作台（重点功能）：
 * 待付款任务卡片队列：二维码展示 + 有效期倒计时 + 确认付款 + 凭证上传 + 刷新二维码 + 状态筛选 + 记录列表
 */
import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMoney, formatDateTime, PAYMENT_TASK_STATUS_LABELS, PAYMENT_TASK_ACTIVE_STATUSES } from '@digital-mall/shared';
import { apiGet, apiPost, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { Badge, Button, Card, Input, Modal, Pagination, Select, StatCard, Table, Td, Textarea, useFlash } from '../components/ui';
import { PaymentTaskBadge } from '../components/StatusBadges';

interface PaymentTaskRow {
  id: string;
  paymentNo: string;
  procurementNo?: string;
  orderNo?: string;
  supplierName?: string;
  amount: string;
  qrCodeUrl: string | null;
  qrContent: string | null;
  status: keyof typeof PAYMENT_TASK_STATUS_LABELS;
  expireAt: string | null;
  paidAt: string | null;
  payerAccount: string | null;
  evidenceUrl: string | null;
  operatorName: string | null;
  remark: string | null;
  createdAt: string;
}

function Countdown({ expireAt }: { expireAt: string | null }): JSX.Element {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!expireAt) return <span className="text-slate-400">无期限</span>;
  const diff = new Date(expireAt).getTime() - now;
  if (diff <= 0) return <span className="text-rose-500">已过期</span>;
  const m = Math.floor(diff / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  return (
    <span className={m < 3 ? 'text-rose-500' : 'text-slate-500'}>
      {m}:{String(s).padStart(2, '0')}
    </span>
  );
}

export default function PaymentWorkbench(): JSX.Element {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [confirming, setConfirming] = useState<PaymentTaskRow | null>(null);
  const [evidence, setEvidence] = useState({ evidenceUrl: '', payerAccount: '', remark: '' });
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading, refetch } = useAdminPage<PaymentTaskRow>('payment-tasks', '/api/admin/payment-tasks', { page, pageSize: 24, status: status || undefined }, true);
  const activeCount = useQuery({
    queryKey: ['payment-tasks-active-count'],
    queryFn: () => apiGet<{ items: PaymentTaskRow[]; total: number }>('/api/admin/payment-tasks', { status: PAYMENT_TASK_ACTIVE_STATUSES.join(','), page: 1, pageSize: 1 }),
    refetchInterval: 15_000,
  });

  const refresh = (): void => {
    void qc.invalidateQueries({ queryKey: ['payment-tasks'] });
    void refetch();
  };

  const onConfirm = async (): Promise<void> => {
    if (!confirming) return;
    try {
      await apiPost(`/api/admin/payment-tasks/${confirming.id}/confirm`, {
        evidenceUrl: evidence.evidenceUrl || undefined,
        payerAccount: evidence.payerAccount || undefined,
        remark: evidence.remark || undefined,
      });
      flash(`付款任务 ${confirming.paymentNo} 已确认，系统继续查询供应商订单状态`);
      setConfirming(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onRefreshQr = async (task: PaymentTaskRow): Promise<void> => {
    try {
      await apiPost(`/api/admin/payment-tasks/${task.id}/refresh-qr`);
      flash('二维码已刷新，有效期 15 分钟');
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onUploadEvidence = async (taskId: string, file: File): Promise<void> => {
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch('/api/assets/upload', { method: 'POST', body: form });
      const json = (await resp.json()) as { data?: { url?: string }; message?: string };
      if (!json.data?.url) throw new Error(json.message ?? '上传失败');
      await apiPost(`/api/admin/payment-tasks/${taskId}/evidence`, { evidenceUrl: json.data.url });
      flash('凭证已提交（待复核状态），请点击"确认已付款"完成确认');
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const activeTasks = (data?.items ?? []).filter((t) => (PAYMENT_TASK_ACTIVE_STATUSES as string[]).includes(String(t.status)));

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-4">
        <StatCard title="待处理付款任务" value={activeCount.data?.total ?? '-'} sub="需要人工扫码付款" icon="💳" />
        <StatCard title="本页待处理" value={activeTasks.length} icon="⏳" />
        <StatCard title="状态筛选" value={status ? PAYMENT_TASK_STATUS_LABELS[status as keyof typeof PAYMENT_TASK_STATUS_LABELS] : '全部'} icon="🔍" />
      </div>

      <Card
        title="付款任务队列（扫码付款后点击确认，系统自动继续采购流程）"
        extra={
          <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            {Object.entries(PAYMENT_TASK_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        }
      >
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : activeTasks.length === 0 ? (
          <div className="py-14 text-center text-sm text-slate-400">当前没有待处理的付款任务</div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            {activeTasks.map((task) => (
              <div key={task.id} className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <PaymentTaskBadge status={task.status as never} />
                  <span className="text-xs text-slate-400">
                    剩余 <Countdown expireAt={task.expireAt} />
                  </span>
                </div>
                <div className="text-center">
                  <div className="text-xl font-bold text-rose-600">{formatMoney(task.amount)}</div>
                  <div className="mt-1 text-xs text-slate-400">{task.supplierName}</div>
                </div>
                <div className="mx-auto mt-3 w-40 rounded-lg bg-white p-2 shadow-card">
                  {task.qrCodeUrl ? <img src={task.qrCodeUrl} alt="付款二维码" className="w-full" /> : <div className="py-8 text-center text-xs text-slate-400">二维码生成中</div>}
                </div>
                <div className="mt-3 space-y-1 text-xs text-slate-500">
                  <div className="flex justify-between">
                    <span>采购单</span>
                    <span>{task.procurementNo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>商城订单</span>
                    <span className="max-w-[130px] truncate">{task.orderNo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>付款任务号</span>
                    <span>{task.paymentNo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>创建时间</span>
                    <span>{formatDateTime(task.createdAt)}</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-col gap-1.5">
                  <Button size="sm" onClick={() => { setConfirming(task); setEvidence({ evidenceUrl: task.evidenceUrl ?? '', payerAccount: task.payerAccount ?? '', remark: task.remark ?? '' }); }}>
                    ✅ 我已完成扫码付款
                  </Button>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => void onRefreshQr(task)}>
                      刷新二维码
                    </Button>
                    <label className="flex-1 cursor-pointer rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-xs text-slate-600 hover:border-brand-500">
                      上传凭证
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void onUploadEvidence(task.id, f);
                        }}
                      />
                    </label>
                  </div>
                </div>
                {task.evidenceUrl && <div className="mt-2 text-xs text-emerald-600">已提交凭证 ✓（{task.operatorName ?? '-'}）</div>}
              </div>
            ))}
          </div>
        )}
        <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 24} total={data?.total ?? 0} onChange={setPage} />
      </Card>

      <Card title="付款任务记录">
        <Table head={['付款任务号', '供应商', '采购单', '订单', '金额', '状态', '操作人', '付款时间']}>
          {data?.items.filter((t) => !(PAYMENT_TASK_ACTIVE_STATUSES as string[]).includes(String(t.status))).map((t) => (
            <tr key={t.id} className="border-b border-slate-50 last:border-0">
              <Td>{t.paymentNo}</Td>
              <Td>{t.supplierName}</Td>
              <Td className="text-xs">{t.procurementNo}</Td>
              <Td className="text-xs">{t.orderNo}</Td>
              <Td className="font-semibold">{formatMoney(t.amount)}</Td>
              <Td>
                <PaymentTaskBadge status={t.status as never} />
              </Td>
              <Td className="text-xs">{t.operatorName ?? '-'}</Td>
              <Td className="text-xs text-slate-400">{t.paidAt ? formatDateTime(t.paidAt) : '-'}</Td>
            </tr>
          ))}
        </Table>
        {data?.items.filter((t) => !(PAYMENT_TASK_ACTIVE_STATUSES as string[]).includes(String(t.status))).length === 0 && (
          <div className="py-8 text-center text-sm text-slate-400">暂无已完成/失败的付款任务</div>
        )}
      </Card>

      {/* 确认付款弹窗 */}
      <Modal open={confirming !== null} onClose={() => setConfirming(null)} title="确认已完成付款">
        {confirming && (
          <div className="space-y-3">
            <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
              请先使用<b>指定的收款账户</b>扫码完成付款，再点击确认。确认后系统将向供应商查询订单状态并自动继续采购与交付流程。
            </div>
            <div className="text-sm text-slate-600">
              付款任务：<b>{confirming.paymentNo}</b> · 金额 <b className="text-rose-600">{formatMoney(confirming.amount)}</b> · 供应商 {confirming.supplierName}
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">付款凭证图片 URL（可选，可在工作台上传）</label>
              <Input value={evidence.evidenceUrl} onChange={(e) => setEvidence({ ...evidence, evidenceUrl: e.target.value })} placeholder="https://..." />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">付款账户（可选）</label>
              <Input value={evidence.payerAccount} onChange={(e) => setEvidence({ ...evidence, payerAccount: e.target.value })} placeholder="如：微信 ××6666" />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-500">备注</label>
              <Textarea rows={2} value={evidence.remark} onChange={(e) => setEvidence({ ...evidence, remark: e.target.value })} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConfirming(null)}>
                取消
              </Button>
              <Button variant="success" onClick={() => void onConfirm()}>
                确认已付款
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-400">
        工作流程：系统向供应商提交采购 → 供应商返回收款二维码 → 本工作台展示二维码 → 管理员扫码付款 → 点击「确认已付款」（可附凭证）→ 系统查询供应商订单状态 → 自动获取交付内容并交付给用户。
      </div>
    </div>
  );
}
