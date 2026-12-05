# Shifacare: Technical Report

Full-Stack Web Programming Capstone. Online pharmacy with prescriptions, orders, staff tools and a sales dashboard.

## 1. Summary

| Item | Choice |
|---|---|
| Frontend | React 19, client-side router with route guards, esbuild |
| Backend | Node.js 20+, Express 4, REST under `/api/v1`, OpenAPI at `/api/v1/docs` |
| Database | MongoDB Atlas (free M0), Mongoose, 13 collections, JSON-schema validators, indexes, migrations, seed |
| Auth | bcrypt, JWT access token (15 min), rotating refresh token in an HTTP-only cookie, 4 roles |
| Advanced features | Cloudinary file upload, background jobs (email queue, daily report), payment gateway (Paymob / sandbox) |
| Hosting | Vercel (static site + serverless API), same origin, auto-deploy from GitHub |
| Tests | 155 backend API tests (Jest + Supertest), 13 frontend unit tests, 26 browser tests (Playwright), a 198-check live permission matrix |

## 2. Architecture

```mermaid
flowchart TB
  subgraph Client
    SPA[React SPA<br/>pages, components, AuthContext, ShopContext]
  end
  subgraph Vercel
    ST[Static files frontend/dist]
    FN[api/index.js<br/>Express app]
    CR[Vercel Cron daily]
  end
  subgraph Express
    MW[helmet, CORS, rate limit, JSON limit,<br/>sanitize, auth, validate]
    RT[routes: auth, products, cart, addresses,<br/>orders, prescriptions, notifications,<br/>staff, admin, system]
    SV[services: orders, payments, storage,<br/>tokens, jobs, notify]
    EH[central error handler]
  end
  DB[(MongoDB Atlas)]
  CL[Cloudinary]
  PM[Paymob Accept]
  SM[SMTP]
  SPA -->|/api/v1 + Bearer token| FN
  SPA --> ST
  FN --> MW --> RT --> SV --> DB
  RT --> EH
  SV --> CL
  SV --> PM
  SV --> SM
  PM -->|signed webhook| FN
  CR -->|GET /jobs/daily| FN
```

**Layers.** Routes validate input (zod) and call services. Services hold business rules (stock reservation, payment, status flow). Models hold schemas and indexes. One error handler turns every error into `{ "error": "..." }` with the right status code.

**Same-origin hosting.** The React build and the API are one Vercel project. The browser calls `/api/v1/...` on its own domain, so the refresh cookie is first-party and no CORS is needed. CORS is still configured strictly for other origins.

**Statelessness.** Access tokens are JWTs. The only server-side session state is the hashed refresh-token table in MongoDB, so every Vercel function instance behaves the same.

### Key flows

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as MongoDB
  B->>A: POST /auth/login
  A->>D: find user, bcrypt compare, store hash of refresh token
  A-->>B: access token (body) + refresh cookie (HttpOnly)
  B->>A: GET /orders (Bearer, expired)
  A-->>B: 401
  B->>A: POST /auth/refresh (cookie)
  A->>D: mark old token used, store new one (same family)
  A-->>B: new access token + new cookie
  Note over A,D: an old token used again = theft: whole family revoked
```

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as MongoDB
  participant G as Payment gateway
  B->>A: POST /orders (Idempotency-Key, expectedTotal)
  A->>D: same key before? return that order
  A->>D: load cart, check stock, total, address, prescription
  A->>D: reserve stock per line (update only if stock >= qty)
  A->>D: create order, claim prescription
  A->>G: charge (card only)
  A->>D: save payment result, empty cart, notification, email job
  A-->>B: 201 { order }
```

## 3. Database design (ERD)

