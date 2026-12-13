/** 自动化任务管理器：并发控制 / 重试 / 日志 / 截图 / 状态落库（automation_jobs） */
import { eq, desc } from 'drizzle-orm';
import { automationJobs, suppliers, supplierConnectors } from '@digital-mall/database';
import { getDb } from '@digital-mall/database';
import { getStorage } from '@digital-mall/storage-sdk';
import { decrypt } from './crypto';
import { createDriver } from './driver';
import { resolveScript, type ScriptContext } from './scripts';
import { randomCode } from '@digital-mall/shared';

interface RunningJob {
  id: string;
}

class TaskManager {
  private running = 0;
  private readonly maxConcurrency = 2;
  private queue: string[] = [];
  private readonly known = new Set<string>();

  async submit(input: { supplierId?: string | null; supplierCode?: string | null; action: string; params?: Record<string, unknown> }): Promise<string> {
    const id = `auto_${Date.now()}${randomCode(4)}`;
    let supplierCode = input.supplierCode ?? null;
    if (input.supplierId) {
      const [supplier] = await getDb().db.select().from(suppliers).where(eq(suppliers.id, input.supplierId));
      supplierCode = supplier?.code ?? supplierCode;
    }
    await getDb().db.insert(automationJobs).values({
      id,
      supplierId: input.supplierId ?? null,
      supplierCode,
      action: input.action,
      status: 'queued',
      attempts: 0,
      maxRetries: 2,
      params: input.params ?? {},
      logs: [],
    });
    this.queue.push(id);
    void this.pump();
    return id;
  }

  private async pump(): Promise<void> {
    while (this.running < this.maxConcurrency && this.queue.length > 0) {
      const jobId = this.queue.shift()!;
      this.running++;
      void this.run(jobId).finally(() => {
        this.running--;
        void this.pump();
      });
    }
  }

  async get(jobId: string) {
    const [row] = await getDb().db.select().from(automationJobs).where(eq(automationJobs.id, jobId));
    return row;
  }

  async list(opts: { page: number; pageSize: number }) {
    const rows = await getDb()
      .db.select()
      .from(automationJobs)
      .orderBy(desc(automationJobs.createdAt))
      .limit(opts.pageSize)
      .offset((opts.page - 1) * opts.pageSize);
    return rows;
  }

  async cancel(jobId: string): Promise<boolean> {
    this.queue = this.queue.filter((id) => id !== jobId);
    const [row] = await getDb().db.select().from(automationJobs).where(eq(automationJobs.id, jobId));
    if (!row) return false;
    if (row.status === 'queued') {
      await getDb().db.update(automationJobs).set({ status: 'failed', error: '已取消', updatedAt: new Date() }).where(eq(automationJobs.id, jobId));
      return true;
    }
    return false;
  }

  private appendLog(jobId: string, line: string): void {
    void (async () => {
      const [row] = await getDb().db.select().from(automationJobs).where(eq(automationJobs.id, jobId));
      if (!row) return;
      const logs = [...(row.logs ?? []), `[${new Date().toISOString().slice(11, 19)}] ${line}`];
      await getDb().db.update(automationJobs).set({ logs: logs.slice(-200), updatedAt: new Date() }).where(eq(automationJobs.id, jobId));
    })();
  }

  private async run(jobId: string): Promise<void> {
    const db = getDb().db;
    const [job] = await db.select().from(automationJobs).where(eq(automationJobs.id, jobId));
    if (!job) return;
    this.known.add(jobId);
    await db.update(automationJobs).set({ status: 'running', startedAt: new Date(), attempts: job.attempts + 1, updatedAt: new Date() }).where(eq(automationJobs.id, jobId));

    const logs: string[] = [];
    const log = (line: string): void => {
      logs.push(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
      this.appendLog(jobId, line);
    };

    let driver = await createDriver();
    let attempt = 1;
    const maxAttempts = (job.maxRetries ?? 2) + 1;
    let lastError = '';
    while (attempt <= maxAttempts) {
      try {
        if (attempt > 1) {
          log(`第 ${attempt} 次重试`);
          await driver.close().catch(() => undefined);
          driver = await createDriver();
        }
        let credentials: Record<string, unknown> = {};
        if (job.supplierId) {
          const [connector] = await db.select().from(supplierConnectors).where(eq(supplierConnectors.supplierId, job.supplierId));
          if (connector?.credentialsEncrypted) {
            credentials = JSON.parse(decrypt(connector.credentialsEncrypted)) as Record<string, unknown>;
          }
        }
        const script = resolveScript(job.supplierCode);
        const ctx: ScriptContext = {
          driver,
          supplierCode: job.supplierCode ?? 'generic',
          baseUrl: (job.params?.baseUrl as string) ?? null,
          credentials,
          params: job.params ?? {},
          log,
        };
        const action = job.action as keyof typeof script;
        if (typeof script[action] !== 'function') throw new Error(`未知自动化动作: ${job.action}`);
        const result = await script[action](ctx);
        const screenshotKey = `automation/${new Date().toISOString().slice(0, 7)}/${jobId}.svg`;
        const shot = await driver.screenshot(jobId);
        let screenshotUrl: string | null = null;
        try {
          const storage = getStorage();
          screenshotUrl = await storage.put(screenshotKey, shot, 'image/svg+xml');
        } catch (err) {
          log(`截图保存失败: ${err instanceof Error ? err.message : err}`);
        }
        await db
          .update(automationJobs)
          .set({ status: 'succeeded', result: result as Record<string, unknown>, screenshotUrl, finishedAt: new Date(), updatedAt: new Date() })
          .where(eq(automationJobs.id, jobId));
        log('任务成功');
        await driver.close();
        return;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        log(`执行失败: ${lastError}`);
        attempt++;
      }
    }
    await driver.close().catch(() => undefined);
    await db
      .update(automationJobs)
      .set({ status: 'failed', error: lastError, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(automationJobs.id, jobId));
  }
}

const globalForTasks = globalThis as unknown as { __automationTaskManager?: TaskManager };
export const taskManager: TaskManager = globalForTasks.__automationTaskManager ?? (globalForTasks.__automationTaskManager = new TaskManager());

export type { RunningJob };
