/** /api/categories /api/products /api/home 商城目录 */
import { Hono } from 'hono';
import type { AppEnv } from '../lib/env-type';
import { z } from 'zod';
import { getPageQuery, ok, parseQuery } from '../lib/http';
import { attachUser } from '../lib/auth';
import * as catalog from '../services/catalog.service';

export const catalogRoute = new Hono<AppEnv>();

catalogRoute.use('*', attachUser);

catalogRoute.get('/api/categories', async (c) => {
  return ok(c, await catalog.getCategoryTree());
});

catalogRoute.get('/api/products', async (c) => {
  const query = parseQuery(
    c,
    z.object({
      categoryId: z.string().optional(),
      categorySlug: z.string().optional(),
      q: z.string().optional(),
      tag: z.string().optional(),
      sort: z.enum(['newest', 'sales', 'price_asc', 'price_desc']).optional(),
      hot: z.enum(['true', 'false']).optional(),
      recommended: z.enum(['true', 'false']).optional(),
    }),
  );
  const { page, pageSize } = getPageQuery(c);
  return ok(
    c,
    await catalog.listProducts({
      categoryId: query.categoryId,
      categorySlug: query.categorySlug,
      q: query.q,
      tag: query.tag,
      sort: query.sort,
      hot: query.hot === 'true',
      recommended: query.recommended === 'true',
      page,
      pageSize,
    }),
  );
});

catalogRoute.get('/api/products/:id', async (c) => {
  return ok(c, await catalog.getProductDetail(c.req.param('id')));
});

catalogRoute.get('/api/home', async (c) => {
  return ok(c, await catalog.getHomeData());
});
