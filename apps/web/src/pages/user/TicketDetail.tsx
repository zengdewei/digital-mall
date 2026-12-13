/** 工单对话详情 */
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { TICKET_STATUS_LABELS, type TicketStatus } from '@digital-mall/shared';
import { useTicket } from '../../api/hooks';
import { apiPost, apiErrorMessage } from '../../api/client';
import { Badge, Button, Loading, Toast } from '../../components/ui';

export default function TicketDetail(): JSX.Element {
  const { id } = useParams();
  const { data, isLoading, refetch } = useTicket(id);
  const [content, setContent] = useState('');
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  if (isLoading) return <Loading />;
  if (!data) return <div className="py-20 text-center text-slate-400">工单不存在</div>;

  const onReply = async (): Promise<void> => {
    if (!content.trim()) return;
    try {
      await apiPost(`/api/tickets/${data.id}/reply`, { content });
      setContent('');
      void refetch();
    } catch (err) {
      setToast({ msg: apiErrorMessage(err), type: 'error' });
      setTimeout(() => setToast(null), 2200);
    }
  };

  const onClose = async (): Promise<void> => {
    try {
      await apiPost(`/api/tickets/${data.id}/close`);
      void refetch();
    } catch (err) {
      setToast({ msg: apiErrorMessage(err), type: 'error' });
      setTimeout(() => setToast(null), 2200);
    }
  };

  return (
    <div className="space-y-4">
      {toast && <Toast message={toast.msg} type={toast.type} />}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">{data.title}</h1>
        <Badge color={data.status === 'closed' ? 'slate' : 'green'}>{TICKET_STATUS_LABELS[data.status as TicketStatus]}</Badge>
      </div>
      <div className="text-xs text-slate-400">
        工单号：{data.ticketNo} · 提交于 {new Date(data.createdAt).toLocaleString()}
      </div>
      <div className="space-y-3">
        {(data.messages ?? []).map((m) => (
          <div key={m.id} className={`flex ${m.senderType === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${m.senderType === 'user' ? 'bg-brand-600 text-white' : 'bg-white text-slate-700 shadow-card'}`}>
              <div className="mb-1 text-xs opacity-70">{m.senderType === 'admin' ? `客服 · ${m.senderName}` : '我'}</div>
              <div className="whitespace-pre-wrap leading-6">{m.content}</div>
              <div className="mt-1 text-[10px] opacity-60">{new Date(m.createdAt).toLocaleString()}</div>
            </div>
          </div>
        ))}
      </div>
      {data.status !== 'closed' ? (
        <div className="rounded-2xl bg-white p-4 shadow-card">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="回复工单..."
            rows={3}
            className="w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-brand-500"
          />
          <div className="mt-2 flex justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => void onClose()}>
              关闭工单
            </Button>
            <Button size="sm" onClick={() => void onReply()} disabled={!content.trim()}>
              发送回复
            </Button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-slate-100 p-4 text-center text-sm text-slate-400">工单已关闭</div>
      )}
    </div>
  );
}
