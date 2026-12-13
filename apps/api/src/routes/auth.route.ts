/** /api/auth/* 用户认证 */
import { Hono } from 'hono';
import { z } from 'zod';
import { ok, parseBody, rateLimit } from '../lib/http';
import { requireUser } from '../lib/auth';
import type { AppEnv } from '../lib/env-type';
import * as auth from '../services/auth.service';
import { login as doLogin, logout } from '../services/auth.service';

export const authRoute = new Hono<AppEnv>();

const registerSchema = z.object({
  username: z.string().min(3).max(32),
  password: z.string().min(6).max(64),
  email: z.string().email().optional().nullable(),
  phone: z.string().min(5).max(20).optional().nullable(),
  nickname: z.string().max(32).optional().nullable(),
});

const loginSchema = z.object({
  account: z.string().min(3).max(64),
  password: z.string().min(6).max(64),
});

authRoute.post('/register', rateLimit(20), async (c) => {
  const body = await parseBody(c, registerSchema);
  const result = await auth.register(body);
  return ok(c, {
    token: result.token,
    expiresIn: result.expiresIn,
    user: auth.publicUser(result.user),
  });
});

authRoute.post('/login', rateLimit(30), async (c) => {
  const body = await parseBody(c, loginSchema);
  const result = await doLogin(body.account, body.password, c.req.header('x-forwarded-for') ?? undefined);
  return ok(c, {
    token: result.token,
    expiresIn: result.expiresIn,
    user: auth.publicUser(result.user),
  });
});

authRoute.post('/logout', requireUser(), async (c) => {
  const sid = (c.get('jwtPayload') as { sid?: string } | undefined)?.sid;
  if (sid) await logout(sid);
  return ok(c, { success: true });
});

authRoute.get('/me', requireUser(), async (c) => {
  const user = c.get('user');
  return ok(c, auth.publicUser(user));
});

authRoute.put('/profile', requireUser(), async (c) => {
  const user = c.get('user');
  const body = await parseBody(
    c,
    z.object({
      nickname: z.string().max(32).optional(),
      avatar: z.string().max(500).optional(),
      email: z.string().email().optional(),
      phone: z.string().min(5).max(20).optional(),
    }),
  );
  const updated = await auth.updateProfile(user.id, body);
  return ok(c, auth.publicUser(updated));
});

authRoute.put('/password', requireUser(), async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ oldPassword: z.string().min(6), newPassword: z.string().min(6).max(64) }));
  await auth.changePassword(user.id, body.oldPassword, body.newPassword);
  return ok(c, { success: true });
});
