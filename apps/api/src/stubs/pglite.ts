/**
 * PGlite 打包占位（仅用于 Cloudflare Workers 构建）。
 *
 * PGlite 依赖 WASM + 本地文件系统，无法在 Workers 运行。
 * tsup.cloudflare.ts 通过 esbuild alias 把 `@electric-sql/pglite` 指向本文件，
 * 这样 createDb() 中的 pglite 分支在 Worker 上永远不会被真正加载；
 * 一旦误用会立刻抛出可读错误，而不是打包失败或运行时莫名崩溃。
 */
export class PGlite {
  constructor(_dataDir?: string) {
    throw new Error('[pglite] Cloudflare Workers 不支持 PGlite，请使用 Hyperdrive / Serverless PostgreSQL');
  }
}

export default PGlite;
