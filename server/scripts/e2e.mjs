/**
 * End-to-end business workflow test against a running API with a FRESH database
 * (run `npm run db:migrate && npm run db:seed` first). It creates test data, so
 * never point it at your real shop database.
 *
 *   ADMIN_EMAIL=admin@test.local ADMIN_PASSWORD=Admin1234 node scripts/e2e.mjs http://localhost:4000/api
 */
const BASE = process.argv[2] ?? 'http://127.0.0.1:4000/api';
const ADMIN = { email: process.env.ADMIN_EMAIL ?? 'admin@test.local', password: process.env.ADMIN_PASSWORD ?? 'Admin1234' };
let pass = 0, fail = 0;
const ok = (cond, msg, extra) => {
  if (cond) { pass++; console.log('  PASS', msg); }
  else { fail++; console.log('  FAIL', msg, extra !== undefined ? JSON.stringify(extra) : ''); }
};
async function call(method, path, token, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await r.json(); } catch {}
  return { status: r.status, data };
}
const uuid = () => crypto.randomUUID();

console.log('Auth');
let r = await call('POST', '/auth/login', null, { email: ADMIN.email, password: 'wrong-password-1' });
ok(r.status === 401, 'wrong password rejected');
r = await call('POST', '/auth/login', null, ADMIN);
ok(r.status === 200 && r.data.token, 'admin login');
const A = r.data.token;
r = await call('GET', '/products', null);
ok(r.status === 401, 'unauthenticated request rejected');
r = await call('GET', '/auth/setup-status');
ok(r.data.needsSetup === false, 'setup disabled once users exist');

console.log('Salesperson account & RBAC');
r = await call('POST', '/users', A, { name: 'Sara Seller', email: 'sara@test.local', password: 'Sales1234', role: 'SALESPERSON' });
ok(r.status === 201, 'create salesperson');
const spId = r.data.id;
r = await call('POST', '/auth/login', null, { email: 'sara@test.local', password: 'Sales1234' });
const S = r.data.token;
ok(!!S, 'salesperson login');

const cats = (await call('GET', '/categories', A)).data;
const cups = cats.find((c) => c.name === 'Cups & Mugs');
ok(!!cups, 'seeded categories present');

r = await call('POST', '/products', S, { name: 'Hack', categoryId: cups.id, purchasePrice: 1, sellingPrice: 2 });
ok(r.status === 403, 'salesperson cannot add products');
r = await call('GET', '/reports/summary?preset=today', S);
ok(r.status === 403, 'salesperson cannot see business reports');
r = await call('GET', '/expenses', S);
ok(r.status === 403, 'salesperson cannot see expenses');
r = await call('GET', '/users', S);
ok(r.status === 403, 'salesperson cannot manage users');

console.log('Product + stock in (20 + 30 = 50)');
r = await call('POST', '/products', A, {
  name: 'Coffee Cups', categoryId: cups.id, purchasePrice: 2, sellingPrice: 5, initialQuantity: 20, minStockLevel: 5,
});
ok(r.status === 201 && r.data.quantity === 20 && r.data.sku, 'product created with 20 units + auto SKU', r.data);
const P = r.data.id;
r = await call('POST', '/inventory/stock-entries', S, { productId: P, quantity: 5, unitCost: 3 });
ok(r.status === 403, 'salesperson cannot record stock');
r = await call('POST', '/inventory/stock-entries', A, { productId: P, quantity: 30, unitCost: 3, supplierName: 'Kitchen Supplies Ltd', referenceNo: 'INV-001' });
ok(r.status === 201 && r.data.product.quantity === 50, 'stock in: 20 + 30 = 50', r.data);
r = await call('GET', `/products/${P}`, A);
ok(r.data.purchasePrice === '2.6', 'weighted average cost = 2.60', r.data.purchasePrice);
r = await call('GET', `/products/${P}`, S);
ok(r.data.purchasePrice === undefined, 'salesperson does not see purchase price');

