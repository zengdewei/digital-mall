/** 售后工单管理：列表 + 对话回复 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, errMsg } from '../api/client';
import { formatDateTime, TICKET_STATUS_LABELS } from '@digital-mall/shared';
import { Badge, Button, Card, Input, Modal, Select, Textarea, useFlash } from '../components/ui';

interface TicketRow {
  id: string;
  ticketNo: string;
  title: string;
  status: string;
  type: string;
  createdAt: string;
}

interface TicketDetail {
  id: string;
  ticketNo: string;
  title: string;
  status: string;
  messages: { id: string; senderType: string; senderName: string; content: string; createdAt: string }[];
}

export default function Tickets(): JSX.Element {
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [reply, setReply] = useState('');
  const flash = useFlash();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['admin-tickets', status, q],
    queryFn: () => apiGet<{ items: TicketRow[]; total: number }>('/api/admin/tickets', { status: status || undefined, q: q || undefined, page: 1, pageSize: 50 }),
  });
  const { data: detailData, refetch: refetchDetail } = useQuery({
    queryKey: ['admin-ticket', detail?.id],
    queryFn: () => apiGet<TicketDetail>(`/api/admin/tickets/${detail!.id}`),
    enabled: Boolean(detail),
  });

  const onReply = async (): Promise<void> => {
    if (!detail || !reply.trim()) return;
    try {
      await apiPost(`/api/admin/tickets/${detail.id}/reply`, { content: reply });
      setReply('');
      void refetchDetail();
      void qc.invalidateQueries({ queryKey: ['admin-tickets'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onCloseTicket = async (): Promise<void> => {
    if (!detail) return;
    try {
      await apiPost(`/api/admin/tickets/${detail.id}/close`);
      void refetchDetail();
      void qc.invalidateQueries({ queryKey: ['admin-tickets'] });
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <Card title="售后工单">
        <div className="mb-3 flex gap-2">
          <Input className="max-w-xs" placeholder="搜索工单标题" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select className="max-w-[140px]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            {Object.entries(TICKET_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <div className="space-y-2">
            {(data?.items ?? []).map((t) => (
              <button
                key={t.id}
                onClick={() => setDetail({ ...t, messages: [] })}
                className="flex w-full items-center justify-between rounded-lg border border-slate-100 px-3 py-2.5 text-left transition hover:border-brand-200"
              >
                <div>
                  <div className="text-sm font-medium text-slate-700">{t.title}</div>
                  <div className="text-xs text-slate-400">
                    {t.ticketNo} · {formatDateTime(t.createdAt)}
                  </div>
                </div>
                <Badge color={t.status === 'closed' ? 'slate' : t.status === 'pending_user' ? 'blue' : 'green'}>{TICKET_STATUS_LABELS[t.status as keyof typeof TICKET_STATUS_LABELS]}</Badge>
              </button>
            ))}
            {(data?.items?.length ?? 0) === 0 && <div className="py-8 text-center text-sm text-slate-400">暂无工单</div>}
          </div>
        )}
      </Card>

      <Modal open={detail !== null} onClose={() => setDetail(null)} title={detail ? `工单：${detail.title}` : ''} width="max-w-2xl">
        {detail && (
          <div className="space-y-3">
            <div className="max-h-[320px] space-y-2 overflow-y-auto">
              {(detailData?.messages ?? []).map((m) => (
                <div key={m.id} className={`flex ${m.senderType === 'admin' ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${m.senderType === 'admin' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'}`}>
                    <div className="mb-0.5 text-[10px] opacity-70">
                      {m.senderName} · {formatDateTime(m.createdAt)}
                    </div>
                    <div className="whitespace-pre-wrap leading-5">{m.content}</div>
                  </div>
                </div>
              ))}
              {(detailData?.messages?.length ?? 0) === 0 && <div className="py-4 text-center text-xs text-slate-400">加载对话中...</div>}
            </div>
            {detail.status !== 'closed' && (
              <>
                <Textarea rows={3} placeholder="回复用户..." value={reply} onChange={(e) => setReply(e.target.value)} />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => void onCloseTicket()}>
                    关闭工单
                  </Button>
                  <Button onClick={() => void onReply()} disabled={!reply.trim()}>
                    发送回复
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
