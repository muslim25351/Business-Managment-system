/**
 * Seeds the essentials only: business settings, default product categories,
 * default expense-ready setup and the initial admin account (from .env).
 * No fake sales, products or stock are created.
 *
 * Alternatively, leave ADMIN_EMAIL unset and use the first-run setup screen
 * in the web app (available while no users exist).
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEFAULT_CATEGORIES = [
  ['Cups & Mugs', 'Tea cups, coffee cups and mugs'],
  ['Plates & Dishes', 'Food serving plates, bowls and dishes'],
  ['Cookware', 'Cooking pots, pans and pressure cookers'],
  ['Kettles & Boilers', 'Electric kettles and water boilers'],
  ['Juicers & Blenders', 'Juice machines, blenders and mixers'],
  ['Pizza Makers', 'Pizza-making machines and ovens'],
  ['Coffee Machines', 'Coffee makers and espresso machines'],
  ['Kitchen Utensils', 'Spoons, knives, spatulas and other utensils'],
  ['Serving Trays', 'Serving trays and platters'],
  ['Other Household', 'Other household equipment'],
] as const;

async function main() {
  await prisma.businessSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      timezone: process.env.DEFAULT_TIMEZONE || 'UTC',
      currency: process.env.DEFAULT_CURRENCY || 'USD',
    },
  });
  console.log('✔ Business settings ready');

  for (const [name, description] of DEFAULT_CATEGORIES) {
    await prisma.category.upsert({ where: { name }, update: {}, create: { name, description } });
  }
  console.log(`✔ ${DEFAULT_CATEGORIES.length} default categories ready`);

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    console.log('ℹ ADMIN_EMAIL / ADMIN_PASSWORD not set: create the admin via the web setup screen.');
    return;
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`ℹ Admin ${email} already exists, skipping`);
    return;
  }
  if (password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  await prisma.user.create({
    data: {
      name: process.env.ADMIN_NAME || 'Shop Owner',
      email,
      passwordHash: await bcrypt.hash(password, 12),
      role: 'ADMIN',
      canApplyDiscount: true,
      maxDiscountPercent: 100,
    },
  });
  console.log(`✔ Admin account created: ${email}  (change the password after first login)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
