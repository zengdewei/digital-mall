/** 登录页 */
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiPost, apiErrorMessage } from '../api/client';
import { useAuth } from '../store/auth';
import { Button, Input } from '../components/ui';

export default function Login(): JSX.Element {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const setUser = useAuth((s) => s.setUser);
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiPost<{ token: string; user: Parameters<typeof setUser>[0] }>('/api/auth/login', { account, password });
      setUser(data.user, data.token);
      navigate(search.get('redirect') ?? '/');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md py-10">
      <div className="rounded-2xl bg-white p-8 shadow-card">
        <h1 className="text-xl font-bold text-slate-800">登录账号</h1>
        <p className="mt-1 text-sm text-slate-400">使用用户名 / 邮箱 / 手机号登录</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label className="mb-1 block text-sm text-slate-600">账号</label>
            <Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="用户名 / 邮箱 / 手机号" required />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">密码</label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="请输入密码" required />
          </div>
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? '登录中...' : '登 录'}
          </Button>
        </form>
        <div className="mt-4 text-center text-sm text-slate-400">
          还没有账号？
          <Link to={`/register${search.get('redirect') ? `?redirect=${encodeURIComponent(search.get('redirect')!)}` : ''}`} className="text-brand-600 hover:underline">
            立即注册
          </Link>
        </div>
        <div className="mt-4 rounded-lg bg-slate-50 p-3 text-xs text-slate-400">演示账号：demo / demo123456</div>
      </div>
    </div>
  );
}
