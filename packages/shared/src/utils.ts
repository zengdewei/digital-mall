/** 通用工具函数（前后端共用，保持无 Node 依赖以便浏览器端可用） */

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** 生成带前缀的短 ID，例如 ord_3f9k2m... */
export function genId(prefix: string, length = 16): string {
  let bytes: Uint8Array;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    bytes = crypto.getRandomValues(new Uint8Array(length));
  } else {
    bytes = new Uint8Array(length);
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let id = '';
  for (const b of bytes) id += ID_ALPHABET[b % ID_ALPHABET.length];
  return `${prefix}_${id}`;
}

/** 业务单号：前缀 + yyyyMMdd + 随机 */
export function genBizNo(prefix: string): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `${prefix}${ymd}${rand}`;
}

export function randomCode(length = 8, uppercase = true): string {
  const chars = uppercase ? 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' : 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone || phone.length < 7) return phone ?? '';
  return phone.replace(/(\d{3})\d+(\d{2})/, '$1****$2');
}

export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes('@')) return email ?? '';
  const [name, domain] = email.split('@');
  const masked = name.length <= 2 ? name[0] + '*' : name.slice(0, 2) + '***';
  return `${masked}@${domain}`;
}

export function formatDate(d: Date | string | number | null | undefined): string {
  if (!d) return '';
  const date = typeof d === 'object' ? d : new Date(d);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateTime(d: Date | string | number | null | undefined): string {
  if (!d) return '';
  const date = typeof d === 'object' ? d : new Date(d);
  return `${formatDate(date)} ${date.toTimeString().slice(0, 8)}`;
}

/** 简单深度合并（用于系统配置合并） */
export function deepMerge<T extends Record<string, unknown>>(base: T, patch: Partial<T>): T {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch ?? {})) {
    const b = out[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && b && typeof b === 'object' && !Array.isArray(b)) {
      out[k] = deepMerge(b as Record<string, unknown>, v as Record<string, unknown>);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function pickWeighted<T>(items: { item: T; weight: number }[]): T | undefined {
  const total = items.reduce((s, i) => s + Math.max(0, i.weight), 0);
  if (total <= 0) return items[0]?.item;
  let r = Math.random() * total;
  for (const i of items) {
    r -= Math.max(0, i.weight);
    if (r <= 0) return i.item;
  }
  return items[items.length - 1]?.item;
}

/** CSV 单行解析（支持引号包裹） */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuote = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuote = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
