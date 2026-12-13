/** 管理端通用分页查询钩子 */
import { useQuery } from '@tanstack/react-query';
import { apiGet } from './client';

export interface PageData<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export function useAdminPage<T>(key: string, url: string, params: Record<string, unknown>, enabled = true) {
  return useQuery({
    queryKey: [key, params],
    queryFn: () => apiGet<PageData<T>>(url, params),
    enabled,
    placeholderData: (prev) => prev,
  });
}
