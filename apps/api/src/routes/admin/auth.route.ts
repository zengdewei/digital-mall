/** /api/admin/* 管理端公共部分：登录 / 权限 */
import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env-type';
import { z } from 'zod';
import { ok, parseBody, rateLimit } from '../../lib/http';
import { attachAdmin, requireAdmin, type AdminContextUser } from '../../lib/auth';
import { adminLogin, listPermissions, listRoles } from '../../services/admin.service';

export const adminAuthRoute = new Hono<AppEnv>();

adminAuthRoute.use('*', attachAdmin);

adminAuthRoute.post('/login', rateLimit(20), async (c) => {
  const body = await parseBody(c, z.object({ username: z.string().min(2).max(64), password: z.string().min(6).max(64) }));
  const result = await adminLogin(body.username, body.password, c.req.header('x-forwarded-for') ?? undefined);
  return ok(c, {
    token: result.token,
    expiresIn: result.expiresIn,
    admin: {
      id: result.admin.id,
      username: result.admin.username,
      realName: result.admin.realName,
      roleCode: result.admin.roleCode,
    },
  });
});

adminAuthRoute.get('/me', requireAdmin(), async (c) => {
  const admin = c.get('admin') as AdminContextUser;
  return ok(c, admin);
});

adminAuthRoute.get('/roles', requireAdmin(), async (c) => {
  return ok(c, await listRoles());
});

adminAuthRoute.get('/permissions', requireAdmin(), async (c) => {
  return ok(c, await listPermissions());
});
