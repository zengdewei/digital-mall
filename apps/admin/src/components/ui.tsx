/** 管理端通用 UI：表格 / 卡片 / 抽屉 / 弹窗 / 徽章 / 状态标签 */
import { type ReactNode, type ButtonHTMLAttributes } from 'react';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'outline' | 'ghost' | 'danger' | 'success'; size?: 'sm' | 'md' | 'lg' }) {
  const variants = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700',
    outline: 'border border-slate-300 text-slate-700 hover:border-brand-500 bg-white',
    ghost: 'text-slate-600 hover:bg-slate-100',
    danger: 'bg-rose-600 text-white hover:bg-rose-700',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  };
  const sizes = { sm: 'h-7 px-2.5 text-xs', md: 'h-9 px-4 text-sm', lg: 'h-11 px-6 text-base' };
  return (
    <button className={`inline-flex items-center justify-center gap-1 rounded-lg font-medium transition disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function Input({ className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-brand-500 ${className}`} {...props} />;
}

export function Select({ className = '', children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm outline-none focus:border-brand-500 ${className}`} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className = '', ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm outline-none focus:border-brand-500 ${className}`} {...props} />;
}

export function Badge({ color = 'slate', children }: { color?: 'slate' | 'green' | 'blue' | 'amber' | 'red' | 'purple' | 'indigo'; children: ReactNode }) {
  const colors = {
    slate: 'bg-slate-100 text-slate-600',
    green: 'bg-emerald-50 text-emerald-700',
    blue: 'bg-sky-50 text-sky-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-rose-50 text-rose-700',
    purple: 'bg-purple-50 text-purple-700',
    indigo: 'bg-indigo-50 text-indigo-700',
  };
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${colors[color]}`}>{children}</span>;
}

export function StatCard({ title, value, sub, icon }: { title: string; value: ReactNode; sub?: string; icon?: string }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-4 shadow-card">
      <div className="flex items-center justify-between">
        <span className="text-xs text-slate-400">{title}</span>
        {icon && <span className="text-lg">{icon}</span>}
      </div>
      <div className="mt-2 text-2xl font-bold text-slate-800">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-400">{sub}</div>}
    </div>
  );
}

export function Card({ title, extra, children, className = '' }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-slate-100 bg-white shadow-card ${className}`}>
      {(title || extra) && (
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <span className="text-sm font-semibold text-slate-700">{title}</span>
          {extra}
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-100 text-left text-xs text-slate-400">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return <td className={`px-3 py-2.5 align-middle ${className}`}>{children}</td>;
}

export function Modal({ open, onClose, title, children, width = 'max-w-xl' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div className={`relative w-full ${width} max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-card`}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-800">{title}</h3>
          <button className="text-slate-400 hover:text-slate-600" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, children, width = 'max-w-2xl' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: string }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className={`absolute right-0 top-0 h-full w-full ${width} max-w-full overflow-y-auto bg-white shadow-2xl`}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-5 py-4">
          <h3 className="text-base font-semibold text-slate-800">{title}</h3>
          <button className="text-slate-400 hover:text-slate-600" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ text = '暂无数据' }: { text?: string }) {
  return <div className="py-14 text-center text-sm text-slate-400">{text}</div>;
}

export function Loading({ text = '加载中...' }: { text?: string }) {
  return (
    <div className="flex items-center justify-center py-14 text-slate-400">
      <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
      <span className="text-sm">{text}</span>
    </div>
  );
}

export function Toast({ message, type = 'success' }: { message: string; type?: 'success' | 'error' }) {
  if (!message) return null;
  return <div className={`fixed left-1/2 top-16 z-[70] -translate-x-1/2 rounded-lg px-4 py-2 text-sm text-white shadow-lg ${type === 'success' ? 'bg-emerald-600' : 'bg-rose-600'}`}>{message}</div>;
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 pt-3 text-sm">
      <span className="text-xs text-slate-400">
        共 {total} 条 · {page}/{pages} 页
      </span>
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        上一页
      </Button>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
        下一页
      </Button>
    </div>
  );
}

export function StatusBadge({ label, color }: { label: string; color: 'slate' | 'green' | 'blue' | 'amber' | 'red' | 'purple' | 'indigo' }) {
  return <Badge color={color}>{label}</Badge>;
}

/** 轻量提示函数：临时 DOM toast，避免每页维护状态 */
export function useFlash(): (msg: string, type?: 'success' | 'error') => void {
  return (msg: string, type: 'success' | 'error' = 'success'): void => {
    const el = document.createElement('div');
    el.style.cssText = `position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:9999;padding:8px 16px;border-radius:8px;color:#fff;font-size:13px;background:${type === 'success' ? '#059669' : '#e11d48'};box-shadow:0 4px 12px rgba(0,0,0,.15)`;
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  };
}
