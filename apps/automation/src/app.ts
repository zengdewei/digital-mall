/** 自动化服务 HTTP API（供 API 服务 / 管理后台调用） */
import { Hono } from 'hono';
import { z } from 'zod';
import { env } from '@digital-mall/config';
import { parseBody, parseQuery } from './http';
import { listScripts } from './scripts';
import { taskManager } from './runner';

function authMiddleware(c: { req: { header(name: string): string | undefined } }, next: () => Promise<void>): Promise<void> {
  return (async () => {
    if (env.AUTOMATION_INTERNAL_TOKEN) {
      const token = c.req.header('x-internal-token');
      if (token !== env.AUTOMATION_INTERNAL_TOKEN) {
        throw new Error('unauthorized');
      }
    }
    await next();
  })();
}

export function createAutomationApp(): Hono {
  const app = new Hono();

  app.get('/health', (c) => {
    return c.json({
      code: 0,
      message: 'ok',
      data: {
        status: 'ok',
        driver: env.automationMockBrowser ? 'mock' : 'playwright',
        scripts: listScripts(),
        time: new Date().toISOString(),
      },
    });
  });

  app.use('/api/*', async (c, next) => {
    try {
      await authMiddleware(c as never, next);
    } catch {
      return c.json({ code: 401, message: 'unauthorized', data: null }, 401);
    }
  });

  /** 提交自动化任务 */
  app.post('/api/tasks', async (c) => {
    const body = await parseBody(
      c,
      z.object({
        supplierId: z.string().optional().nullable(),
        supplierCode: z.string().optional().nullable(),
        action: z.string().min(2),
        params: z.record(z.unknown()).optional(),
      }),
    );
    const taskId = await taskManager.submit(body);
    return c.json({ code: 0, message: 'ok', data: { taskId } });
  });

  /** 任务详情 */
  app.get('/api/tasks/:id', async (c) => {
    const task = await taskManager.get(c.req.param('id'));
    if (!task) return c.json({ code: 404, message: '任务不存在', data: null }, 404);
    return c.json({ code: 0, message: 'ok', data: task });
  });

  /** 任务列表 */
  app.get('/api/tasks', async (c) => {
    const { page, pageSize } = parseQuery(c, { page: '1', pageSize: '20' });
    return c.json({ code: 0, message: 'ok', data: await taskManager.list({ page, pageSize }) });
  });

  /** 取消排队任务 */
  app.post('/api/tasks/:id/cancel', async (c) => {
    const success = await taskManager.cancel(c.req.param('id'));
    return c.json({ code: 0, message: 'ok', data: { success } });
  });

  return app;
}
