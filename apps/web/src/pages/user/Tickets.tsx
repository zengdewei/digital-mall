/** 工单列表 */
import { Link } from 'react-router-dom';
import { TICKET_STATUS_LABELS, TICKET_TYPE_LABELS, type TicketStatus } from '@digital-mall/shared';
import { useTickets } from '../../api/hooks';
import { Badge, Empty, Loading } from '../../components/ui';

export default function UserTickets(): JSX.Element {
  const { data, isLoading } = useTickets();
  if (isLoading) return <Loading />;
  if ((data?.items?.length ?? 0) === 0) return <Empty text="暂无工单，可在订单页提交售后" icon="🎫" />;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">售后工单</h1>
      <div className="overflow-hidden rounded-2xl bg-white shadow-card">
        {data!.items.map((t) => (
          <Link key={t.id} to={`/user/tickets/${t.id}`} className="block border-b border-slate-50 p-4 transition hover:bg-slate-50 last:border-0">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">{t.title}</span>
              <Badge color={t.status === 'closed' ? 'slate' : t.status === 'pending_user' ? 'blue' : 'green'}>{TICKET_STATUS_LABELS[t.status as TicketStatus]}</Badge>
            </div>
            <div className="mt-1 line-clamp-1 text-xs text-slate-400">{t.content}</div>
            <div className="mt-1 text-xs text-slate-400">
              {t.ticketNo} · {TICKET_TYPE_LABELS[t.type as keyof typeof TICKET_TYPE_LABELS] ?? t.type} · {new Date(t.createdAt).toLocaleString()}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
