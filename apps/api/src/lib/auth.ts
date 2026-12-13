/** 认证与权限：JWT 签发/校验、会话管理、RBAC 权限中间件 */
import { sign, verify } from 'hono/jwt';
import bcrypt from 'bcryptjs';
import type { MiddlewareHandler } from 'hono';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { admins, rolePermissions, roles, userSessions, users, permissions } from '@digital-mall/database';
import { getDb } from './db';
import { sha256Hex } from './crypto';
import { env } from '@digital-mall/config';
import { genId } from '@digital-mall/shared';
import { ApiError } from './http';
import { ERROR_CODES } from '@digital-mall/shared';
import type { AppEnv } from './env-type';

const USER_TYPE = 'user';
const ADMIN_TYPE = 'admin';

export interface UserJwtPayload {
  sub: string;
  type: 'user';
  username: string;
  sid: string; // 会话ID，支持服务端吊销
  exp: number;
}

export interface AdminJwtPayload {
  sub: string;
  type: 'admin';
  username: string;
  roleCode: string;
  exp: number;
}

function expiresInSeconds(expiresIn: string): number {
  const m = /^(\d+)([dhm])$/.exec(expiresIn);
  if (!m) return 7 * 86400;
  const n = Number(m[1]);
  return m[2] === 'd' ? n * 86400 : m[2] === 'h' ? n * 3600 : n * 60;
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function signUserToken(user: { id: string; username: string }): Promise<{ token: string; sessionId: string; expiresIn: number }> {
  const expiresIn = expiresInSeconds(env.JWT_EXPIRES_IN);
  const sessionId = genId('sess');
  const token = await sign(
    { sub: user.id, type: USER_TYPE, username: user.username, sid: sessionId, exp: Math.floor(Date.now() / 1000) + expiresIn } satisfies UserJwtPayload,
    env.JWT_SECRET,
  );
  const db = getDb().db;
  await db.insert(userSessions).values({
    id: sessionId,
    userId: user.id,
    tokenHash: sha256Hex(sessionId),
    expiresAt: new Date(Date.now() + expiresIn * 1000),
  });
  return { token, sessionId, expiresIn };
}

export async function signAdminToken(admin: { id: string; username: string; roleCode: string }): Promise<{ token: string; expiresIn: number }> {
  const expiresIn = expiresInSeconds(env.ADMIN_JWT_EXPIRES_IN);
  const token = await sign(
    { sub: admin.id, type: ADMIN_TYPE, username: admin.username, roleCode: admin.roleCode, exp: Math.floor(Date.now() / 1000) + expiresIn } satisfies AdminJwtPayload,
    env.ADMIN_JWT_SECRET,
  );
  return { token, expiresIn };
}

async function revokeUserSession(sessionId: string): Promise<void> {
  const db = getDb().db;
  await db.update(userSessions).set({ revokedAt: new Date() }).where(eq(userSessions.id, sessionId));
}

/** 可选挂载用户（不强制登录） */
export const attachUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
  if (token) {
    try {
      const payload = (await verify(token, env.JWT_SECRET, 'HS256')) as unknown as UserJwtPayload;
      if (payload.type === USER_TYPE && payload.sid) {
        const db = getDb().db;
        const [session] = await db
          .select()
          .from(userSessions)
          .where(and(eq(userSessions.id, payload.sid), isNull(userSessions.revokedAt), gt(userSessions.expiresAt, new Date())));
        if (session) {
          const [user] = await db.select().from(users).where(eq(users.id, payload.sub));
          if (user && user.status === 'active') c.set('user', user);
        }
      }
    } catch {
      /* 无效 token 忽略 */
    }
  }
  await next();
};

export function requireUser(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) throw new ApiError(ERROR_CODES.UNAUTHORIZED);
    await next();
  };
}

/** 当前管理员（带角色权限） */
export interface AdminContextUser {
  id: string;
  username: string;
  roleCode: string;
  realName: string | null;
  permissions: string[];
}

async function loadAdminPermissions(roleCode: string): Promise<string[]> {
  const db = getDb().db;
  const [role] = await db.select().from(roles).where(eq(roles.code, roleCode));
  if (!role) return [];
  const rows = await db
    .select({ code: permissions.code })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .where(eq(rolePermissions.roleId, role.id));
  return rows.map((r) => r.code);
}

export const attachAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
  if (token) {
    try {
      const payload = (await verify(token, env.ADMIN_JWT_SECRET, 'HS256')) as unknown as AdminJwtPayload;
      if (payload.type === ADMIN_TYPE) {
        const db = getDb().db;
        const [admin] = await db.select().from(admins).where(eq(admins.id, payload.sub));
        if (admin && admin.status === 'active') {
          const perms = await loadAdminPermissions(admin.roleCode);
          c.set('admin', { id: admin.id, username: admin.username, roleCode: admin.roleCode, realName: admin.realName, permissions: perms } satisfies AdminContextUser);
        }
      }
    } catch {
      /* ignore */
    }
  }
  await next();
};

export function requireAdmin(): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const admin = c.get('admin');
    if (!admin) throw new ApiError(ERROR_CODES.UNAUTHORIZED);
    await next();
  };
}

export function requirePermission(...codes: string[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const admin = c.get('admin');
    if (!admin) throw new ApiError(ERROR_CODES.UNAUTHORIZED);
    const has = codes.some((code) => admin.permissions.includes(code));
    if (!has) throw new ApiError(ERROR_CODES.FORBIDDEN);
    await next();
  };
}

export async function logoutUser(sessionId: string): Promise<void> {
  await revokeUserSession(sessionId);
}

export type UserRow = typeof users.$inferSelect;
