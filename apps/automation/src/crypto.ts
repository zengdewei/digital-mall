/**
 * AES-256-GCM 解密（与 apps/api/src/lib/crypto.ts 同构实现，密钥同源 ENCRYPTION_KEY）。
 * 自动化服务需解密供应商凭据以登录站点。
 */
import crypto from 'node:crypto';
import { createHash } from 'node:crypto';
import { env } from '@digital-mall/config';

function keyBytes(): Buffer {
  return createHash('sha256').update(env.ENCRYPTION_KEY).digest();
}

export function decrypt(payload: string | null | undefined): string {
  if (!payload) return '';
  if (!payload.startsWith('v1:')) return payload;
  const [, ivB64, dataB64, tagB64] = payload.split(':');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyBytes(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
