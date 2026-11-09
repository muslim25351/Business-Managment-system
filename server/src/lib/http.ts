import type { Request } from 'express';
import { z } from 'zod';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});

export function paginate(query: unknown) {
  const { page, pageSize } = paginationSchema.parse(query);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function paged<T>(data: T[], total: number, page: number, pageSize: number) {
  return { data, meta: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } };
}

export const idParam = z.object({ id: z.string().uuid('Invalid id') });

export function getId(req: Request) {
  return idParam.parse(req.params).id;
}

/** Turns "" into undefined so optional form fields can be sent as empty strings. */
export const optionalString = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' || v == null ? null : v));

/** Money input: accepts numbers or numeric strings, max 2 decimals, non-negative. */
export const money = z.coerce
  .number({ invalid_type_error: 'Must be a number' })
  .nonnegative('Must be zero or more')
  .max(1_000_000_000)
  .refine((n) => Math.round(n * 100) === Number((n * 100).toFixed(6)), 'At most 2 decimal places');
