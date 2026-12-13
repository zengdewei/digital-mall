/** 个人资料与密码修改 */
import { useState } from 'react';
import { apiPut, apiErrorMessage } from '../../api/client';
import { useAuth } from '../../store/auth';
import { Button, Input } from '../../components/ui';

export default function Profile(): JSX.Element {
  const user = useAuth((s) => s.user)!;
  const setUser = useAuth((s) => s.setUser);
  const [form, setForm] = useState({ nickname: user.nickname ?? '', email: user.email ?? '', phone: user.phone ?? '' });
  const [pwd, setPwd] = useState({ oldPassword: '', newPassword: '' });
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const flash = (text: string, ok = true): void => {
    setMsg({ text, ok });
    setTimeout(() => setMsg(null), 2500);
  };

  const onSaveProfile = async (): Promise<void> => {
    try {
      const updated = await apiPut<{ nickname: string | null; email: string | null; phone: string | null }>('/api/auth/profile', {
        nickname: form.nickname || undefined,
        email: form.email || undefined,
        phone: form.phone || undefined,
      });
      setUser({ ...user, ...updated });
      flash('资料已保存');
    } catch (err) {
      flash(apiErrorMessage(err), false);
    }
  };

  const onChangePwd = async (): Promise<void> => {
    try {
      await apiPut('/api/auth/password', pwd);
      setPwd({ oldPassword: '', newPassword: '' });
      flash('密码修改成功');
    } catch (err) {
      flash(apiErrorMessage(err), false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-800">个人资料</h1>
      {msg && <div className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}>{msg.text}</div>}
      <div className="rounded-2xl bg-white p-6 shadow-card">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm text-slate-600">用户名</label>
            <Input value={user.username} disabled />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">昵称</label>
            <Input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">邮箱</label>
            <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">手机号</label>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>
        <Button className="mt-4" onClick={() => void onSaveProfile()}>
          保存资料
        </Button>
      </div>

      <div className="rounded-2xl bg-white p-6 shadow-card">
        <h2 className="mb-4 text-base font-semibold text-slate-700">修改密码</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm text-slate-600">原密码</label>
            <Input type="password" value={pwd.oldPassword} onChange={(e) => setPwd({ ...pwd, oldPassword: e.target.value })} />
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-600">新密码</label>
            <Input type="password" value={pwd.newPassword} onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })} />
          </div>
        </div>
        <Button className="mt-4" variant="outline" onClick={() => void onChangePwd()}>
          修改密码
        </Button>
      </div>
    </div>
  );
}
