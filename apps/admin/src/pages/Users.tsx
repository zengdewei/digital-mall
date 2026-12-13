/** 用户管理：列表 + 详情抽屉（订单/流水/状态/备注/标签/余额调整） */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiPut, apiPost, errMsg } from '../api/client';
import { useAdminPage } from '../api/hooks';
import { formatMoney } from '@digital-mall/shared';
import { Button, Card, Drawer, Input, Pagination, Select, StatCard, Td, Textarea, useFlash } from '../components/ui';
import { UserStatusBadge } from '../components/StatusBadges';

interface AdminUser {
  id: string;
  username: string;
  email: string | null;
  phone: string | null;
  nickname: string | null;
  status: string;
  balance: string;
  remark: string | null;
  tags: string[];
  lastLoginAt: string | null;
  createdAt: string;
}

export default function Users(): JSX.Element {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [detail, setDetail] = useState<AdminUser | null>(null);
  const [edit, setEdit] = useState({ remark: '', tags: '', balanceDelta: '' });
  const flash = useFlash();
  const qc = useQueryClient();
  const { data, isLoading } = useAdminPage<AdminUser>('admin-users', '/api/admin/users', { page, pageSize: 20, q: q || undefined, status: status || undefined });

  const refresh = (): void => void qc.invalidateQueries({ queryKey: ['admin-users'] });

  const onSave = async (): Promise<void> => {
    if (!detail) return;
    try {
      await apiPut(`/api/admin/users/${detail.id}`, {
        remark: edit.remark || undefined,
        tags: edit.tags ? edit.tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined,
        balanceDelta: edit.balanceDelta || undefined,
        status: undefined,
      });
      flash('已保存');
      setDetail(null);
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  const onToggleStatus = async (user: AdminUser): Promise<void> => {
    try {
      await apiPost(`/api/admin/users/${user.id}`, {});
      await apiPut(`/api/admin/users/${user.id}`, { status: user.status === 'active' ? 'disabled' : 'active' });
      refresh();
    } catch (err) {
      flash(errMsg(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        <StatCard title="用户总数" value={data?.total ?? '-'} icon="👥" />
        <StatCard title="本页展示" value={data?.items?.length ?? 0} icon="📄" />
        <StatCard title="查询提示" value="支持用户名/邮箱/手机号" icon="🔍" />
      </div>
      <Card title="用户管理">
        <div className="mb-3 flex gap-2">
          <Input className="max-w-xs" placeholder="搜索用户名/邮箱/手机号" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select className="max-w-[130px]" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">全部状态</option>
            <option value="active">正常</option>
            <option value="disabled">已禁用</option>
          </Select>
        </div>
        {isLoading ? (
          <div className="py-10 text-center text-sm text-slate-400">加载中...</div>
        ) : (
          <>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-xs text-slate-400">
                  <th className="px-3 py-2">用户</th>
                  <th className="px-3 py-2">邮箱</th>
                  <th className="px-3 py-2">余额</th>
                  <th className="px-3 py-2">状态</th>
                  <th className="px-3 py-2">注册时间</th>
                  <th className="px-3 py-2">操作</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((u) => (
                  <tr key={u.id} className="border-b border-slate-50 last:border-0">
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-700">{u.nickname ?? u.username}</div>
                      <div className="text-xs text-slate-400">{u.username}</div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-500">{u.email ?? '-'}</td>
                    <td className="px-3 py-2.5">{formatMoney(u.balance)}</td>
                    <td className="px-3 py-2.5">
                      <UserStatusBadge status={u.status as 'active' | 'disabled'} />
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-400">{new Date(u.createdAt).toLocaleDateString()}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDetail(u);
                            setEdit({ remark: u.remark ?? '', tags: (u.tags ?? []).join(', '), balanceDelta: '' });
                          }}
                        >
                          详情
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void onToggleStatus(u)}>
                          {u.status === 'active' ? '禁用' : '启用'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={data?.page ?? 1} pageSize={data?.pageSize ?? 20} total={data?.total ?? 0} onChange={setPage} />
          </>
        )}
      </Card>

      <Drawer open={detail !== null} onClose={() => setDetail(null)} title="用户详情">
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="text-slate-500">
                用户名：<span className="text-slate-700">{detail.username}</span>
              </div>
              <div className="text-slate-500">
                昵称：<span className="text-slate-700">{detail.nickname ?? '-'}</span>
              </div>
              <div className="text-slate-500">
                邮箱：<span className="text-slate-700">{detail.email ?? '-'}</span>
              </div>
              <div className="text-slate-500">
                手机：<span className="text-slate-700">{detail.phone ?? '-'}</span>
              </div>
              <div className="text-slate-500">
                余额：<span className="font-semibold text-brand-600">{formatMoney(detail.balance)}</span>
              </div>
              <div className="text-slate-500">
                注册：<span className="text-slate-700">{new Date(detail.createdAt).toLocaleString()}</span>
              </div>
            </div>
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <label className="text-xs text-slate-500">备注</label>
              <Textarea rows={2} value={edit.remark} onChange={(e) => setEdit({ ...edit, remark: e.target.value })} />
              <label className="text-xs text-slate-500">标签（逗号分隔）</label>
              <Input value={edit.tags} onChange={(e) => setEdit({ ...edit, tags: e.target.value })} placeholder="VIP, 高价值" />
              <label className="text-xs text-slate-500">余额调整（正数充值 / 负数扣减，如 10.00 或 -5.00）</label>
              <Input value={edit.balanceDelta} onChange={(e) => setEdit({ ...edit, balanceDelta: e.target.value })} placeholder="0.00" />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDetail(null)}>
                  取消
                </Button>
                <Button onClick={() => void onSave()}>保存</Button>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
