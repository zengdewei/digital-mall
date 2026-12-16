import { defineConfig } from 'tsup';

/**
 * 自动化服务（Node / Docker / 1Panel）构建配置
 * 同 apps/api/tsup.config.ts：把 workspace 包与依赖打进 dist，运行镜像无需 node_modules
 * （playwright-core 在运行镜像里单独安装，保留 external）。
 */
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  splitting: false,
  // ESM 产物内 CJS 依赖的 require 兼容
  shims: true,
  // ESM 产物里 CJS 依赖的 require 兼容
  banner: {
    js: "import { createRequire as __dmCreateRequire } from 'node:module'; const require = __dmCreateRequire(import.meta.url);",
  },
  external: ['playwright', 'playwright-core'],
  noExternal: [/.*/],
  // noExternal 会覆盖上面的 external，这里再用 esbuild 层强制排除 playwright-core（运行镜像内单独安装）
  esbuildOptions(options) {
    options.external = [...(options.external ?? []), 'playwright', 'playwright-core'];
  },
});
