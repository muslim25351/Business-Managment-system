# API reference

Base URL: `/api`. Send `Authorization: Bearer <token>` on every request except the `auth` login, setup and setup-status endpoints.
Errors use one shape: `{ "error": { "code": "VALIDATION_ERROR", "message": "…", "details": … } }`.
Lists are paginated with `?page=1&pageSize=20` and return `{ data: [...], meta: { page, pageSize, total, totalPages } }`.
Money values are returned as decimal strings (records) or numbers rounded to 2 dp (aggregates).

Role legend: **A** = admin only, **S** = any authenticated user (salesperson results are limited to their own data where noted).

## Auth
| Method | Path | Role | Notes |
|---|---|---|---|
| POST | /auth/login | public | `{ email, password }` → `{ token, user }` (rate limited) |
| GET | /auth/setup-status | public | `{ needsSetup }`: true only when no users exist |
| POST | /auth/setup | public | first-run admin creation, `{ name, email, password, shopName, currency, timezone }` |
| GET | /auth/me | S | current user + business settings |
| POST | /auth/logout | S | records an audit entry |
| POST | /auth/change-password | S | `{ currentPassword, newPassword }` → new token |

## Users (salespeople)
| Method | Path | Role |
|---|---|---|
| GET | /users?search=&role= | A |
| GET | /users/:id | A |
| POST | /users | A |
| PATCH | /users/:id | A |
| PATCH | /users/:id/status `{ isActive }` | A |
| POST | /users/:id/reset-password `{ password }` | A |

## Catalog
| Method | Path | Role | Notes |
|---|---|---|---|
| GET | /categories | S | |
| POST/PATCH/DELETE | /categories[/:id] | A | delete blocked while products exist |
| GET/POST/PATCH/DELETE | /suppliers[/:id] | A | delete blocked if deliveries exist |
| GET | /products?search=&categoryId=&status=&archived=&sort=&order= | S | `status`: IN_STOCK, LOW_STOCK, OUT_OF_STOCK, AVAILABLE. Cost fields are admin only |
| GET | /products/:id | S | |
| POST | /products | A | `initialQuantity` creates an `INITIAL` movement |
| PATCH | /products/:id | A | quantity is not editable here |
| DELETE | /products/:id | A | archives if the product has history, otherwise deletes |
| POST | /products/:id/restore | A | |
| POST | /uploads/image | A | multipart `image` (≤ 2 MB) → `{ url }` |

## Inventory (admin)
| Method | Path | Notes |
|---|---|---|
| POST | /inventory/stock-entries | `{ productId, quantity, unitCost, supplierName?, referenceNo?, notes?, receivedAt? }` |
| GET | /inventory/stock-entries?search=&from=&to= | includes `totals` |
| GET | /inventory/movements?productId=&type=&from=&to= | full ledger |
| POST | /inventory/adjustments | `{ productId, mode: CHANGE\|SET, quantity, reason }` |
| GET | /inventory/summary?search=&categoryId=&status= | initial / received / sold / returned / adjusted / remaining |
| GET | /inventory/valuation | value at cost and at retail, per category |

## Sales
| Method | Path | Role | Notes |
|---|---|---|---|
| POST | /sales | S | `{ clientRequestId (uuid), items:[{productId, quantity}], discount?:{type: PERCENT\|AMOUNT, value}, paymentMethod, paymentReference?, customerName? }`. Idempotent per `clientRequestId` |
| GET | /sales?search=&status=&paymentMethod=&salespersonId=&from=&to= | S | salespeople only see their own |
| GET | /sales/:id | S | salespeople only their own |
| POST | /sales/:id/refund `{ reason }` | A | reverses stock, keeps the record |

## Finance
| Method | Path | Role |
|---|---|---|
| GET/POST/PATCH/DELETE | /expenses[/:id] | A |
| GET | /reports/summary?preset=today\|yesterday\|this_week\|last_week\|this_month\|last_month\|custom&from=&to= | A |
| GET | /reports/monthly-trend?months=12 | A |
| GET | /reports/me?preset=… | S (own figures, no cost or profit) |
| GET | /dashboard/admin | A |
| GET | /dashboard/me | S |

## Other
| Method | Path | Role |
|---|---|---|
| GET | /notifications?unread=&type= | A |
| GET | /notifications/unread-count | A |
| PATCH | /notifications/:id/read | A |
| POST | /notifications/read-all | A |
| GET | /settings | S |
| PUT | /settings | A |
| GET | /audit-logs?entity=&userId= | A |
| GET | /health | public |
