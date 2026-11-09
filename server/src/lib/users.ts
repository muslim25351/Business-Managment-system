import { z } from 'zod';
import type { User } from '@prisma/client';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

/** User fields that are safe to send to the client (never the password hash). */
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
