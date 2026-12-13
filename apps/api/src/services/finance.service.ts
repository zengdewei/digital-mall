/** 财务统计服务：仪表盘 / 利润报表 / 财务流水 */
import { and, desc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { orderItems, orders, payments, procurements, refunds, suppliers, users, products } from '@digital-mall/database';
import { subMoney, addMoney, type DashboardStatsDTO } from '@digital-mall/shared';
import { db } from '../lib/db';

function dayStart(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export async function getDashboardStats(): Promise<DashboardStatsDTO> {
  const today = dayStart(new Date());
  const todayStart = today;
  const tomorrow = new Date(today.getTime() + 86400_000);

  const paidStatuses = ['paid', 'pending_purchase', 'purchasing', 'pending_delivery', 'delivered', 'completed'] as const;

  const [todayOrdersRow] = await db()
    .select({ c: sql<number>`count(*)::int`, sales: sql<string>`coalesce(sum(${orders.payAmount}), 0)::text` })
    .from(orders)
    .where(and(gte(orders.createdAt, todayStart), lt(orders.createdAt, tomorrow), inArray(orders.status, [...paidStatuses])));

  const [todayCostRow] = await db()
    .select({ cost: sql<string>`coalesce(sum(${procurements.costPrice}), 0)::text` })
    .from(procurements)
    .where(and(gte(procurements.createdAt, todayStart), lt(procurements.createdAt, tomorrow), inArray(procurements.status, ['purchasing', 'delivered'])));

  const [refundRow] = await db()
    .select({ refund: sql<string>`coalesce(sum(${refunds.amount}), 0)::text` })
    .from(refunds)
    .where(and(gte(refunds.createdAt, todayStart), lt(refunds.createdAt, tomorrow), inArray(refunds.status, ['approved', 'completed'])));

  const [feeRow] = await db()
    .select({ fee: sql<string>`coalesce(sum(${payments.feeAmount}), 0)::text` })
    .from(payments)
    .where(and(gte(payments.createdAt, todayStart), lt(payments.createdAt, tomorrow), eq(payments.status, 'paid')));

  const [userCountRow] = await db().select({ c: sql<number>`count(*)::int` }).from(users);
  const [productCountRow] = await db().select({ c: sql<number>`count(*)::int` }).from(products);
  const [supplierCountRow] = await db().select({ c: sql<number>`count(*)::int` }).from(suppliers).where(eq(suppliers.status, 'enabled'));

  const [pendingPurchaseRow] = await db().select({ c: sql<number>`count(*)::int` }).from(orders).where(inArray(orders.status, ['pending_purchase', 'purchasing']));
  const [pendingPaymentRow] = await db().select({ c: sql<number>`count(*)::int` }).from(procurements).where(eq(procurements.status, 'awaiting_payment'));
  const [pendingDeliveryRow] = await db().select({ c: sql<number>`count(*)::int` }).from(orders).where(eq(orders.status, 'pending_delivery'));
  const [abnormalRow] = await db().select({ c: sql<number>`count(*)::int` }).from(orders).where(inArray(orders.status, ['purchase_failed', 'disputed']));

  // 近 14 天销售趋势
  const trend: DashboardStatsDTO['salesTrend'] = [];
  for (let i = 13; i >= 0; i--) {
    const day = new Date(today.getTime() - i * 86400_000);
    const next = new Date(day.getTime() + 86400_000);
    const [row] = await db()
      .select({ orders: sql<number>`count(*)::int`, sales: sql<string>`coalesce(sum(${orders.payAmount}), 0)::text`, cost: sql<string>`coalesce(sum(${orders.costAmount}), 0)::text` })
      .from(orders)
      .where(and(gte(orders.createdAt, day), lt(orders.createdAt, next), inArray(orders.status, [...paidStatuses])));
    const [feeRowDay] = await db()
      .select({ fee: sql<string>`coalesce(sum(${payments.feeAmount}), 0)::text` })
      .from(payments)
      .where(and(gte(payments.createdAt, day), lt(payments.createdAt, next), eq(payments.status, 'paid')));
    const profit = subMoney(subMoney(subMoney(row.sales, row.cost), feeRowDay.fee), '0');
    trend.push({ date: day.toISOString().slice(0, 10), orders: Number(row.orders), sales: row.sales, profit });
  }

  // 热销商品 TOP5
  const topProductRows = await db()
    .select({ name: orderItems.productName, sales: sql<number>`sum(${orderItems.quantity})::int`, revenue: sql<string>`coalesce(sum(${orderItems.subtotal}), 0)::text` })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(inArray(orders.status, [...paidStatuses]))
    .groupBy(orderItems.productName)
    .orderBy(sql`sum(${orderItems.quantity}) DESC`)
    .limit(5);

  // 供应商表现
  const supplierRows = await db()
    .select({
      id: suppliers.id,
      name: suppliers.name,
      total: suppliers.totalPurchases,
      failed: suppliers.failedPurchases,
      successRate: suppliers.successRate,
      avgDeliverySeconds: suppliers.avgDeliverySeconds,
    })
    .from(suppliers)
    .orderBy(desc(suppliers.totalPurchases))
    .limit(10);

  return {
    todayOrders: Number(todayOrdersRow?.c ?? 0),
    todaySales: todayOrdersRow?.sales ?? '0',
    todayProcurementCost: todayCostRow?.cost ?? '0',
    todayProfit: subMoney(subMoney(todayOrdersRow?.sales ?? '0', todayCostRow?.cost ?? '0'), addMoney(feeRow?.fee ?? '0', refundRow?.refund ?? '0')),
    totalUsers: Number(userCountRow?.c ?? 0),
    totalProducts: Number(productCountRow?.c ?? 0),
    totalSuppliers: Number(supplierCountRow?.c ?? 0),
    pendingPurchaseOrders: Number(pendingPurchaseRow?.c ?? 0),
    pendingPaymentTasks: Number(pendingPaymentRow?.c ?? 0),
    pendingDeliveryOrders: Number(pendingDeliveryRow?.c ?? 0),
    abnormalOrders: Number(abnormalRow?.c ?? 0),
    salesTrend: trend,
    topProducts: topProductRows.map((r) => ({ name: r.name, sales: Number(r.sales), revenue: r.revenue })),
    supplierPerformance: supplierRows.map((r) => ({
      id: r.id,
      name: r.name,
      total: r.total,
      failed: r.failed,
      successRate: r.successRate,
      avgDeliverySeconds: r.avgDeliverySeconds,
    })),
  };
}

export interface FinanceReportRow {
  date: string;
  sales: string;
  cost: string;
  fee: string;
  refund: string;
  profit: string;
  orders: number;
}

/** 日期区间财务报表（默认最近 30 天） */
export async function getFinanceReport(from?: string, to?: string): Promise<FinanceReportRow[]> {
  const end = to ? new Date(`${to}T23:59:59`) : new Date();
  const start = from ? new Date(`${from}T00:00:00`) : new Date(end.getTime() - 29 * 86400_000);
  const paidStatuses = ['paid', 'pending_purchase', 'purchasing', 'pending_delivery', 'delivered', 'completed'] as const;

  const salesRows = await db()
    .select({ date: sql<string>`to_char(${orders.createdAt}, 'YYYY-MM-DD')`, sales: sql<string>`coalesce(sum(${orders.payAmount}),0)::text`, orders: sql<number>`count(*)::int` })
    .from(orders)
    .where(and(gte(orders.createdAt, start), lte(orders.createdAt, end), inArray(orders.status, [...paidStatuses])))
    .groupBy(sql`to_char(${orders.createdAt}, 'YYYY-MM-DD')`);

  const costRows = await db()
    .select({ date: sql<string>`to_char(${procurements.createdAt}, 'YYYY-MM-DD')`, cost: sql<string>`coalesce(sum(${procurements.costPrice}),0)::text` })
    .from(procurements)
    .where(and(gte(procurements.createdAt, start), lte(procurements.createdAt, end), inArray(procurements.status, ['purchasing', 'delivered'])))
    .groupBy(sql`to_char(${procurements.createdAt}, 'YYYY-MM-DD')`);

  const feeRows = await db()
    .select({ date: sql<string>`to_char(${payments.createdAt}, 'YYYY-MM-DD')`, fee: sql<string>`coalesce(sum(${payments.feeAmount}),0)::text` })
    .from(payments)
    .where(and(gte(payments.createdAt, start), lte(payments.createdAt, end), eq(payments.status, 'paid')))
    .groupBy(sql`to_char(${payments.createdAt}, 'YYYY-MM-DD')`);

  const refundRows = await db()
    .select({ date: sql<string>`to_char(${refunds.createdAt}, 'YYYY-MM-DD')`, refund: sql<string>`coalesce(sum(${refunds.amount}),0)::text` })
    .from(refunds)
    .where(and(gte(refunds.createdAt, start), lte(refunds.createdAt, end), inArray(refunds.status, ['approved', 'completed'])))
    .groupBy(sql`to_char(${refunds.createdAt}, 'YYYY-MM-DD')`);

  const map = new Map<string, FinanceReportRow>();
  for (const r of salesRows) map.set(r.date, { date: r.date, sales: r.sales, cost: '0', fee: '0', refund: '0', profit: '0', orders: Number(r.orders) });
  for (const r of costRows) {
    const row = map.get(r.date) ?? { date: r.date, sales: '0', cost: '0', fee: '0', refund: '0', profit: '0', orders: 0 };
    row.cost = r.cost;
    map.set(r.date, row);
  }
  for (const r of feeRows) {
    const row = map.get(r.date) ?? { date: r.date, sales: '0', cost: '0', fee: '0', refund: '0', profit: '0', orders: 0 };
    row.fee = r.fee;
    map.set(r.date, row);
  }
  for (const r of refundRows) {
    const row = map.get(r.date) ?? { date: r.date, sales: '0', cost: '0', fee: '0', refund: '0', profit: '0', orders: 0 };
    row.refund = r.refund;
    map.set(r.date, row);
  }
  for (const row of map.values()) {
    row.profit = subMoney(subMoney(subMoney(row.sales, row.cost), row.fee), row.refund);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** 商品维度利润 TOP */
export async function getProductProfitTop(limit = 10) {
  const paidStatuses = ['paid', 'pending_purchase', 'purchasing', 'pending_delivery', 'delivered', 'completed'] as const;
  const rows = await db()
    .select({
      productId: orderItems.productId,
      name: orderItems.productName,
      revenue: sql<string>`coalesce(sum(${orderItems.subtotal}),0)::text`,
      cost: sql<string>`coalesce(sum(coalesce(${orderItems.costPrice}, ${orderItems.subtotal})),0)::text`,
      sales: sql<number>`sum(${orderItems.quantity})::int`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(inArray(orders.status, [...paidStatuses]))
    .groupBy(orderItems.productId, orderItems.productName)
    .orderBy(sql`coalesce(sum(coalesce(${orderItems.costPrice}, ${orderItems.subtotal})),0) DESC`)
    .limit(limit);
  return rows.map((r) => ({ ...r, profit: subMoney(r.revenue, r.cost) }));
}

/** 累计统计 */
export async function getFinanceTotals() {
  const paidStatuses = ['paid', 'pending_purchase', 'purchasing', 'pending_delivery', 'delivered', 'completed'] as const;
  const [sales] = await db().select({ v: sql<string>`coalesce(sum(${orders.payAmount}),0)::text`, orders: sql<number>`count(*)::int` }).from(orders).where(inArray(orders.status, [...paidStatuses]));
  const [cost] = await db().select({ v: sql<string>`coalesce(sum(${procurements.costPrice}),0)::text` }).from(procurements).where(inArray(procurements.status, ['purchasing', 'delivered']));
  const [fee] = await db().select({ v: sql<string>`coalesce(sum(${payments.feeAmount}),0)::text` }).from(payments).where(eq(payments.status, 'paid'));
  const [refund] = await db().select({ v: sql<string>`coalesce(sum(${refunds.amount}),0)::text` }).from(refunds).where(inArray(refunds.status, ['approved', 'completed']));
  const profit = subMoney(subMoney(subMoney(sales.v, cost.v), fee.v), refund.v);
  return { sales: sales.v, orders: Number(sales.orders), cost: cost.v, fee: fee.v, refund: refund.v, profit };
}
