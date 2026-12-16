import { defineConfig } from 'tsup';

/**
 * API 服务端（Node / Docker / 1Panel）构建配置
 *
 * 关键点：tsup 默认把 package.json 的 dependencies（含 @digital-mall/* workspace 包）
 * 全部视为 external，产出的 dist 仍会 import 这些包；而运行镜像没有 node_modules，
 * 会直接报 ERR_MODULE_NOT_FOUND 反复重启。因此这里用 noExternal 把所有依赖打进产物。
 * 仅保留无法/无需打包的运行时可选依赖为 external。
 */
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  splitting: false,
  // 产物是 ESM，但依赖里有 CJS 包内部调用 require('fs') 等；注入 createRequire 兼容代码
  shims: true,
  // ESM 产物里 CJS 依赖（如 qrcode）会调用 require('fs')，需注入 createRequire 才能解析
  banner: {
    js: "import { createRequire as __dmCreateRequire } from 'node:module'; const require = __dmCreateRequire(import.meta.url);",
  },
  external: ['bullmq', 'ioredis', 'playwright', 'playwright-core'],
  noExternal: [/.*/],
  // noExternal 会覆盖上面的 external，这里再用 esbuild 层强制排除可选运行时依赖
  esbuildOptions(options) {
    options.external = [...(options.external ?? []), 'bullmq', 'ioredis', 'playwright', 'playwright-core'];
  },
});
