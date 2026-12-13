/** 系统设置读写（system_configs，带缓存与默认值合并） */
import { eq } from 'drizzle-orm';
import { systemConfigs } from '@digital-mall/database';
import { DEFAULT_SITE_CONFIG, deepMerge } from '@digital-mall/shared';
import { db } from './db';
import { getCache } from '@digital-mall/queue-sdk';

export const SETTINGS_DEFAULTS: Record<string, Record<string, unknown>> = {
  site: { ...DEFAULT_SITE_CONFIG },
  payment: { feeBps: 60, mockEnabled: true },
  procurement: {
    maxRetries: 3,
    pollIntervalMs: 5000,
    weights: { price: 45, successRate: 25, deliverySpeed: 15, priority: 10, stability: 5 },
  },
  sync: { intervalMinutes: 30 },
  automation: { mockBrowser: true, concurrency: 2 },
};

export async function getSettings<T = Record<string, unknown>>(key: string): Promise<T> {
  const cache = getCache();
  const cached = await cache.get<Record<string, unknown>>(`settings:${key}`);
  if (cached) return cached as T;
  const [row] = await db().select().from(systemConfigs).where(eq(systemConfigs.key, key));
  const merged = deepMerge(SETTINGS_DEFAULTS[key] ?? {}, (row?.value ?? {}) as Record<string, unknown>);
  await cache.set(`settings:${key}`, merged, 60);
  return merged as T;
}

export async function updateSettings(key: string, patch: Record<string, unknown>): Promise<Record<string, unknown>> {
  const current = await getSettings<Record<string, unknown>>(key);
  const merged = deepMerge(current, patch);
  await db()
    .insert(systemConfigs)
    .values({ key, value: merged, group: key, updatedAt: new Date() })
    .onConflictDoUpdate({ target: systemConfigs.key, set: { value: merged, updatedAt: new Date() } });
  await getCache().del(`settings:${key}`);
  return merged;
}

export async function invalidateSettings(key?: string): Promise<void> {
  if (key) await getCache().del(`settings:${key}`);
}
