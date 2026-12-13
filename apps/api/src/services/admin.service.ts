/** 管理员 / 角色 / 审计日志服务 */
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { admins, auditLogs, permissions, rolePermissions, roles } from '@digital-mall/database';
import { genId, ERROR_CODES, PERMISSIONS, ROLE_PRESETS } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';
import { hashPassword, signAdminToken, verifyPassword } from '../lib/auth';
import { maskSecret } from '../lib/crypto';

export async function adminLogin(account: string, password: string, ip?: string) {
  const [admin] = await db().select().from(admins).where(eq(admins.username, account));
  if (!admin) throw new ApiError(ERROR_CODES.PASSWORD_WRONG);
  if (admin.status !== 'active') throw new ApiError(ERROR_CODES.USER_DISABLED, '管理员账号已禁用');
  const valid = await verifyPassword(password, admin.passwordHash);
  if (!valid) throw new ApiError(ERROR_CODES.PASSWORD_WRONG);
  await db().update(admins).set({ lastLoginAt: new Date(), lastLoginIp: ip ?? null }).where(eq(admins.id, admin.id));
  const { token, expiresIn } = await signAdminToken(admin);
  return { admin, token, expiresIn };
}

export async function ensurePermissionTablesSeeded(): Promise<void> {
  const [{ c }] = await db().select({ c: sql<number>`count(*)::int` }).from(permissions);
  if (Number(c) === 0) {
    for (const p of PERMISSIONS) {
      await db().insert(permissions).values({ id: genId('perm'), code: p.code, name: p.name, group: p.group }).onConflictDoNothing();
    }
  }
}

export async function listRoles() {
  const roleRows = await db().select().from(roles).orderBy(asc(roles.createdAt));
  const permRows = await db()
    .select({ roleId: rolePermissions.roleId, code: permissions.code, name: permissions.name, group: permissions.group })
    .from(rolePermissions)
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId));
  return roleRows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    remark: r.remark,
    isSystem: r.isSystem,
    permissions: permRows.filter((p) => p.roleId === r.id).map((p) => p.code),
  }));
}

export async function updateRolePermissions(roleId: string, permissionCodes: string[]): Promise<void> {
  const [role] = await db().select().from(roles).where(eq(roles.id, roleId));
  if (!role) throw new ApiError(ERROR_CODES.NOT_FOUND, '角色不存在');
  const allPerms = await db().select().from(permissions);
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));
  await db().delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
  for (const code of permissionCodes) {
    const pid = permMap.get(code);
    if (pid) await db().insert(rolePermissions).values({ roleId, permissionId: pid }).onConflictDoNothing();
  }
}

export async function createRole(input: { code: string; name: string; remark?: string; permissions?: string[] }): Promise<void> {
  if (!/^[a-z0-9_]{2,32}$/.test(input.code)) throw new ApiError(ERROR_CODES.VALIDATION, '角色编码需为小写字母/数字/下划线');
  await db().insert(roles).values({ id: genId('role'), code: input.code, name: input.name, remark: input.remark ?? null, isSystem: false }).onConflictDoNothing();
  const [role] = await db().select().from(roles).where(eq(roles.code, input.code));
  if (role && input.permissions) await updateRolePermissions(role.id, input.permissions);
}

export async function listPermissions() {
  return db().select().from(permissions).orderBy(asc(permissions.group), asc(permissions.code));
}

