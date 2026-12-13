/**
 * 统一文件存储接口（StorageProvider）。
 * local   -> 本地磁盘（开发/自托管默认，API 提供静态下载路由）
 * s3      -> S3 兼容对象存储（AWS S3 / Cloudflare R2 / MinIO），aws4fetch 签名
 */
import path from 'node:path';
import fs from 'node:fs/promises';
import { AwsClient } from 'aws4fetch';
import { env } from '@digital-mall/config';

export interface StorageProvider {
  readonly driverId: string;
  /** 写入对象，返回可访问 URL */
  put(key: string, data: Buffer | Uint8Array | string, contentType: string): Promise<string>;
  /** 读取对象（local 驱动直接读文件；s3 驱动返回下载 URL） */
  get(key: string): Promise<{ data: Buffer; contentType: string }>;
  delete(key: string): Promise<void>;
  /** 公开访问地址 */
  publicUrl(key: string): string;
}

// ---------------- Local 驱动 ----------------
export class LocalStorageProvider implements StorageProvider {
  readonly driverId = 'local';
  private root: string;
  private publicBase: string;

  constructor(rootDir: string, publicBase: string) {
    this.root = path.resolve(process.cwd(), rootDir);
    this.publicBase = publicBase.replace(/\/$/, '');
  }

  private filePath(key: string): string {
    const safe = key.replace(/\.\./g, '').replace(/^\/+/, '');
    return path.join(this.root, safe);
  }

  async put(key: string, data: Buffer | Uint8Array | string, contentType: string): Promise<string> {
    const file = this.filePath(key);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    await fs.writeFile(file, buf);
    await fs.writeFile(`${file}.meta`, contentType, 'utf8');
    return this.publicUrl(key);
  }

  async get(key: string): Promise<{ data: Buffer; contentType: string }> {
    const file = this.filePath(key);
    const data = await fs.readFile(file);
    let contentType = 'application/octet-stream';
    try {
      contentType = (await fs.readFile(`${file}.meta`, 'utf8')).trim() || contentType;
    } catch {
      /* ignore */
    }
    return { data, contentType };
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.filePath(key), { force: true });
    await fs.rm(`${this.filePath(key)}.meta`, { force: true });
  }

  publicUrl(key: string): string {
    return `${this.publicBase}/api/assets/files/${key}`;
  }
}

// ---------------- S3 / R2 / MinIO 驱动 ----------------
export class S3StorageProvider implements StorageProvider {
  readonly driverId = 's3';
  private client: AwsClient;
  private endpoint: string;
  private bucket: string;
  private publicBase: string;

  constructor(opts: { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string; publicBase: string }) {
    if (!opts.endpoint || !opts.accessKeyId) throw new Error('S3 存储未配置完整（endpoint/accessKeyId）');
    this.client = new AwsClient({ accessKeyId: opts.accessKeyId, secretAccessKey: opts.secretAccessKey });
    this.endpoint = opts.endpoint.replace(/\/$/, '');
    this.bucket = opts.bucket;
    this.publicBase = opts.publicBase?.replace(/\/$/, '') ?? '';
  }

  private objectUrl(key: string): string {
    return `${this.endpoint}/${this.bucket}/${key}`;
  }

  async put(key: string, data: Buffer | Uint8Array | string, contentType: string): Promise<string> {
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const resp = await this.client.fetch(this.objectUrl(key), {
      method: 'PUT',
      body: new Uint8Array(buf),
      headers: { 'Content-Type': contentType },
    });
    if (!resp.ok) throw new Error(`S3 上传失败 HTTP ${resp.status}`);
    return this.publicUrl(key);
  }

  async get(key: string): Promise<{ data: Buffer; contentType: string }> {
    const resp = await this.client.fetch(this.objectUrl(key), { method: 'GET' });
    if (!resp.ok) throw new Error(`S3 读取失败 HTTP ${resp.status}`);
    return { data: Buffer.from(await resp.arrayBuffer()), contentType: resp.headers.get('content-type') ?? 'application/octet-stream' };
  }

  async delete(key: string): Promise<void> {
    await this.client.fetch(this.objectUrl(key), { method: 'DELETE' });
  }

  publicUrl(key: string): string {
    if (this.publicBase) return `${this.publicBase}/${key}`;
    return `/api/assets/files/s3/${encodeURIComponent(key)}`;
  }
}

// ---------------- 工厂 ----------------
let provider: StorageProvider | null = null;

export function getStorage(): StorageProvider {
  if (provider) return provider;
  if (env.STORAGE_DRIVER === 's3') {
    provider = new S3StorageProvider({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      publicBase: env.S3_PUBLIC_BASE_URL,
    });
  } else {
    provider = new LocalStorageProvider(env.STORAGE_LOCAL_DIR, '');
  }
  return provider;
}
