import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { badRequest, conflict, unauthorized } from '../lib/errors';
import { authenticate, signToken } from '../middleware/auth';
import { audit } from '../lib/audit';
import { getSettings, invalidateSettings } from '../lib/settings';
import { publicUser } from './users.routes';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again in 15 minutes.' } },
});

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email } });
  // Always run bcrypt to keep response time similar for unknown emails
  const ok = await bcrypt.compare(password, user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv');
  if (!user || !ok) throw unauthorized('Invalid email or password');
  if (!user.isActive) throw unauthorized('Your account has been deactivated. Contact the administrator.');

  const updated = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  req.user = { ...publicUser(updated), maxDiscountPercent: updated.maxDiscountPercent.toString() };
  await audit(req, { action: 'LOGIN', entity: 'User', entityId: user.id });
  res.json({ token: signToken(updated), user: publicUser(updated) });
});

/** Whether the first-run admin setup is still required (no users exist yet). */
authRouter.get('/setup-status', async (_req, res) => {
  const count = await prisma.user.count();
  res.json({ needsSetup: count === 0 });
});

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password: passwordSchema,
  shopName: z.string().trim().min(2).max(120),
  currency: z.string().trim().length(3).toUpperCase().default('USD'),
  timezone: z.string().trim().min(1).default('UTC'),
});

/** First-run setup: creates the initial admin. Only works while there are no users. */
authRouter.post('/setup', loginLimiter, async (req, res) => {
  const input = setupSchema.parse(req.body);
  if (!Intl.supportedValuesOf('timeZone').includes(input.timezone) && input.timezone !== 'UTC') {
    throw badRequest('Unknown timezone');
  }
  const passwordHash = await bcrypt.hash(input.password, 12);
  const admin = await prisma.$transaction(async (tx) => {
    if ((await tx.user.count()) > 0) throw conflict('Setup has already been completed');
    await tx.businessSettings.upsert({
      where: { id: 1 },
      update: { shopName: input.shopName, currency: input.currency, timezone: input.timezone },
      create: { id: 1, shopName: input.shopName, currency: input.currency, timezone: input.timezone },
    });
    return tx.user.create({
      data: { name: input.name, email: input.email, passwordHash, role: 'ADMIN', canApplyDiscount: true, maxDiscountPercent: 100 },
    });
  });
  invalidateSettings();
  req.user = { ...publicUser(admin), maxDiscountPercent: '100' };
  await audit(req, { action: 'INITIAL_SETUP', entity: 'User', entityId: admin.id });
  res.status(201).json({ token: signToken(admin), user: publicUser(admin) });
});

authRouter.get('/me', authenticate, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  const settings = await getSettings();
  res.json({ user: publicUser(user), settings });
});

authRouter.post('/logout', authenticate, async (req, res) => {
  await audit(req, { action: 'LOGOUT', entity: 'User', entityId: req.user!.id });
  res.json({ ok: true });
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

authRouter.post('/change-password', authenticate, async (req, res) => {
  const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), tokenVersion: { increment: 1 } },
  });
  await audit(req, { action: 'CHANGE_PASSWORD', entity: 'User', entityId: user.id });
  res.json({ token: signToken(updated), user: publicUser(updated) });
});
