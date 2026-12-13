/** 用户认证服务：注册 / 登录 / 登出 / 资料 */
import { and, eq, or } from 'drizzle-orm';
import { users } from '@digital-mall/database';
import { genId, ERROR_CODES } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';
import { hashPassword, signUserToken, verifyPassword, logoutUser as revokeSession, type UserRow } from '../lib/auth';

export interface RegisterInput {
  username: string;
  password: string;
  email?: string | null;
  phone?: string | null;
  nickname?: string | null;
}

export async function register(input: RegisterInput): Promise<{ user: UserRow; token: string; expiresIn: number }> {
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(input.username)) {
    throw new ApiError(ERROR_CODES.VALIDATION, '用户名需为 3-32 位字母/数字/下划线');
  }
  if (input.password.length < 6) throw new ApiError(ERROR_CODES.VALIDATION, '密码至少 6 位');
  const existing = await db()
    .select()
    .from(users)
    .where(or(eq(users.username, input.username), ...(input.email ? [eq(users.email, input.email)] : [])));
  if (existing.length > 0) throw new ApiError(ERROR_CODES.USER_EXISTS);
  const passwordHash = await hashPassword(input.password);
  const user: UserRow = {
    id: genId('usr'),
    username: input.username,
    email: input.email ?? null,
    phone: input.phone ?? null,
    passwordHash,
    nickname: input.nickname ?? input.username,
    avatar: null,
    status: 'active',
    balance: '0',
    remark: null,
    tags: [],
    lastLoginAt: new Date(),
    lastLoginIp: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await db().insert(users).values(user);
  const { token, expiresIn } = await signUserToken(user);
  return { user, token, expiresIn };
}

export async function login(account: string, password: string, ip?: string): Promise<{ user: UserRow; token: string; expiresIn: number }> {
  const [user] = await db()
    .select()
    .from(users)
    .where(or(eq(users.username, account), eq(users.email, account), eq(users.phone, account)));
  if (!user) throw new ApiError(ERROR_CODES.PASSWORD_WRONG);
  if (user.status !== 'active') throw new ApiError(ERROR_CODES.USER_DISABLED);
  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) throw new ApiError(ERROR_CODES.PASSWORD_WRONG);
  await db().update(users).set({ lastLoginAt: new Date(), lastLoginIp: ip ?? null }).where(eq(users.id, user.id));
  const { token, expiresIn } = await signUserToken(user);
  return { user, token, expiresIn };
}

export async function logout(sessionId: string): Promise<void> {
  await revokeSession(sessionId);
}

export async function updateProfile(userId: string, patch: { nickname?: string; avatar?: string; email?: string; phone?: string }): Promise<UserRow> {
  const [user] = await db().select().from(users).where(eq(users.id, userId));
  if (!user) throw new ApiError(ERROR_CODES.USER_NOT_FOUND);
  await db()
    .update(users)
    .set({
      nickname: patch.nickname ?? user.nickname,
      avatar: patch.avatar ?? user.avatar,
      email: patch.email ?? user.email,
      phone: patch.phone ?? user.phone,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
  const [fresh] = await db().select().from(users).where(eq(users.id, userId));
  return fresh!;
}

export async function changePassword(userId: string, oldPassword: string, newPassword: string): Promise<void> {
  const [user] = await db().select().from(users).where(eq(users.id, userId));
  if (!user) throw new ApiError(ERROR_CODES.USER_NOT_FOUND);
  const valid = await verifyPassword(oldPassword, user.passwordHash);
  if (!valid) throw new ApiError(ERROR_CODES.PASSWORD_WRONG, '原密码错误');
  if (newPassword.length < 6) throw new ApiError(ERROR_CODES.VALIDATION, '新密码至少 6 位');
  await db().update(users).set({ passwordHash: await hashPassword(newPassword), updatedAt: new Date() }).where(eq(users.id, userId));
}

export function publicUser(user: UserRow) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    phone: user.phone,
    nickname: user.nickname,
    avatar: user.avatar,
    balance: user.balance,
    status: user.status,
    createdAt: user.createdAt,
  };
}

export async function findUserById(id: string): Promise<UserRow | undefined> {
  const [row] = await db().select().from(users).where(and(eq(users.id, id)));
  return row;
}
