/** 用户中心布局 */
import { NavLink, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../../store/auth';
import { cn } from '../../components/cn';

const MENU = [
  { to: '/user', label: '个人资料', icon: '👤', end: true },
  { to: '/user/orders', label: '我的订单', icon: '📦' },
  { to: '/user/refunds', label: '退款/售后', icon: '↩️' },
  { to: '/user/tickets', label: '售后工单', icon: '🎫' },
  { to: '/user/coupons', label: '我的优惠券', icon: '🧧' },
  { to: '/user/transactions', label: '账户流水', icon: '📒' },
  { to: '/user/notifications', label: '消息通知', icon: '🔔' },
];

export function UserLayout(): JSX.Element {
  const user = useAuth((s) => s.user);
  const navigate = useNavigate();

  if (!user) {
    return <Navigate to="/login?redirect=/user" replace />;
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-[220px_1fr]">
      <aside className="h-fit rounded-2xl bg-white p-4 shadow-card">
        <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-lg font-bold text-brand-600">
            {(user.nickname ?? user.username).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-slate-700">{user.nickname ?? user.username}</div>
            <div className="text-xs text-slate-400">余额 ¥{user.balance}</div>
          </div>
        </div>
        <nav className="space-y-1">
          {MENU.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn('flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition', isActive ? 'bg-brand-50 font-medium text-brand-600' : 'text-slate-600 hover:bg-slate-50')
              }
            >
              <span>{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
          <button
            onClick={() => {
              useAuth.getState().logout();
              navigate('/');
            }}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-400 hover:bg-slate-50"
          >
            <span>🚪</span> 退出登录
          </button>
        </nav>
      </aside>
      <section className="min-w-0">
        <Outlet />
      </section>
    </div>
  );
}
