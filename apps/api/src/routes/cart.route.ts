/** /api/cart/* 购物车 */
import { Hono } from 'hono';
import type { AppEnv } from '../lib/env-type';
import { z } from 'zod';
import { ok, parseBody } from '../lib/http';
import { requireUser } from '../lib/auth';
import * as cart from '../services/cart.service';

export const cartRoute = new Hono<AppEnv>();

cartRoute.use('*', requireUser());

cartRoute.get('/', async (c) => {
  const user = c.get('user');
  return ok(c, await cart.getCart(user.id));
});

cartRoute.post('/', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ productId: z.string(), skuId: z.string().optional().nullable(), quantity: z.number().int().min(1).max(99).default(1) }));
  await cart.addToCart(user.id, body.productId, body.skuId ?? null, body.quantity);
  return ok(c, await cart.getCart(user.id));
});

cartRoute.put('/:id', async (c) => {
  const user = c.get('user');
  const body = await parseBody(c, z.object({ quantity: z.number().int().min(0).max(99) }));
  await cart.updateCartQuantity(user.id, c.req.param('id'), body.quantity);
  return ok(c, await cart.getCart(user.id));
});

cartRoute.delete('/:id', async (c) => {
  const user = c.get('user');
  await cart.removeCartItem(user.id, c.req.param('id'));
  return ok(c, await cart.getCart(user.id));
});

cartRoute.delete('/', async (c) => {
  const user = c.get('user');
  await cart.clearCart(user.id);
  return ok(c, []);
});
