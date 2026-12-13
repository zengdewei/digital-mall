/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 生产环境 API 地址（Cloudflare Pages 部署时指向 API Worker）；不设则走同源 /api */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
