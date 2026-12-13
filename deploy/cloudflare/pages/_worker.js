/**
 * Cloudflare Pages 高级模式（_worker.js）：同源反代 /api/* 到 API Worker。
 *
 * 说明：
 * - 直接上传（wrangler pages deploy）模式下，functions/ 目录不生效，
 *   官方支持的方式就是把本文件放进输出目录（dist/_worker.js）。
 * - 本文件接管全部请求，非 /api/* 必须交给 env.ASSETS 处理，否则静态资源 404。
 * - SPA 深链接回落到 index.html（等价于 not_found_handling = single-page-application）。
 *
 * 部署前由 scripts/build-pages.sh 把 __API_ORIGIN__ 替换成真实地址。
 */
const API_ORIGIN = '__API_ORIGIN__';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const target = new URL(url.pathname + url.search, API_ORIGIN);
      const headers = new Headers(request.headers);
      headers.set('X-Forwarded-Host', url.host);
      headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));

      const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
      const resp = await fetch(target, {
        method: request.method,
        headers,
        body,
        redirect: 'manual',
      });
      // 同源访问，无需改写 CORS；原样透传状态码与响应头
      return new Response(resp.body, { status: resp.status, headers: resp.headers });
    }

    const assetResp = await env.ASSETS.fetch(request);
    if (assetResp.status === 404 && (request.headers.get('accept') || '').includes('text/html')) {
      return env.ASSETS.fetch(new Request(new URL('/index.html', url), request));
    }
    return assetResp;
  },
};
