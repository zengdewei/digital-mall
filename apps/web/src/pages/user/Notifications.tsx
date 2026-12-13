/** 消息通知 */
import { useNavigate } from 'react-router-dom';
import { useNotifications, useMarkNotifications } from '../../api/hooks';
import { Badge, Button, Empty, Loading } from '../../components/ui';

export default function Notifications(): JSX.Element {
  const { data, isLoading } = useNotifications();
  const mark = useMarkNotifications();
  const navigate = useNavigate();

  if (isLoading) return <Loading />;
  if ((data?.items?.length ?? 0) === 0) return <Empty text="暂无消息" icon="🔔" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-800">
          消息通知 {data!.unread > 0 && <Badge color="red">{data!.unread} 未读</Badge>}
        </h1>
        <Button variant="ghost" size="sm" onClick={() => mark.mutate({ all: true })}>
          全部已读
        </Button>
      </div>
      <div className="overflow-hidden rounded-2xl bg-white shadow-card">
        {data!.items.map((n) => (
          <button
            key={n.id}
            onClick={() => {
              mark.mutate({ ids: [n.id] });
              if (n.orderId) navigate(`/user/orders/${n.orderId}`);
            }}
            className="block w-full border-b border-slate-50 p-4 text-left transition hover:bg-slate-50 last:border-0"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">
                {!n.read && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-rose-500" />}
                {n.title}
              </span>
              <span className="text-xs text-slate-400">{new Date(n.createdAt).toLocaleString()}</span>
            </div>
            <div className="mt-1 text-xs leading-5 text-slate-500">{n.content}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