console.log('Sales');
const key = uuid();
const saleBody = { clientRequestId: key, items: [{ productId: P, quantity: 15 }], paymentMethod: 'CASH' };
r = await call('POST', '/sales', S, saleBody);
ok(r.status === 201 && r.data.totalAmount === '75', 'sale of 15 x 5.00 = 75.00', r.data);
ok(r.data.totalCost === undefined, 'salesperson sale response hides cost');
const sale1 = r.data.id;
r = await call('POST', '/sales', S, saleBody);
ok(r.status === 200 && r.data.id === sale1 && r.data.duplicate, 'duplicate submission returns same sale');
r = await call('GET', `/products/${P}`, A);
ok(r.data.quantity === 35, 'remaining 50 - 15 = 35 (not double-deducted)', r.data.quantity);

r = await call('POST', '/sales', S, { clientRequestId: uuid(), items: [{ productId: P, quantity: 100 }], paymentMethod: 'CASH' });
ok(r.status === 409, 'overselling rejected', r.data);
r = await call('POST', '/sales', S, {
  clientRequestId: uuid(), items: [{ productId: P, quantity: 1 }], paymentMethod: 'CASH', discount: { type: 'PERCENT', value: 10 },
});
ok(r.status === 403, 'salesperson without permission cannot discount');

await call('PATCH', `/users/${spId}`, A, { canApplyDiscount: true, maxDiscountPercent: 5 });
r = await call('POST', '/sales', S, {
  clientRequestId: uuid(), items: [{ productId: P, quantity: 2 }], paymentMethod: 'CASH', discount: { type: 'PERCENT', value: 10 },
});
ok(r.status === 403, 'discount above personal limit (5%) rejected');

r = await call('POST', '/sales', A, {
  clientRequestId: uuid(), items: [{ productId: P, quantity: 2 }], paymentMethod: 'MOBILE_MONEY', discount: { type: 'PERCENT', value: 10 },
});
ok(r.status === 201 && r.data.subtotal === '10' && r.data.discountAmount === '1' && r.data.totalAmount === '9', 'admin sale 10.00 - 10% = 9.00', r.data);
ok(r.data.totalCost === '5.2', 'COGS snapshot 2 x 2.60 = 5.20', r.data.totalCost);
const sale2 = r.data.id;

console.log('Expenses & reports');
const today = new Date().toISOString().slice(0, 10);
r = await call('POST', '/expenses', A, { title: 'Electricity', category: 'ELECTRICITY', amount: 20, date: today });
ok(r.status === 201, 'expense recorded');
r = await call('GET', '/reports/summary?preset=today', A);
let c = r.data.current;
ok(c.revenue === 84 && c.cogs === 44.2 && c.grossProfit === 39.8 && c.expenses === 20 && c.netProfit === 19.8,
  'report: revenue 84, COGS 44.20, gross 39.80, expenses 20, net 19.80', c);
ok(c.transactions === 2 && c.itemsSold === 17, 'report: 2 transactions, 17 items', c);
r = await call('GET', '/reports/me?preset=today', S);
ok(r.data.current.revenue === 75 && r.data.current.cogs === undefined, 'salesperson own report: 75, no cost data', r.data.current);

console.log('Refund (reversal, not deletion)');
r = await call('POST', `/sales/${sale2}/refund`, S, { reason: 'customer changed mind' });
ok(r.status === 403, 'salesperson cannot refund');
r = await call('POST', `/sales/${sale2}/refund`, A, { reason: 'customer changed mind' });
ok(r.status === 200 && r.data.status === 'REFUNDED', 'admin refund');
r = await call('POST', `/sales/${sale2}/refund`, A, { reason: 'customer changed mind' });
ok(r.status === 409, 'double refund blocked');
r = await call('GET', `/products/${P}`, A);
ok(r.data.quantity === 35, 'refund returns 2 units: 33 + 2 = 35', r.data.quantity);
r = await call('GET', '/reports/summary?preset=today', A);
c = r.data.current;
ok(c.revenue === 75 && c.cogs === 39 && c.netProfit === 16 && c.refunds.count === 1, 'report excludes refunded sale', c);
r = await call('GET', `/sales/${sale2}`, A);
ok(r.status === 200, 'refunded sale record is preserved');

