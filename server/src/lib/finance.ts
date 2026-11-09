/**
 * Financial calculations. Every figure is derived from transaction records:
 *   Revenue      = sum(totalAmount) of COMPLETED sales
 *   COGS         = sum(totalCost) of COMPLETED sales (historical unit costs)
 *   Gross profit = Revenue - COGS
 *   Net profit   = Gross profit - Expenses
 * Stock purchases are NOT revenue and NOT expenses (they become COGS when sold).
 */
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { D, num } from './money';
import { bucketKeys } from './time';

export interface Period {
  start: Date;
  end: Date;
}

export async function salesSummary(p: Period, salespersonId?: string) {
  const where: Prisma.SaleWhereInput = {
    status: 'COMPLETED',
    createdAt: { gte: p.start, lt: p.end },
    ...(salespersonId ? { salespersonId } : {}),
  };
  const [agg, items, refunds] = await Promise.all([
    prisma.sale.aggregate({
      where,
      _sum: { totalAmount: true, totalCost: true, discountAmount: true, subtotal: true },
      _count: { _all: true },
    }),
    prisma.saleItem.aggregate({ where: { sale: where }, _sum: { quantity: true } }),
    prisma.sale.aggregate({
      where: {
        status: 'REFUNDED',
        refundedAt: { gte: p.start, lt: p.end },
        ...(salespersonId ? { salespersonId } : {}),
      },
      _sum: { totalAmount: true },
      _count: { _all: true },
    }),
  ]);
  const revenue = D(agg._sum.totalAmount);
  const cogs = D(agg._sum.totalCost);
  return {
    transactions: agg._count._all,
    itemsSold: items._sum.quantity ?? 0,
    grossSales: num(agg._sum.subtotal),
    discounts: num(agg._sum.discountAmount),
    revenue: num(revenue),
    cogs: num(cogs),
    grossProfit: num(revenue.sub(cogs)),
    averageSale: agg._count._all ? num(revenue.div(agg._count._all)) : 0,
    refunds: { count: refunds._count._all, amount: num(refunds._sum.totalAmount) },
  };
}

export async function expenseTotal(p: Period) {
  const agg = await prisma.expense.aggregate({
    where: { expenseDate: { gte: p.start, lt: p.end } },
    _sum: { amount: true },
    _count: { _all: true },
  });
  return { amount: num(agg._sum.amount), count: agg._count._all };
}

export async function financialSummary(p: Period) {
  const [sales, expenses] = await Promise.all([salesSummary(p), expenseTotal(p)]);
  return {
    ...sales,
    expenses: expenses.amount,
    expenseCount: expenses.count,
    netProfit: num(D(sales.grossProfit).sub(expenses.amount)),
  };
}

export const pctChange = (current: number, previous: number) =>
  previous === 0 ? (current === 0 ? 0 : null) : Number((((current - previous) / Math.abs(previous)) * 100).toFixed(1));

type Unit = 'day' | 'week' | 'month';

/** Time series of revenue / COGS / profit / expenses with empty buckets filled in. */
export async function timeSeries(p: Period, unit: Unit, tz: string, salespersonId?: string) {
  const spFilter = salespersonId ? Prisma.sql`AND s."salespersonId" = ${salespersonId}` : Prisma.empty;
  const sales = await prisma.$queryRaw<{ bucket: string; transactions: number; revenue: string; cost: string; items: string }[]>`
    SELECT to_char(date_trunc(${unit}, (s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS bucket,
           COUNT(*)::int AS transactions,
           COALESCE(SUM(s."totalAmount"), 0)::text AS revenue,
           COALESCE(SUM(s."totalCost"), 0)::text AS cost,
           COALESCE(SUM(i.qty), 0)::text AS items
    FROM "Sale" s
    LEFT JOIN (SELECT "saleId", SUM(quantity) AS qty FROM "SaleItem" GROUP BY "saleId") i ON i."saleId" = s.id
    WHERE s.status = 'COMPLETED' AND s."createdAt" >= ${p.start} AND s."createdAt" < ${p.end} ${spFilter}
    GROUP BY 1 ORDER BY 1`;

  const expenses = salespersonId
    ? []
    : await prisma.$queryRaw<{ bucket: string; amount: string }[]>`
    SELECT to_char(date_trunc(${unit}, (e."expenseDate" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS bucket,
           COALESCE(SUM(e.amount), 0)::text AS amount
    FROM "Expense" e
    WHERE e."expenseDate" >= ${p.start} AND e."expenseDate" < ${p.end}
    GROUP BY 1 ORDER BY 1`;

  const sMap = new Map(sales.map((r) => [r.bucket, r]));
  const eMap = new Map(expenses.map((r) => [r.bucket, r.amount]));
  return bucketKeys(p.start, p.end, unit, tz).map((key) => {
    const s = sMap.get(key);
    const revenue = D(s?.revenue);
    const cost = D(s?.cost);
    const exp = D(eMap.get(key));
    return {
      date: key,
      transactions: s?.transactions ?? 0,
      itemsSold: Number(s?.items ?? 0),
      revenue: num(revenue),
      cogs: num(cost),
      grossProfit: num(revenue.sub(cost)),
      expenses: num(exp),
      netProfit: num(revenue.sub(cost).sub(exp)),
    };
  });
}

