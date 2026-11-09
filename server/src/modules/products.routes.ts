import { Router, type Request } from 'express';
import { z } from 'zod';
import { Prisma, type Product } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { adminOnly, isAdmin } from '../middleware/auth';
import { badRequest, notFound } from '../lib/errors';
import { getId, money, optionalString, paged, paginate } from '../lib/http';
import { audit } from '../lib/audit';
import { changeStock } from '../lib/inventory';
import { resolveSupplierId } from './catalog.routes';

export const productsRouter = Router();

type ProductWithRelations = Product & {
  category?: { id: string; name: string } | null;
  supplier?: { id: string; name: string } | null;
};

export function stockStatus(p: Pick<Product, 'quantity' | 'minStockLevel'>) {
  if (p.quantity <= 0) return 'OUT_OF_STOCK' as const;
  if (p.quantity <= p.minStockLevel) return 'LOW_STOCK' as const;
  return 'IN_STOCK' as const;
}

/** Salespeople never receive cost information. */
export function serializeProduct(p: ProductWithRelations, req: Request) {
  const base = {
    id: p.id,
    name: p.name,
    sku: p.sku,
    description: p.description,
    imageUrl: p.imageUrl,
    categoryId: p.categoryId,
    category: p.category ? { id: p.category.id, name: p.category.name } : null,
    sellingPrice: p.sellingPrice.toString(),
    quantity: p.quantity,
    minStockLevel: p.minStockLevel,
    stockStatus: stockStatus(p),
    isActive: p.isActive,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
  if (!isAdmin(req)) return base;
  return {
    ...base,
    purchasePrice: p.purchasePrice.toString(),
    supplierId: p.supplierId,
    supplier: p.supplier ? { id: p.supplier.id, name: p.supplier.name } : null,
    stockValue: p.purchasePrice.mul(p.quantity).toFixed(2),
  };
}

const listSchema = z.object({
  search: z.string().trim().optional(),
  categoryId: z.string().uuid().optional(),
  status: z.enum(['IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK', 'AVAILABLE']).optional(),
  archived: z.enum(['true', 'false']).optional(),
  sort: z.enum(['name', 'quantity', 'sellingPrice', 'createdAt']).default('name'),
  order: z.enum(['asc', 'desc']).default('asc'),
});

productsRouter.get('/', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const f = listSchema.parse(req.query);
  // Only admins may browse archived products
  const showArchived = isAdmin(req) && f.archived === 'true';

  const where: Prisma.ProductWhereInput = {
    isActive: !showArchived,
    ...(f.categoryId ? { categoryId: f.categoryId } : {}),
    ...(f.search
      ? {
          OR: [
            { name: { contains: f.search, mode: 'insensitive' } },
            { sku: { contains: f.search, mode: 'insensitive' } },
            { description: { contains: f.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  // Low stock compares two columns, so resolve matching ids with SQL first
  if (f.status === 'LOW_STOCK') {
    const ids = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE "quantity" > 0 AND "quantity" <= "minStockLevel"`;
    where.id = { in: ids.map((r) => r.id) };
  } else if (f.status === 'OUT_OF_STOCK') {
    where.quantity = { lte: 0 };
  } else if (f.status === 'AVAILABLE') {
    where.quantity = { gt: 0 };
  } else if (f.status === 'IN_STOCK') {
    const ids = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE "quantity" > "minStockLevel"`;
    where.id = { in: ids.map((r) => r.id) };
  }

  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { category: true, supplier: true },
      orderBy: { [f.sort]: f.order },
      skip,
      take,
    }),
    prisma.product.count({ where }),
  ]);
  res.json(paged(rows.map((p) => serializeProduct(p, req)), total, page, pageSize));
});

productsRouter.get('/:id', async (req, res) => {
  const product = await prisma.product.findUnique({
    where: { id: getId(req) },
    include: { category: true, supplier: true },
  });
  if (!product || (!product.isActive && !isAdmin(req))) throw notFound('Product');
  res.json(serializeProduct(product, req));
});

const productBase = {
  name: z.string().trim().min(2, 'Product name is required').max(150),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .max(40)
    .regex(/^[A-Z0-9-_]*$/, 'SKU may contain letters, numbers, - and _ only')
    .optional()
    .nullable(),
  description: optionalString(2000),
  imageUrl: optionalString(1000),
  categoryId: z.string().uuid('Select a category'),
  supplierId: z.string().uuid().optional().nullable().or(z.literal('').transform(() => null)),
  supplierName: optionalString(120),
  purchasePrice: money,
  sellingPrice: money,
  minStockLevel: z.coerce.number().int().min(0).max(100000).default(5),
};

const createSchema = z
  .object({ ...productBase, initialQuantity: z.coerce.number().int().min(0).max(1_000_000).default(0) })
  .refine((d) => d.sellingPrice >= d.purchasePrice, {
    message: 'Selling price should not be below the purchase price',
    path: ['sellingPrice'],
  });

const updateSchema = z.object(productBase).partial();

async function generateSku(categoryName: string) {
  const prefix =
    categoryName
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase()
      .padEnd(3, 'X') || 'PRD';
  for (let i = 0; i < 10; i++) {
    const candidate = `${prefix}-${Math.floor(100000 + Math.random() * 900000)}`;
    if (!(await prisma.product.findUnique({ where: { sku: candidate } }))) return candidate;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

productsRouter.post('/', adminOnly, async (req, res) => {
  const input = createSchema.parse(req.body);
  const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!category) throw badRequest('Category does not exist');
  const sku = input.sku || (await generateSku(category.name));

  const product = await prisma.$transaction(async (tx) => {
    const supplierId = await resolveSupplierId(tx, input.supplierId, input.supplierName);
    const created = await tx.product.create({
      data: {
        name: input.name,
        sku,
        description: input.description,
        imageUrl: input.imageUrl,
        categoryId: input.categoryId,
        supplierId,
        purchasePrice: input.purchasePrice,
        sellingPrice: input.sellingPrice,
        minStockLevel: input.minStockLevel,
        quantity: 0,
      },
    });
    if (input.initialQuantity > 0) {
      await changeStock(tx, {
        productId: created.id,
        change: input.initialQuantity,
        type: 'INITIAL',
        unitCost: input.purchasePrice,
        reason: 'Opening stock',
        performedById: req.user!.id,
      });
    }
    await audit(
      req,
      { action: 'CREATE_PRODUCT', entity: 'Product', entityId: created.id, details: { name: created.name, sku } },
      tx,
    );
    return tx.product.findUniqueOrThrow({ where: { id: created.id }, include: { category: true, supplier: true } });
  });
  res.status(201).json(serializeProduct(product, req));
});

/** Quantity is intentionally not editable here: use stock entries or adjustments. */
productsRouter.patch('/:id', adminOnly, async (req, res) => {
  const id = getId(req);
  const input = updateSchema.parse(req.body);
  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) throw notFound('Product');
  const purchase = input.purchasePrice ?? Number(existing.purchasePrice);
  const selling = input.sellingPrice ?? Number(existing.sellingPrice);
  if (selling < purchase) throw badRequest('Selling price should not be below the purchase price');

  const { supplierName, sku, ...rest } = input;
  const supplierId =
    input.supplierId !== undefined || supplierName !== undefined
      ? await resolveSupplierId(prisma, input.supplierId, supplierName)
      : undefined;

  const product = await prisma.product.update({
    where: { id },
    data: { ...rest, ...(sku ? { sku } : {}), ...(supplierId !== undefined ? { supplierId } : {}) },
    include: { category: true, supplier: true },
  });

  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of ['name', 'sku', 'purchasePrice', 'sellingPrice', 'minStockLevel', 'categoryId'] as const) {
    const before = String(existing[key]);
    const after = String(product[key]);
    if (before !== after) changes[key] = { from: before, to: after };
  }
  await audit(req, { action: 'UPDATE_PRODUCT', entity: 'Product', entityId: id, details: changes });
  res.json(serializeProduct(product, req));
});

/**
 * Products are archived rather than deleted, so sales and inventory history remain
 * intact. A product that has never been used in any transaction is removed entirely.
 */
productsRouter.delete('/:id', adminOnly, async (req, res) => {
  const id = getId(req);
  const product = await prisma.product.findUnique({ where: { id } });
  if (!product) throw notFound('Product');
  const [sales, entries, movements] = await Promise.all([
    prisma.saleItem.count({ where: { productId: id } }),
    prisma.stockEntry.count({ where: { productId: id } }),
    prisma.inventoryMovement.count({ where: { productId: id } }),
  ]);
  if (sales + entries + movements === 0) {
    await prisma.product.delete({ where: { id } });
    await audit(req, { action: 'DELETE_PRODUCT', entity: 'Product', entityId: id, details: { name: product.name } });
    res.json({ deleted: true, archived: false });
    return;
  }
  await prisma.product.update({ where: { id }, data: { isActive: false } });
  await audit(req, { action: 'ARCHIVE_PRODUCT', entity: 'Product', entityId: id, details: { name: product.name } });
  res.json({ deleted: false, archived: true });
});

productsRouter.post('/:id/restore', adminOnly, async (req, res) => {
  const id = getId(req);
  const product = await prisma.product.update({
    where: { id },
    data: { isActive: true },
    include: { category: true, supplier: true },
  });
  await audit(req, { action: 'RESTORE_PRODUCT', entity: 'Product', entityId: id });
  res.json(serializeProduct(product, req));
});
