import type { MovementType, Product } from '@prisma/client';
import { conflict, notFound } from './errors';
import type { Tx } from './prisma';

interface ChangeStockInput {
  productId: string;
  /** positive adds stock, negative removes stock */
  change: number;
  type: MovementType;
  performedById: string;
  reason?: string | null;
  unitCost?: string | number | null;
  saleId?: string;
  stockEntryId?: string;
}

/**
 * Atomically changes a product's quantity inside a DB transaction and writes an
 * inventory movement. Uses a conditional UPDATE so concurrent sales can never
 * push stock below zero (also guarded by a CHECK constraint in the database).
 */
export async function changeStock(tx: Tx, input: ChangeStockInput) {
  const before = await tx.product.findUnique({ where: { id: input.productId } });
  if (!before) throw notFound('Product');

  if (input.change < 0) {
    const need = -input.change;
    const res = await tx.product.updateMany({
      where: { id: input.productId, quantity: { gte: need } },
      data: { quantity: { decrement: need } },
    });
    if (res.count === 0) {
      const fresh = await tx.product.findUnique({ where: { id: input.productId }, select: { quantity: true } });
      throw conflict(`Insufficient stock for "${before.name}". Available: ${fresh?.quantity ?? 0}, requested: ${need}`, {
        productId: input.productId,
        available: fresh?.quantity ?? 0,
      });
    }
  } else if (input.change > 0) {
    await tx.product.update({ where: { id: input.productId }, data: { quantity: { increment: input.change } } });
  }

  const after = await tx.product.findUniqueOrThrow({ where: { id: input.productId } });

  const movement = await tx.inventoryMovement.create({
    data: {
      productId: input.productId,
      type: input.type,
      quantityChange: input.change,
      balanceAfter: after.quantity,
      unitCost: input.unitCost ?? after.purchasePrice,
      reason: input.reason ?? null,
      saleId: input.saleId,
      stockEntryId: input.stockEntryId,
      performedById: input.performedById,
    },
  });

  await raiseStockAlerts(tx, before, after);
  return { before, after, movement };
}

/** Creates low/out-of-stock notifications when a product crosses a threshold. */
export async function raiseStockAlerts(tx: Tx, before: Product, after: Product) {
  if (after.quantity === 0 && before.quantity > 0) {
    await tx.notification.create({
      data: {
        type: 'OUT_OF_STOCK',
        title: 'Out of stock',
        message: `${after.name} (${after.sku}) is out of stock.`,
        productId: after.id,
      },
    });
  } else if (after.quantity > 0 && after.quantity <= after.minStockLevel && before.quantity > before.minStockLevel) {
    await tx.notification.create({
      data: {
        type: 'LOW_STOCK',
        title: 'Low stock',
        message: `${after.name} (${after.sku}) is running low: ${after.quantity} left (minimum ${after.minStockLevel}).`,
        productId: after.id,
      },
    });
  }
}
