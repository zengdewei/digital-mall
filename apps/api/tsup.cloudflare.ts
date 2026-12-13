import path from 'node:path';
import { defineConfig } from 'tsup';

/**
 * Cloudflare Workers 构建配置（产出 dist/index.cloudflare.js）
 *
 * 与 Node 构建（package.json 的 build）的差异：
 * - 入口是 src/cloudflare.ts（fetch/scheduled/queue 三事件）
 * - PGlite 被 alias 到打包占位（WASM + fs 在 Workers 不可用）
 * - BullMQ / Playwright 保持 external（Workers 上不会用到）
 */
export default defineConfig({
  entry: { 'index.cloudflare': 'src/cloudflare.ts' },
  format: ['esm'],
  target: 'es2022',
  outDir: 'dist',
  clean: false,
  sourcemap: true,
  splitting: false,
  dts: false,
  external: ['bullmq', 'ioredis', 'playwright', 'playwright-core'],
  esbuildOptions(options) {
    options.alias = {
      ...options.alias,
      '@electric-sql/pglite': path.resolve(__dirname, 'src/stubs/pglite.ts'),
    };
  },
});
