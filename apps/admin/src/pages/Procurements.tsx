/** 采购管理：任务列表 + 日志抽屉 + 重试/手动标记交付 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatMoney, formatDateTime, PROCUREMENT_STATUS_LABELS, PROCUREMENT_TASK_STATUS_LABELS } from '@digital-mall/shared';
import { Button, Card, Input, Pagination, Select, StatCard, Table, Td, useFlash } from '../components/ui';
import { ProcurementStatusBadge, ProcurementTaskBadge } from '../components/StatusBadges';

interface ProcurementRow {
  id: string;
  procurementNo: string;
  orderNo?: string;
  supplierName: string | null;
  status: keyof typeof PROCUREMENT_STATUS_LABELS;
  taskStatus?: keyof typeof PROCUREMENT_TASK_STATUS_LABELS;
  costPrice: string;
  quantity: number;
  supplierOrderNo: string | null;
  lastError: string | null;
  failReason: string | null;
  attempts: number;
  createdAt: string;
}

export default function Procurements(): JSX.Element {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [logsFor, setLogsFor] = useState<{ id: string; no: string } | null>(null);
  const flash = useFlash();
  const qc = useQueryClient();
  const { data, isLoading } = useAdminPage<ProcurementRow>('admin-procurements', '/api/admin/procurements', { page, pageSize: 20, status: status || undefined });
  const { data: logs } = useQuery({
    queryKey: ['procurement-logs', logsFor?.id],
    queryFn: () => apiGet<{ id: string; level: string; action: string; message: string; createdAt: string }[]>(`/api/admin/procurements/${logsFor!.id}/logs`),
    enabled: Boolean(logsFor),
  });

  const refresh = (): void => void qc.invalidateQueries({ queryKey: ['admin-procurements'] });

  const onRetry = async (row: ProcurementRow): Promise<void> => {
    try {
      await apiPost(`/api/admin/procurements/${row.id}/retry`);
      flash('已重新发起采购');
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onMarkDelivered = async (row: ProcurementRow): Promise<void> => {
    if (!confirm('确认已从供应商处手动完成采购并到货？')) return;
    try {
      await apiPost(`/api/admin/procurements/${row.id}/mark-delivered`);
      flash('已标记采购完成，系统继续交付流程');
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const failed = data?.items?.filter((r) => r.status === 'failed').length ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <StatCard title="采购单总数" value={data?.total ?? '-'} icon="🛒" />
        <StatCard title="失败采购" value={failed} sub="可重试或人工处理" icon="⚠️" />
        <StatCard title="当前筛选" value={status ? PROCUREMENT_STATUS_LABELS[status as keyof typeof PROCUREMENT_STATUS_LABELS] : '全部'} icon="🔍" />
      </div>
      <Card title="采购任务">
        <div className="mb-3">
          <Select className="max-w-[160px]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            {Object.entries(PROCUREMENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['采购单号', '商城订单', '供应商', '成本', '任务状态', '供应商单号', '时间', '操作']}>
              {data?.items.map((p) => (
                <tr key={p.id} className="border-b border-slate-50 last:border-0">
                  <Td>
                    <button className="font-medium text-brand-600 hover:underline" onClick={() => setLogsFor({ id: p.id, no: p.procurementNo })}>
                      {p.procurementNo}
                    </button>
                    {p.lastError && <div className="max-w-[180px] truncate text-xs text-rose-500">{p.lastError}</div>}
                  </Td>
                  <Td className="text-xs">{p.orderNo}</Td>
                  <Td>{p.supplierName ?? '-'}</Td>
                  <Td>
                    {formatMoney(p.costPrice)} × {p.quantity}
                  </Td>
                  <Td className="space-y-1">
                    <ProcurementStatusBadge status={p.status as never} />
                    {p.taskStatus && <ProcurementTaskBadge status={p.taskStatus as never} />}
                  </Td>
                  <Td className="text-xs text-slate-400">{p.supplierOrderNo ?? '-'}</Td>
                  <Td className="text-xs text-slate-400">{formatDateTime(p.createdAt)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setLogsFor({ id: p.id, no: p.procurementNo })}>
                        日志
                      </Button>
                      {(p.status === 'failed' || p.lastError) && (
                        <Button size="sm" variant="outline" onClick={() => void onRetry(p)}>
                          重试
                        </Button>
                      )}
                      {['awaiting_payment', 'purchasing', 'pending'].includes(String(p.status)) && (
                        <Button size="sm" variant="ghost" onClick={() => void onMarkDelivered(p)}>
                          手动到货
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>

      {logsFor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => setLogsFor(null)}>
          <div className="absolute inset-0 bg-slate-900/50" />
          <div className="relative max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-card" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold">采购日志 · {logsFor.no}</h3>
              <button className="text-slate-400" onClick={() => setLogsFor(null)}>
                ✕
              </button>
            </div>
            <div className="space-y-1 font-mono text-xs">
              {(logs ?? []).map((log) => (
                <div key={log.id} className="flex gap-2 border-b border-slate-50 py-1">
                  <span className="text-slate-400">{formatDateTime(log.createdAt)}</span>
                  <span className={log.level === 'error' ? 'text-rose-600' : log.level === 'warn' ? 'text-amber-600' : 'text-slate-600'}>[{log.action}]</span>
                  <span className="text-slate-600">{log.message}</span>
                </div>
              ))}
              {(logs?.length ?? 0) === 0 && <div className="py-6 text-center text-slate-400">暂无日志</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