export async function topProducts(p: Period, limit = 10, salespersonId?: string) {
  const grouped = await prisma.saleItem.groupBy({
    by: ['productId'],
    where: {
      sale: {
        status: 'COMPLETED',
        createdAt: { gte: p.start, lt: p.end },
        ...(salespersonId ? { salespersonId } : {}),
      },
    },
    _sum: { quantity: true, lineTotal: true, lineCost: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: limit,
  });
  const products = await prisma.product.findMany({
    where: { id: { in: grouped.map((g) => g.productId) } },
    select: { id: true, name: true, sku: true, category: { select: { name: true } } },
  });
  const map = new Map(products.map((p) => [p.id, p]));
  return grouped.map((g) => ({
    productId: g.productId,
    name: map.get(g.productId)?.name ?? 'Unknown',
    sku: map.get(g.productId)?.sku ?? '',
    category: map.get(g.productId)?.category.name ?? '',
    quantity: g._sum.quantity ?? 0,
    revenue: num(g._sum.lineTotal),
    cogs: num(g._sum.lineCost),
    grossProfit: num(D(g._sum.lineTotal).sub(D(g._sum.lineCost))),
  }));
}

export async function salespersonPerformance(p: Period) {
  const grouped = await prisma.sale.groupBy({
    by: ['salespersonId'],
    where: { status: 'COMPLETED', createdAt: { gte: p.start, lt: p.end } },
    _sum: { totalAmount: true, totalCost: true, discountAmount: true },
    _count: { _all: true },
  });
  const items = await prisma.$queryRaw<{ salespersonId: string; items: bigint }[]>`
    SELECT s."salespersonId", COALESCE(SUM(i.quantity), 0) AS items
    FROM "Sale" s JOIN "SaleItem" i ON i."saleId" = s.id
    WHERE s.status = 'COMPLETED' AND s."createdAt" >= ${p.start} AND s."createdAt" < ${p.end}
    GROUP BY s."salespersonId"`;
  const itemMap = new Map(items.map((r) => [r.salespersonId, Number(r.items)]));
  const users = await prisma.user.findMany({
    where: { OR: [{ id: { in: grouped.map((g) => g.salespersonId) } }, { role: 'SALESPERSON', isActive: true }] },
    select: { id: true, name: true, role: true, isActive: true },
  });
  const gMap = new Map(grouped.map((g) => [g.salespersonId, g]));
  return users
    .map((u) => {
      const g = gMap.get(u.id);
      const revenue = D(g?._sum.totalAmount);
      return {
        userId: u.id,
        name: u.name,
        role: u.role,
        isActive: u.isActive,
        transactions: g?._count._all ?? 0,
        itemsSold: itemMap.get(u.id) ?? 0,
        revenue: num(revenue),
        discounts: num(g?._sum.discountAmount),
        grossProfit: num(revenue.sub(D(g?._sum.totalCost))),
        averageSale: g?._count._all ? num(revenue.div(g._count._all)) : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);
}

export async function paymentBreakdown(p: Period, salespersonId?: string) {
  const grouped = await prisma.payment.groupBy({
    by: ['method'],
    where: {
      sale: { status: 'COMPLETED', createdAt: { gte: p.start, lt: p.end }, ...(salespersonId ? { salespersonId } : {}) },
    },
    _sum: { amount: true },
    _count: { _all: true },
  });
  return grouped.map((g) => ({ method: g.method, amount: num(g._sum.amount), count: g._count._all }));
}

export async function expensesByCategory(p: Period) {
  const grouped = await prisma.expense.groupBy({
    by: ['category'],
    where: { expenseDate: { gte: p.start, lt: p.end } },
    _sum: { amount: true },
  });
  return grouped.map((g) => ({ category: g.category, amount: num(g._sum.amount) }));
}
