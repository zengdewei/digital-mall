import type { PageQuery, PageResult } from './api';
import { MAX_PAGE_SIZE } from './constants';

export function normalizePageQuery(q: PageQuery): Required<PageQuery> {
  const page = Math.max(1, Math.trunc(Number(q.page) || 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(Number(q.pageSize) || 20)));
  return { page, pageSize };
}

export function pageOffset(q: Required<PageQuery>): number {
  return (q.page - 1) * q.pageSize;
}

export function emptyPage<T>(q: Required<PageQuery>): PageResult<T> {
  return { items: [], total: 0, page: q.page, pageSize: q.pageSize };
}
