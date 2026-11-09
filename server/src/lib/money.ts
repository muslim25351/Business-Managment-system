import { Prisma } from '@prisma/client';

export const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
export const ZERO = new Prisma.Decimal(0);
export const round2 = (d: Prisma.Decimal) => d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
/** Serialize a decimal as a plain number for JSON aggregates (2dp). */
export const num = (v: Prisma.Decimal.Value | null | undefined) => Number(round2(D(v)).toFixed(2));
