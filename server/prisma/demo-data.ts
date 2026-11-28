/**
 * Loads DEMO data into an EMPTY database so every screen has something to show:
 * Ethiopian household products, deliveries, ~140 sales over the last 45 days,
 * expenses, one refund and two salespeople.
 *
 * Never run it against a real shop: it refuses when any product already exists.
 *
 * The API must be running, because products, stock entries and sales are created
 * through it (so stock levels, COGS, the inventory ledger and alerts are real):
 *
 *   npm run dev          # terminal 1 (API on :4000)
 *   npm run db:demo      # terminal 2, optional API URL: npm run db:demo -- http://localhost:4000/api
 *
 * Logs in as ADMIN_EMAIL / ADMIN_PASSWORD from .env. Demo salespeople:
 * sara@shop.local and daniel@shop.local, password Sales1234.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const API = (process.argv[2] ?? `http://localhost:${process.env.PORT ?? 4000}/api`).replace(/\/$/, '');
const DAYS = 45;
const prisma = new PrismaClient();

// name, category, cost (ETB), selling price (ETB), opening stock, minimum level, description
type Item = [string, string, number, number, number, number, string | null];
const PRODUCTS: Item[] = [
  ['Permuze', 'Kettles & Boilers', 650, 950, 40, 8, 'Vacuum flask (thermos) for tea and coffee'],
  ['Sebis', 'Other Household', 300, 450, 30, 6, null],
  ['Bircheko', 'Cups & Mugs', 45, 70, 200, 30, 'Drinking glass'],
  ['Dest', 'Cookware', 900, 1350, 25, 5, 'Cooking pot'],
  ['Juse Mefcha', 'Juicers & Blenders', 3200, 4500, 15, 3, 'Juice blender'],
  ['Buna Mefcha', 'Coffee Machines', 1800, 2600, 18, 4, 'Coffee grinder'],
  ['Rekbot', 'Serving Trays', 1200, 1800, 8, 3, 'Coffee ceremony tray stand'],
  ['Yebuna Sini', 'Cups & Mugs', 350, 550, 50, 10, 'Coffee cups for the coffee ceremony'],
  ['Yeshayi Sini', 'Cups & Mugs', 300, 480, 50, 10, 'Tea cups'],
  ['Touch Stove', 'Stoves', 4800, 6500, 6, 3, 'Touch-control stove'],
  ['Sachii Stove', 'Stoves', 3500, 4800, 12, 3, 'Sachii stove'],
  ['Sachii Boiler', 'Kettles & Boilers', 1500, 2200, 20, 4, 'Sachii water boiler'],
  ['Gelagle Mefcha', 'Juicers & Blenders', 900, 1400, 15, 4, null],
  ['Momeco Dest', 'Cookware', 2200, 3200, 14, 3, 'Momeco cooking pot'],
  ['Mankiya', 'Kitchen Utensils', 25, 45, 300, 50, 'Spoon'],
  ['Shuka', 'Kitchen Utensils', 25, 45, 300, 50, 'Fork'],
  ['Bila', 'Kitchen Utensils', 120, 200, 80, 15, 'Kitchen knife'],
  ['Sahen', 'Plates & Dishes', 90, 150, 150, 25, 'Plate'],
  ['Jebena', 'Coffee Machines', 250, 400, 40, 8, 'Traditional clay coffee pot'],
];
const SUPPLIERS = ['Merkato Wholesale', 'Addis Household Supply', 'Habesha Import Trading'];
const EXTRA_CATEGORIES = [['Stoves', 'Electric and gas stoves']];

// Deterministic pseudo-random numbers so every run produces the same demo shop
let seed = 20261128;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
const isoDaysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

async function call<T = any>(method: string, path: string, token: string | null, body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return data as T;
}

async function main() {
  if ((await prisma.product.count()) > 0) {
    console.log('ℹ This database already has products: demo data was NOT added (it is only for empty databases).');
    return;
  }
  try {
    await call('GET', '/health', null);
  } catch {
    throw new Error(`The API is not reachable at ${API}. Start it first with "npm run dev".`);
  }
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env (the admin created by "npm run db:seed").');
  const admin = (await call<{ token: string }>('POST', '/auth/login', null, { email, password })).token;

  await call('PUT', '/settings', admin, {
    shopName: 'Home & Kitchen Store',
    address: 'Merkato, Addis Ababa',
    phone: '+251 900 000 000',
    currency: 'ETB',
    timezone: 'Africa/Addis_Ababa',
    receiptFooter: 'Thank you for shopping with us! Exchanges within 7 days with this receipt.',
  });

  const sellers: string[] = [];
  for (const [name, mail, discount] of [
    ['Sara Haile', 'sara@shop.local', 10],
    ['Daniel Bekele', 'daniel@shop.local', 0],
  ] as const) {
    await call('POST', '/users', admin, {
      name,
      email: mail,
      password: 'Sales1234',
      role: 'SALESPERSON',
      canApplyDiscount: discount > 0,
      maxDiscountPercent: discount,
    });
    sellers.push((await call<{ token: string }>('POST', '/auth/login', null, { email: mail, password: 'Sales1234' })).token);
  }

  for (const [name, description] of EXTRA_CATEGORIES) await call('POST', '/categories', admin, { name, description });
  const categories = new Map((await call<{ id: string; name: string }[]>('GET', '/categories', admin)).map((c) => [c.name, c.id]));

  const products: { id: string; name: string; price: number }[] = [];
  for (const [name, category, cost, price, qty, min, description] of PRODUCTS) {
    const p = await call<{ id: string }>('POST', '/products', admin, {
      name,
      categoryId: categories.get(category),
      purchasePrice: cost,
      sellingPrice: price,
      initialQuantity: qty,
      minStockLevel: min,
      description,
      supplierName: pick(SUPPLIERS),
    });
    products.push({ id: p.id, name, price });
  }

  // Deliveries, received before the first demo sale
  for (const p of products.filter((_, i) => i % 2 === 0)) {
    const item = PRODUCTS.find((x) => x[0] === p.name)!;
    await call('POST', '/inventory/stock-entries', admin, {
      productId: p.id,
      quantity: Math.max(5, Math.round(item[4] * (0.4 + rand() * 0.5))),
      unitCost: item[2],
      supplierName: pick(SUPPLIERS),
      referenceNo: `INV-${1000 + Math.floor(rand() * 9000)}`,
      receivedAt: isoDaysAgo(DAYS + 2 + Math.floor(rand() * 8)),
    });
  }

  // Sales: small items sell often and in multiples, appliances rarely
  const cheap = products.filter((p) => p.price < 600);
  let made = 0;
  for (let i = 0; i < 140; i++) {
    const lines = new Map<string, number>();
    for (let j = 0, n = 1 + Math.floor(rand() * 3); j < n; j++) {
      const p = rand() < 0.7 ? pick(cheap) : pick(products);
      const qty = p.price < 100 ? 2 + Math.floor(rand() * 6) : p.price < 600 ? 1 + Math.floor(rand() * 3) : 1;
      lines.set(p.id, (lines.get(p.id) ?? 0) + qty);
    }
    const token = rand() < 0.2 ? admin : pick(sellers);
    try {
      await call('POST', '/sales', token, {
        clientRequestId: crypto.randomUUID(),
        items: [...lines].map(([productId, quantity]) => ({ productId, quantity })),
        paymentMethod: pick(['CASH', 'CASH', 'CASH', 'MOBILE_MONEY', 'MOBILE_MONEY', 'BANK_TRANSFER']),
        discount: token === sellers[0] && rand() < 0.15 ? { type: 'PERCENT', value: 5 } : null,
        customerName: rand() < 0.2 ? pick(['Hana', 'Yonas', 'Meron', 'Abel', 'Selam', 'Dawit']) : null,
      });
      made++;
    } catch {
      // Sold out: the API correctly refuses, skip this basket
    }
  }

  // One refund, to show how reversals look
  const toRefund = await prisma.sale.findFirst({ orderBy: { receiptNumber: 'desc' }, skip: 3 });
  if (toRefund) await call('POST', `/sales/${toRefund.id}/refund`, admin, { reason: 'Customer returned an unused item' });

  // Spread the sales over the last DAYS days, in receipt order and Addis Ababa shop hours
  // (08:00 to 19:00), so trend charts have history and the inventory ledger stays chronological.
  // Prisma keeps DateTime columns as UTC wall-clock values (timestamp without time zone), so every
  // computed instant is converted with AT TIME ZONE 'UTC' instead of relying on the session time zone.
  await prisma.$executeRaw`
    WITH ordered AS (
      SELECT id, (row_number() OVER (ORDER BY "receiptNumber") - 1)::float * ${DAYS} / count(*) OVER () AS pos FROM "Sale"
    ), today AS (
      SELECT (date_trunc('day', now() AT TIME ZONE 'Africa/Addis_Ababa') AT TIME ZONE 'Africa/Addis_Ababa') AS start
    )
    UPDATE "Sale" s
    SET "createdAt" = LEAST(
      now() - interval '2 minutes',
      today.start - ((${DAYS} - 1 - floor(o.pos))::int * interval '1 day')
        + interval '8 hours' + ((o.pos - floor(o.pos)) * interval '11 hours')) AT TIME ZONE 'UTC'
    FROM ordered o, today WHERE o.id = s.id`;
  await prisma.$executeRaw`UPDATE "InventoryMovement" m SET "createdAt" = s."createdAt" FROM "Sale" s WHERE m."saleId" = s.id AND m.type = 'SALE'`;
  await prisma.$executeRaw`UPDATE "Payment" p SET "createdAt" = s."createdAt" FROM "Sale" s WHERE p."saleId" = s.id`;
  await prisma.$executeRaw`UPDATE "Notification" n SET "createdAt" = s."createdAt" FROM "Sale" s WHERE n."saleId" = s.id AND n.type = 'SALE'`;
  await prisma.$executeRaw`UPDATE "InventoryMovement" m SET "createdAt" = e."receivedAt" FROM "StockEntry" e WHERE m."stockEntryId" = e.id`;
  const opened = new Date(Date.now() - (DAYS + 15) * 86_400_000);
  await prisma.inventoryMovement.updateMany({ where: { type: 'INITIAL' }, data: { createdAt: opened } });
  await prisma.product.updateMany({ data: { createdAt: opened } });

  const expenses: [string, string, number, number][] = [
    ['Shop rent', 'RENT', 15000, DAYS - 1],
    ['Shop rent', 'RENT', 15000, 14],
    ['Electricity bill', 'ELECTRICITY', 1800, DAYS - 10],
    ['Electricity bill', 'ELECTRICITY', 2100, 10],
    ['Staff salaries', 'SALARIES', 16000, DAYS - 15],
    ['Staff salaries', 'SALARIES', 16000, 2],
    ['Transport from Merkato', 'TRANSPORTATION', 1200, 20],
    ['Display shelf repair', 'MAINTENANCE', 2500, 6],
  ];
  const tz = 'Africa/Addis_Ababa';
  for (const [title, category, amount, ago] of expenses) {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(Date.now() - ago * 86_400_000));
    await call('POST', '/expenses', admin, { title, category, amount, date });
  }

  console.log(`✔ Demo data: ${products.length} products, ${made} sales (1 refunded), ${expenses.length} expenses, 2 salespeople`);
  console.log('  Salespeople log in with sara@shop.local / daniel@shop.local, password Sales1234');
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
