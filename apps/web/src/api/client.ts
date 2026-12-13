/** Axios API 客户端：统一响应解包 / 401 跳转 / token 注入 */
import axios from 'axios';

/**
 * 生产环境（Cloudflare Pages）与 API 不同域时，用 VITE_API_BASE_URL 指定 Worker 地址；
 * 未配置时走相对路径 /api（本地 dev 由 Vite proxy 转发，或 Pages Functions 反代）。
 */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

export const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30_000,
});

export function getToken(): string | null {
  try {
    return localStorage.getItem('dm_token');
  } catch {
    return null;
  }
}

http.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

http.interceptors.response.use(
  (resp) => resp,
  (err) => {
    if (err.response?.status === 401) {
      try {
        localStorage.removeItem('dm_token');
        localStorage.removeItem('dm_user');
      } catch {
        /* ignore */
      }
      if (!location.pathname.startsWith('/login')) {
        location.href = `/login?redirect=${encodeURIComponent(location.pathname)}`;
      }
    }
    return Promise.reject(err);
  },
);

export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

export async function apiGet<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  const resp = await http.get<ApiEnvelope<T>>(url, { params });
  return resp.data.data;
}

export async function apiPost<T>(url: string, body?: unknown): Promise<T> {
  const resp = await http.post<ApiEnvelope<T>>(url, body);
  return resp.data.data;
}

export async function apiPut<T>(url: string, body?: unknown): Promise<T> {
  const resp = await http.put<ApiEnvelope<T>>(url, body);
  return resp.data.data;
}

export async function apiDelete<T>(url: string): Promise<T> {
  const resp = await http.delete<ApiEnvelope<T>>(url);
  return resp.data.data;
}

export function apiErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { message?: string } }; message?: string };
  return e.response?.data?.message ?? e.message ?? '网络错误，请稍后再试';
}
