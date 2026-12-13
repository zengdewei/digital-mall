/** Hono 上下文环境类型：统一 user/admin 变量类型 */
import type { UserRow } from './auth';
import type { AdminContextUser } from './auth';

export type AppEnv = {
  Variables: {
    user: UserRow;
    admin: AdminContextUser;
  };
};

export type { UserRow, AdminContextUser };
