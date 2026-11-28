# Household Equipment Shop Management System

A full-stack web application for running a household equipment and kitchen appliance shop. It covers products, inventory, point of sale, receipts, expenses, financial reports, salespeople and audit logs. One web app replaces the paper stock books and sales records.

| Layer    | Technology |
|----------|------------|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, shadcn-style components (Radix UI), React Router, TanStack Query, React Hook Form + Zod, Recharts, jsPDF |
| Backend  | Node.js, Express 5, TypeScript, REST, JWT auth, role-based access control, Zod validation, Pino logging |
| Database | PostgreSQL on Supabase, Prisma ORM (migrations + seed) |

---

## Features

**Admin (shop owner)**
- Dashboard with 10 summary cards and 6 charts that refresh automatically: daily revenue, weekly comparison, monthly trend, best sellers, salesperson performance, inventory by category.
- Products: create, edit, archive and restore, image upload, auto-generated or manual SKU, cost and selling price, minimum stock alert.
- Categories and suppliers.
- **Stock In**: received quantity is added to existing stock (20 + 30 = 50). Every entry is kept and never overwritten. Unit cost is updated as a weighted average.
- **Inventory**: per-product opening stock, received, sold, returned, adjusted and remaining quantities. Includes the full movement ledger, valuation at cost and at retail, low and out-of-stock filters, and CSV export.
- **Stock adjustments** with a mandatory reason. Large adjustments raise an alert.
- POS, all transactions, refunds. A refund reverses the stock movements; sales are never deleted.
- Expenses: rent, electricity, transport, salaries, maintenance and other.
- **Reports** for today, yesterday, this/last week, this/last month or a custom range. They show revenue, COGS, gross profit, expenses, net profit, comparison with the previous period, a 12-month trend, top products, salesperson performance and payment methods. Export to PDF or CSV.
- Salespeople: create, edit, activate or deactivate, reset passwords, discount permissions (on/off plus a maximum %), and per-person performance.
- Notifications (low stock, out of stock, sales, stock in, unusual adjustments, refunds), audit log and business settings.

**Salesperson**
- Personal dashboard, POS, product browsing with stock levels (no cost prices), their own sales history, personal daily and monthly reports, and receipt print or PDF.
- The POS works with a USB barcode scanner: scanning a product's SKU (or typing it and pressing Enter) adds it to the cart. On phones and tablets a sticky bar keeps the total and **Checkout** in reach.

**Interface**
- "Buna" colour palette inspired by the coffee ceremony: espresso sidebar, roasted-coffee buttons, jebena-clay highlights and cream surfaces. Chart colours (clay, teal, violet) are validated for colour-blind separation and contrast in both themes. All colours are CSS variables in `client/src/index.css`.
- Light and dark theme (follows the operating system until you pick one with the moon / sun button).
- Responsive from phone to wide desktop; receipts print on 80 mm paper from any screen.
- Can only apply discounts if the admin allows it, and only up to their limit.
- Cannot manage products, stock, users, settings or business-wide finances. **This is enforced by the API**, not only hidden in the UI.

### Business rules implemented

| Rule | How |
|------|-----|
| Stock never negative | Conditional `UPDATE … WHERE quantity >= n` inside the transaction, plus a database `CHECK (quantity >= 0)` constraint |
| Sale is atomic | Sale, items, payment, stock decrement and ledger rows are written in one Prisma interactive transaction |
| No duplicate sales | The POS sends an idempotency key (`clientRequestId`, unique in the DB). Retries and double clicks return the original sale |
| Historical accuracy | Each sale item stores the product name, SKU, unit price and **unit cost at the time of sale** |
| Refunds | Status becomes `REFUNDED` and `SALE_REVERSAL` movements return the stock. The original record stays |
| Money | All monetary columns are `NUMERIC` (Prisma `Decimal`). No floats are used in storage or server-side arithmetic |
| Revenue | `Σ totalAmount` of completed sales. Stock purchases are never counted as revenue |
| COGS | `Σ (quantity × unit cost at time of sale)` |
| Gross profit | Revenue − COGS |
| Net profit | Gross profit − expenses |
| Timezones | Stored in UTC. Reporting periods are calculated in the business timezone set in Settings |

