/** 管理端登录态（zustand） */
import { create } from 'zustand';

export interface AdminInfo {
  id: string;
  username: string;
  realName: string | null;
  roleCode: string;
  roleName: string;
  permissions: string[];
}

interface AdminAuthState {
  admin: AdminInfo | null;
  setAdmin(admin: AdminInfo | null): void;
  hasPermission(...codes: string[]): boolean;
}

export const useAdminAuth = create<AdminAuthState>((set, get) => ({
  admin: (() => {
    try {
      const raw = localStorage.getItem('dm_admin');
      return raw ? (JSON.parse(raw) as AdminInfo) : null;
    } catch {
      return null;
    }
  })(),
  setAdmin: (admin) => {
    if (admin) localStorage.setItem('dm_admin', JSON.stringify(admin));
    else localStorage.removeItem('dm_admin');
    set({ admin });
  },
  hasPermission: (...codes) => {
    const admin = get().admin;
    if (!admin) return false;
    return codes.some((code) => admin.permissions.includes(code));
  },
}));
