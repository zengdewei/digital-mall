/**
 * 统一队列接口（QueueProvider）。
 * - memory: 进程内实现（开发/测试默认，无需 Redis）
 * - bullmq: Redis + BullMQ（生产/自托管）
 * - cloudflare: Cloudflare Queues 绑定（Workers 生产环境）
 * 业务代码只面向 enqueue/consume 抽象，不感知具体实现。
 */
import { env } from '@digital-mall/config';

export interface JobPayload {
  [key: string]: unknown;
}

export interface EnqueueOptions {
  delayMs?: number;
  jobId?: string;
  attempts?: number;
}

export type QueueHandler = (payload: JobPayload) => Promise<void>;

export interface QueueProvider {
  readonly driverId: string;
  enqueue(queue: string, payload: JobPayload, opts?: EnqueueOptions): Promise<string>;
  /** 注册处理器并开始消费（幂等） */
  consume(queue: string, handler: QueueHandler, concurrency?: number): void;
  close(): Promise<void>;
}

// ---------------- Memory 实现 ----------------
interface MemoryJob {
  id: string;
  queue: string;
  payload: JobPayload;
  runAt: number;
  attempts: number;
  maxAttempts: number;
}

export class MemoryQueueProvider implements QueueProvider {
  readonly driverId = 'memory';
  private handlers = new Map<string, QueueHandler>();
  private timers: NodeJS.Timeout[] = [];
  private running = 0;

  constructor(private concurrency = 4) {}

  async enqueue(queue: string, payload: JobPayload, opts?: EnqueueOptions): Promise<string> {
    const id = opts?.jobId ?? `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const job: MemoryJob = {
      id,
      queue,
      payload,
      runAt: Date.now() + (opts?.delayMs ?? 0),
      attempts: 0,
      maxAttempts: opts?.attempts ?? 1,
    };
    this.schedule(job);
    return id;
  }

  private schedule(job: MemoryJob): void {
    const delay = Math.max(0, job.runAt - Date.now());
    const timer = setTimeout(() => void this.run(job), delay);
    // Node 定时器最长 2^31-1ms，超出时分段等待
    if (delay > 2_000_000_000) {
      clearTimeout(timer);
      const t = setTimeout(() => this.schedule(job), 2_000_000_000);
      this.timers.push(t);
      return;
    }
    this.timers.push(timer);
  }

  private async run(job: MemoryJob): Promise<void> {
    const handler = this.handlers.get(job.queue);
    if (!handler) return;
    while (this.running >= this.concurrency) {
      await new Promise((r) => setTimeout(r, 50));
    }
    this.running++;
    try {
      await handler(job.payload);
    } catch (err) {
      job.attempts++;
      if (job.attempts < job.maxAttempts) {
        job.runAt = Date.now() + Math.min(30_000, 1000 * 2 ** job.attempts);
        this.schedule(job);
      } else {
        console.error(`[queue:memory] 任务最终失败 queue=${job.queue} id=${job.id}`, err);
      }
    } finally {
      this.running--;
    }
  }

  consume(queue: string, handler: QueueHandler): void {
    this.handlers.set(queue, handler);
  }

  async close(): Promise<void> {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }
}

// ---------------- BullMQ 实现 ----------------
export class BullMQueueProvider implements QueueProvider {
  readonly driverId = 'bullmq';
  private producers = new Map<string, import('bullmq').Queue>();
  private workers = new Map<string, import('bullmq').Worker>();
  private queuesModule: typeof import('bullmq') | null = null;

  constructor(private redisUrl: string, private concurrency = 4) {}

  private async loadModule(): Promise<typeof import('bullmq')> {
    if (!this.queuesModule) this.queuesModule = await import('bullmq');
    return this.queuesModule;
  }

  async enqueue(queue: string, payload: JobPayload, opts?: EnqueueOptions): Promise<string> {
    const { Queue } = await this.loadModule();
    let q = this.producers.get(queue);
    if (!q) {
      q = new Queue(queue, { connection: { url: this.redisUrl } });
      this.producers.set(queue, q);
    }
    const job = await q.add('default', payload, {
      delay: opts?.delayMs ?? 0,
      jobId: opts?.jobId,
      attempts: opts?.attempts ?? 1,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: 1000,
    });
    return job.id ?? `${Date.now()}`;
  }

  consume(queue: string, handler: QueueHandler): void {
    void (async () => {
      const { Worker } = await this.loadModule();
      const worker = new Worker(
        queue,
        async (job) => handler(job.data as JobPayload),
        { connection: { url: this.redisUrl }, concurrency: this.concurrency },
      );
      worker.on('failed', (job, err) => {
        console.error(`[queue:bullmq] 任务失败 queue=${queue} job=${job?.id}`, err?.message);
      });
      this.workers.set(queue, worker);
    })();
  }

  async close(): Promise<void> {
    for (const w of this.workers.values()) await w.close();
    for (const q of this.producers.values()) await q.close();
  }
}

// ---------------- Cloudflare Queues 实现 ----------------
/** Cloudflare Queues 绑定的最小接口（不引入 workers-types 依赖） */
export interface CloudflareQueueBinding {
  send(body: unknown, options?: { delaySeconds?: number; contentType?: 'json' }): Promise<void>;
}

export interface CloudflareQueueMessage<T = unknown> {
  body: T;
  ack(): void;
  retry(): void;
}

/** 消息体约定：{ id, queue, payload }，消费者据此路由到对应 handler */
export interface CloudflareQueuePayload {
  id: string;
  queue: string;
  payload: JobPayload;
}

/**
 * Workers 上的队列实现：
 * - enqueue 写进 Queues 绑定（不依赖常驻进程）；
 * - consume 只登记处理器，真正的执行发生在 Worker 的 queue() 事件里（见 fetchCloudflareQueueHandler）。
 */
export class CloudflareQueueProvider implements QueueProvider {
  readonly driverId = 'cloudflare';
  private handlers = new Map<string, QueueHandler>();

  constructor(private binding: CloudflareQueueBinding) {}

  async enqueue(queue: string, payload: JobPayload, opts?: EnqueueOptions): Promise<string> {
    const id = opts?.jobId ?? `job_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const message: CloudflareQueuePayload = { id, queue, payload };
    const delaySeconds = opts?.delayMs ? Math.max(1, Math.ceil(opts.delayMs / 1000)) : undefined;
    await this.binding.send(message, delaySeconds ? { delaySeconds, contentType: 'json' } : { contentType: 'json' });
    return id;
  }

  consume(queue: string, handler: QueueHandler): void {
    this.handlers.set(queue, handler);
  }

  handlerFor(queue: string): QueueHandler | undefined {
    return this.handlers.get(queue);
  }

  async close(): Promise<void> {
    this.handlers.clear();
  }
}

// ---------------- 工厂 ----------------
let queueProvider: QueueProvider | null = null;

/** Workers 入口用：绑定 Queues 并替换全局 provider */
export function setCloudflareQueueBinding(binding: CloudflareQueueBinding): CloudflareQueueProvider {
  const provider = new CloudflareQueueProvider(binding);
  queueProvider = provider;
  return provider;
}

export function getQueue(): QueueProvider {
  if (queueProvider) return queueProvider;
  queueProvider =
    env.queueDriver === 'bullmq' && env.REDIS_URL
      ? new BullMQueueProvider(env.REDIS_URL)
      : new MemoryQueueProvider();
  return queueProvider;
}

export function setQueueProvider(p: QueueProvider): void {
  queueProvider = p;
}