```mermaid
erDiagram
  USER ||--o{ ADDRESS : has
  USER ||--o| CART : owns
  USER ||--o{ ORDER : places
  USER ||--o{ PRESCRIPTION : uploads
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ REFRESH_TOKEN : holds
  USER ||--o{ PRESCRIPTION : reviews
  CATEGORY ||--o{ PRODUCT : groups
  CART }o--o{ PRODUCT : "contains (items)"
  ORDER }o--o{ PRODUCT : "lines (items snapshot)"
  ORDER }o--|| ADDRESS : "ships to (snapshot)"
  ORDER |o--o| PRESCRIPTION : "uses at most one"
  ORDER ||--o{ NOTIFICATION : about
  REPORT }o--|| ORDER : "aggregates"
  EMAIL_JOB }o--|| USER : "addressed to"
  USER ||--o{ AUDIT_LOG : "acts in"
  USER {
    ObjectId _id
    string name
    string email UK
    string passwordHash
    enum role "customer|staff|pharmacist|admin"
    bool isActive
    string_array permissions "optional extras, e.g. prescriptions:override"
    int failedLogins
    date lockUntil
  }
  PRODUCT {
    ObjectId _id
    int seq UK "public numeric id"
    string name
    number price
    int stockQuantity
    bool requiresPrescription
    string[] needs
    string[] audiences
    bool isActive
    ObjectId categoryId FK
  }
  ORDER {
    ObjectId _id
    string orderNumber UK
    ObjectId userId FK
    item[] items "product, name, unitPrice, quantity"
    number totalAmount
    enum status "confirmed|processing|shipped|delivered|cancelled"
    payment payment "method, status, gateway, reference"
    string idempotencyKey "unique per user"
    ObjectId prescriptionId FK
  }
  PRESCRIPTION {
    ObjectId _id
    ObjectId userId FK
    enum status "pending|approved|rejected"
    object storage "cloudinary or database"
    ObjectId reviewedBy FK
    ObjectId usedByOrder FK
  }
  REFRESH_TOKEN {
    string tokenHash UK
    string family
    date expiresAt "TTL index"
    date revokedAt
  }
```

Other collections: `addresses`, `categories`, `carts`, `notifications`, `reports` (daily sales), `emailjobs` (queue), `counters` (numeric product ids), `migrations` (applied steps).

**Relationships.** One-to-many: user to addresses, orders, prescriptions, notifications, tokens; category to products. One-to-one: user to cart. Many-to-many: cart and order to product (through `items`), product to health needs and audiences.

**Integrity.** MongoDB has no foreign keys, so integrity is enforced three ways: (1) JSON-schema validators created by migration `001` reject malformed documents, (2) unique indexes (email, order number, product id, token hash, user + idempotency key), (3) services check every reference before use (address belongs to user, prescription belongs to user and is approved and unused). Orders keep a snapshot of name, price and address, so history stays correct when products change.

**Indexes** (migration `002`, created from the schemas): `users.email` unique, `products {isActive, price}`, `products.needs`, `products.audiences`, `products.name`, `products.stockQuantity`, `products.seq` unique, `orders {userId, createdAt}`, `orders {status, createdAt}`, `orders.payment.status`, `orders {userId, idempotencyKey}` unique partial, `prescriptions {status, createdAt}`, `notifications {userId, isRead, createdAt}`, `refreshtokens.expiresAt` TTL.

**Migrations and seed.** `npm run migrate` applies recorded steps (validators, indexes, counter). `npm run seed` loads 24 products in 8 categories, 11 users (4 roles), 45 orders over 30 days, prescriptions in every state, notifications.

## 4. API contract

Base `/api/v1`. All errors are `{ "error": "message" }` (validation errors add `details`). Full machine-readable contract: `/api/v1/openapi.json`, UI at `/api/v1/docs`.

Status codes used: 200, 201, 400 validation, 401 not logged in or bad token, 403 role not allowed, 404 not found, 409 conflict (stale total, stock, status step, reused prescription), 413 too large, 429 too many requests or locked account, 503 database down.

Paged answers are `{ items, total, page, pages }`.

