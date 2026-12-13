/** 数据库 CLI：migrate / seed / reset（pnpm --filter @digital-mall/database <cmd>） */
import { sql } from 'drizzle-orm';
import { createDb, type DbHandle } from './client';
import { runMigrations } from './migrate';
import { seed } from './seed';

async function dropAll(handle: DbHandle): Promise<void> {
  // PGlite 与标准 PostgreSQL 均支持 DROP SCHEMA ... CASCADE
  await handle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
  await handle.db.execute(sql`CREATE SCHEMA public`);
  await handle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
}

async function main(): Promise<void> {
  const cmd = process.argv[2] ?? 'help';
  const handle = createDb();
  console.log(`[database] driver=${handle.driver} url=${handle.info}`);
  try {
    if (cmd === 'migrate') {
      await runMigrations(handle.db, handle.driver);
      console.log('[database] 迁移完成');
    } else if (cmd === 'seed') {
      await seed(handle.db);
      console.log('[database] 种子数据写入完成');
    } else if (cmd === 'reset') {
      console.log('[database] 清空数据库中...');
      await dropAll(handle);
      await runMigrations(handle.db, handle.driver);
      console.log('[database] 迁移完成');
      await seed(handle.db);
      console.log('[database] 种子数据写入完成，数据库已重置');
    } else {
      console.log('用法: tsx src/cli.ts <migrate|seed|reset>');
    }
  } finally {
    await handle.close();
  }
}

main().catch((err) => {
  console.error('[database] 失败:', err);
  process.exit(1);
});
