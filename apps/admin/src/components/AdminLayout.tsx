/** 管理后台布局：左侧导航 + 顶部工具栏 */
import { NavLink, Outlet, useNavigate, Navigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAdminAuth } from '../store/auth';
import { apiPost } from '../api/client';
import { cn } from './cn';

interface NavItem {
  to: string;
  label: string;
  icon: string;
  permission?: string;
  end?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV: NavGroup[] = [
  {
    title: '总览',
    items: [{ to: '/dashboard', label: '数据仪表盘', icon: '📊', permission: 'dashboard:view', end: true }],
  },
  {
    title: '商品',
    items: [
      { to: '/products', label: '商品管理', icon: '🛍️', permission: 'product:view' },
      { to: '/categories', label: '分类管理', icon: '🗂️', permission: 'category:manage' },
    ],
  },
  {
    title: '交易',
    items: [
      { to: '/orders', label: '订单管理', icon: '📦', permission: 'order:view' },
      { to: '/coupons', label: '优惠券', icon: '🧧', permission: 'coupon:manage' },
      { to: '/tickets', label: '售后工单', icon: '🎫', permission: 'ticket:manage' },
    ],
  },
  {
    title: '供应商',
    items: [
      { to: '/suppliers', label: '供应商管理', icon: '🏭', permission: 'supplier:view' },
      { to: '/supplier-products', label: '供应商商品', icon: '📋', permission: 'supplier:view' },
      { to: '/mappings', label: '商品映射', icon: '🔗', permission: 'supplier:view' },
      { to: '/sync', label: '商品同步', icon: '🔄', permission: 'sync:manage' },
    ],
  },
  {
    title: '采购与履约',
    items: [
      { to: '/procurements', label: '采购管理', icon: '🛒', permission: 'procurement:view' },
      { to: '/payment-workbench', label: '扫码付款工作台', icon: '💳', permission: 'payment-task:manage' },
      { to: '/deliveries', label: '交付管理', icon: '🚀', permission: 'delivery:manage' },
      { to: '/automation', label: '自动化任务', icon: '🤖', permission: 'automation:view' },
    ],
  },
  {
    title: '财务',
    items: [{ to: '/finance', label: '财务报表', icon: '💰', permission: 'finance:view' }],
  },
  {
    title: '系统',
    items: [
      { to: '/system/settings', label: '系统设置', icon: '⚙️', permission: 'system:manage' },
      { to: '/system/admins', label: '管理员与角色', icon: '👥', permission: 'admin:manage' },
      { to: '/system/logs', label: '操作日志', icon: '📝', permission: 'log:view' },
    ],
  },
];

export function AdminLayout(): JSX.Element {
  const admin = useAdminAuth((s) => s.admin);
  const hasPermission = useAdminAuth((s) => s.hasPermission);
  const navigate = useNavigate();
  const qc = useQueryClient();

  if (!admin) return <Navigate to="/login" replace />;

  const onLogout = async (): Promise<void> => {
    useAdminAuth.getState().setAdmin(null);
    localStorage.removeItem('dm_admin_token');
    void qc.invalidateQueries();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen">
      {/* 侧边栏 */}
      <aside className="w-56 shrink-0 overflow-y-auto bg-slate-900 text-slate-300">
        <div className="flex items-center gap-2 px-5 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-cyan-500 font-bold text-white">D</div>
          <div>
            <div className="text-sm font-bold text-white">数字优选后台</div>
            <div className="text-[10px] text-slate-400">DIGITAL MALL ADMIN</div>
          </div>
        </div>
        <nav className="px-3 pb-6">
          {NAV.map((group) => {
            const visible = group.items.filter((item) => !item.permission || hasPermission(item.permission));
            if (visible.length === 0) return null;
            return (
              <div key={group.title} className="mt-4">
                <div className="px-3 pb-1 text-[11px] uppercase text-slate-500">{group.title}</div>
                {visible.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition',
                        isActive ? 'bg-brand-600 text-white' : 'text-slate-300 hover:bg-slate-800',
                      )
                    }
                  >
                    <span>{item.icon}</span>
                    {item.label}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* 主内容 */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
          <div className="text-sm text-slate-400">多供应商数字商品聚合分销商城 · 管理控制台</div>
          <div className="flex items-center gap-4">
            <NavLink to="/payment-workbench" className="text-sm text-slate-500 hover:text-brand-600">
              💳 付款工作台
            </NavLink>
            <div className="text-sm text-slate-600">
              {admin.realName ?? admin.username}
              <span className="ml-2 rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-600">{admin.roleName}</span>
            </div>
            <button onClick={() => void onLogout()} className="text-sm text-slate-400 hover:text-rose-500">
              退出
            </button>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
