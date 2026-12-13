/** 统一 HTTP 响应格式 / 错误处理 / 参数校验 */
import type { Context, Next, MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { ERROR_CODES, ERROR_MESSAGES, type ApiResponse, type PageResult } from '@digital-mall/shared';
import { normalizePageQuery } from '@digital-mall/shared';

export class ApiError extends Error {
  constructor(
    public code: number,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? ERROR_MESSAGES[code] ?? '服务器内部错误');
    this.name = 'ApiError';
  }
}

export function ok<T>(c: Context, data: T): Response {
  return c.json({ code: ERROR_CODES.OK, message: 'ok', data } satisfies ApiResponse<T>);
}

export function failWith(c: Context, code: number, message?: string, details?: unknown): Response {
  return c.json({ code, message: message ?? ERROR_MESSAGES[code] ?? 'error', data: details ?? null }, (code >= 1000 ? 400 : code) as 400);
}

/** 全局错误处理中间件 */
export async function errorHandler(err: Error, c: Context): Promise<Response> {
  if (err instanceof ApiError) {
    const status = (err.code >= 1000 ? 400 : err.code) as 400;
    return c.json({ code: err.code, message: err.message, data: err.details ?? null } satisfies ApiResponse, status);
  }
  if (err instanceof z.ZodError) {
    return c.json(
      { code: ERROR_CODES.VALIDATION, message: '参数校验失败', data: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } satisfies ApiResponse,
      400,
    );
  }
  console.error('[api] 未处理异常:', err);
  // API_DEBUG_ERRORS=true 时把异常信息带出（仅排障用，默认关闭）
  const debug = (process.env.API_DEBUG_ERRORS ?? '') === 'true';
  return c.json(
    {
      code: ERROR_CODES.INTERNAL,
      message: ERROR_MESSAGES[ERROR_CODES.INTERNAL],
      data: debug ? { name: err.name, detail: err.message, stack: err.stack?.split('\n').slice(0, 6).join('\n') } : null,
    } satisfies ApiResponse,
    500,
  );
}

/** zod schema 校验（body） */
export async function parseBody<S extends z.ZodTypeAny>(c: Context, schema: S): Promise<z.infer<S>> {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  return schema.parse(body);
}

export function parseQuery<S extends z.ZodTypeAny>(c: Context, schema: S): z.infer<S> {
  const raw = Object.fromEntries(new URL(c.req.url).searchParams.entries());
  return schema.parse(raw);
}

export function getPageQuery(c: Context, defaultPageSize = 20): Required<{ page: number; pageSize: number }> {
  const raw = Object.fromEntries(new URL(c.req.url).searchParams.entries());
  return normalizePageQuery(raw);
}

export function pageResult<T>(items: T[], total: number, page: number, pageSize: number): PageResult<T> {
  return { items, total, page, pageSize };
}

/** 简单内存限流（IP+路由维度） */
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimit(maxPerMinute = 120): MiddlewareHandler {
  return async (c, next) => {
    const key = `${c.req.path}:${c.req.header('x-forwarded-for') ?? c.req.header('x-real-ip') ?? 'local'}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt < now) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
    } else if (++bucket.count > maxPerMinute) {
      throw new ApiError(ERROR_CODES.RATE_LIMITED);
    }
    await next();
  };
}

/** 请求日志 */
export async function requestLogger(c: Context, next: Next): Promise<void> {
  const start = Date.now();
  await next();
  if (c.req.path.startsWith('/api')) {
    const ms = Date.now() - start;
    if (ms > 1000 || c.res.status >= 400) {
      console.log(`[api] ${c.req.method} ${c.req.path} -> ${c.res.status} ${ms}ms`);
    }
  }
}
