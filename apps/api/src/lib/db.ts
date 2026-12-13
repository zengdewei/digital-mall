/** 数据库访问：单例 + 事务执行器类型 */
import { getDb, type Database } from '@digital-mall/database';

/** 事务回调收到的执行器与 Database 兼容 */
export type Executor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

export function db(): Database {
  return getDb().db;
}

export { getDb };
export type { Database };