---

## Project structure

```
shop_managment/
├── server/                 # Express + Prisma API
│   ├── prisma/
│   │   ├── schema.prisma   # database schema
│   │   ├── migrations/     # SQL migrations (incl. CHECK constraints)
│   │   └── seed.ts         # settings, default categories, initial admin
│   └── src/
│       ├── config/env.ts   # validated environment variables
│       ├── lib/            # prisma, errors, auth helpers, finance, inventory, time ranges, audit
│       ├── middleware/     # authenticate / authorize (RBAC)
│       ├── modules/        # route modules (auth, users, products, inventory, sales, reports…)
│       ├── app.ts
│       └── index.ts
├── client/                 # React SPA
│   └── src/
│       ├── components/     # layout, ui kit, charts, receipt
│       ├── lib/            # api client, auth context, hooks, formatting, export (PDF/CSV)
│       └── pages/          # one file per screen
├── scripts/dev.mjs         # `npm run dev`: starts API + web app together
├── docker-compose.yml      # optional local PostgreSQL for development
├── Dockerfile              # single-image production build (API + SPA)
└── docs/API.md             # endpoint reference
```

---

## Getting started (local development)

### Prerequisites
- Node.js 20+ (22 recommended)
- A Supabase project, or any PostgreSQL 14+ database (a local one works: see below)

### 1. Install dependencies
```bash
npm run install:all          # same as: cd server && npm install && cd ../client && npm install
```

### 2. Configure the API
```bash
cd server
cp .env.example .env
```
Edit `server/.env`:
- `DATABASE_URL`: the Supabase **transaction pooler** URL (port `6543`, with `?pgbouncer=true`).
- `DIRECT_URL`: the Supabase **session pooler** URL (port `5432`). Prisma uses it for migrations.
- `JWT_SECRET`: a long random string. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
- `ADMIN_EMAIL` / `ADMIN_PASSWORD`: the initial admin account used by the seed script.

> In Supabase go to **Project Settings → Database → Connection string** and replace `[YOUR-PASSWORD]` with your database password. If the password contains special characters such as `@`, `#` or `/`, URL-encode them.
> **Never commit `.env`.** It is in `.gitignore`.

> **Error `tenant/user postgres.<ref> not found`?** Supabase cannot find a project with that reference on that pooler host. Copy both connection strings again from the dashboard rather than editing them by hand (the pooler host can be `aws-0-…` or `aws-1-…` depending on the project), and check that the project is not paused or deleted.

**Using a local PostgreSQL instead of Supabase.** Any PostgreSQL 14+ works. Set `DATABASE_URL` and `DIRECT_URL` to the same plain connection string (no `pgbouncer` parameter). With Docker:
```bash
docker compose up -d db
# server/.env
DATABASE_URL="postgresql://shop:shop@localhost:5433/shop"
DIRECT_URL="postgresql://shop:shop@localhost:5433/shop"
```
With a PostgreSQL you installed yourself, create a database (e.g. `createdb shop`) and use `postgresql://postgres:<password>@localhost:5432/shop` for both.

### 3. Create the database schema and seed it
```bash
cd server
npm run db:migrate     # applies prisma/migrations to the database
npm run db:seed        # settings, default categories, initial admin
```

### 4. Run
```bash
npm run dev                       # from the project root: API + web app in one terminal
```
or in two terminals:
```bash
cd server && npm run dev          # API on http://localhost:4000
cd client && npm run dev          # web app on http://localhost:5173
```
Open http://localhost:5173 and log in with the admin credentials from `.env`.

### 5. Optional: demo data
To try the app with realistic data, run this **on an empty database** while the API is running:
```bash
npm run db:demo
```
It adds 19 household products (Permuze, Jebena, Rekbot, Yebuna Sini, Buna Mefcha, Sachii Stove, Mankiya and others) priced in ETB, deliveries, about 140 sales spread over the last 45 days, one refund, expenses and two salespeople (`sara@shop.local` and `daniel@shop.local`, password `Sales1234`). It also sets the currency to ETB and the timezone to Africa/Addis_Ababa. It refuses to run if any product already exists, so it can never mix demo data into a real shop.

