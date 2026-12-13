/** 管理端登录 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiPost, apiGet, errMsg } from '../api/client';
import { useAdminAuth } from '../store/auth';
import { Button, Input } from '../components/ui';

export default function Login(): JSX.Element {
  const navigate = useNavigate();
  const setAdmin = useAdminAuth((s) => s.setAdmin);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiPost<{ token: string; admin: { id: string; username: string; realName: string | null; roleCode: string } }>('/api/admin/login', { username, password });
      localStorage.setItem('dm_admin_token', data.token);
      const me = await apiGet<{ id: string; username: string; realName: string | null; roleCode: string; permissions: string[] }>('/api/admin/me');
      const roleName = { superadmin: '超级管理员', operator: '运营专员', supplier_ops: '采购专员', finance: '财务专员' }[me.roleCode] ?? me.roleCode;
      setAdmin({ id: me.id, username: me.username, realName: me.realName, roleCode: me.roleCode, roleName, permissions: me.permissions });
      navigate('/dashboard');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-cyan-500 text-lg font-bold text-white">D</div>
          <div>
            <div className="text-lg font-bold text-slate-800">数字优选 · 管理后台</div>
            <div className="text-xs text-slate-400">Admin Console</div>
          </div>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="管理员用户名" required />
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="密码" required />
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? '登录中...' : '登 录'}
          </Button>
        </form>
        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-400">
          默认账号：admin / admin123
          <br />
          采购专员：ops / ops123456（仅供应商/采购/付款工作台权限）
        </div>
      </div>
    </div>
  );
}
