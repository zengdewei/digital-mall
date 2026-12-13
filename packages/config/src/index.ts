/**
 * 统一环境变量加载与校验（服务端专用，浏览器端禁止引用本包）。
 * - 自动加载 monorepo 根目录或进程 CWD 的 .env（Node process.loadEnvFile）
 * - 未配置 DATABASE_URL 时本地开发自动回落到内嵌 PGlite（真实 PostgreSQL/WASM，数据落盘）
 * - 未配置 REDIS_URL 时队列/缓存自动降级为内存实现
 */
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';

let envLoaded = false;

/** 是否运行在 Cloudflare Workers（无常驻文件系统，配置由绑定注入） */
function isWorkersRuntime(): boolean {
  const g = globalThis as unknown as { __WORKERS_RUNTIME__?: boolean };
  if (g.__WORKERS_RUNTIME__) return true;
  try {
    return typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';
  } catch {
    return false;
  }
}

function loadEnvFiles(): void {
  if (envLoaded) return;
  envLoaded = true;
  // Workers：vars/secrets 由运行时直接注入 process.env，跳过 .env 读取（node:fs 不可用）
  if (isWorkersRuntime()) return;
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
    path.resolve(process.cwd(), '../../../.env'),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      try {
        process.loadEnvFile(file);
        break;
      } catch {
        /* ignore malformed lines */
      }
    }
  }
}

const schema = z.object({
  API_PORT: z.coerce.number().default(3001),
  AUTOMATION_PORT: z.coerce.number().default(3010),
  WEB_DEV_PORT: z.coerce.number().default(5173),
  ADMIN_DEV_PORT: z.coerce.number().default(5174),
  CORS_ORIGINS: z.string().default(''),
  NODE_ENV: z.string().default('development'),

  DATABASE_URL: z.string().optional(),
  AUTO_MIGRATE: z.string().default('true'),
  AUTO_SEED: z.string().default('false'),

  REDIS_URL: z.string().optional(),
  QUEUE_DRIVER: z.enum(['auto', 'memory', 'bullmq']).default('auto'),
  CACHE_DRIVER: z.enum(['auto', 'memory', 'redis']).default('auto'),

  JWT_SECRET: z.string().default('dev-user-jwt-secret-change-in-production'),
  ADMIN_JWT_SECRET: z.string().default('dev-admin-jwt-secret-change-in-production'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  ADMIN_JWT_EXPIRES_IN: z.string().default('7d'),
  ENCRYPTION_KEY: z.string().default('dev-encryption-key-please-change!!'),

  STORAGE_DRIVER: z.enum(['local', 's3', 'r2']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./data/uploads'),
  S3_ENDPOINT: z.string().default(''),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().default('digital-mall'),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  S3_PUBLIC_BASE_URL: z.string().default(''),

  PAYMENT_MOCK_ENABLED: z.string().default('true'),
  PAYMENT_MOCK_QR_TTL_MINUTES: z.coerce.number().default(15),
  PAYMENT_FEE_BPS: z.coerce.number().default(60),

  PROCUREMENT_MAX_RETRIES: z.coerce.number().default(3),
  PROCUREMENT_POLL_INTERVAL_MS: z.coerce.number().default(5000),
  SYNC_INTERVAL_MINUTES: z.coerce.number().default(30),
  ORDER_PAYMENT_TIMEOUT_MINUTES: z.coerce.number().default(30),

  AUTOMATION_BASE_URL: z.string().default('http://127.0.0.1:3010'),
  AUTOMATION_INTERNAL_TOKEN: z.string().default('dev-automation-token'),
  AUTOMATION_MOCK_BROWSER: z.string().default('true'),
  PLAYWRIGHT_CHROMIUM_PATH: z.string().default(''),

  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
});

export type AppEnv = z.infer<typeof schema> & {
  corsOriginList: string[];
  isProd: boolean;
  usePglite: boolean;
  useRedis: boolean;
  queueDriver: 'memory' | 'bullmq';
  cacheDriver: 'memory' | 'redis';
  paymentMockEnabled: boolean;
  autoMigrate: boolean;
  autoSeed: boolean;
  automationMockBrowser: boolean;
};

/**
 * Worker 运行时注入的环境（globalThis 上传递，避免依赖 process.env 可写）。
 * 由 apps/api/src/cloudflare.ts 在动态导入业务模块前写入。
 */
function runtimeOverride(): Record<string, string> {
  const g = globalThis as unknown as { __DIGITAL_MALL_ENV_OVERRIDE__?: Record<string, string> };
  return g.__DIGITAL_MALL_ENV_OVERRIDE__ ?? {};
}

function buildEnv(): AppEnv {
  loadEnvFiles();
  // Workers：绑定（Hyperdrive 连接串等）以 override 形式合并进来，优先级高于进程环境
  const parsed = schema.parse({ ...process.env, ...runtimeOverride() });
  const usePglite = !parsed.DATABASE_URL || parsed.DATABASE_URL.startsWith('pglite:');
  const useRedis = Boolean(parsed.REDIS_URL);
  return {
    ...parsed,
    corsOriginList: parsed.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
    isProd: parsed.NODE_ENV === 'production',
    usePglite,
    useRedis,
    queueDriver:
      parsed.QUEUE_DRIVER === 'auto' ? (useRedis ? 'bullmq' : 'memory') : parsed.QUEUE_DRIVER === 'bullmq' && !useRedis ? 'memory' : parsed.QUEUE_DRIVER,
    cacheDriver:
      parsed.CACHE_DRIVER === 'auto' ? (useRedis ? 'redis' : 'memory') : parsed.CACHE_DRIVER === 'redis' && !useRedis ? 'memory' : parsed.CACHE_DRIVER,
    paymentMockEnabled: parsed.PAYMENT_MOCK_ENABLED === 'true',
    autoMigrate: parsed.AUTO_MIGRATE === 'true',
    autoSeed: parsed.AUTO_SEED === 'true',
    automationMockBrowser: parsed.AUTOMATION_MOCK_BROWSER === 'true',
  };
}

// 全局单例，避免重复解析
const globalForEnv = globalThis as unknown as { __digitalMallEnv?: AppEnv };
export const env: AppEnv = globalForEnv.__digitalMallEnv ?? (globalForEnv.__digitalMallEnv = buildEnv());

export function getDatabaseUrl(): string {
  return env.DATABASE_URL ?? 'pglite://./data/pglite';
}
