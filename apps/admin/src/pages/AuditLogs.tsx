/** 操作审计日志 */
import { useState } from 'react';
import { apiGet } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatDateTime } from '@digital-mall/shared';
import { Card, Input, Pagination, Table, Td } from '../components/ui';

interface AuditRow {
  id: string;
  adminName: string | null;
  action: string;
  module: string;
  targetId: string | null;
  detail: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export default function AuditLogs(): JSX.Element {
  const [page, setPage] = useState(1);
  const [module, setModule] = useState('');
  const { data, isLoading } = useAdminPage<AuditRow>('audit-logs', '/api/admin/system/logs', { page, pageSize: 30, module: module || undefined });

  return (
    <div className="space-y-4">
      <Card title="操作日志">
        <div className="mb-3">
          <Input className="max-w-[160px]" placeholder="模块过滤（如 product）" value={module} onChange={(e) => setModule(e.target.value)} />
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['时间', '操作人', '模块', '动作', '目标', '详情']}>
              {data?.items.map((l) => (
                <tr key={l.id} className="border-b border-slate-50 last:border-0">
                  <Td className="whitespace-nowrap text-xs text-slate-400">{formatDateTime(l.createdAt)}</Td>
                  <Td>{l.adminName ?? '-'}</Td>
                  <Td>{l.module}</Td>
                  <Td>{l.action}</Td>
                  <Td className="text-xs text-slate-400">{l.targetId ?? '-'}</Td>
                  <Td className="max-w-[280px] truncate text-xs text-slate-400">{l.detail ? JSON.stringify(l.detail) : '-'}</Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 30} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