| Method and path | Who | Purpose |
|---|---|---|
| GET `/api/health` | public | health check with database state |
| POST `/auth/register` | public | create a customer |
| POST `/auth/login` | public | access token + refresh cookie |
| POST `/auth/refresh` | cookie | rotate refresh token, new access token |
| POST `/auth/logout` | cookie | revoke token family |
| GET `/auth/me` | any user | current user |
| GET `/products` | public | paged list. Filters: `search audience need availability minPrice maxPrice category sort ids page limit` |
| GET `/products/:id` | public | one product |
| GET `/products/categories` | public | category names |
| POST `/products` | staff, admin | create (audited) |
| PUT `/products/:id` | staff, admin | partial update, restore (audited) |
| PATCH `/products/:id/stock` | staff, admin | set stock (audited) |
| DELETE `/products/:id` | staff, admin | hide (soft delete, audited) |
| GET, DELETE `/cart` | customer | view, empty |
| POST `/cart/items` | customer | add `{ productId, quantity }` |
| PUT, DELETE `/cart/items/:productId` | customer | set quantity, remove |
| GET, POST `/addresses`; PUT, DELETE `/addresses/:id` | customer | address book |
| POST `/orders` | customer | place order (`Idempotency-Key` header, `expectedTotal`) |
| GET `/orders` | customer | my orders, paged. Filters: `status from to` |
| GET `/orders/:id` | owner, staff, admin | one order (staff do not see customer emails) |
| POST `/orders/:id/pay` | owner (customer) | pay or retry, or switch to cash |
| POST `/orders/:id/cancel` | owner (customer) | cancel a confirmed order, stock returns (audited) |
| POST `/prescriptions` | customer | upload (multipart `file`) |
| GET `/prescriptions/mine` | customer | my prescriptions |
| GET `/prescriptions/pending`, `/prescriptions/reviewed` | pharmacist, admin override | review queue, review history (customer name only) |
| GET `/prescriptions/:id/context` | pharmacist, admin override | customer name and the Rx items of the linked order or cart |
| PATCH `/prescriptions/:id/approve`, `/reject` | pharmacist, admin override | review (reject needs `reason`). Audited |
| POST `/prescriptions/:id/correct` | pharmacist, admin override | documented correction before the prescription is used. Audited |
| GET `/prescriptions/:id/file` | owner, pharmacist, admin override | download. Staff and plain admins get 403. Reviewer access is audited |
| GET `/notifications` | any logged-in user | list + `unreadCount` |
| POST `/notifications/read-all`; PATCH `/notifications/:id/read` | any logged-in user | mark read |
| GET `/staff/orders` | staff, admin | paged. Filters: `status paymentStatus paymentMethod search from to minTotal maxTotal` |
| PATCH `/staff/orders/:id/status` | staff; admin with a `reason` | next step only. Audited (admin use is an intervention) |
| GET `/staff/products` | staff, admin | paged, includes hidden. Same filters as products plus `active` |
| GET `/staff/stats` | staff (operational), admin (full) | admin: `{ orders, openOrders, sales, average, lowStock, byStatus, salesByDay, topProducts }`; staff: `{ orders, openOrders, lowStock, byStatus }`; `days` filter |
| GET, POST `/admin/users` | admin | list; create a staff or pharmacist account (audited) |
| PATCH `/admin/users/:id` | admin | change role, disable, enable (audited, not yourself, admin promotion needs a reason) |
| PUT `/admin/users/:id/permissions` | admin | switch `prescriptions:override` on or off for another admin, with a reason (audited, never self) |
| GET `/admin/audit` | admin | audit log, paged. Filters: `action actor entityType entityId result from to` |
| GET `/admin/reports`; POST `/admin/reports/generate` | admin | daily reports |
| GET `/admin/emails`; POST `/admin/jobs/email-queue` | admin | email queue |
| GET `/jobs/daily` | cron secret | daily job |
| POST `/payments/paymob/webhook` | Paymob (HMAC) | payment result |

**Roles and permissions.** Four separate roles: `customer`, `staff`, `pharmacist`, `admin`. Each role has its own permission list (`backend/src/middleware/permissions.js`) and nothing is inherited. Every route checks the permission on the server (`requirePermission`) and ownership of the record; the React app only hides what a role cannot do.

| Capability | customer | staff | pharmacist | admin | admin + override |
|---|:-:|:-:|:-:|:-:|:-:|
| Shop: cart, addresses, orders, upload and see own prescriptions, cancel own order | yes | no | no | no | no |
| See and change another customer's data | no | no | no | no | no |
| Add, edit, hide products, set stock (audited) | no | yes | no | yes | yes |
| See orders to process them (no customer email for staff) | no | yes | no | yes | yes |
| Move an order to the next allowed step (audited) | no | yes | no | yes, with a reason | yes, with a reason |
| Dashboard | no | operational numbers only | no | full, with sales | full, with sales |
| Review prescriptions: queue, open file, approve, reject with a reason, history, correction | no | no | yes | no | yes, with a reason each time |
| Create staff and pharmacist accounts, change roles, disable and enable | no | no | no | yes | yes |
| Switch the override permission on or off for another admin | no | no | no | yes | yes |
| Read the audit log | no | no | no | yes | yes |
| Reports, email queue, background jobs | no | no | no | yes | yes |

