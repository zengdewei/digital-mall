/**
 * Cloudflare Pages Functions：将 /api/* 请求反代到 API Worker。
 * 部署 Pages 时本目录自动作为 Functions 生效。
 * 将下面 API_WORKER_URL 换成你的 Worker 地址，或绑定 Service Binding。
 */
export const onRequest: PagesFunction = async (context) => {
  const API_WORKER_URL = context.env.API_WORKER_URL ?? 'https://digital-mall-api.<your-subdomain>.workers.dev';
  const url = new URL(context.request.url);
  const target = `${API_WORKER_URL}${url.pathname}${url.search}`;

  const headers = new Headers(context.request.headers);
  headers.set('X-Forwarded-Host', url.host);

  const resp = await fetch(target, {
    method: context.request.method,
    headers,
    body: ['GET', 'HEAD'].includes(context.request.method) ? undefined : await context.request.arrayBuffer(),
  });

  const respHeaders = new Headers(resp.headers);
  respHeaders.set('Access-Control-Allow-Origin', url.origin);
  respHeaders.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  respHeaders.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  return new Response(resp.body, { status: resp.status, headers: respHeaders });
};
