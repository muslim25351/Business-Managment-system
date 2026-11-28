import { Router, type Request } from 'express';
import { z } from 'zod';
import { DateTime } from 'luxon';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { adminOnly, isAdmin } from '../middleware/auth';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { getId, optionalString, paged, paginate } from '../lib/http';
import { audit } from '../lib/audit';
import { changeStock } from '../lib/inventory';
import { D, ZERO, num, round2 } from '../lib/money';
import { getSettings } from '../lib/settings';
import { logger } from '../lib/logger';

export const salesRouter = Router();

const saleInclude = {
  items: true,
  payments: true,
  salesperson: { select: { id: true, name: true } },
  refundedBy: { select: { id: true, name: true } },
} satisfies Prisma.SaleInclude;

type SaleFull = Prisma.SaleGetPayload<{ include: typeof saleInclude }>;

export const receiptNo = (n: number) => `R-${String(n).padStart(6, '0')}`;

/** Strips cost/profit data for salespeople. */
function serializeSale(sale: SaleFull, req: Request) {
  const admin = isAdmin(req);
  return {
    id: sale.id,
    receiptNumber: sale.receiptNumber,
    receiptNo: receiptNo(sale.receiptNumber),
    status: sale.status,
    customerName: sale.customerName,
    notes: sale.notes,
    subtotal: sale.subtotal.toString(),
    discountAmount: sale.discountAmount.toString(),
    totalAmount: sale.totalAmount.toString(),
    ...(admin
      ? { totalCost: sale.totalCost.toString(), grossProfit: sale.totalAmount.sub(sale.totalCost).toFixed(2) }
      : {}),
    paymentMethod: sale.payments[0]?.method ?? null,
    payments: sale.payments.map((p) => ({ method: p.method, amount: p.amount.toString(), reference: p.reference })),
    salesperson: sale.salesperson,
    refundedAt: sale.refundedAt,
    refundedBy: sale.refundedBy,
    refundReason: sale.refundReason,
    createdAt: sale.createdAt,
    itemCount: sale.items.reduce((s, i) => s + i.quantity, 0),
    items: sale.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      productName: i.productName,
      sku: i.sku,
      quantity: i.quantity,
      unitPrice: i.unitPrice.toString(),
      lineTotal: i.lineTotal.toString(),
      ...(admin ? { unitCost: i.unitCost.toString(), lineCost: i.lineCost.toString() } : {}),
    })),
  };
}

const createSaleSchema = z.object({
  clientRequestId: z.string().uuid('Missing request id'),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.coerce.number().int().positive('Quantity must be at least 1').max(100_000),
      }),
    )
    .min(1, 'Add at least one product to the cart')
    .max(100),
  discount: z
    .object({
      type: z.enum(['PERCENT', 'AMOUNT']),
      value: z.coerce.number().min(0),
    })
    .optional()
    .nullable(),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER']),
  paymentReference: optionalString(100),
  customerName: optionalString(120),
  notes: optionalString(500),
});

