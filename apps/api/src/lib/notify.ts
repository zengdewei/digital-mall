/** 用户站内通知 */
import { notifications } from '@digital-mall/database';
import { db, type Executor } from './db';

export async function notifyUser(
  userId: string,
  type: string,
  title: string,
  content: string,
  orderId?: string | null,
  exec?: Executor,
): Promise<void> {
  const target = exec ?? db();
  await target.insert(notifications).values({ id: `ntf_${Date.now()}${Math.random().toString(36).slice(2, 8)}`, userId, type, title, content, orderId: orderId ?? null });
}
