/** 登录态与购物车角标状态（zustand） */
import { create } from 'zustand';

export interface CurrentUser {
  id: string;
  username: string;
  email: string | null;
  phone: string | null;
  nickname: string | null;
  avatar: string | null;
  balance: string;
}

interface AuthState {
  user: CurrentUser | null;
  token: string | null;
  cartCount: number;
  setUser(user: CurrentUser | null, token?: string): void;
  logout(): void;
  setCartCount(n: number): void;
}

function loadUser(): CurrentUser | null {
  try {
    const raw = localStorage.getItem('dm_user');
    return raw ? (JSON.parse(raw) as CurrentUser) : null;
  } catch {
    return null;
  }
}

export const useAuth = create<AuthState>((set) => ({
  user: loadUser(),
  token: localStorage.getItem('dm_token'),
  cartCount: 0,
  setUser: (user, token) => {
    if (user && token) {
      localStorage.setItem('dm_token', token);
      localStorage.setItem('dm_user', JSON.stringify(user));
    }
    set({ user, token: token ?? useAuth.getState().token });
  },
  logout: () => {
    localStorage.removeItem('dm_token');
    localStorage.removeItem('dm_user');
    set({ user: null, token: null });
  },
  setCartCount: (cartCount) => set({ cartCount }),
}));
