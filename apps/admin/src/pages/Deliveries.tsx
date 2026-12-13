/** 交付管理：交付记录 + 详情（含内容）+ 重新交付 + 人工交付 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatDateTime, DELIVERY_TYPE_LABELS } from '@digital-mall/shared';
import { Button, Card, Input, Modal, Pagination, Select, Table, Td, Textarea, useFlash } from '../components/ui';
import { DeliveryStatusBadge } from '../components/StatusBadges';

interface DeliveryRow {
  id: string;
  deliveryNo: string;
  orderId: string;
  orderItemId: string;
  type: keyof typeof DELIVERY_TYPE_LABELS;
  status: string;
  method: string;
  operatorName: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export default function Deliveries(): JSX.Element {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [detail, setDetail] = useState<{ content: string | null; row: DeliveryRow; logs: { action: string; message: string; createdAt: string }[] } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({ orderId: '', orderItemId: '', type: 'text', content: '' });
  const [redeliverContent, setRedeliverContent] = useState('');
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading } = useAdminPage<DeliveryRow>('deliveries', '/api/admin/deliveries', { page, pageSize: 20, status: status || undefined });
  const { data: detailData, refetch: refetchDetail } = useQuery({
    queryKey: ['delivery-detail', detail?.row.id],
    queryFn: () => apiGet<{ content: string | null; logs: { action: string; message: string; createdAt: string }[] }>(`/api/admin/deliveries/${detail!.row.id}`),
    enabled: Boolean(detail),
  });

  const refresh = (): void => void qc.invalidateQueries({ queryKey: ['deliveries'] });

  const onRedeliver = async (): Promise<void> => {
    if (!detail) return;
    try {
      await apiPost(`/api/admin/deliveries/${detail.row.id}/redeliver`, redeliverContent ? { content: redeliverContent } : {});
      flash('重新交付成功');
      setRedeliverContent('');
      void refetchDetail();
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onManualDeliver = async (): Promise<void> => {
    try {
      await apiPost('/api/admin/deliveries/manual', manual);
      flash('人工交付成功，订单将自动完成');
      setManualOpen(false);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card
        title="交付管理"
        extra={<Button onClick={() => setManualOpen(true)}>+ 人工交付</Button>}
      >
        <div className="mb-3">
          <Select className="max-w-[150px]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            <option value="delivered">已交付</option>
            <option value="failed">失败</option>
            <option value="pending">待交付</option>
          </Select>
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <Table head={['交付单号', '类型', '方式', '状态', '操作人', '交付时间', '操作']}>
              {data?.items.map((d) => (
                <tr key={d.id} className="border-b border-slate-50 last:border-0">
                  <Td>
                    <button
                      className="font-medium text-brand-600 hover:underline"
                      onClick={() => {
                        setDetail({ row: d, content: null, logs: [] });
                        void refetchDetail();
                      }}
                    >
                      {d.deliveryNo}
                    </button>
                    <div className="text-xs text-slate-400">{d.orderId.slice(0, 18)}…</div>
                  </Td>
                  <Td>{DELIVERY_TYPE_LABELS[d.type] ?? d.type}</Td>
                  <Td>{d.method === 'manual' ? '人工' : '自动'}</Td>
                  <Td>
                    <DeliveryStatusBadge status={d.status as never} />
                  </Td>
                  <Td className="text-xs">{d.operatorName ?? '系统'}</Td>
                  <Td className="text-xs text-slate-400">{d.deliveredAt ? formatDateTime(d.deliveredAt) : '-'}</Td>
                  <Td>
                    <Button size="sm" variant="outline" onClick={() => setDetail({ row: d, content: null, logs: [] })}>
                      查看/重新交付
                    </Button>
                  </Td>
                </tr>
              ))}
            </Table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>

      {/* 交付详情弹窗 */}
      <Modal open={detail !== null} onClose={() => setDetail(null)} title={`交付详情 · ${detail?.row.deliveryNo ?? ''}`} width="max-w-2xl">
        {detail && (
          <div className="space-y-3">
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-sm">{detailData?.content ?? '（加载中或无文本内容）'}</pre>
            <div>
              <label className="mb-1 block text-xs text-slate-500">重新交付：填写新内容将直接覆盖；留空点击按钮则自动重新拉取（供应商/卡密）</label>
              <Textarea rows={3} value={redeliverContent} onChange={(e) => setRedeliverContent(e.target.value)} placeholder="新的交付内容（可选）" />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => void onRedeliver()}>
                🔄 重新交付
              </Button>
            </div>
            <div className="border-t border-slate-100 pt-2">
              <div className="mb-1 text-xs font-semibold text-slate-500">交付日志</div>
              {(detailData?.logs ?? []).map((l, i) => (
                <div key={i} className="py-0.5 text-xs text-slate-500">
                  {formatDateTime(l.createdAt)} [{l.action}] {l.message}
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>

      {/* 人工交付弹窗 */}
      <Modal open={manualOpen} onClose={() => setManualOpen(false)} title="人工交付（手动发货兜底）">
        <div className="space-y-3">
          <Input placeholder="商城订单 ID（从订单详情复制）" value={manual.orderId} onChange={(e) => setManual({ ...manual, orderId: e.target.value })} />
          <Input placeholder="订单明细 ID（从订单详情复制）" value={manual.orderItemId} onChange={(e) => setManual({ ...manual, orderItemId: e.target.value })} />
          <Select value={manual.type} onChange={(e) => setManual({ ...manual, type: e.target.value })}>
            <option value="text">文本/账号</option>
            <option value="card">卡密</option>
            <option value="file">文件链接</option>
          </Select>
          <Textarea rows={4} placeholder="交付内容（卡密可多行）" value={manual.content} onChange={(e) => setManual({ ...manual, content: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setManualOpen(false)}>
              取消
            </Button>
            <Button onClick={() => void onManualDeliver()} disabled={!manual.orderId || !manual.orderItemId || !manual.content}>
              确认交付
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
