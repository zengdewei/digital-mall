/** 轻量分级日志 */
import { env } from '@digital-mall/config';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const;
type Level = keyof typeof LEVELS;

function log(level: Level, tag: string, ...args: unknown[]): void {
  const threshold = LEVELS[env.LOG_LEVEL as Level] ?? 0;
  if (LEVELS[level] < threshold) return;
  const prefix = `[${level}][${tag}]`;
  if (level === 'error') console.error(prefix, ...args);
  else if (level === 'warn') console.warn(prefix, ...args);
  else console.log(prefix, ...args);
}

export function createLogger(tag: string) {
  return {
    debug: (...args: unknown[]) => log('debug', tag, ...args),
    info: (...args: unknown[]) => log('info', tag, ...args),
    warn: (...args: unknown[]) => log('warn', tag, ...args),
    error: (...args: unknown[]) => log('error', tag, ...args),
  };
}
