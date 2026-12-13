/** 迁移执行器：两种驱动使用同一套 drizzle SQL 迁移文件 */
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { migrate as migratePostgresJs } from 'drizzle-orm/postgres-js/migrator';
import type { Database, DbDriver } from './client';
import { resolveMigrationsFolder } from './client';

export async function runMigrations(db: Database, driver: DbDriver, folder?: string): Promise<void> {
  const migrationsFolder = folder ?? resolveMigrationsFolder();
  if (driver === 'pglite') {
    await migratePglite(db as never, { migrationsFolder });
  } else {
    await migratePostgresJs(db as never, { migrationsFolder });
  }
}
