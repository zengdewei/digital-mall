/** 自动化服务的请求解析助手（zod） */
import type { Context } from 'hono';
import { z } from 'zod';

export async function parseBody<S extends z.ZodTypeAny>(c: Context, schema: S): Promise<z.infer<S>> {
  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    /* ignore */
  }
  return schema.parse(body);
}

export function parseQuery<T extends Record<string, string | undefined>>(c: Context, defaults: T): { page: number; pageSize: number } {
  const raw = Object.fromEntries(new URL(c.req.url).searchParams.entries());
  const page = Math.max(1, Number(raw.page ?? defaults.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(raw.pageSize ?? defaults.pageSize) || 20));
  return { page, pageSize };
}
