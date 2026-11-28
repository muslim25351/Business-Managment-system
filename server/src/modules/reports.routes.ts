import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { adminOnly } from '../middleware/auth';
import { getSettings } from '../lib/settings';
import { nowIn, rangeQuerySchema, resolveRange } from '../lib/time';
import {
  expensesByCategory,
  financialSummary,
  paymentBreakdown,
  pctChange,
  salesSummary,
  salespersonPerformance,
  timeSeries,
  topProducts,
} from '../lib/finance';
import { D, num } from '../lib/money';
import { stockStatus } from './products.routes';

export const reportsRouter = Router();

/** Full business report (admin). Supports today / yesterday / weeks / months / custom ranges. */
reportsRouter.get('/summary', adminOnly, async (req, res) => {
  const { timezone } = await getSettings();
  const range = resolveRange(rangeQuerySchema.parse(req.query), timezone);
  const period = { start: range.start, end: range.end };
  const prevPeriod = { start: range.prevStart, end: range.prevEnd };

  const [current, previous, series, products, salespeople, payments, expenseCats] = await Promise.all([
    financialSummary(period),
    financialSummary(prevPeriod),
    timeSeries(period, range.granularity, timezone),
    topProducts(period, 10),
    salespersonPerformance(period),
    paymentBreakdown(period),
    expensesByCategory(period),
  ]);

  const keys = ['revenue', 'transactions', 'itemsSold', 'cogs', 'grossProfit', 'expenses', 'netProfit'] as const;
  const comparison = Object.fromEntries(keys.map((k) => [k, pctChange(current[k], previous[k])]));

  res.json({
    range: {
      preset: range.preset,
      from: range.fromLabel,
      to: range.toLabel,
      timezone,
      granularity: range.granularity,
    },
    current,
    previous,
    comparison,
    series,
    topProducts: products,
    salespeople,
    paymentMethods: payments,
    expensesByCategory: expenseCats,
  });
});

/** Month-by-month trend for comparing with previous months. */
reportsRouter.get('/monthly-trend', adminOnly, async (req, res) => {
  const { months } = z.object({ months: z.coerce.number().int().min(2).max(36).default(12) }).parse(req.query);
  const { timezone } = await getSettings();
  const end = nowIn(timezone).startOf('month').plus({ months: 1 });
  const start = end.minus({ months });
  const series = await timeSeries({ start: start.toUTC().toJSDate(), end: end.toUTC().toJSDate() }, 'month', timezone);
  res.json({ timezone, series });
});

/** Personal report for the logged-in user (no cost or profit data). */
reportsRouter.get('/me', async (req, res) => {
  const { timezone } = await getSettings();
  const range = resolveRange(rangeQuerySchema.parse(req.query), timezone);
  const period = { start: range.start, end: range.end };
  const uid = req.user!.id;
  const [current, previous, series, products, payments] = await Promise.all([
    salesSummary(period, uid),
    salesSummary({ start: range.prevStart, end: range.prevEnd }, uid),
    timeSeries(period, range.granularity, timezone, uid),
    topProducts(period, 10, uid),
    paymentBreakdown(period, uid),
  ]);
  const strip = (s: typeof current) => ({
    transactions: s.transactions,
    itemsSold: s.itemsSold,
    grossSales: s.grossSales,
    discounts: s.discounts,
    revenue: s.revenue,
    averageSale: s.averageSale,
    refunds: s.refunds,
  });
  res.json({
    range: { preset: range.preset, from: range.fromLabel, to: range.toLabel, timezone, granularity: range.granularity },
    current: strip(current),
    previous: strip(previous),
    comparison: {
      revenue: pctChange(current.revenue, previous.revenue),
      transactions: pctChange(current.transactions, previous.transactions),
      itemsSold: pctChange(current.itemsSold, previous.itemsSold),
    },
    series: series.map((s) => ({ date: s.date, transactions: s.transactions, itemsSold: s.itemsSold, revenue: s.revenue })),
    topProducts: products.map((p) => ({ productId: p.productId, name: p.name, sku: p.sku, quantity: p.quantity, revenue: p.revenue })),
    paymentMethods: payments,
  });
});

