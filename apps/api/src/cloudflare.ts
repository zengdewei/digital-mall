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

/** 把 Worker 绑定注入运行时环境（必须在动态 import 业务模块之前完成） */
function primeRuntime(bindings: WorkersEnv): void {
  const g = globalThis as unknown as {
    __WORKERS_RUNTIME__?: boolean;
    __DIGITAL_MALL_ENV_OVERRIDE__?: Record<string, string>;
    __DIGITAL_MALL_BINDINGS__?: Record<string, unknown>;
  };
  g.__WORKERS_RUNTIME__ = true;

  // 对象绑定（R2 桶等）单独存放，供 storage-sdk 按名字取用
  g.__DIGITAL_MALL_BINDINGS__ = bindings as Record<string, unknown>;

  // Workers 的 process.env 是绑定快照（写入不保证生效），所以走 globalThis 传递，
  // config / database 都优先读取该 override。
  const override: Record<string, string> = {};
  for (const [key, value] of Object.entries(bindings)) {
    if (typeof value === 'string') override[key] = value;
  }

  const connectionString = bindings.HYPERDRIVE?.connectionString ?? bindings.DATABASE_URL;
  if (connectionString) override.DATABASE_URL = connectionString;

  // Worker 内不能做迁移/种子；队列与定时由绑定驱动
  override.AUTO_MIGRATE = 'false';
  override.AUTO_SEED = 'false';
  g.__DIGITAL_MALL_ENV_OVERRIDE__ = override;

  // 兜底：尽力同步到 process.env（部分第三方库直接读 process.env），失败不影响启动
  try {
    for (const [key, value] of Object.entries(override)) {
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    /* process.env 在 Workers 上可能不可写，忽略 */
  }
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
  if (!runtimePromise) {
    // 失败后清空缓存，避免 isolate 内永久卡在异常状态
    runtimePromise = bootstrap(bindings).catch((err) => {
      runtimePromise = null;
      throw err;
    });
  }
  return runtimePromise;
}

function errorResponse(stage: string, err: unknown): Response {
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const stack = err instanceof Error ? err.stack : undefined;
  console.error(`[worker] ${stage} 失败:`, message, stack);
  return new Response(JSON.stringify({ code: 500, message, stage, stack }, null, 2), {
    status: 500,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export default {
  async fetch(request: Request, env: WorkersEnv, ctx: ExecutionContextLike): Promise<Response> {
    let runtime: Runtime;
    let db: Awaited<ReturnType<typeof import('@digital-mall/database').createDb>> | null = null;
    try {
      runtime = await getRuntime(env);
    } catch (err) {
      return errorResponse('bootstrap', err);
    }
    try {
      // Workers 每个请求必须用独立连接（I/O 对象不可跨请求复用），Hyperdrive 负责底层池化
      const database = await import('@digital-mall/database');
      db = database.createDb();
      database.setDbHandle(db);
      return await runtime.app.fetch(request, env as never, ctx as never);
    } catch (err) {
      return errorResponse('request', err);
    } finally {
      const database = await import('@digital-mall/database');
      database.setDbHandle(null);
      await db?.close().catch(() => undefined);
    }
  },

  async scheduled(controller: { scheduledTime: number; cron: string }, env: WorkersEnv, ctx: ExecutionContextLike): Promise<void> {
    await getRuntime(env);
    const { runScheduledJobs } = await import('./jobs');
    const database = await import('@digital-mall/database');
    const db = database.createDb();
    database.setDbHandle(db);
    ctx.waitUntil(
      runScheduledJobs(new Date(controller.scheduledTime)).finally(async () => {
        database.setDbHandle(null);
        await db.close().catch(() => undefined);
      }),
    );
  },

  async queue(batch: MessageBatchLike, env: WorkersEnv): Promise<void> {
    const { provider } = await getRuntime(env);
    // 一次队列批次同样需要独立连接（回调里会读写数据库）
    const database = await import('@digital-mall/database');
    const db = database.createDb();
    database.setDbHandle(db);
    try {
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
    } finally {
      database.setDbHandle(null);
      await db.close().catch(() => undefined);
    }
  },
};