export async function listAdmins(opts: { page: number; pageSize: number }) {
  const rows = await db().select().from(admins).orderBy(desc(admins.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(admins);
  const roleRows = await db().select().from(roles);
  const roleMap = new Map(roleRows.map((r) => [r.code, r.name]));
  return {
    items: rows.map((r) => ({
      id: r.id,
      username: r.username,
      realName: r.realName,
      roleCode: r.roleCode,
      roleName: roleMap.get(r.roleCode) ?? r.roleCode,
      status: r.status,
      lastLoginAt: r.lastLoginAt,
      createdAt: r.createdAt,
    })),
    total: Number(cnt?.c ?? 0),
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function createAdmin(input: { username: string; password: string; realName?: string; roleCode: string }): Promise<void> {
  if (!/^[a-zA-Z0-9_]{3,32}$/.test(input.username)) throw new ApiError(ERROR_CODES.VALIDATION, '用户名格式不正确');
  const existing = await db().select().from(admins).where(eq(admins.username, input.username));
  if (existing.length) throw new ApiError(ERROR_CODES.USER_EXISTS, '管理员用户名已存在');
  await db().insert(admins).values({
    id: genId('adm'),
    username: input.username,
    passwordHash: await hashPassword(input.password),
    realName: input.realName ?? null,
    roleCode: input.roleCode,
    status: 'active',
  });
}

export async function updateAdmin(id: string, patch: { realName?: string; roleCode?: string; status?: string; password?: string }): Promise<void> {
  const [admin] = await db().select().from(admins).where(eq(admins.id, id));
  if (!admin) throw new ApiError(ERROR_CODES.USER_NOT_FOUND);
  await db()
    .update(admins)
    .set({
      realName: patch.realName ?? admin.realName,
      roleCode: patch.roleCode ?? admin.roleCode,
      status: (patch.status as 'active' | 'disabled') ?? admin.status,
      passwordHash: patch.password ? await hashPassword(patch.password) : admin.passwordHash,
      updatedAt: new Date(),
    })
    .where(eq(admins.id, id));
}

export async function deleteAdmin(id: string): Promise<void> {
  const [admin] = await db().select().from(admins).where(eq(admins.id, id));
  if (!admin) return;
  if (admin.username === 'admin') throw new ApiError(ERROR_CODES.FORBIDDEN, '内置管理员不可删除');
  await db().delete(admins).where(eq(admins.id, id));
}

export async function writeAudit(input: { adminId?: string | null; adminName?: string | null; action: string; module: string; targetId?: string | null; detail?: Record<string, unknown>; ip?: string | null; userAgent?: string | null }): Promise<void> {
  await db().insert(auditLogs).values({
    id: genId('aud'),
    adminId: input.adminId ?? null,
    adminName: input.adminName ?? null,
    action: input.action,
    module: input.module,
    targetId: input.targetId ?? null,
    detail: input.detail ?? null,
    ip: input.ip ?? null,
    userAgent: input.userAgent ?? null,
    createdAt: new Date(),
  });
}

export async function listAuditLogs(opts: { page: number; pageSize: number; module?: string }) {
  const where = opts.module ? eq(auditLogs.module, opts.module) : undefined;
  const rows = await db().select().from(auditLogs).where(where).orderBy(desc(auditLogs.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(auditLogs).where(where);
  return { items: rows, total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}

export function maskConfigSecrets<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = { ...obj };
  for (const key of Object.keys(out)) {
    if (/key|secret|token|password/i.test(key) && typeof out[key] === 'string') {
      out[key] = maskSecret(out[key] as string);
    }
  }
  return out as T;
}

/** 确保默认角色存在（首次启动时） */
export async function ensureRolesSeeded(): Promise<void> {
  const [{ c }] = await db().select({ c: sql<number>`count(*)::int` }).from(roles);
  if (Number(c) > 0) return;
  await ensurePermissionTablesSeeded();
  const allPerms = await db().select().from(permissions);
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));
  for (const preset of ROLE_PRESETS) {
    await db().insert(roles).values({ id: genId('role'), code: preset.code, name: preset.name, remark: preset.remark, isSystem: true }).onConflictDoNothing();
    const [role] = await db().select().from(roles).where(eq(roles.code, preset.code));
    if (role) {
      for (const code of preset.permissions) {
        const pid = permMap.get(code);
        if (pid) await db().insert(rolePermissions).values({ roleId: role.id, permissionId: pid }).onConflictDoNothing();
      }
    }
  }
}

export async function findAdminById(id: string) {
  const [row] = await db().select().from(admins).where(and(eq(admins.id, id)));
  return row;
}