No token gives 401. A logged-in role without the permission gives 403. Nothing is inherited: a pharmacist has no staff powers, and an admin is not a reviewer. If a pharmacist ever needs staff powers, add those permissions to that role on purpose in `backend/src/middleware/permissions.js`.

**The override.** `prescriptions:override` is a separate permission stored on the admin account. It is off by default, it can be switched on only for an admin by another admin (or by the seed), never for yourself, and a role change removes it. Every use needs a reason (`overrideReason`, 5 or more characters) and is written to the audit log (`prescription.override.access`, then the decision itself). An admin without it gets 403, and that refusal is also logged (`prescription.override.denied`).

**Audit log.** Collection `auditlogs`: actor (id, email, role), action, entity type and id, reason, result (`success`, `denied`, `failed`), before and after, time, IP. It is append only: the model refuses updates and deletes and there is no route that changes it. Actions recorded: `user.create.staff`, `user.create.pharmacist`, `user.role.change`, `user.disable`, `user.enable`, `permission.grant`, `permission.revoke`, `prescription.approve`, `prescription.reject`, `prescription.correction`, `prescription.file.view`, `prescription.override.access`, `prescription.override.denied`, `order.status.change`, `order.status.intervention`, `order.cancel`, `product.create`, `product.update`, `product.stock`, `product.hide`, `product.restore`.

**Data minimum.** Staff see customer name, phone and address of an order but not the email. The pharmacist sees the customer name and the prescription items only. Staff get operational dashboard numbers without sales. Prescription files are never public: the API streams them to the owner, a pharmacist, or an admin using the override with a reason.

## 5. Security (OWASP Top 10)

| Risk | Measure |
|---|---|
| A01 Broken access control | `requirePermission(...)` from one permission matrix on every staff, pharmacist and admin route, no inheritance between roles; ownership checks on orders, addresses, notifications, prescription files; tests for 401 and 403 on each route group |
| A02 Cryptographic failures | bcrypt cost 12; refresh tokens stored only as SHA-256 hashes; cookies HttpOnly, Secure (production), SameSite; HTTPS and HSTS on Vercel; card numbers never stored |
| A03 Injection | zod schemas reject unknown fields and wrong types; keys starting with `$` or containing `.` stripped; search text escaped before use in a regex; no string-built queries |
| A04 Insecure design | idempotent checkout, atomic stock reservation, stale-total check, one prescription per order, status flow table |
| A05 Misconfiguration | helmet, no `x-powered-by`, strict CSP on API, strict CORS with credentials, `.env` ignored, `.env.example` lists every setting |
| A06 Vulnerable components | small dependency set, `package-lock.json` committed, `npm ci` in CI |
| A07 Authentication failures | lockout after 5 wrong passwords (15 min), same error for unknown email and wrong password, constant-time style dummy hash, rate limit on login and register, refresh rotation with reuse detection |
| A08 Integrity failures | Paymob webhook verified with HMAC-SHA512 and timing-safe compare; uploads checked by file signature, not file name |
| A09 Logging | errors logged server-side with route; clients get a generic 500 message |
| A10 SSRF | the server only fetches fixed Cloudinary and Paymob URLs |
| XSS | all text input is stripped of HTML on the way in; React escapes output; CSP forbids inline scripts on the site |

## 6. Advanced features

