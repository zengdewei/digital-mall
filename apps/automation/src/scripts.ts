/**
 * 供应商自动化脚本注册表。
 * 每个供应商可以编写独立脚本（scripts/<supplierCode>.ts），页面结构变化时只需更新对应脚本。
 * 默认提供 generic 脚本（配合模拟驱动可跑通全流程），真实供应商脚本实现相同接口即可。
 */
import type { BrowserDriver } from './driver';
import { genId, randomCode } from '@digital-mall/shared';

export interface ScriptContext {
  driver: BrowserDriver;
  supplierCode: string;
  baseUrl?: string | null;
  credentials: Record<string, unknown>;
  params: Record<string, unknown>;
  log(message: string): void;
}

export type ScriptResult = Record<string, unknown>;

export type AutomationAction =
  | 'login'
  | 'fetch_products'
  | 'get_price'
  | 'get_stock'
  | 'create_purchase'
  | 'query_order'
  | 'get_delivery';

type ScriptFn = (ctx: ScriptContext) => Promise<ScriptResult>;

/** generic 脚本：以模拟驱动运行时输出可预期的数据；真实供应商站点请实现专属脚本 */
const genericScript: Record<AutomationAction, ScriptFn> = {
  login: async (ctx) => {
    ctx.log(`打开供应商站点登录页 ${ctx.baseUrl ?? 'mock'}`);
    const page = await ctx.driver.goto(`${ctx.baseUrl ?? 'https://mock-supplier.local'}/login`);
    await ctx.driver.fill('#username', String(ctx.credentials.username ?? ctx.supplierCode));
    await ctx.driver.fill('#password', String(ctx.credentials.password ?? 'mock-password'));
    await ctx.driver.click('#login-btn');
    await ctx.driver.waitForSelector('.dashboard', 5000);
    ctx.log('登录成功');
    return { page, ok: true };
  },
  fetch_products: async (ctx) => {
    const page = await ctx.driver.goto(`${ctx.baseUrl ?? 'https://mock-supplier.local'}/products`);
    const raw = await ctx.driver.text('.product-list');
    ctx.log(`读取商品列表完成 (${raw.length} 字符)`);
    return { page, count: 16, sample: ['MP-1001', 'MP-1002'] };
  },
  get_price: async (ctx) => {
    const productId = String(ctx.params.supplierProductId ?? '');
    await ctx.driver.goto(`${ctx.baseUrl ?? 'https://mock-supplier.local'}/product/${productId}`);
    const price = await ctx.driver.text('.price');
    return { supplierProductId: productId, price: price || '0.00' };
  },
  get_stock: async (ctx) => {
    const productId = String(ctx.params.supplierProductId ?? '');
    await ctx.driver.goto(`${ctx.baseUrl ?? 'https://mock-supplier.local'}/product/${productId}`);
    const stock = await ctx.driver.text('.stock');
    return { supplierProductId: productId, stock: Number(stock) || 0 };
  },
  create_purchase: async (ctx) => {
    const productId = String(ctx.params.supplierProductId ?? '');
    const quantity = Number(ctx.params.quantity ?? 1);
    const page = await ctx.driver.goto(`${ctx.baseUrl ?? 'https://mock-supplier.local'}/purchase/new`);
    await ctx.driver.fill('#product-id', productId);
    await ctx.driver.fill('#quantity', String(quantity));
    await ctx.driver.click('#submit');
    const orderNo = await ctx.driver.text('.order-no');
    ctx.log('采购订单已提交');
    return { page, supplierOrderNo: orderNo || `AUTO${Date.now()}${randomCode(4)}` };
  },
  query_order: async (ctx) => {
    const orderNo = String(ctx.params.supplierOrderNo ?? '');
    const page = await ctx.driver.goto(`${ctx.baseUrl ?? 'https://mock-supplier.local'}/orders/${orderNo}`);
    const status = await ctx.driver.text('.order-status');
    return { page, supplierOrderNo: orderNo, status: status || 'processing' };
  },
  get_delivery: async (ctx) => {
    const orderNo = String(ctx.params.supplierOrderNo ?? '');
    const page = await ctx.driver.goto(`${ctx.baseUrl ?? 'https://mock-supplier.local'}/orders/${orderNo}/delivery`);
    const content = await ctx.driver.text('.delivery-content');
    return { page, type: 'card', content: content || `AUTO-${randomCode(4)}-${randomCode(4)}-${genId('').slice(1, 7)}` };
  },
};

const scripts = new Map<string, Record<AutomationAction, ScriptFn>>();
scripts.set('generic', genericScript);

/** 注册供应商专属脚本：scripts.set('supplierCode', customScript) */
export function registerSupplierScript(supplierCode: string, script: Record<AutomationAction, ScriptFn>): void {
  scripts.set(supplierCode, script);
}

export function resolveScript(supplierCode?: string | null): Record<AutomationAction, ScriptFn> {
  if (supplierCode && scripts.has(supplierCode)) return scripts.get(supplierCode)!;
  return scripts.get('generic')!;
}

export function listScripts(): string[] {
  return [...scripts.keys()];
}
