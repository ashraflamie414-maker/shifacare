# Shifacare

Online pharmacy: customers browse medicines, upload prescriptions, order and track deliveries. Pharmacists review prescriptions, staff manage stock and orders, admins manage accounts and see the sales dashboard and the audit log.

Full-stack capstone project: React 19 frontend, Node.js + Express REST API (`/api/v1`), MongoDB Atlas, deployed on Vercel.

## Live links (fill in after deploying)

| What | URL |
|---|---|
| Live site (HTTPS) | `https://YOUR-APP.vercel.app` |
| API base | `https://YOUR-APP.vercel.app/api/v1` |
| Health check | `https://YOUR-APP.vercel.app/api/health` |
| API docs (Swagger) | `https://YOUR-APP.vercel.app/api/v1/docs` |
| Git repository | `https://github.com/YOUR-USER/shifacare` (instructor added as collaborator) |

## Test accounts (created by `npm run seed`)

| Role | Email | Password | What it can do |
|---|---|---|---|
| admin | `admin@curacare.test` | `Admin@12345` | accounts and roles, dashboard with sales, orders, products, reports, audit log. No prescription review |
| admin (override on) | `override.admin@curacare.test` | `Override@12345` | the same, plus the optional `prescriptions:override` permission (reason required every time, audited) |
| pharmacist | `pharmacist@curacare.test` | `Pharma@12345` | prescription review only |
| staff | `staff@curacare.test` | `Staff@12345` | products, stock and order processing. No prescriptions, no accounts |
| customer | `user@curacare.test` | `User@12345` | shop, cart, orders, own prescriptions |

### Roles and permissions

The four roles are `customer`, `staff`, `pharmacist`, `admin`, with the same names in the database, API, frontend, tests and docs.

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

Check it yourself against a running server: `npm run matrix` logs in as each role, calls every endpoint group and prints the request, the status and PASS or FAIL.

Payment is a test sandbox: card `4242 4242 4242 4242`, any future expiry, any CVV succeeds. `4000 0000 0000 0002` is declined. No real money moves.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React 19 SPA] -->|HTTPS /api/v1<br/>JWT + refresh cookie| V[Vercel<br/>static files + Express function]
  V -->|Mongoose| D[(MongoDB Atlas M0<br/>13 collections)]
  V -->|upload / signed read| C[Cloudinary<br/>prescription files]
  V -->|create payment / webhook| P[Paymob Accept<br/>or built-in sandbox]
  V -->|SMTP| M[Email]
  J[Vercel Cron daily<br/>node-cron when self-hosted] -->|GET /api/v1/jobs/daily| V
```

More detail, the ERD and the API contract are in [`docs/TECHNICAL_REPORT.md`](docs/TECHNICAL_REPORT.md).

## Run it on your computer

```bash
npm install
cp .env.example .env          # then fill JWT_ACCESS_SECRET and MONGODB_URI
npm run dev:db                # optional: local MongoDB on port 27018 (leave it running)
npm run migrate               # collections, validators, indexes
npm run seed                  # demo data (does not touch the audit log)
npm run build                 # builds the React app into frontend/dist
npm start                     # http://localhost:5000 (site + API)
```

Tests: `npm run test:coverage` for numbers, `npm test` (155 backend tests, needs internet once to fetch a MongoDB binary, or set `TEST_MONGO_URI`), `npm run test:frontend` (13 frontend unit tests) and `cd frontend && npx playwright test` (26 browser tests, after `npm run build`).

Step by step deployment for Windows: [`docs/DEPLOYMENT_RUNBOOK.md`](docs/DEPLOYMENT_RUNBOOK.md).

## Features

- Catalogue with server-side pagination and multi-criteria filters (search, audience, health need, budget, availability, category, sort).
- Cart with live price and stock, checkout with address, cash on delivery or card, idempotent order creation (no double orders), stale-total detection, stock reserved atomically.
- Prescription upload (JPG, PNG, PDF, 4 MB, file signature checked), pharmacist approve or reject with reason, one prescription for one order.
- Order tracking with status history, cancel, in-app notifications and emails.
- Work area per role: staff (orders, products and stock, operational numbers), pharmacist (prescription review), admin (dashboard with charts computed by MongoDB, users and roles, audit log).
- Account menu in the header: the signed-in name (beside the icon on wide screens, inside the menu on a phone), the email, the role, a Profile page and only the links that role is allowed, and a separate Log out item that is the only way the session ends. Signed out, the header shows Log in instead. Works with the keyboard (Enter, arrow keys, Escape) and on a 375 px screen.
- Audit log: who did what, when, to which record, why, and the result. Covers role changes, account create, disable and enable, prescription decisions and override use, admin interventions, product changes and order status changes. Append only.
- Three advanced features: **Cloudinary uploads**, **background jobs** (email queue, daily sales report), **payment gateway integration** (Paymob Accept, sandbox fallback).

## Security

bcrypt (cost 12), JWT access token (15 min) + rotating refresh token in an HTTP-only, Secure, SameSite cookie with reuse detection, four separate roles with a permission matrix enforced in middleware on every route (401 and 403), an optional admin override permission that is off by default and audited, account lockout after 5 wrong passwords, helmet, strict CORS with credentials, rate limits, zod validation on every input (unknown fields rejected), NoSQL operator stripping, HTML stripping on all text, MongoDB schema validators, no secrets in the repository (`.env` is ignored, `.env.example` lists every setting).

## Project layout

```
api/index.js        Vercel serverless entry (wraps the Express app)
backend/src         Express app: routes, models, services, middleware, OpenAPI document
backend/scripts     migrate, seed, local database, browser proof script
frontend/           React 19 app (esbuild)
tests/              Jest + Supertest API tests
docs/               technical report, runbook, screenshots, test output
.github/workflows   CI
```
