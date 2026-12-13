/**
 * 数据库客户端：统一入口，双驱动支持。
 * - postgres://...  -> 标准 PostgreSQL（postgres.js 驱动，服务器/Docker 环境）
 * - pglite://path   -> 内嵌 PGlite（真实 PostgreSQL 编译为 WASM，零依赖本地开发/测试）
 * 两者共用同一套 Drizzle schema 与迁移 SQL。
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePostgresJs } from 'drizzle-orm/postgres-js';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import * as schema from './schema/index';

export type Database = PgDatabase<PgQueryResultHKT, typeof schema, ExtractTablesWithRelations<typeof schema>>;

export type DbDriver = 'postgres' | 'pglite';

export interface DbHandle {
  db: Database;
  driver: DbDriver;
  info: string;
  close(): Promise<void>;
}

export function createDb(url?: string): DbHandle {
  const runtimeOverride = (globalThis as unknown as { __DIGITAL_MALL_ENV_OVERRIDE__?: Record<string, string> })
    .__DIGITAL_MALL_ENV_OVERRIDE__;
  const databaseUrl = url ?? runtimeOverride?.DATABASE_URL ?? process.env.DATABASE_URL ?? 'pglite://./data/pglite';
  const isWorkers = (globalThis as unknown as { __WORKERS_RUNTIME__?: boolean }).__WORKERS_RUNTIME__ === true;
  if (databaseUrl.startsWith('pglite:')) {
    // Workers 无文件系统，PGlite（WASM + 本地目录）无法运行，必须用 Serverless PostgreSQL
    if (isWorkers) {
      throw new Error(
        '[database] Cloudflare Workers 不支持 PGlite，请绑定 Hyperdrive 或注入 Serverless PostgreSQL 的 DATABASE_URL',
      );
    }
    const rawDir = databaseUrl.slice('pglite://'.length) || './data/pglite';
    const dataDir = path.isAbsolute(rawDir) ? rawDir : path.resolve(process.cwd(), rawDir);
    fs.mkdirSync(dataDir, { recursive: true });
    const client = new PGlite(dataDir);
    const db = drizzlePglite(client, { schema }) as unknown as Database;
    return { db, driver: 'pglite', info: `pglite://${dataDir}`, close: () => client.close() };
  }
  // Workers：每 isolate 只保留 1 条连接；Hyperdrive/事务池不支持预处理语句，需 prepare:false
  const client = isWorkers
    ? postgres(databaseUrl, { max: 1, prepare: false, fetch_types: false, idle_timeout: 0 })
    : postgres(databaseUrl, { max: 10, idle_timeout: 20 });
  const db = drizzlePostgresJs(client, { schema }) as unknown as Database;
  return { db, driver: 'postgres', info: databaseUrl.replace(/:[^:@/]+@/, ':***@'), close: () => client.end({ timeout: 1 }) };
}

/**
 * 注意（PGlite 约束）：PGlite 为单连接数据库，同一进程内它自己会排队查询，
 * 但**事务回调中不得再通过主连接发起新查询**（会永久排队在打开的事务之后，造成死锁）。
 * 业务代码约定：事务回调只使用事务执行器 tx；需要读取配置等必须在事务外完成。
 * （标准 PostgreSQL 驱动无此限制，同一套代码两种环境均安全。）
 */

/** 单例句柄（进程内复用） */
const globalForDb = globalThis as unknown as { __digitalMallDb?: DbHandle };
export function getDb(): DbHandle {
  if (!globalForDb.__digitalMallDb) globalForDb.__digitalMallDb = createDb();
  return globalForDb.__digitalMallDb;
}

/**
 * 设置/清理当前请求的数据库句柄。
 * Cloudflare Workers 限制：一个请求里创建的 I/O 对象（socket）不能给另一个请求使用，
 * 因此 Worker 入口必须**每请求**创建句柄、请求结束即关闭，不能像 Node 那样全局复用。
 * Node 环境（自托管/开发）不需要调用本函数，getDb() 的进程内单例即可。
 */
export function setDbHandle(handle: DbHandle | null): void {
  if (handle) globalForDb.__digitalMallDb = handle;
  else delete globalForDb.__digitalMallDb;
}

/** 迁移 SQL 目录解析（开发 / 构建产物 / Docker 多种 cwd 兼容） */
export function resolveMigrationsFolder(): string {
  const candidates = [
    path.resolve(process.cwd(), 'packages/database/drizzle'),
    path.resolve(process.cwd(), 'drizzle'),
    path.resolve(process.cwd(), '../database/drizzle'),
  ];
  try {
    const here = import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(here, '../../drizzle'));
    candidates.push(path.resolve(here, '../drizzle'));
  } catch {
    /* ignore */
  }
  for (const dir of candidates) if (fs.existsSync(dir)) return dir;
  throw new Error(`未找到数据库迁移目录，尝试过: ${candidates.join(', ')}`);
}
