/** 管理端 API 客户端 */
import axios from 'axios';

/** 生产环境（Cloudflare Pages）用 VITE_API_BASE_URL 指向 Worker；未配置时走同源 /api */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const http = axios.create({ baseURL: API_BASE_URL, timeout: 30_000 });

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('dm_admin_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

http.interceptors.response.use(
  (resp) => resp,
  (err) => {
    if (err.response?.status === 401 && !location.pathname.startsWith('/login')) {
      localStorage.removeItem('dm_admin_token');
      localStorage.removeItem('dm_admin');
      location.href = '/login';
    }
    return Promise.reject(err);
  },
);

export async function apiGet<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  const resp = await http.get<{ code: number; message: string; data: T }>(url, { params });
  return resp.data.data;
}

export async function apiPost<T>(url: string, body?: unknown): Promise<T> {
  const resp = await http.post<{ code: number; message: string; data: T }>(url, body);
  return resp.data.data;
}

export async function apiPut<T>(url: string, body?: unknown): Promise<T> {
  const resp = await http.put<{ code: number; message: string; data: T }>(url, body);
  return resp.data.data;
}

export async function apiDelete<T>(url: string): Promise<T> {
  const resp = await http.delete<{ code: number; message: string; data: T }>(url);
  return resp.data.data;
}

export function errMsg(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } }; message?: string };
  return e.response?.data?.message ?? e.message ?? '网络错误';
}
