/**
 * 浏览器驱动抽象：
 * - PlaywrightDriver：真实 Chromium（env PLAYWRIGHT_CHROMIUM_PATH 指定可执行文件）
 * - MockDriver：无浏览器环境（CI/容器未装浏览器）下的模拟实现，保证全流程可运行
 */
import { env } from '@digital-mall/config';

export interface PageSnapshot {
  url: string;
  title: string;
}

export interface BrowserDriver {
  readonly driverId: string;
  launch(): Promise<void>;
  goto(url: string): Promise<PageSnapshot>;
  /** 读取页面文本（selector 可选） */
  text(selector?: string): Promise<string>;
  attr(selector: string, name: string): Promise<string | null>;
  click(selector: string): Promise<void>;
  fill(selector: string, value: string): Promise<void>;
  waitForSelector(selector: string, timeoutMs?: number): Promise<boolean>;
  screenshot(name: string): Promise<Buffer>;
  close(): Promise<void>;
}

export class PlaywrightDriver implements BrowserDriver {
  readonly driverId = 'playwright';
  private page: import('playwright-core').Page | null = null;
  private browser: import('playwright-core').Browser | null = null;
  private context: import('playwright-core').BrowserContext | null = null;

  async launch(): Promise<void> {
    const { chromium } = await import('playwright-core');
    const executablePath = env.PLAYWRIGHT_CHROMIUM_PATH || undefined;
    this.browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    this.context = await this.browser.newContext({ viewport: { width: 1280, height: 800 }, userAgent: 'DigitalMall-Automation/1.0' });
    this.page = await this.context.newPage();
  }

  private ensurePage(): import('playwright-core').Page {
    if (!this.page) throw new Error('浏览器尚未启动');
    return this.page;
  }

  async goto(url: string): Promise<PageSnapshot> {
    const page = this.ensurePage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    return { url: page.url(), title: await page.title() };
  }

  async text(selector?: string): Promise<string> {
    const page = this.ensurePage();
    if (selector) return (await page.locator(selector).first().textContent({ timeout: 8000 }).catch(() => null)) ?? '';
    return await page.locator('body').textContent({ timeout: 8000 }).catch(() => '') ?? '';
  }

  async attr(selector: string, name: string): Promise<string | null> {
    return this.ensurePage().locator(selector).first().getAttribute(name, { timeout: 8000 }).catch(() => null);
  }

  async click(selector: string): Promise<void> {
    await this.ensurePage().locator(selector).first().click({ timeout: 8000 });
  }

  async fill(selector: string, value: string): Promise<void> {
    await this.ensurePage().locator(selector).first().fill(value, { timeout: 8000 });
  }

  async waitForSelector(selector: string, timeoutMs = 8000): Promise<boolean> {
    try {
      await this.ensurePage().locator(selector).first().waitFor({ state: 'visible', timeout: timeoutMs });
      return true;
    } catch {
      return false;
    }
  }

  async screenshot(name: string): Promise<Buffer> {
    const page = this.ensurePage();
    const buf = await page.screenshot({ fullPage: false });
    void name;
    return Buffer.from(buf);
  }

  async close(): Promise<void> {
    await this.browser?.close().catch(() => undefined);
    this.browser = null;
    this.context = null;
    this.page = null;
  }
}

/** 模拟驱动：为每个操作返回可预期的模拟结果，用于无浏览器环境跑通全流程 */
export class MockDriver implements BrowserDriver {
  readonly driverId = 'mock';
  private currentUrl = '';
  private readonly store = new Map<string, string>();

  async launch(): Promise<void> {
    // no-op
  }

  async goto(url: string): Promise<PageSnapshot> {
    this.currentUrl = url;
    return { url, title: '模拟供应商页面' };
  }

  async text(): Promise<string> {
    return `模拟页面内容 url=${this.currentUrl}`;
  }

  async attr(selector: string, name: string): Promise<string | null> {
    return this.store.get(`${selector}::${name}`) ?? `mock-${name}-${selector}`;
  }

  async click(): Promise<void> {
    /* no-op */
  }

  async fill(selector: string, value: string): Promise<void> {
    this.store.set(`${selector}::value`, value);
  }

  async waitForSelector(): Promise<boolean> {
    return true;
  }

  async screenshot(): Promise<Buffer> {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#0f172a"/><text x="400" y="250" fill="#94a3b8" font-size="28" text-anchor="middle" font-family="sans-serif">Mock 截图（未启用真实浏览器）</text></svg>`;
    return Buffer.from(svg, 'utf8');
  }

  async close(): Promise<void> {
    /* no-op */
  }
}

export async function createDriver(): Promise<BrowserDriver> {
  if (!env.automationMockBrowser) {
    try {
      const driver = new PlaywrightDriver();
      await driver.launch();
      return driver;
    } catch (err) {
      console.warn('[automation] 真实浏览器启动失败，回落到模拟驱动:', err instanceof Error ? err.message : err);
    }
  }
  const mock = new MockDriver();
  await mock.launch();
  return mock;
}
