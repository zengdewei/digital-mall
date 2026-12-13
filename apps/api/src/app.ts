/** Hono 应用组装（可独立导入用于测试） */
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { env } from '@digital-mall/config';
import { errorHandler, rateLimit, requestLogger } from './lib/http';
import { attachUser, attachAdmin } from './lib/auth';
import { registerRoutes } from './routes';
import { getDb } from './lib/db';
import type { AppEnv } from './lib/env-type';
import { count } from 'drizzle-orm';
import { users } from '@digital-mall/database';
import { seed } from '@digital-mall/database/seed';
import { runMigrations } from '@digital-mall/database/migrate';

export function createApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.use('*', cors({ origin: env.corsOriginList.length ? env.corsOriginList : ['*'], allowHeaders: ['Content-Type', 'Authorization', 'x-cron-token', 'x-internal-token'], allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'] }));
  app.use('*', requestLogger);
  app.use('/api/*', rateLimit(600));
  // 全局挂载用户/管理员身份解析（各路由按需 requireUser/requireAdmin/requirePermission）
  app.use('/api/*', attachUser);
  app.use('/api/*', attachAdmin);

  app.get('/api/health', async (c) => {
    const handle = getDb();
    let dbOk = true;
    try {
      await handle.db.execute('SELECT 1');
    } catch {
      dbOk = false;
    }
    return c.json({
      code: 0,
      message: 'ok',
      data: {
        status: dbOk ? 'healthy' : 'db_error',
        driver: handle.driver,
        time: new Date().toISOString(),
      },
    });
  });

  registerRoutes(app);

  app.onError(errorHandler);
  app.notFound((c) => c.json({ code: 404, message: '接口不存在', data: null }, 404));
  return app;
}

/** 启动数据库（迁移 + 可选种子） */
export async function bootstrapDatabase(): Promise<{ seeded: boolean }> {
  const handle = getDb();
  if (env.autoMigrate) {
    console.log('[api] 执行数据库迁移...');
    await runMigrations(handle.db, handle.driver);
    console.log('[api] 数据库迁移完成');
  }
  let seeded = false;
  if (env.autoSeed) {
    const [{ c }] = await handle.db.select({ c: count() }).from(users);
    if (Number(c) === 0) {
      console.log('[api] 空库，自动写入种子数据...');
      await seed(handle.db);
      seeded = true;
    }
  }
  return { seeded };
}
