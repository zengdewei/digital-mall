/**
 * Cloudflare Workers 入口（与 Node 入口 src/index.ts 并存）。
 *
 * 三个事件：
 * - fetch()    ：Hono 应用（与 Node 完全同一套路由/中间件）
 * - scheduled()：Cron Triggers → 执行 NodeScheduler 注册的定时任务（Workers 无常驻进程）
 * - queue()    ：Queues 消费者 → 路由到 jobs 中 consume 注册的 handler
 *
 * 与 Node 入口的差异（均由此处抹平）：
 * 1. 绑定（vars/secrets/Hyperdrive）→ process.env，供 @digital-mall/config 读取；
 * 2. 队列换成 CloudflareQueueProvider（Queues 绑定），不再用进程内 memory 队列；
 * 3. 定时任务不调用 scheduler.start()（setInterval 在 Workers 不可用），由 scheduled() 驱动；
 * 4. 迁移/种子不在 Worker 内执行（AUTO_MIGRATE=false），升级时用 CLI 连库跑。
 */
import type { Hono } from 'hono';

/** Hyperdrive 绑定 */
interface HyperdriveBinding {
  connectionString: string;
}

/** Queues 生产者绑定 */
interface QueueProducerBinding {
  send(body: unknown, options?: { delaySeconds?: number; contentType?: 'json' }): Promise<void>;
}

interface QueueMessageLike {
  body: unknown;
  ack(): void;
  retry(): void;
}

interface MessageBatchLike {
  messages: QueueMessageLike[];
}

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
}

export interface WorkersEnv {
  HYPERDRIVE?: HyperdriveBinding;
  PROCUREMENT_QUEUE?: QueueProducerBinding;
  DATABASE_URL?: string;
  [key: string]: unknown;
}

interface Runtime {
  app: Hono<never>;
  provider: import('@digital-mall/queue-sdk').CloudflareQueueProvider | null;
}

let runtimePromise: Promise<Runtime> | null = null;

/** 把 Worker 绑定注入 process.env（必须在动态 import 业务模块之前完成） */
function primeRuntime(bindings: WorkersEnv): void {
  const g = globalThis as unknown as { __WORKERS_RUNTIME__?: boolean };
  g.__WORKERS_RUNTIME__ = true;

  for (const [key, value] of Object.entries(bindings)) {
    if (typeof value === 'string' && process.env[key] === undefined) process.env[key] = value;
  }

  const connectionString = bindings.HYPERDRIVE?.connectionString ?? bindings.DATABASE_URL;
  if (connectionString) process.env.DATABASE_URL = connectionString;

  // Worker 内不能做迁移/种子；队列与定时由绑定驱动
  process.env.AUTO_MIGRATE = 'false';
  process.env.AUTO_SEED = 'false';
}

async function bootstrap(bindings: WorkersEnv): Promise<Runtime> {
  primeRuntime(bindings);

  // 动态导入：确保 config 读取 process.env 时，绑定已注入完毕
  const [appModule, jobsModule, queueSdk] = await Promise.all([
    import('./app'),
    import('./jobs'),
    import('@digital-mall/queue-sdk'),
  ]);

  const provider = bindings.PROCUREMENT_QUEUE
    ? queueSdk.setCloudflareQueueBinding(bindings.PROCUREMENT_QUEUE)
    : null;

  // 只登记队列处理器与定时任务，不启动进程内调度器
  jobsModule.registerBackgroundJobs({ startScheduler: false });

  return { app: appModule.createApp() as unknown as Hono<never>, provider };
}

function getRuntime(bindings: WorkersEnv): Promise<Runtime> {
  if (!runtimePromise) runtimePromise = bootstrap(bindings);
  return runtimePromise;
}

export default {
  async fetch(request: Request, env: WorkersEnv, ctx: ExecutionContextLike): Promise<Response> {
    const { app } = await getRuntime(env);
    return app.fetch(request, env as never, ctx as never);
  },

  async scheduled(controller: { scheduledTime: number; cron: string }, env: WorkersEnv, ctx: ExecutionContextLike): Promise<void> {
    await getRuntime(env);
    const { runScheduledJobs } = await import('./jobs');
    ctx.waitUntil(runScheduledJobs(new Date(controller.scheduledTime)));
  },

  async queue(batch: MessageBatchLike, env: WorkersEnv): Promise<void> {
    const { provider } = await getRuntime(env);
    for (const message of batch.messages) {
      // 未绑定 Queues（本地 wrangler dev 未建队列）时直接确认，避免毒消息堆积
      if (!provider) {
        message.ack();
        continue;
      }
      const body = (message.body ?? {}) as { queue?: string; payload?: Record<string, unknown> };
      const handler = body.queue ? provider.handlerFor(body.queue) : undefined;
      if (!handler) {
        message.ack();
        continue;
      }
      try {
        await handler(body.payload ?? {});
        message.ack();
      } catch (err) {
        console.error(`[worker] 队列任务失败 queue=${body.queue}`, err);
        message.retry();
      }
    }
  },
};