console.log('Inventory tracking & adjustments');
r = await call('GET', '/inventory/summary?search=Coffee', A);
const row = r.data.data[0];
ok(row.initialStock === 20 && row.stockReceived === 30 && row.quantitySold === 17 && row.returned === 2 && row.remaining === 35,
  'tracking: initial 20, received 30, sold 17, returned 2, remaining 35', row);
r = await call('POST', '/inventory/adjustments', A, { productId: P, mode: 'CHANGE', quantity: -40, reason: 'test negative' });
ok(r.status === 400, 'adjustment that would go negative rejected');
r = await call('POST', '/inventory/adjustments', A, { productId: P, mode: 'CHANGE', quantity: -5, reason: 'broken cups' });
ok(r.status === 201 && r.data.product.quantity === 30, 'adjustment -5 => 30');
r = await call('POST', '/inventory/adjustments', A, { productId: P, mode: 'CHANGE', quantity: -1, reason: '' });
ok(r.status === 400, 'adjustment without reason rejected');
r = await call('POST', '/inventory/adjustments', S, { productId: P, mode: 'CHANGE', quantity: 5, reason: 'sneaky change' });
ok(r.status === 403, 'salesperson cannot adjust stock');
r = await call('GET', `/inventory/movements?productId=${P}`, A);
ok(r.data.meta.total === 6, 'ledger has 6 movements (initial, stock-in, 2 sales, reversal, adjustment)', r.data.meta.total);

console.log('Concurrency: 5 simultaneous sales of 10 units with 30 in stock');
const results = await Promise.all(
  Array.from({ length: 5 }, () =>
    call('POST', '/sales', S, { clientRequestId: uuid(), items: [{ productId: P, quantity: 10 }], paymentMethod: 'CASH' }),
  ),
);
const okCount = results.filter((x) => x.status === 201).length;
ok(okCount === 3, `exactly 3 succeed (got ${okCount})`, results.map((x) => x.status));
r = await call('GET', `/products/${P}`, A);
ok(r.data.quantity === 0, 'stock ends at exactly 0, never negative', r.data.quantity);
r = await call('GET', '/notifications', A);
ok(r.data.data.some((n) => n.type === 'OUT_OF_STOCK'), 'out-of-stock notification created');

console.log('Low-stock alert (min level 5: 8 -> 4)');
r = await call('POST', '/products', A, { name: 'Tea Cups', categoryId: cups.id, purchasePrice: 1, sellingPrice: 2, initialQuantity: 8, minStockLevel: 5 });
await call('POST', '/sales', A, { clientRequestId: uuid(), items: [{ productId: r.data.id, quantity: 4 }], paymentMethod: 'CASH' });
r = await call('GET', '/notifications?type=LOW_STOCK', A);
ok(r.data.data.some((n) => n.message.includes('Tea Cups')), 'low-stock notification created');

console.log('Dashboards');
r = await call('GET', '/dashboard/admin', A);
ok(r.status === 200 && r.data.cards.outOfStockCount === 1 && r.data.cards.lowStockCount === 1 && r.data.charts.daily.length === 14, 'admin dashboard', r.data.cards);
r = await call('GET', '/dashboard/admin', S);
ok(r.status === 403, 'salesperson blocked from admin dashboard');
r = await call('GET', '/dashboard/me', S);
ok(r.status === 200 && r.data.cards.salesToday === 4, 'salesperson dashboard: 4 own sales today', r.data.cards);
r = await call('GET', '/sales', S);
ok(r.data.data.every((s) => s.salesperson.id === spId), 'salesperson only lists own sales');

console.log('Deactivation');
await call('PATCH', `/users/${spId}/status`, A, { isActive: false });
r = await call('GET', '/dashboard/me', S);
ok(r.status === 401, 'deactivated user session revoked immediately');
r = await call('GET', '/audit-logs', A);
ok(r.data.meta.total > 5, `audit log recorded ${r.data.meta.total} entries`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