1. **Cloud file uploads (Cloudinary).** Prescriptions go to Cloudinary as `authenticated` assets (URL alone does not open them). The API reads them with a signed URL and streams them only to the owner or a reviewer. Without keys the bytes are stored in MongoDB so the app still works.
2. **Background jobs.** An `emailjobs` queue (order confirmed, status changes, prescription decisions) is processed by a worker with 3 retries. A daily job builds a sales report (orders, sales, cancellations, low stock) into `reports` and emails the admins. Self-hosted: `node-cron`. Vercel: a daily Vercel Cron calls `/api/v1/jobs/daily` with `CRON_SECRET`. Admins can also trigger both from the API.
3. **Payment gateway integration.** An adapter chooses Paymob Accept (auth token, order, payment key, hosted iframe, HMAC-signed webhook) when `PAYMOB_*` is set, otherwise a built-in sandbox gateway (Luhn check, expiry check, test cards for decline and insufficient funds). With Paymob the customer pays on Paymob's page, so card data never reaches this server.

## 7. Testing

| Suite | Count | Covers |
|---|---|---|
| Backend API (Jest + Supertest, real MongoDB) | 155 | register, login, lockout, injection, refresh rotation and theft, logout, pagination, filters, product CRUD, cart, checkout, idempotency, oversell race, stale total, card success and decline, prescription upload and review, one-use prescription, order cancel, a permission matrix test for 5 account types against 34 endpoints with 401 and 403 cases, the override (refused by default, audited when used), account creation, role changes, audit log immutability, stats, status flow, jobs, cron secret, gateway rules, webhook signature, CORS, headers, OpenAPI |
| Frontend unit (node:test) | 13 | validation, paging, routing helpers, stats, the account links each role is allowed |
| Frontend browser (Playwright) | 26 | guards, login, filters in URL, dashboard drill-down, keyboard skip link, checkout key, layout at 375, 768, 1024, 1280, 1440 px, account menu per role with its exact items, the icon never logs out, keyboard path (Enter, arrows, Escape), signed-out header, profile page |
| Live HTTP matrix | 1 script | `npm run matrix` logs in as each role against a running server and prints every request and status (output in `docs/permission-matrix-output.txt`) |
| Live proof | 1 script | the real React app against the real API and database, 34 screenshots in `docs/screenshots`, zero console errors |

Full output: `docs/test-output.txt`. Plan, requirement map, coverage, defects and open questions: `docs/TEST_REPORT.md`.

## 8. CI/CD

`.github/workflows/ci.yml` runs on every push and pull request: backend tests on Node 20 and 22 with a MongoDB service, frontend unit tests, build and browser tests. Vercel is connected to the repository and deploys every push to `main` (previews for pull requests).

## 9. Rubric traceability

| Rubric line | Where it is met |
|---|---|
| 1. System design and documentation | this report: ERD (13 collections), API contract, architecture; README with URLs, diagram, credentials; OpenAPI |
| 2. Frontend | React components, protected routes, loading and error states, charts on the dashboard, server pagination, live form validation, 375/768/1440 px checked, keyboard skip link, console clean in the live proof |
| 3. Backend and database depth | versioned REST, central errors, zod validation, aggregation queries for stats, multi-filter pagination, indexes, seed and migrations |
| 4. Advanced features | Cloudinary, background jobs, payment gateway (section 6) |
| 5. Security and RBAC | section 5, 4 roles, backend middleware, rate limit, sanitization, no secrets in Git |
| 6. Deployment and DevOps | Vercel + Atlas over HTTPS, `/api/health`, CI, auto-deploy on push |
| 7. Testing, Git, defense | 155 backend + 12 + 17 frontend tests, 94% statement coverage of `backend/src` (see `docs/TEST_REPORT.md`); use feature branches and pull requests for Git history |

## 10. Known limits (stated honestly)

- Real-time notifications use polling every 30 s. Vercel functions cannot hold WebSockets. The frontend supports a WebSocket URL if the API is later hosted on a long-running server.
- Rate limiting is counted per serverless instance on Vercel, so it is a soft limit there. Login lockout is stored in the database and is exact.
- The Cloudinary and Paymob live integrations need the owner's own free accounts and keys. They were written to the vendors' documented APIs and the signature code is unit-tested, but live calls could not be run during development. The fallbacks are tested.
- Vercel Hobby cron runs once a day, so the email queue is also flushed after the daily job and by admin action. With SMTP unset, emails are recorded as `logged`, not delivered.
- Git history, branches and pull requests must come from the team's own commits. This package ships one clean tree.
