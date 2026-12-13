/**
 * 精确金额工具：数据库 numeric(14,2)，业务层统一使用字符串元 + bigint 分。
 * 避免浮点误差；所有金额运算必须经过本模块。
 */

const SCALE = 100n; // 元 -> 分

export function toCents(value: string | number | null | undefined): bigint {
  if (value === null || value === undefined || value === '') return 0n;
  const s = typeof value === 'number' ? value.toFixed(2) : String(value).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new Error(`非法金额: ${value}`);
  const neg = s.startsWith('-');
  const [int, frac = ''] = s.replace('-', '').split('.');
  const cents = BigInt(int) * SCALE + BigInt((frac + '0').slice(0, 2));
  return neg ? -cents : cents;
}

export function fromCents(cents: bigint): string {
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  const int = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${int}.${frac}`;
}

/** 数据库 numeric 返回字符串，统一规整为两位小数 */
export function money(value: string | number | null | undefined): string {
  return fromCents(toCents(value));
}

export function addMoney(...values: (string | number | null | undefined)[]): string {
  return fromCents(values.reduce((acc, v) => acc + toCents(v), 0n));
}

export function subMoney(a: string | number | null | undefined, b: string | number | null | undefined): string {
  return fromCents(toCents(a) - toCents(b));
}

/** 金额 × 数量 */
export function mulMoney(amount: string | number | null | undefined, qty: number): string {
  return fromCents(toCents(amount) * BigInt(Math.trunc(qty)));
}

/** 按万分比计算费用（例如 bps=60 表示 0.6%），向上取整 */
export function moneyFeeBps(amount: string | number | null | undefined, bps: number): string {
  const cents = toCents(amount);
  const fee = (cents * BigInt(Math.round(bps)) + 9999n) / 10000n;
  return fromCents(fee);
}

/** 金额 × 百分比折扣（percent=90 表示九折），向下取整 */
export function moneyPercent(amount: string | number | null | undefined, percent: number): string {
  const cents = toCents(amount);
  return fromCents((cents * BigInt(Math.round(percent))) / 100n);
}

export function isMoneyGt(a: string | number, b: string | number): boolean {
  return toCents(a) > toCents(b);
}

export function isMoneyGe(a: string | number, b: string | number): boolean {
  return toCents(a) >= toCents(b);
}

export function isMoneyZero(v: string | number | null | undefined): boolean {
  return toCents(v) === 0n;
}

export function compareMoney(a: string | number, b: string | number): number {
  const ca = toCents(a);
  const cb = toCents(b);
  return ca < cb ? -1 : ca > cb ? 1 : 0;
}

export function formatMoney(value: string | number | null | undefined, currency = '¥'): string {
  return `${currency}${money(value)}`;
}
