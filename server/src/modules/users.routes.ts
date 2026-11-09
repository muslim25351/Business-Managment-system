import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Prisma, User } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { adminOnly } from '../middleware/auth';
import { badRequest, notFound } from '../lib/errors';
import { getId, optionalString, paged, paginate } from '../lib/http';
import { audit } from '../lib/audit';
import { num } from '../lib/money';
import { passwordSchema } from './auth.routes';

export const usersRouter = Router();
usersRouter.use(adminOnly);

export function publicUser(u: User) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    canApplyDiscount: u.canApplyDiscount,
    maxDiscountPercent: u.maxDiscountPercent.toString(),
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
  };
}

const baseUser = {
  name: z.string().trim().min(2, 'Name is required').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  phone: optionalString(30),
  role: z.enum(['ADMIN', 'SALESPERSON']).default('SALESPERSON'),
  canApplyDiscount: z.boolean().default(false),
  maxDiscountPercent: z.coerce.number().min(0).max(100).default(0),
};

const createSchema = z.object({ ...baseUser, password: passwordSchema });
const updateSchema = z.object(baseUser).partial();

usersRouter.get('/', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const q = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const role = req.query.role === 'ADMIN' || req.query.role === 'SALESPERSON' ? req.query.role : undefined;
  const where: Prisma.UserWhereInput = {
    ...(role ? { role } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: [{ isActive: 'desc' }, { name: 'asc' }], skip, take }),
    prisma.user.count({ where }),
  ]);

  // Lifetime performance per user (completed sales only)
  const stats = await prisma.sale.groupBy({
    by: ['salespersonId'],
    where: { status: 'COMPLETED', salespersonId: { in: rows.map((r) => r.id) } },
    _sum: { totalAmount: true },
    _count: { _all: true },
  });
  const statMap = new Map(stats.map((s) => [s.salespersonId, s]));
  res.json(
    paged(
      rows.map((u) => ({
        ...publicUser(u),
        totalRevenue: num(statMap.get(u.id)?._sum.totalAmount),
        totalTransactions: statMap.get(u.id)?._count._all ?? 0,
      })),
      total,
      page,
      pageSize,
    ),
  );
});

usersRouter.get('/:id', async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: getId(req) } });
  if (!user) throw notFound('User');
  const agg = await prisma.sale.aggregate({
    where: { salespersonId: user.id, status: 'COMPLETED' },
    _sum: { totalAmount: true, totalCost: true },
    _count: { _all: true },
  });
  res.json({
    ...publicUser(user),
    totalRevenue: num(agg._sum.totalAmount),
    totalTransactions: agg._count._all,
  });
});

usersRouter.post('/', async (req, res) => {
  const input = createSchema.parse(req.body);
  const { password, ...data } = input;
  const user = await prisma.user.create({
    data: { ...data, passwordHash: await bcrypt.hash(password, 12) },
  });
  await audit(req, { action: 'CREATE_USER', entity: 'User', entityId: user.id, details: { email: user.email, role: user.role } });
  res.status(201).json(publicUser(user));
});

usersRouter.patch('/:id', async (req, res) => {
  const id = getId(req);
  const input = updateSchema.parse(req.body);
  if (id === req.user!.id && input.role && input.role !== 'ADMIN') {
    throw badRequest('You cannot remove your own admin role');
  }
  const user = await prisma.user.update({ where: { id }, data: input });
  await audit(req, { action: 'UPDATE_USER', entity: 'User', entityId: id, details: input });
  res.json(publicUser(user));
});

usersRouter.patch('/:id/status', async (req, res) => {
  const id = getId(req);
  const { isActive } = z.object({ isActive: z.boolean() }).parse(req.body);
  if (id === req.user!.id && !isActive) throw badRequest('You cannot deactivate your own account');
  if (!isActive) {
    const target = await prisma.user.findUnique({ where: { id } });
    if (target?.role === 'ADMIN') {
      const activeAdmins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
      if (activeAdmins <= 1) throw badRequest('At least one active admin is required');
    }
  }
  const user = await prisma.user.update({
    where: { id },
    // Bump the token version so existing sessions are terminated on deactivation
    data: { isActive, ...(isActive ? {} : { tokenVersion: { increment: 1 } }) },
  });
  await audit(req, { action: isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER', entity: 'User', entityId: id });
  res.json(publicUser(user));
});

usersRouter.post('/:id/reset-password', async (req, res) => {
  const id = getId(req);
  const { password } = z.object({ password: passwordSchema }).parse(req.body);
  const user = await prisma.user.update({
    where: { id },
    data: { passwordHash: await bcrypt.hash(password, 12), tokenVersion: { increment: 1 } },
  });
  await audit(req, { action: 'RESET_PASSWORD', entity: 'User', entityId: id });
  res.json(publicUser(user));
});
