/**
 * 自动化服务代理：向 Playwright 自动化服务提交任务 / 查询任务。
 * 自动化服务将任务与结果直接写入 automation_jobs 表（同一数据库），API 负责读取与转发。
 */
import { desc, eq, sql, and } from 'drizzle-orm';
import { automationJobs } from '@digital-mall/database';
import { env } from '@digital-mall/config';
import { ERROR_CODES, type AutomationAction } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';

async function automationFetch(pathname: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const base = env.AUTOMATION_BASE_URL.replace(/\/$/, '');
  try {
    const resp = await fetch(`${base}${pathname}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', 'x-internal-token': env.AUTOMATION_INTERNAL_TOKEN, ...(init?.headers ?? {}) },
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await resp.json()) as Record<string, unknown>;
    if (!resp.ok) throw new ApiError(ERROR_CODES.AUTOMATION_UNAVAILABLE, (json.message as string) ?? `自动化服务返回 ${resp.status}`);
    return json;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(ERROR_CODES.AUTOMATION_UNAVAILABLE, `自动化服务不可达: ${err instanceof Error ? err.message : err}`);
  }
}

/** 提交自动化任务（网页自动化采购/查询/交付等） */
export async function submitAutomationJob(input: {
  supplierId?: string | null;
  supplierCode?: string | null;
  action: AutomationAction | string;
  params?: Record<string, unknown>;
}): Promise<{ jobId: string }> {
  const json = await automationFetch('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      supplierId: input.supplierId ?? null,
      supplierCode: input.supplierCode ?? null,
      action: input.action,
      params: input.params ?? {},
    }),
  });
  return { jobId: String(json.taskId ?? json.jobId ?? '') };
}

export async function getAutomationJob(jobId: string) {
  const [row] = await db().select().from(automationJobs).where(eq(automationJobs.id, jobId));
  return row;
}

export async function listAutomationJobs(opts: { page: number; pageSize: number; supplierId?: string; status?: string; action?: string }) {
  const conditions = [];
  if (opts.supplierId) conditions.push(eq(automationJobs.supplierId, opts.supplierId));
  if (opts.status) conditions.push(eq(automationJobs.status, opts.status as never));
  if (opts.action) conditions.push(eq(automationJobs.action, opts.action));
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db().select().from(automationJobs).where(where).orderBy(desc(automationJobs.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(automationJobs).where(where);
  return { items: rows, total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}

/** 供应商健康概览（自动化服务状态） */
export async function getAutomationHealth(): Promise<{ online: boolean; message: string; info?: Record<string, unknown> }> {
  try {
    const json = await automationFetch('/health');
    return { online: true, message: 'ok', info: json };
  } catch (err) {
    return { online: false, message: err instanceof Error ? err.message : String(err) };
  }
}
