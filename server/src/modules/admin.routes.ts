import { Router } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import type { ExpenseCategory, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { adminOnly } from '../middleware/auth';
import { badRequest } from '../lib/errors';
import { getId, money, optionalString, paged, paginate } from '../lib/http';
import { audit } from '../lib/audit';
import { num } from '../lib/money';
import { getSettings, invalidateSettings } from '../lib/settings';

const EXPENSE_CATEGORIES = ['RENT', 'ELECTRICITY', 'TRANSPORTATION', 'SALARIES', 'MAINTENANCE', 'OTHER'] as const;

// ------------------------------------------------------------------
// Expenses
// ------------------------------------------------------------------
export const expensesRouter = Router();
expensesRouter.use(adminOnly);

const expenseSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(150),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: money.refine((n) => n > 0, 'Amount must be greater than zero'),
  description: optionalString(1000),
  /** Calendar date in the business timezone (YYYY-MM-DD) */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a date'),
});

async function toExpenseInstant(date: string) {
  const { timezone } = await getSettings();
  // Store at local noon so the calendar date is stable across timezone conversions
  const dt = DateTime.fromISO(date, { zone: timezone }).set({ hour: 12 });
  if (!dt.isValid) throw badRequest('Invalid date');
  if (dt.startOf('day') > DateTime.now().setZone(timezone).endOf('day')) throw badRequest('Expense date cannot be in the future');
  return dt.toUTC().toJSDate();
}

expensesRouter.get('/', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const f = z
    .object({
      search: z.string().trim().optional(),
      category: z.enum(EXPENSE_CATEGORIES).optional(),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    })
    .parse(req.query);
  const { timezone } = await getSettings();
  const where: Prisma.ExpenseWhereInput = {
    ...(f.category ? { category: f.category as ExpenseCategory } : {}),
    ...(f.search
      ? {
          OR: [
            { title: { contains: f.search, mode: 'insensitive' } },
            { description: { contains: f.search, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(f.from || f.to
      ? {
          expenseDate: {
            ...(f.from ? { gte: DateTime.fromISO(f.from, { zone: timezone }).startOf('day').toUTC().toJSDate() } : {}),
            ...(f.to ? { lt: DateTime.fromISO(f.to, { zone: timezone }).plus({ days: 1 }).startOf('day').toUTC().toJSDate() } : {}),
          },
        }
      : {}),
  };
  const [rows, total, sum, byCategory] = await Promise.all([
    prisma.expense.findMany({
      where,
      include: { recordedBy: { select: { id: true, name: true } } },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      skip,
      take,
    }),
    prisma.expense.count({ where }),
    prisma.expense.aggregate({ where, _sum: { amount: true } }),
    prisma.expense.groupBy({ by: ['category'], where, _sum: { amount: true } }),
  ]);
  res.json({
    ...paged(
      rows.map((e) => ({ ...e, date: DateTime.fromJSDate(e.expenseDate).setZone(timezone).toISODate() })),
      total,
      page,
      pageSize,
    ),
    totals: {
      amount: num(sum._sum.amount),
      byCategory: byCategory.map((c) => ({ category: c.category, amount: num(c._sum.amount) })),
    },
  });
});

expensesRouter.post('/', async (req, res) => {
  const { date, ...input } = expenseSchema.parse(req.body);
  const expense = await prisma.expense.create({
    data: { ...input, expenseDate: await toExpenseInstant(date), recordedById: req.user!.id },
  });
  await audit(req, { action: 'CREATE_EXPENSE', entity: 'Expense', entityId: expense.id, details: { ...input, date } });
  res.status(201).json(expense);
});

expensesRouter.patch('/:id', async (req, res) => {
  const id = getId(req);
  const { date, ...input } = expenseSchema.partial().parse(req.body);
  const before = await prisma.expense.findUniqueOrThrow({ where: { id } });
  const expense = await prisma.expense.update({
    where: { id },
    data: { ...input, ...(date ? { expenseDate: await toExpenseInstant(date) } : {}) },
  });
  await audit(req, {
    action: 'UPDATE_EXPENSE',
    entity: 'Expense',
    entityId: id,
    details: { before: { title: before.title, amount: before.amount.toString() }, changes: { ...input, date } },
  });
  res.json(expense);
});

expensesRouter.delete('/:id', async (req, res) => {
  const id = getId(req);
  const before = await prisma.expense.findUniqueOrThrow({ where: { id } });
  await prisma.expense.delete({ where: { id } });
  // The audit log preserves the deleted expense details
  await audit(req, {
    action: 'DELETE_EXPENSE',
    entity: 'Expense',
    entityId: id,
    details: { title: before.title, amount: before.amount.toString(), category: before.category, date: before.expenseDate },
  });
  res.status(204).end();
});

// ------------------------------------------------------------------
// Notifications
// ------------------------------------------------------------------
export const notificationsRouter = Router();
notificationsRouter.use(adminOnly);

notificationsRouter.get('/', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const unreadOnly = req.query.unread === 'true';
  const type = typeof req.query.type === 'string' && req.query.type ? req.query.type : undefined;
  const where: Prisma.NotificationWhereInput = {
    OR: [{ userId: null }, { userId: req.user!.id }],
    ...(unreadOnly ? { isRead: false } : {}),
    ...(type ? { type: type as Prisma.NotificationWhereInput['type'] } : {}),
  };
  const [rows, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { OR: [{ userId: null }, { userId: req.user!.id }], isRead: false } }),
  ]);
  res.json({ ...paged(rows, total, page, pageSize), unread });
});

