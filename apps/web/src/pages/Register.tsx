/** 注册页 */
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiPost, apiErrorMessage } from '../api/client';
import { useAuth } from '../store/auth';
import { Button, Input } from '../components/ui';

export default function Register(): JSX.Element {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const setUser = useAuth((s) => s.setUser);
  const [form, setForm] = useState({ username: '', password: '', confirmPassword: '', email: '', nickname: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }
    setLoading(true);
    try {
      const data = await apiPost<{ token: string; user: Parameters<typeof setUser>[0] }>('/api/auth/register', {
        username: form.username,
        password: form.password,
        email: form.email || null,
        nickname: form.nickname || null,
      });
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
        <h1 className="text-xl font-bold text-slate-800">注册账号</h1>
        <p className="mt-1 text-sm text-slate-400">注册即自动领取新人优惠券</p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          <div>
            <label className="mb-1 block text-sm text-slate-600">用户名</label>
            <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="3-32 位字母/数字/下划线" required />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">昵称（可选）</label>
            <Input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} placeholder="展示昵称" />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">邮箱（可选）</label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="用于接收交付内容" />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">密码</label>
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="至少 6 位" required />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">确认密码</label>
            <Input type="password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} required />
          </div>
          {error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{error}</div>}
          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? '注册中...' : '注 册'}
          </Button>
        </form>
        <div className="mt-4 text-center text-sm text-slate-400">
          已有账号？
          <Link to="/login" className="text-brand-600 hover:underline">
            直接登录
          </Link>
        </div>
      </div>
    </div>
  );
}
