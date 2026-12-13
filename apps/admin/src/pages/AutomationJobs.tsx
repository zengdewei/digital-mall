/** 自动化任务（Playwright 服务）：健康状态 + 任务列表 + 手动提交任务 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatDateTime, AUTOMATION_ACTION_LABELS, AUTOMATION_JOB_STATUS_LABELS } from '@digital-mall/shared';
import { Badge, Button, Card, Input, Modal, Pagination, Select, StatCard, Table, Td, useFlash } from '../components/ui';

interface JobRow {
  id: string;
  supplierCode: string | null;
  action: string;
  status: keyof typeof AUTOMATION_JOB_STATUS_LABELS;
  attempts: number;
  error: string | null;
  screenshotUrl: string | null;
  logs: string[];
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}

export default function AutomationJobs(): JSX.Element {
  const [page, setPage] = useState(1);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [detail, setDetail] = useState<JobRow | null>(null);
  const [form, setForm] = useState({ supplierCode: 'nebula', action: 'fetch_products' });
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading } = useAdminPage<JobRow>('automation-jobs', '/api/admin/automation/jobs', { page, pageSize: 20 });
  const { data: health } = useQuery({ queryKey: ['automation-health'], queryFn: () => apiGet<{ online: boolean; message: string; info?: Record<string, unknown> }>('/api/admin/automation/health'), refetchInterval: 30_000 });

  const onSubmit = async (): Promise<void> => {
    try {
      await apiPost('/api/admin/automation/jobs', { ...form, params: {} });
      flash('任务已提交到自动化服务');
      setSubmitOpen(false);
      void qc.invalidateQueries({ queryKey: ['automation-jobs'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <StatCard
          title="自动化服务"
          value={health?.online ? '在线' : '离线'}
          sub={health?.online ? String((health.info as { driver?: string } | undefined)?.driver ?? '') : health?.message.slice(0, 40)}
          icon="🤖"
        />
        <StatCard title="任务总数" value={data?.total ?? '-'} icon="📋" />
        <StatCard title="运行驱动" value={String((health?.info as { driver?: string } | undefined)?.driver ?? '-')} sub="playwright / mock" icon="🌐" />
      </div>

      <Card
        title="自动化任务"
        extra={<Button onClick={() => setSubmitOpen(true)}>+ 提交任务</Button>}
      >
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['任务ID', '供应商', '动作', '状态', '重试', '时间', '操作']}>
              {data?.items.map((j) => (
                <tr key={j.id} className="border-b border-slate-50 last:border-0">
                  <Td className="font-mono text-xs">{j.id.slice(0, 18)}…</Td>
                  <Td>{j.supplierCode ?? '-'}</Td>
                  <Td>{AUTOMATION_ACTION_LABELS[j.action as keyof typeof AUTOMATION_ACTION_LABELS] ?? j.action}</Td>
                  <Td>
                    <Badge color={j.status === 'succeeded' ? 'green' : j.status === 'failed' ? 'red' : j.status === 'running' ? 'blue' : 'slate'}>
                      {AUTOMATION_JOB_STATUS_LABELS[j.status] ?? j.status}
                    </Badge>
                  </Td>
                  <Td>{j.attempts}</Td>
                  <Td className="text-xs text-slate-400">{formatDateTime(j.createdAt)}</Td>
                  <Td>
                    <Button size="sm" variant="outline" onClick={() => setDetail(j)}>
                      详情/日志
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>

      <Modal open={submitOpen} onClose={() => setSubmitOpen(false)} title="提交自动化任务">
        <div className="space-y-3">
          <Input placeholder="供应商编码" value={form.supplierCode} onChange={(e) => setForm({ ...form, supplierCode: e.target.value })} />
          <Select value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })}>
            {Object.entries(AUTOMATION_ACTION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSubmitOpen(false)}>
              取消
            </Button>
            <Button onClick={() => void onSubmit()}>提交任务</Button>
          </div>
        </div>
      </Modal>

      <Modal open={detail !== null} onClose={() => setDetail(null)} title="任务详情与日志" width="max-w-2xl">
        {detail && (
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-2 gap-2 text-slate-500">
              <span>状态：{AUTOMATION_JOB_STATUS_LABELS[detail.status] ?? detail.status}</span>
              <span>重试：{detail.attempts} 次</span>
              <span>开始：{detail.startedAt ? formatDateTime(detail.startedAt) : '-'}</span>
              <span>结束：{detail.finishedAt ? formatDateTime(detail.finishedAt) : '-'}</span>
            </div>
            {detail.error && <div className="rounded-lg bg-rose-50 p-3 text-rose-600">{detail.error}</div>}
            <div className="max-h-64 overflow-y-auto rounded-lg bg-slate-900 p-3 font-mono text-xs text-emerald-300">
              {(detail.logs ?? []).map((line, i) => (
                <div key={i}>{line}</div>
              ))}
              {(detail.logs?.length ?? 0) === 0 && <div className="text-slate-500">暂无日志</div>}
            </div>
            {detail.screenshotUrl && (
              <div>
                <div className="mb-1 text-xs text-slate-500">执行截图</div>
                <img src={detail.screenshotUrl} alt="截图" className="max-h-64 rounded-lg border border-slate-100" />
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