salesRouter.post('/', async (req, res) => {
  const input = createSaleSchema.parse(req.body);
  const user = req.user!;

  // Idempotency: a retried submission returns the original sale
  const existing = await prisma.sale.findUnique({ where: { clientRequestId: input.clientRequestId }, include: saleInclude });
  if (existing) {
    if (existing.salespersonId !== user.id) throw conflict('Duplicate request id');
    res.status(200).json({ ...serializeSale(existing, req), duplicate: true });
    return;
  }

  const { currency } = await getSettings();

  // Merge duplicate product lines
  const qtyByProduct = new Map<string, number>();
  for (const it of input.items) qtyByProduct.set(it.productId, (qtyByProduct.get(it.productId) ?? 0) + it.quantity);

  try {
    const sale = await prisma.$transaction(
      async (tx) => {
        const products = await tx.product.findMany({ where: { id: { in: [...qtyByProduct.keys()] } } });
        const byId = new Map(products.map((p) => [p.id, p]));

        let subtotal = ZERO;
        let totalCost = ZERO;
        const lines = [...qtyByProduct.entries()].map(([productId, quantity]) => {
          const p = byId.get(productId);
          if (!p || !p.isActive) throw badRequest('One of the products is no longer available');
          if (p.quantity < quantity) {
            throw conflict(`Insufficient stock for "${p.name}". Available: ${p.quantity}, requested: ${quantity}`, {
              productId,
              available: p.quantity,
            });
          }
          const lineTotal = round2(p.sellingPrice.mul(quantity));
          const lineCost = round2(p.purchasePrice.mul(quantity));
          subtotal = subtotal.add(lineTotal);
          totalCost = totalCost.add(lineCost);
          return {
            productId,
            productName: p.name,
            sku: p.sku,
            quantity,
            unitPrice: p.sellingPrice,
            unitCost: p.purchasePrice,
            lineTotal,
            lineCost,
          };
        });

        // Discount authorization
        let discountAmount = ZERO;
        if (input.discount && input.discount.value > 0) {
          if (user.role !== 'ADMIN' && !user.canApplyDiscount) {
            throw forbidden('You are not authorized to apply discounts');
          }
          discountAmount =
            input.discount.type === 'PERCENT'
              ? round2(subtotal.mul(input.discount.value).div(100))
              : round2(D(input.discount.value));
          if (discountAmount.gt(subtotal)) throw badRequest('Discount cannot exceed the subtotal');
          if (user.role !== 'ADMIN') {
            const maxAllowed = round2(subtotal.mul(user.maxDiscountPercent).div(100));
            if (discountAmount.gt(maxAllowed)) {
              throw forbidden(`Discount exceeds your limit of ${user.maxDiscountPercent}%`);
            }
          }
        }
        const totalAmount = round2(subtotal.sub(discountAmount));

        const created = await tx.sale.create({
          data: {
            clientRequestId: input.clientRequestId,
            salespersonId: user.id,
            customerName: input.customerName,
            notes: input.notes,
            subtotal: round2(subtotal),
            discountAmount,
            totalAmount,
            totalCost: round2(totalCost),
            items: { create: lines },
            payments: {
              create: { method: input.paymentMethod, amount: totalAmount, reference: input.paymentReference },
            },
          },
        });

        // Decrement stock atomically; throws if another sale took the stock first
        for (const line of lines) {
          await changeStock(tx, {
            productId: line.productId,
            change: -line.quantity,
            type: 'SALE',
            unitCost: line.unitCost.toString(),
            reason: `Sale ${receiptNo(created.receiptNumber)}`,
            saleId: created.id,
            performedById: user.id,
          });
        }

        await tx.notification.create({
          data: {
            type: 'SALE',
            title: 'Sale completed',
            message: `${receiptNo(created.receiptNumber)}: ${lines.reduce((s, l) => s + l.quantity, 0)} item(s), total ${currency} ${totalAmount.toFixed(2)} by ${user.name}.`,
            saleId: created.id,
          },
        });

        return tx.sale.findUniqueOrThrow({ where: { id: created.id }, include: saleInclude });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 20_000, maxWait: 10_000 },
    );
    res.status(201).json(serializeSale(sale, req));
  } catch (err) {
    // Two concurrent submissions with the same id: return the one that won
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const dup = await prisma.sale.findUnique({ where: { clientRequestId: input.clientRequestId }, include: saleInclude });
      if (dup) {
        res.status(200).json({ ...serializeSale(dup, req), duplicate: true });
        return;
      }
    }
    throw err;
  }
});

const listSchema = z.object({
  search: z.string().trim().optional(),
  salespersonId: z.string().uuid().optional(),
  status: z.enum(['COMPLETED', 'REFUNDED']).optional(),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'MOBILE_MONEY', 'OTHER']).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

