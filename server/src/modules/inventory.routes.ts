import { Router } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import type { MovementType, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { adminOnly } from '../middleware/auth';
import { badRequest, notFound } from '../lib/errors';
import { money, optionalString, paged, paginate } from '../lib/http';
import { audit } from '../lib/audit';
import { changeStock } from '../lib/inventory';
import { D, num, round2 } from '../lib/money';
import { getSettings } from '../lib/settings';
import { resolveSupplierId } from './catalog.routes';
import { stockStatus } from './products.routes';

// All inventory management endpoints are admin-only
export const inventoryRouter = Router();
inventoryRouter.use(adminOnly);

const dateFilter = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

async function dateWhere(q: z.infer<typeof dateFilter>) {
  if (!q.from && !q.to) return undefined;
  const { timezone } = await getSettings();
  return {
    ...(q.from ? { gte: DateTime.fromISO(q.from, { zone: timezone }).startOf('day').toUTC().toJSDate() } : {}),
    ...(q.to ? { lt: DateTime.fromISO(q.to, { zone: timezone }).startOf('day').plus({ days: 1 }).toUTC().toJSDate() } : {}),
  };
}

// ------------------------------------------------------------------
// Stock entries (stock in)
// ------------------------------------------------------------------

const stockEntrySchema = z.object({
  productId: z.string().uuid('Select a product'),
  quantity: z.coerce.number().int().positive('Quantity must be at least 1').max(1_000_000),
  unitCost: money,
  supplierId: z.string().uuid().optional().nullable().or(z.literal('').transform(() => null)),
  supplierName: optionalString(120),
  referenceNo: optionalString(80),
  notes: optionalString(1000),
  receivedAt: z.coerce.date().optional(),
  /** When true, product purchase price becomes the weighted average cost (default). */
  updateCost: z.boolean().default(true),
});

inventoryRouter.post('/stock-entries', async (req, res) => {
  const input = stockEntrySchema.parse(req.body);
  if (input.receivedAt && input.receivedAt.getTime() > Date.now() + 60_000) {
    throw badRequest('Date received cannot be in the future');
  }

  const result = await prisma.$transaction(
    async (tx) => {
      const product = await tx.product.findUnique({ where: { id: input.productId } });
      if (!product) throw notFound('Product');
      if (!product.isActive) throw badRequest('Cannot receive stock for an archived product. Restore it first.');

      const supplierId = await resolveSupplierId(tx, input.supplierId, input.supplierName);
      const unitCost = D(input.unitCost);
      const totalCost = round2(unitCost.mul(input.quantity));

      const entry = await tx.stockEntry.create({
        data: {
          productId: product.id,
          supplierId,
          quantity: input.quantity,
          unitCost,
          totalCost,
          referenceNo: input.referenceNo,
          notes: input.notes,
          receivedAt: input.receivedAt ?? new Date(),
          receivedById: req.user!.id,
        },
      });

      // Weighted average cost keeps COGS accurate when supplier prices change
      if (input.updateCost) {
        const existingValue = product.purchasePrice.mul(product.quantity);
        const newQty = product.quantity + input.quantity;
        const avg = round2(existingValue.add(totalCost).div(newQty));
        await tx.product.update({
          where: { id: product.id },
          data: { purchasePrice: avg, ...(supplierId && !product.supplierId ? { supplierId } : {}) },
        });
      }

      const { after } = await changeStock(tx, {
        productId: product.id,
        change: input.quantity,
        type: 'STOCK_IN',
        unitCost: unitCost.toFixed(2),
        reason: input.referenceNo ? `Stock received (ref ${input.referenceNo})` : 'Stock received',
        stockEntryId: entry.id,
        performedById: req.user!.id,
      });

      await tx.notification.create({
        data: {
          type: 'STOCK_IN',
          title: 'Stock received',
          message: `${input.quantity} × ${product.name} received. New quantity: ${after.quantity}.`,
          productId: product.id,
        },
      });
      await audit(
        req,
        {
          action: 'STOCK_IN',
          entity: 'StockEntry',
          entityId: entry.id,
          details: { product: product.name, quantity: input.quantity, unitCost: input.unitCost },
        },
        tx,
      );
      return { entry, product: after };
    },
    { timeout: 15_000 },
  );

  res.status(201).json({
    ...result.entry,
    product: { id: result.product.id, name: result.product.name, quantity: result.product.quantity },
  });
});

inventoryRouter.get('/stock-entries', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const q = z
    .object({ productId: z.string().uuid().optional(), supplierId: z.string().uuid().optional(), search: z.string().optional() })
    .merge(dateFilter)
    .parse(req.query);
  const receivedAt = await dateWhere(q);
  const where: Prisma.StockEntryWhereInput = {
    ...(q.productId ? { productId: q.productId } : {}),
    ...(q.supplierId ? { supplierId: q.supplierId } : {}),
    ...(receivedAt ? { receivedAt } : {}),
    ...(q.search
      ? {
          OR: [
            { referenceNo: { contains: q.search, mode: 'insensitive' } },
            { product: { name: { contains: q.search, mode: 'insensitive' } } },
            { product: { sku: { contains: q.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [rows, total, sums] = await Promise.all([
    prisma.stockEntry.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true } },
        supplier: { select: { id: true, name: true } },
        receivedBy: { select: { id: true, name: true } },
      },
      orderBy: { receivedAt: 'desc' },
      skip,
      take,
    }),
    prisma.stockEntry.count({ where }),
    prisma.stockEntry.aggregate({ where, _sum: { quantity: true, totalCost: true } }),
  ]);
  res.json({
    ...paged(rows, total, page, pageSize),
    totals: { quantity: sums._sum.quantity ?? 0, totalCost: num(sums._sum.totalCost) },
  });
});

// ------------------------------------------------------------------
// Inventory movements (ledger)
// ------------------------------------------------------------------

inventoryRouter.get('/movements', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const q = z
    .object({
      productId: z.string().uuid().optional(),
      type: z.enum(['INITIAL', 'STOCK_IN', 'SALE', 'SALE_REVERSAL', 'ADJUSTMENT']).optional(),
    })
    .merge(dateFilter)
    .parse(req.query);
  const createdAt = await dateWhere(q);
  const where: Prisma.InventoryMovementWhereInput = {
    ...(q.productId ? { productId: q.productId } : {}),
    ...(q.type ? { type: q.type as MovementType } : {}),
    ...(createdAt ? { createdAt } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.inventoryMovement.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true } },
        performedBy: { select: { id: true, name: true } },
        sale: { select: { id: true, receiptNumber: true } },
        stockEntry: { select: { id: true, entryNumber: true, referenceNo: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.inventoryMovement.count({ where }),
  ]);
  res.json(paged(rows, total, page, pageSize));
});

// ------------------------------------------------------------------
// Stock adjustments
// ------------------------------------------------------------------

const adjustmentSchema = z
  .object({
    productId: z.string().uuid('Select a product'),
    mode: z.enum(['CHANGE', 'SET']).default('CHANGE'),
    /** CHANGE: +/- quantity. SET: the counted quantity on hand */
    quantity: z.coerce.number().int().min(-1_000_000).max(1_000_000),
    reason: z.string().trim().min(5, 'Please describe the reason (min 5 characters)').max(500),
  })
  .refine((d) => d.mode === 'SET' || d.quantity !== 0, { message: 'Quantity change cannot be zero', path: ['quantity'] })
  .refine((d) => d.mode === 'CHANGE' || d.quantity >= 0, { message: 'Counted quantity cannot be negative', path: ['quantity'] });

inventoryRouter.post('/adjustments', async (req, res) => {
  const input = adjustmentSchema.parse(req.body);
  const settings = await getSettings();

  const result = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id: input.productId } });
    if (!product) throw notFound('Product');
    const change = input.mode === 'SET' ? input.quantity - product.quantity : input.quantity;
    if (change === 0) throw badRequest('The counted quantity matches the current stock; no adjustment needed');
    if (product.quantity + change < 0) {
      throw badRequest(`Adjustment would make stock negative (current: ${product.quantity})`);
    }

    const { after, movement } = await changeStock(tx, {
      productId: product.id,
      change,
      type: 'ADJUSTMENT',
      reason: input.reason,
      performedById: req.user!.id,
    });

    const unusual = Math.abs(change) >= settings.adjustmentAlertThreshold;
    if (unusual) {
      await tx.notification.create({
        data: {
          type: 'ADJUSTMENT',
          title: 'Unusual stock adjustment',
          message: `${product.name}: ${change > 0 ? '+' : ''}${change} units by ${req.user!.name}. Reason: ${input.reason}`,
          productId: product.id,
        },
      });
    }
    await audit(
      req,
      {
        action: 'STOCK_ADJUSTMENT',
        entity: 'Product',
        entityId: product.id,
        details: { product: product.name, from: product.quantity, to: after.quantity, change, reason: input.reason },
      },
      tx,
    );
    return { movement, product: after, unusual };
  });
  res.status(201).json(result);
});

