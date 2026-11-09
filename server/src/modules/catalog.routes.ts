import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { adminOnly } from '../middleware/auth';
import { conflict } from '../lib/errors';
import { getId, optionalString } from '../lib/http';
import { audit } from '../lib/audit';
import { num } from '../lib/money';

// ------------------------------------------------------------------
// Categories
// ------------------------------------------------------------------
export const categoriesRouter = Router();

const categorySchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(80),
  description: optionalString(300),
});

categoriesRouter.get('/', async (_req, res) => {
  const categories = await prisma.category.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { products: { where: { isActive: true } } } } },
  });
  res.json(
    categories.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      productCount: c._count.products,
      createdAt: c.createdAt,
    })),
  );
});

categoriesRouter.post('/', adminOnly, async (req, res) => {
  const data = categorySchema.parse(req.body);
  const category = await prisma.category.create({ data });
  await audit(req, { action: 'CREATE_CATEGORY', entity: 'Category', entityId: category.id, details: data });
  res.status(201).json(category);
});

categoriesRouter.patch('/:id', adminOnly, async (req, res) => {
  const id = getId(req);
  const data = categorySchema.partial().parse(req.body);
  const category = await prisma.category.update({ where: { id }, data });
  await audit(req, { action: 'UPDATE_CATEGORY', entity: 'Category', entityId: id, details: data });
  res.json(category);
});

categoriesRouter.delete('/:id', adminOnly, async (req, res) => {
  const id = getId(req);
  const count = await prisma.product.count({ where: { categoryId: id } });
  if (count > 0) throw conflict(`This category has ${count} product(s). Move them to another category first.`);
  await prisma.category.delete({ where: { id } });
  await audit(req, { action: 'DELETE_CATEGORY', entity: 'Category', entityId: id });
  res.status(204).end();
});

// ------------------------------------------------------------------
// Suppliers
// ------------------------------------------------------------------
export const suppliersRouter = Router();
suppliersRouter.use(adminOnly);

const supplierSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  phone: optionalString(30),
  email: z
    .string()
    .trim()
    .email('Enter a valid email')
    .optional()
    .nullable()
    .or(z.literal('').transform(() => null)),
  address: optionalString(300),
});

suppliersRouter.get('/', async (_req, res) => {
  const suppliers = await prisma.supplier.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { products: true, stockEntries: true } } },
  });
  const totals = await prisma.stockEntry.groupBy({ by: ['supplierId'], _sum: { totalCost: true } });
  const map = new Map(totals.map((t) => [t.supplierId, t._sum.totalCost]));
  res.json(
    suppliers.map((s) => ({
      ...s,
      productCount: s._count.products,
      deliveries: s._count.stockEntries,
      totalPurchased: num(map.get(s.id)),
      _count: undefined,
    })),
  );
});

suppliersRouter.post('/', async (req, res) => {
  const data = supplierSchema.parse(req.body);
  const supplier = await prisma.supplier.create({ data });
  await audit(req, { action: 'CREATE_SUPPLIER', entity: 'Supplier', entityId: supplier.id });
  res.status(201).json(supplier);
});

suppliersRouter.patch('/:id', async (req, res) => {
  const id = getId(req);
  const data = supplierSchema.partial().parse(req.body);
  const supplier = await prisma.supplier.update({ where: { id }, data });
  await audit(req, { action: 'UPDATE_SUPPLIER', entity: 'Supplier', entityId: id });
  res.json(supplier);
});

suppliersRouter.delete('/:id', async (req, res) => {
  const id = getId(req);
  const entries = await prisma.stockEntry.count({ where: { supplierId: id } });
  if (entries > 0) throw conflict('This supplier has stock entry history and cannot be deleted');
  await prisma.supplier.delete({ where: { id } });
  await audit(req, { action: 'DELETE_SUPPLIER', entity: 'Supplier', entityId: id });
  res.status(204).end();
});

/** Finds a supplier by exact name (case-insensitive) or creates it. */
export async function resolveSupplierId(
  tx: Pick<typeof prisma, 'supplier'>,
  supplierId?: string | null,
  supplierName?: string | null,
) {
  if (supplierId) return supplierId;
  const name = supplierName?.trim();
  if (!name) return null;
  const existing = await tx.supplier.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
  if (existing) return existing.id;
  return (await tx.supplier.create({ data: { name } })).id;
}