salesRouter.get('/', async (req, res) => {
  const { page, pageSize, skip, take } = paginate(req.query);
  const f = listSchema.parse(req.query);
  const { timezone } = await getSettings();

  const where: Prisma.SaleWhereInput = {
    // Salespeople can only ever see their own sales
    ...(isAdmin(req) ? (f.salespersonId ? { salespersonId: f.salespersonId } : {}) : { salespersonId: req.user!.id }),
    ...(f.status ? { status: f.status } : {}),
    ...(f.paymentMethod ? { payments: { some: { method: f.paymentMethod } } } : {}),
  };
  if (f.from || f.to) {
    where.createdAt = {
      ...(f.from ? { gte: DateTime.fromISO(f.from, { zone: timezone }).startOf('day').toUTC().toJSDate() } : {}),
      ...(f.to ? { lt: DateTime.fromISO(f.to, { zone: timezone }).plus({ days: 1 }).startOf('day').toUTC().toJSDate() } : {}),
    };
  }
  if (f.search) {
    const n = Number(f.search.replace(/^R-?/i, ''));
    where.OR = [
      ...(Number.isInteger(n) && n > 0 ? [{ receiptNumber: n }] : []),
      { customerName: { contains: f.search, mode: 'insensitive' } },
      { items: { some: { productName: { contains: f.search, mode: 'insensitive' } } } },
    ];
  }

  const [rows, total, sums] = await Promise.all([
    prisma.sale.findMany({ where, include: saleInclude, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.sale.count({ where }),
    prisma.sale.aggregate({ where: { ...where, status: 'COMPLETED' }, _sum: { totalAmount: true }, _count: { _all: true } }),
  ]);
  res.json({
    ...paged(rows.map((s) => serializeSale(s, req)), total, page, pageSize),
    totals: { completedRevenue: num(sums._sum.totalAmount), completedCount: sums._count._all },
  });
});

salesRouter.get('/:id', async (req, res) => {
  const sale = await prisma.sale.findUnique({ where: { id: getId(req) }, include: saleInclude });
  if (!sale) throw notFound('Sale');
  if (!isAdmin(req) && sale.salespersonId !== req.user!.id) throw notFound('Sale');
  res.json(serializeSale(sale, req));
});

/**
 * Refunds a sale. The sale is never deleted: its status changes to REFUNDED and
 * reversal inventory movements put the goods back in stock.
 */
salesRouter.post('/:id/refund', adminOnly, async (req, res) => {
  const id = getId(req);
  const { reason } = z
    .object({ reason: z.string().trim().min(5, 'Please give a reason (min 5 characters)').max(500) })
    .parse(req.body);
  const { currency } = await getSettings();

  const sale = await prisma.$transaction(
    async (tx) => {
      // Conditional update prevents double refunds under concurrency
      const flipped = await tx.sale.updateMany({
        where: { id, status: 'COMPLETED' },
        data: { status: 'REFUNDED', refundedAt: new Date(), refundedById: req.user!.id, refundReason: reason },
      });
      if (flipped.count === 0) {
        const s = await tx.sale.findUnique({ where: { id } });
        if (!s) throw notFound('Sale');
        throw conflict('This sale has already been refunded');
      }
      const s = await tx.sale.findUniqueOrThrow({ where: { id }, include: { items: true } });
      for (const item of s.items) {
        await changeStock(tx, {
          productId: item.productId,
          change: item.quantity,
          type: 'SALE_REVERSAL',
          unitCost: item.unitCost.toString(),
          reason: `Refund of ${receiptNo(s.receiptNumber)}: ${reason}`,
          saleId: s.id,
          performedById: req.user!.id,
        });
      }
      await tx.notification.create({
        data: {
          type: 'REFUND',
          title: 'Sale refunded',
          message: `${receiptNo(s.receiptNumber)} (${currency} ${s.totalAmount.toFixed(2)}) was refunded by ${req.user!.name}. Reason: ${reason}`,
          saleId: s.id,
        },
      });
      await audit(
        req,
        { action: 'REFUND_SALE', entity: 'Sale', entityId: id, details: { amount: s.totalAmount.toString(), reason } },
        tx,
      );
      return tx.sale.findUniqueOrThrow({ where: { id }, include: saleInclude });
    },
    { timeout: 20_000 },
  );
  logger.info({ saleId: id }, 'Sale refunded');
  res.json(serializeSale(sale, req));
});