// ------------------------------------------------------------------
// Inventory tracking summary & valuation
// ------------------------------------------------------------------

/**
 * Per-product breakdown: opening stock, received, sold, returned, adjusted,
 * remaining, and value at cost. All derived from the movement ledger.
 */
inventoryRouter.get('/summary', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const q = z
    .object({
      search: z.string().trim().optional(),
      categoryId: z.string().uuid().optional(),
      status: z.enum(['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK']).optional(),
    })
    .parse(req.query);

  const where: Prisma.ProductWhereInput = {
    isActive: true,
    ...(q.categoryId ? { categoryId: q.categoryId } : {}),
    ...(q.search
      ? {
          OR: [
            { name: { contains: q.search, mode: 'insensitive' } },
            { sku: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  if (q.status) {
    const ids = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE "isActive" = true AND (
        (${q.status} = 'OUT_OF_STOCK' AND "quantity" <= 0) OR
        (${q.status} = 'LOW_STOCK' AND "quantity" > 0 AND "quantity" <= "minStockLevel") OR
        (${q.status} = 'IN_STOCK' AND "quantity" > "minStockLevel"))`;
    where.id = { in: ids.map((r) => r.id) };
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({ where, include: { category: true }, orderBy: { name: 'asc' }, skip, take }),
    prisma.product.count({ where }),
  ]);
  const grouped = await prisma.inventoryMovement.groupBy({
    by: ['productId', 'type'],
    where: { productId: { in: products.map((p) => p.id) } },
    _sum: { quantityChange: true },
  });
  const byProduct = new Map<string, Record<string, number>>();
  for (const g of grouped) {
    const m = byProduct.get(g.productId) ?? {};
    m[g.type] = g._sum.quantityChange ?? 0;
    byProduct.set(g.productId, m);
  }

  const rows = products.map((p) => {
    const m = byProduct.get(p.id) ?? {};
    return {
      id: p.id,
      name: p.name,
      sku: p.sku,
      category: p.category.name,
      initialStock: m.INITIAL ?? 0,
      stockReceived: m.STOCK_IN ?? 0,
      quantitySold: -(m.SALE ?? 0),
      returned: m.SALE_REVERSAL ?? 0,
      adjustments: m.ADJUSTMENT ?? 0,
      remaining: p.quantity,
      minStockLevel: p.minStockLevel,
      status: stockStatus(p),
      purchasePrice: p.purchasePrice.toString(),
      sellingPrice: p.sellingPrice.toString(),
      stockValue: p.purchasePrice.mul(p.quantity).toFixed(2),
      retailValue: p.sellingPrice.mul(p.quantity).toFixed(2),
    };
  });
  res.json(paged(rows, total, page, pageSize));
});

inventoryRouter.get('/valuation', async (_req, res) => {
  const rows = await prisma.$queryRaw<
    { categoryId: string; category: string; products: bigint; units: bigint; costValue: string; retailValue: string }[]
  >`
    SELECT c.id AS "categoryId", c.name AS category,
           COUNT(p.id) AS products,
           COALESCE(SUM(p.quantity), 0) AS units,
           COALESCE(SUM(p.quantity * p."purchasePrice"), 0)::text AS "costValue",
           COALESCE(SUM(p.quantity * p."sellingPrice"), 0)::text AS "retailValue"
    FROM "Category" c
    LEFT JOIN "Product" p ON p."categoryId" = c.id AND p."isActive" = true
    GROUP BY c.id, c.name
    ORDER BY c.name`;
  const categories = rows.map((r) => ({
    categoryId: r.categoryId,
    category: r.category,
    products: Number(r.products),
    units: Number(r.units),
    costValue: num(r.costValue),
    retailValue: num(r.retailValue),
  }));
  const totals = categories.reduce(
    (acc, c) => ({
      products: acc.products + c.products,
      units: acc.units + c.units,
      costValue: num(D(acc.costValue).add(c.costValue)),
      retailValue: num(D(acc.retailValue).add(c.retailValue)),
    }),
    { products: 0, units: 0, costValue: 0, retailValue: 0 },
  );
  res.json({ categories, totals });
});
