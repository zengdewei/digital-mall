import { describe, expect, it } from 'vitest';
import { matchCron } from '../scheduler';

describe('cron 表达式匹配（调度器）', () => {
  const d = (min: number, hour = 3, day = 12, month = 12): Date => new Date(2026, month - 1, day, hour, min);

  it('每分钟', () => {
    expect(matchCron('* * * * *', d(7))).toBe(true);
  });

  it('步进分钟', () => {
    expect(matchCron('*/5 * * * *', d(15))).toBe(true);
    expect(matchCron('*/5 * * * *', d(17))).toBe(false);
  });

  it('每天 0 点', () => {
    expect(matchCron('0 0 * * *', d(0, 0))).toBe(true);
    expect(matchCron('0 0 * * *', d(0, 3))).toBe(false);
  });

  it('范围', () => {
    expect(matchCron('5-15 * * * *', d(10))).toBe(true);
    expect(matchCron('5-15 * * * *', d(20))).toBe(false);
  });

  it('列表', () => {
    expect(matchCron('10,20,30 * * * *', d(20))).toBe(true);
    expect(matchCron('10,20,30 * * * *', d(25))).toBe(false);
  });

  it('星期与日期', () => {
    // 2026-12-11 为周五（day=5），2026-12-12 为周六（day=6）
    expect(matchCron('0 3 * * 1-5', d(0, 3, 11))).toBe(true);
    expect(matchCron('0 3 * * 1-5', d(0, 3, 12))).toBe(false);
    expect(matchCron('* * 1 * *', d(0, 3, 1))).toBe(true);
    expect(matchCron('* * 1 * *', d(0, 3, 12))).toBe(false);
  });
});