### Initial admin setup (alternative)
If you leave `ADMIN_EMAIL` empty, the seed creates no user. The first person to open the app then gets a **first-time setup** screen to create the owner account and set the shop name, currency and timezone. That screen disappears once any user exists.

---

## Typical workflow
1. **Settings**: shop name, address, phone, currency, timezone and receipt message.
2. **Categories**: defaults are seeded; add or rename as needed.
3. **Products**: add each product with its cost, selling price, opening stock and minimum level.
4. **Stock In**: record every delivery. The quantity is added to the existing stock.
5. **Salespeople**: create accounts and choose whether each person may give discounts.
6. Salespeople use **POS** to sell. Stock decreases automatically, and the receipt can be printed or saved as PDF.
7. **Expenses**: record rent, salaries and other operating costs.
8. **Reports**: review daily, weekly and monthly profit, then export to PDF or CSV.

---

## Deployment

### Option A: single Docker image (API + web app)
```bash
docker build -t shop-manager .
docker run -p 4000:4000 --env-file server/.env -e SERVE_CLIENT=true -e NODE_ENV=production shop-manager
```
The container applies pending migrations on start (`prisma migrate deploy`) and then serves both `/api` and the React app on port 4000.

### Option B: separate hosting
- **API** on Render, Railway, Fly.io or a VPS:
  - build with `npm ci && npm run build`
  - start with `npm run db:migrate && npm start`
  - set every variable from `.env.example` and set `CORS_ORIGIN` to the frontend URL.
- **Frontend** on Vercel, Netlify or Cloudflare Pages:
  - build with `npm ci && npm run build`, output folder `dist`
  - set `VITE_API_URL=https://your-api.example.com`
  - add an SPA rewrite so every path serves `/index.html`.

### Production checklist
- [ ] Strong `JWT_SECRET` (48+ random bytes)
- [ ] `NODE_ENV=production`
- [ ] `CORS_ORIGIN` set to your real frontend domain
- [ ] Admin password changed after the first login
- [ ] HTTPS in front of the API (any managed host provides it)
- [ ] Supabase automatic backups enabled
- [ ] Persistent storage for `server/uploads` (product images), or use image URLs

---

## Security
- Passwords hashed with bcrypt (cost 12). JWTs expire (`JWT_EXPIRES_IN`, default 8h).
- On every request the server reloads the user, so deactivating an account or resetting a password logs out existing sessions immediately (token versioning).
- Every route checks the role on the server. Salespeople never receive cost or profit fields.
- All input is validated with Zod. Prisma parameterizes every query, and raw SQL uses tagged templates.
- Helmet security headers, CORS allow-list, and rate limiting (stricter on login and setup).
- Centralized error handler: no stack traces or SQL errors reach the client.
- Audit log of logins, price changes, stock entries, adjustments, refunds, expense edits and user management.

## Scripts

| Location | Command | Purpose |
|----------|---------|---------|
| root | `npm run install:all` | install server and client dependencies |
| root | `npm run dev` | API and web app together |
| root | `npm run build` / `npm run typecheck` | build / typecheck both |
| server | `npm run dev` | API with hot reload |
| server | `npm run build` / `npm start` | production build / run |
| server | `npm run db:migrate` | apply migrations (production-safe) |
| server | `npm run db:migrate:dev` | create a new migration after editing `schema.prisma` |
| server | `npm run db:seed` | seed settings, categories and admin |
| server | `npm run db:demo` | load demo products, sales and expenses (empty database only, API running) |
| server | `npm test` | unit tests |
| server | `npm run test:e2e -- <api-url>` | end-to-end workflow test (fresh test DB only; creates data) |
| client | `npm run dev` / `npm run build` | dev server / production bundle |

See [docs/API.md](docs/API.md) for the endpoint reference.
