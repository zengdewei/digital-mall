/**
 * 统一定时调度接口（SchedulerProvider）。
 * - 自托管/开发环境：内置轻量 cron 解析器（分钟粒度）
 * - Cloudflare：由 Cron Triggers 调用 API 的 /api/cron/* 端点，无需进程内调度
 */
export type CronHandler = () => Promise<void> | void;

interface CronEntry {
  name: string;
  expr: string;
  handler: CronHandler;
  lastMinute: string;
  running: boolean;
}

/** 解析 5 段 cron 表达式（分 时 日 月 周），支持 * / , - 数字 */
export function matchCron(expr: string, d: Date): boolean {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  const fields = [d.getMinutes(), d.getHours(), d.getDate(), d.getMonth() + 1, d.getDay()];
  const ranges: [number, number][] = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ];
  for (let i = 0; i < 5; i++) {
    if (!matchField(parts[i], fields[i], ranges[i])) return false;
  }
  return true;
}

function matchField(field: string, value: number, range: [number, number]): boolean {
  if (field === '*') return true;
  return field.split(',').some((piece) => {
    let step = 1;
    const slashIdx = piece.indexOf('/');
    if (slashIdx >= 0) {
      step = Number(piece.slice(slashIdx + 1)) || 1;
      piece = piece.slice(0, slashIdx);
    }
    let lo: number;
    let hi: number;
    if (piece === '*') {
      lo = range[0];
      hi = range[1];
    } else if (piece.includes('-')) {
      const [a, b] = piece.split('-').map(Number);
      lo = a;
      hi = b;
    } else {
      lo = Number(piece);
      hi = slashIdx >= 0 ? range[1] : lo;
    }
    if (Number.isNaN(lo) || Number.isNaN(hi)) return false;
    if (value < lo || value > hi) return false;
    return (value - lo) % step === 0;
  });
}

export class NodeScheduler {
  private entries = new Map<string, CronEntry>();
  private timer: NodeJS.Timeout | null = null;

  registerCron(name: string, expr: string, handler: CronHandler): void {
    this.entries.set(name, { name, expr, handler, lastMinute: '', running: false });
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      const now = new Date();
      const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${now.getHours()}-${now.getMinutes()}`;
      for (const entry of this.entries.values()) {
        if (entry.lastMinute === minuteKey) continue;
        if (!matchCron(entry.expr, now)) continue;
        entry.lastMinute = minuteKey;
        if (entry.running) continue;
        entry.running = true;
        void Promise.resolve()
          .then(entry.handler)
          .catch((err) => console.error(`[scheduler] ${entry.name} 执行失败:`, err))
          .finally(() => {
            entry.running = false;
          });
      }
    }, 20_000);
    // 不阻塞进程退出
    this.timer.unref?.();
    console.log(`[scheduler] 已启动，注册定时任务 ${this.entries.size} 个`);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** 已注册任务名（诊断用） */
  names(): string[] {
    return [...this.entries.keys()];
  }

  /**
   * 外部触发器（Cloudflare Cron Triggers）专用：
   * Workers 无常驻进程，无法用 setInterval，由 Worker 的 scheduled() 事件调用本方法，
   * 执行当前时间命中 cron 表达式的任务。返回本次执行的任务名。
   */
  async runMatching(now: Date = new Date()): Promise<string[]> {
    const executed: string[] = [];
    for (const entry of this.entries.values()) {
      if (entry.running || !matchCron(entry.expr, now)) continue;
      entry.running = true;
      try {
        await entry.handler();
        executed.push(entry.name);
      } catch (err) {
        console.error(`[scheduler] ${entry.name} 执行失败:`, err);
      } finally {
        entry.running = false;
      }
    }
    return executed;
  }
}

export const scheduler = new NodeScheduler();
