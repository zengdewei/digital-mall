/** /api/assets/* 静态资源：二维码 SVG / 占位图 / 文件上传下载（存储适配层） */
import { Hono } from 'hono';
import { getStorage } from '@digital-mall/storage-sdk';
import { generateQrSvg } from '@digital-mall/providers/qr';
import { genId } from '@digital-mall/shared';

export const assetsRoute = new Hono();

/** 支付二维码 SVG */
assetsRoute.get('/qr.svg', async (c) => {
  const data = new URL(c.req.url).searchParams.get('data') ?? 'https://digital-mall.example.com';
  const svg = await generateQrSvg(data.slice(0, 500));
  c.header('Content-Type', 'image/svg+xml');
  c.header('Cache-Control', 'public, max-age=300');
  return c.body(svg);
});

/** 商品/分类占位图（渐变 + 图标文字） */
assetsRoute.get('/placeholder.svg', (c) => {
  const params = new URL(c.req.url).searchParams;
  const icon = (params.get('icon') ?? '📦').slice(0, 4);
  const title = (params.get('title') ?? '数字商品').slice(0, 12);
  const hue = Math.abs([...title].reduce((a, ch) => a + ch.charCodeAt(0), 0)) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="hsl(${hue},70%,55%)"/>
    <stop offset="100%" stop-color="hsl(${(hue + 40) % 360},70%,45%)"/>
  </linearGradient></defs>
  <rect width="400" height="300" rx="16" fill="url(#g)"/>
  <text x="200" y="150" font-size="72" text-anchor="middle">${icon}</text>
  <text x="200" y="215" font-size="26" text-anchor="middle" fill="rgba(255,255,255,0.92)" font-family="sans-serif">${title}</text>
</svg>`;
  c.header('Content-Type', 'image/svg+xml');
  c.header('Cache-Control', 'public, max-age=86400');
  return c.body(svg);
});

/** 文件下载（local 存储驱动） */
assetsRoute.get('/files/*', async (c) => {
  const key = c.req.path.replace('/api/assets/files/', '');
  if (!key) return c.text('not found', 404);
  if (key.startsWith('s3/')) {
    // S3 公开桶走 publicBase；此处提供代理下载兜底
    const storage = getStorage();
    const objectKey = decodeURIComponent(key.slice(3));
    const obj = await storage.get(objectKey);
    c.header('Content-Type', obj.contentType);
    return c.body(new Uint8Array(obj.data));
  }
  const storage = getStorage();
  try {
    const obj = await storage.get(decodeURIComponent(key));
    c.header('Content-Type', obj.contentType);
    c.header('Content-Disposition', 'attachment; filename="download"');
    return c.body(new Uint8Array(obj.data));
  } catch {
    return c.text('not found', 404);
  }
});

/** 文件上传（管理端图片/凭证） */
assetsRoute.post('/upload', async (c) => {
  const formData = await c.req.formData();
  const file = formData.get('file');
  if (!(file instanceof File)) return c.json({ code: 400, message: '缺少文件', data: null }, 400);
  if (file.size > 10 * 1024 * 1024) return c.json({ code: 400, message: '文件最大 10MB', data: null }, 400);
  const ext = file.name.includes('.') ? file.name.split('.').pop()!.slice(0, 8) : 'bin';
  const key = `uploads/${new Date().toISOString().slice(0, 7)}/${genId('f')}.${ext}`;
  const storage = getStorage();
  const url = await storage.put(key, Buffer.from(await file.arrayBuffer()), file.type || 'application/octet-stream');
  return c.json({ code: 0, message: 'ok', data: { url, key, size: file.size, name: file.name } });
});
