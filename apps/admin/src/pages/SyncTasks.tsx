/** 商品同步：同步任务列表 + 日志 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatDateTime } from '@digital-mall/shared';
import { Button, Card, Pagination, Table, Td, useFlash } from '../components/ui';
import { SyncTaskBadge } from '../components/StatusBadges';

interface SyncTaskRow {
  id: string;
  supplierName?: string;
  type: string;
  status: string;
  total: number;
  createdCount: number;
  updatedCount: number;
  removedCount: number;
  failedCount: number;
  message: string | null;
  createdAt: string;
}

export default function SyncTasks(): JSX.Element {
  const [page, setPage] = useState(1);
  const flash = useFlash();
  const qc = useQueryClient();
  const { data, isLoading } = useAdminPage<SyncTaskRow>('sync-tasks', '/api/admin/sync/tasks', { page, pageSize: 20 });
  const { data: suppliers } = useQuery({
    queryKey: ['sync-suppliers'],
    queryFn: () => apiGet<{ id: string; name: string }[]>('/api/admin/suppliers/all'),
  });

  const onSync = async (supplierId: string, name: string): Promise<void> => {
    try {
      const result = await apiPost<{ result: { created: number; updated: number; removed: number; failed: number } }>(`/api/admin/suppliers/${supplierId}/sync`, { type: 'manual' });
      flash(`「${name}」同步完成：+${result.result.created} ~${result.result.updated} -${result.result.removed} ✗${result.result.failed}`);
      void qc.invalidateQueries({ queryKey: ['sync-tasks'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="手动触发同步"
        extra={
          <div className="flex gap-2">
            {(suppliers ?? []).map((s) => (
              <Button key={s.id} size="sm" variant="outline" onClick={() => void onSync(s.id, s.name)}>
                同步 {s.name}
              </Button>
            ))}
          </div>
        }
      >
        <div className="text-xs text-slate-400">{'定时同步：供应商配置 syncIntervalMinutes > 0 时，系统调度器按周期自动执行（后台每 5 分钟检查一次）。'}</div>
      </Card>

      <Card title="同步任务记录">
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['供应商', '类型', '状态', '总数', '新增', '更新', '下架', '失败', '结果', '时间']}>
              {data?.items.map((t) => (
                <tr key={t.id} className="border-b border-slate-50 last:border-0">
                  <Td>{t.supplierName}</Td>
                  <Td>{{ manual: '手动', scheduled: '定时', full: '全量' }[t.type] ?? t.type}</Td>
                  <Td>
                    <SyncTaskBadge status={t.status as never} />
                  </Td>
                  <Td>{t.total}</Td>
                  <Td className="text-emerald-600">+{t.createdCount}</Td>
                  <Td className="text-sky-600">~{t.updatedCount}</Td>
                  <Td className="text-slate-400">-{t.removedCount}</Td>
                  <Td className={t.failedCount > 0 ? 'text-rose-500' : 'text-slate-400'}>{t.failedCount}</Td>
                  <Td className="max-w-[180px] truncate text-xs text-slate-400">{t.message ?? '-'}</Td>
                  <Td className="text-xs text-slate-400">{formatDateTime(t.createdAt)}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