// ------------------------------------------------------------------
// Dashboards
// ------------------------------------------------------------------
export const dashboardRouter = Router();

dashboardRouter.get('/admin', adminOnly, async (req, res) => {
  const { timezone } = await getSettings();
  const now = nowIn(timezone);
  const p = (s: typeof now, e: typeof now) => ({ start: s.toUTC().toJSDate(), end: e.toUTC().toJSDate() });
  const today = p(now.startOf('day'), now.startOf('day').plus({ days: 1 }));
  const week = p(now.startOf('week'), now.startOf('week').plus({ weeks: 1 }));
  const month = p(now.startOf('month'), now.startOf('month').plus({ months: 1 }));

  const [
    todayFin,
    weekFin,
    monthFin,
    productCount,
    stockAgg,
    lowStock,
    outOfStock,
    daily,
    weekly,
    monthly,
    best,
    salespeople,
    categories,
    recentSales,
    alerts,
    unread,
  ] = await Promise.all([
    financialSummary(today),
    financialSummary(week),
    financialSummary(month),
    prisma.product.count({ where: { isActive: true } }),
    prisma.$queryRaw<{ units: bigint; value: string }[]>`
      SELECT COALESCE(SUM(quantity), 0) AS units, COALESCE(SUM(quantity * "purchasePrice"), 0)::text AS value
      FROM "Product" WHERE "isActive" = true`,
    prisma.$queryRaw<{ id: string; name: string; sku: string; quantity: number; minStockLevel: number }[]>`
      SELECT id, name, sku, quantity, "minStockLevel" FROM "Product"
      WHERE "isActive" = true AND quantity > 0 AND quantity <= "minStockLevel" ORDER BY quantity ASC LIMIT 50`,
    prisma.product.findMany({
      where: { isActive: true, quantity: { lte: 0 } },
      select: { id: true, name: true, sku: true, quantity: true, minStockLevel: true },
      take: 50,
    }),
    timeSeries(p(now.startOf('day').minus({ days: 13 }), now.startOf('day').plus({ days: 1 })), 'day', timezone),
    timeSeries(p(now.startOf('week').minus({ weeks: 7 }), now.startOf('week').plus({ weeks: 1 })), 'week', timezone),
    timeSeries(p(now.startOf('month').minus({ months: 11 }), now.startOf('month').plus({ months: 1 })), 'month', timezone),
    topProducts(month, 8),
    salespersonPerformance(month),
    prisma.$queryRaw<{ category: string; units: bigint; value: string; products: bigint }[]>`
      SELECT c.name AS category, COALESCE(SUM(p.quantity), 0) AS units,
             COALESCE(SUM(p.quantity * p."purchasePrice"), 0)::text AS value, COUNT(p.id) AS products
      FROM "Category" c LEFT JOIN "Product" p ON p."categoryId" = c.id AND p."isActive" = true
      GROUP BY c.name ORDER BY units DESC`,
    prisma.sale.findMany({
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: { salesperson: { select: { name: true } }, payments: { select: { method: true } } },
    }),
    // "Alerts" are things that need attention; routine sale / delivery events stay on the Notifications page
    prisma.notification.findMany({
      where: { isRead: false, type: { notIn: ['SALE', 'STOCK_IN'] }, OR: [{ userId: null }, { userId: req.user!.id }] },
      orderBy: { createdAt: 'desc' },
      take: 6,
    }),
    prisma.notification.count({ where: { isRead: false, OR: [{ userId: null }, { userId: req.user!.id }] } }),
  ]);

  res.json({
    timezone,
    cards: {
      totalProducts: productCount,
      totalItemsInStock: Number(stockAgg[0]?.units ?? 0),
      inventoryValue: num(stockAgg[0]?.value),
      salesToday: todayFin.transactions,
      itemsSoldToday: todayFin.itemsSold,
      revenueToday: todayFin.revenue,
      revenueThisWeek: weekFin.revenue,
      revenueThisMonth: monthFin.revenue,
      cogsThisMonth: monthFin.cogs,
      grossProfitThisMonth: monthFin.grossProfit,
      expensesThisMonth: monthFin.expenses,
      netProfitThisMonth: monthFin.netProfit,
      lowStockCount: lowStock.length,
      outOfStockCount: outOfStock.length,
      unreadNotifications: unread,
    },
    charts: {
      daily,
      weekly,
      monthly,
      bestSellers: best,
      salespeople,
      inventoryByCategory: categories.map((c) => ({
        category: c.category,
        units: Number(c.units),
        value: num(c.value),
        products: Number(c.products),
      })),
    },
    lowStock: lowStock.map((x) => ({ ...x, status: stockStatus(x) })),
    outOfStock: outOfStock.map((x) => ({ ...x, status: stockStatus(x) })),
    recentSales: recentSales.map((s) => ({
      id: s.id,
      receiptNumber: s.receiptNumber,
      totalAmount: s.totalAmount.toString(),
      status: s.status,
      salesperson: s.salesperson.name,
      paymentMethod: s.payments[0]?.method ?? null,
      createdAt: s.createdAt,
    })),
    alerts,
  });
});

