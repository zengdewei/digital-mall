/** 自动化服务入口 */
import { serve, type ServerType } from '@hono/node-server';
import { env } from '@digital-mall/config';
import { runMigrations } from '@digital-mall/database/migrate';
import { getDb } from '@digital-mall/database';
import { createAutomationApp } from './app';

async function main(): Promise<void> {
  const handle = getDb();
  console.log(`[automation] 数据库: ${handle.driver} ${handle.info}`);
  if (env.autoMigrate) {
    await runMigrations(handle.db, handle.driver);
    console.log('[automation] 迁移完成');
  }
  const app = createAutomationApp();
  const server: ServerType = serve({ fetch: app.fetch, port: env.AUTOMATION_PORT, hostname: '0.0.0.0' });
  console.log(`[automation] 自动化服务已启动: http://127.0.0.1:${env.AUTOMATION_PORT}（driver=${env.automationMockBrowser ? 'mock' : 'playwright'}）`);

  const shutdown = async (): Promise<void> => {
    server.close();
    await handle.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

main().catch((err) => {
  console.error('[automation] 启动失败:', err);
  process.exit(1);
});
