/** 优惠券服务：领取 / 我的优惠券 / 可用校验 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { coupons, userCoupons } from '@digital-mall/database';
import { genId, ERROR_CODES, type CouponDTO, type UserCouponDTO } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';

function toDTO(row: typeof coupons.$inferSelect): CouponDTO {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    amount: row.amount,
    percent: row.percent,
    minAmount: row.minAmount,
    totalLimit: row.totalLimit,
    usedCount: row.usedCount,
    perUserLimit: row.perUserLimit,
    startTime: row.startTime?.toISOString() ?? null,
    endTime: row.endTime?.toISOString() ?? null,
    status: row.status,
  };
}

export async function listAvailableCoupons(): Promise<CouponDTO[]> {
  const rows = await db().select().from(coupons).where(eq(coupons.status, 'active')).orderBy(desc(coupons.createdAt));
  const now = new Date();
  return rows
    .filter((r) => (!r.startTime || r.startTime <= now) && (!r.endTime || r.endTime >= now) && (r.totalLimit === 0 || r.usedCount < r.totalLimit))
    .map(toDTO);
}

export async function claimCoupon(userId: string, couponId: string): Promise<void> {
  const [coupon] = await db().select().from(coupons).where(eq(coupons.id, couponId));
  if (!coupon || coupon.status !== 'active') throw new ApiError(ERROR_CODES.COUPON_INVALID);
  const now = new Date();
  if ((coupon.startTime && coupon.startTime > now) || (coupon.endTime && coupon.endTime < now)) throw new ApiError(ERROR_CODES.COUPON_INVALID, '不在领取时间内');
  if (coupon.totalLimit > 0 && coupon.usedCount >= coupon.totalLimit) throw new ApiError(ERROR_CODES.COUPON_INVALID, '已领完');
  const [{ mine }] = await db()
    .select({ mine: sql<number>`count(*)::int` })
    .from(userCoupons)
    .where(and(eq(userCoupons.userId, userId), eq(userCoupons.couponId, couponId)));
  if (Number(mine) >= coupon.perUserLimit) throw new ApiError(ERROR_CODES.COUPON_INVALID, '已达单人领取上限');
  await db().insert(userCoupons).values({
    id: genId('uc'),
    userId,
    couponId,
    status: 'unused',
    expiredAt: coupon.endTime,
  });
  await db().update(coupons).set({ usedCount: sql`${coupons.usedCount} + 1` }).where(eq(coupons.id, couponId));
}

export async function listMyCoupons(userId: string): Promise<UserCouponDTO[]> {
  const rows = await db()
    .select({ uc: userCoupons, coupon: coupons })
    .from(userCoupons)
    .innerJoin(coupons, eq(coupons.id, userCoupons.couponId))
    .where(eq(userCoupons.userId, userId))
    .orderBy(desc(userCoupons.receivedAt));
  return rows.map((r) => ({
    id: r.uc.id,
    couponId: r.uc.couponId,
    coupon: toDTO(r.coupon),
    status: r.uc.status,
    usedOrderId: r.uc.usedOrderId,
    expiredAt: r.uc.expiredAt?.toISOString() ?? null,
    receivedAt: r.uc.receivedAt.toISOString(),
  }));
}

/** 下单页可选优惠券（过滤门槛/过期） */
export async function listUsableCouponsForOrder(userId: string, orderAmount: string): Promise<UserCouponDTO[]> {
  const mine = await listMyCoupons(userId);
  return mine.filter((uc) => {
    if (uc.status !== 'unused') return false;
    const c = uc.coupon!;
    if (uc.expiredAt && new Date(uc.expiredAt) < new Date()) return false;
    if (c.startTime && new Date(c.startTime) > new Date()) return false;
    if (c.endTime && new Date(c.endTime) < new Date()) return false;
    if (Number(orderAmount) < Number(c.minAmount)) return false;
    return true;
  });
}