dashboardRouter.get('/me', async (req, res) => {
  const { timezone } = await getSettings();
  const now = nowIn(timezone);
  const uid = req.user!.id;
  const today = { start: now.startOf('day').toUTC().toJSDate(), end: now.startOf('day').plus({ days: 1 }).toUTC().toJSDate() };
  const month = { start: now.startOf('month').toUTC().toJSDate(), end: now.startOf('month').plus({ months: 1 }).toUTC().toJSDate() };

  const [todayS, monthS, lifetime, recent, available, lowAvailable, daily] = await Promise.all([
    salesSummary(today, uid),
    salesSummary(month, uid),
    prisma.sale.aggregate({
      where: { salespersonId: uid, status: 'COMPLETED' },
      _count: { _all: true },
      _sum: { totalAmount: true },
    }),
    prisma.sale.findMany({
      where: { salespersonId: uid },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { payments: { select: { method: true } }, items: { select: { quantity: true } } },
    }),
    prisma.product.count({ where: { isActive: true, quantity: { gt: 0 } } }),
    prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*) AS count FROM "Product" WHERE "isActive" = true AND quantity > 0 AND quantity <= "minStockLevel"`,
    timeSeries(
      {
        start: now.startOf('day').minus({ days: 13 }).toUTC().toJSDate(),
        end: now.startOf('day').plus({ days: 1 }).toUTC().toJSDate(),
      },
      'day',
      timezone,
      uid,
    ),
  ]);

  res.json({
    timezone,
    cards: {
      salesToday: todayS.transactions,
      revenueToday: todayS.revenue,
      itemsSoldToday: todayS.itemsSold,
      salesThisMonth: monthS.transactions,
      revenueThisMonth: monthS.revenue,
      totalTransactions: lifetime._count._all,
      lifetimeRevenue: num(D(lifetime._sum.totalAmount)),
      productsAvailable: available,
      lowStockAvailable: Number(lowAvailable[0]?.count ?? 0),
    },
    daily: daily.map((d) => ({ date: d.date, revenue: d.revenue, transactions: d.transactions })),
    recentSales: recent.map((s) => ({
      id: s.id,
      receiptNumber: s.receiptNumber,
      totalAmount: s.totalAmount.toString(),
      status: s.status,
      itemCount: s.items.reduce((a, i) => a + i.quantity, 0),
      paymentMethod: s.payments[0]?.method ?? null,
      createdAt: s.createdAt,
    })),
  });
});