notificationsRouter.get('/unread-count', async (req, res) => {
  const unread = await prisma.notification.count({
    where: { OR: [{ userId: null }, { userId: req.user!.id }], isRead: false },
  });
  res.json({ unread });
});

notificationsRouter.patch('/:id/read', async (req, res) => {
  const n = await prisma.notification.update({ where: { id: getId(req) }, data: { isRead: true } });
  res.json(n);
});

notificationsRouter.post('/read-all', async (req, res) => {
  const r = await prisma.notification.updateMany({
    where: { OR: [{ userId: null }, { userId: req.user!.id }], isRead: false },
    data: { isRead: true },
  });
  res.json({ updated: r.count });
});

// ------------------------------------------------------------------
// Business settings
// ------------------------------------------------------------------
export const settingsRouter = Router();

settingsRouter.get('/', async (_req, res) => {
  res.json(await getSettings());
});

const settingsSchema = z.object({
  shopName: z.string().trim().min(2).max(120),
  address: optionalString(300),
  phone: optionalString(50),
  email: z.string().trim().email().optional().nullable().or(z.literal('').transform(() => null)),
  taxId: optionalString(50),
  currency: z.string().trim().length(3, 'Use a 3-letter currency code (e.g. USD)').toUpperCase(),
  timezone: z.string().trim().refine((tz) => DateTime.now().setZone(tz).isValid, 'Unknown timezone'),
  receiptFooter: z.string().trim().min(1).max(300),
  defaultMinStockLevel: z.coerce.number().int().min(0).max(100000),
  adjustmentAlertThreshold: z.coerce.number().int().min(1).max(1_000_000),
});

settingsRouter.put('/', adminOnly, async (req, res) => {
  const data = settingsSchema.partial().parse(req.body);
  const settings = await prisma.businessSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
  invalidateSettings();
  await audit(req, { action: 'UPDATE_SETTINGS', entity: 'BusinessSettings', entityId: '1', details: data });
  res.json(settings);
});

// ------------------------------------------------------------------
// Audit logs
// ------------------------------------------------------------------
export const auditRouter = Router();
auditRouter.use(adminOnly);

auditRouter.get('/', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const entity = typeof req.query.entity === 'string' && req.query.entity ? req.query.entity : undefined;
  const userId = typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : undefined;
  const where: Prisma.AuditLogWhereInput = { ...(entity ? { entity } : {}), ...(userId ? { userId } : {}) };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.auditLog.count({ where }),
  ]);
  res.json(paged(rows, total, page, pageSize));
});
