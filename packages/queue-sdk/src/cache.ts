/** 统一缓存接口：memory（默认）/ redis（配置 REDIS_URL 后自动启用） */
import { env } from '@digital-mall/config';

export interface CacheProvider {
  readonly driverId: string;
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
}

export class MemoryCacheProvider implements CacheProvider {
  readonly driverId = 'memory';
  private store = new Map<string, { value: unknown; expireAt: number }>();

  async get<T>(key: string): Promise<T | undefined> {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expireAt && hit.expireAt < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value as T;
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    this.store.set(key, { value, expireAt: ttlSeconds ? Date.now() + ttlSeconds * 1000 : 0 });
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }
}

export class RedisCacheProvider implements CacheProvider {
  readonly driverId = 'redis';
  private client: import('ioredis').default | null = null;

  private async getClient(): Promise<import('ioredis').default> {
    if (!this.client) {
      const Redis = (await import('ioredis')).default;
      this.client = new Redis(env.REDIS_URL!, { lazyConnect: false, maxRetriesPerRequest: 2 });
    }
    return this.client;
  }

  async get<T>(key: string): Promise<T | undefined> {
    const c = await this.getClient();
    const raw = await c.get(`dm:cache:${key}`);
    return raw ? (JSON.parse(raw) as T) : undefined;
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const c = await this.getClient();
    const raw = JSON.stringify(value);
    if (ttlSeconds) await c.set(`dm:cache:${key}`, raw, 'EX', ttlSeconds);
    else await c.set(`dm:cache:${key}`, raw);
  }

  async del(key: string): Promise<void> {
    const c = await this.getClient();
    await c.del(`dm:cache:${key}`);
  }
}

let cacheProvider: CacheProvider | null = null;

export function getCache(): CacheProvider {
  if (!cacheProvider) {
    cacheProvider = env.cacheDriver === 'redis' && env.REDIS_URL ? new RedisCacheProvider() : new MemoryCacheProvider();
  }
  return cacheProvider;
}
