/** 敏感数据加密存储（AES-256-GCM）：供应商凭据、交付内容 */
import crypto from 'node:crypto';
import { createHash } from 'node:crypto';
import { env } from '@digital-mall/config';

function keyBytes(): Buffer {
  const material = env.ENCRYPTION_KEY;
  return createHash('sha256').update(material).digest();
}

export function encrypt(plain: string): string {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyBytes(), iv);
  const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${enc.toString('base64')}:${tag.toString('base64')}`;
}

export function decrypt(payload: string | null | undefined): string {
  if (!payload) return '';
  if (!payload.startsWith('v1:')) return payload; // 兼容未加密的历史数据
  const [, ivB64, dataB64, tagB64] = payload.split(':');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBytes(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/** 非敏感字段脱敏展示 */
export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 6) return '******';
  return `${secret.slice(0, 3)}******${secret.slice(-3)}`;
}
