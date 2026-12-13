/** API 服务入口：tsx dev / node dist/index.js */
import { serve } from '@hono/node-server';
import { env } from '@digital-mall/config';
import { bootstrapDatabase, createApp } from './app';
import { startBackgroundJobs } from './jobs';
import { getDb } from './lib/db';

async function main(): Promise<void> {
  const handle = getDb();
  console.log(`[api] 数据库: ${handle.driver} ${handle.info}`);
  await bootstrapDatabase();
  startBackgroundJobs();

  const app = createApp();
  const server = serve({ fetch: app.fetch, port: env.API_PORT, hostname: '0.0.0.0' });
  console.log(`[api] API 服务已启动: http://127.0.0.1:${env.API_PORT}`);

  const shutdown = async (): Promise<void> => {
    console.log('[api] 正在关闭...');
    server.close();
    await handle.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[api] 启动失败:', err);
  process.exit(1);
});
