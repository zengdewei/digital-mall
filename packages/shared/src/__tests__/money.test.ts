import { describe, expect, it } from 'vitest';
import { addMoney, subMoney, mulMoney, moneyFeeBps, moneyPercent, toCents, fromCents, compareMoney, formatMoney } from '../money';

describe('金额工具（精确分运算）', () => {
  it('元转分 / 分转元', () => {
    expect(toCents('12.34')).toBe(1234n);
    expect(toCents('0.10')).toBe(10n);
    expect(toCents(9.99)).toBe(999n);
    expect(fromCents(1234n)).toBe('12.34');
    expect(fromCents(5n)).toBe('0.05');
  });

  it('加法与减法无浮点误差', () => {
    expect(addMoney('0.1', '0.2')).toBe('0.30');
    expect(subMoney('1.00', '0.3')).toBe('0.70');
    expect(addMoney('9.90', '12.50', '0.05')).toBe('22.45');
  });

  it('乘法（金额 × 数量）', () => {
    expect(mulMoney('4.90', 2)).toBe('9.80');
    expect(mulMoney('385.00', 3)).toBe('1155.00');
  });

  it('万分比手续费向上取整', () => {
    expect(moneyFeeBps('9.80', 60)).toBe('0.06');
    expect(moneyFeeBps('100.00', 60)).toBe('0.60');
    expect(moneyFeeBps('0.01', 60)).toBe('0.01');
  });

  it('百分比折扣', () => {
    expect(moneyPercent('100.00', 95)).toBe('95.00');
    expect(moneyPercent('39.90', 95)).toBe('37.90');
  });

  it('比较与格式化', () => {
    expect(compareMoney('3.20', '3.36')).toBe(-1);
    expect(compareMoney('5.00', '5.00')).toBe(0);
    expect(formatMoney('12.30')).toBe('¥12.30');
  });

  it('非法金额抛错', () => {
    expect(() => toCents('abc')).toThrow();
  });
});
