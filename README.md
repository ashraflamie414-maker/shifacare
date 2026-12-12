# Shifacare

<p>
  <a href="https://github.com/ashraflamie414-maker/shifacare/actions/workflows/ci.yml"><img src="https://github.com/ashraflamie414-maker/shifacare/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" alt="Express 4" />
  <img src="https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white" alt="MongoDB Atlas" />
  <img src="https://img.shields.io/badge/Deployed-Vercel-000000?logo=vercel&logoColor=white" alt="Vercel" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" /></a>
</p>

**Production-oriented full-stack online pharmacy platform** engineered with **React 19**, **Node.js + Express (`/api/v1`)**, and **MongoDB Atlas**, deployed on **Vercel**.

Customers browse medicines, upload prescriptions, place orders, and track deliveries. Pharmacists review prescriptions, store staff manage inventory and order fulfillment, and administrators oversee accounts, sales analytics, and an append-only audit log.

[Live Demo](#live-demo) · [Screenshots](#screenshots) · [Architecture](#architecture) · [RBAC Matrix](#roles--permission-matrix) · [Security](#security-architecture) · [Testing & CI](#testing--ci) · [Running Locally](#running-locally) · [Team](#team)

## Live Demo

| Service | Endpoint |
|---|---|
| Web Application | https://shifacare-psi.vercel.app |
| REST API Base | https://shifacare-psi.vercel.app/api/v1 |
| Health Check | https://shifacare-psi.vercel.app/api/health |
| Interactive API Docs (Swagger UI) | https://shifacare-psi.vercel.app/api/v1/docs |

## Screenshots

| Storefront & Catalog | Pharmacist Prescription Review Queue |
|---|---|
| <img src="docs/screenshots/01-home.png" alt="Storefront Home" width="100%" /> | <img src="docs/screenshots/11-pharmacist-review-queue.png" alt="Pharmacist Review Queue" width="100%" /> |

| Admin Analytics Dashboard | Interactive OpenAPI / Swagger Docs |
|---|---|
| <img src="docs/screenshots/13-admin-dashboard-charts.png" alt="Admin Sales Dashboard" width="100%" /> | <img src="docs/screenshots/20-swagger-docs.png" alt="Swagger UI" width="100%" /> |

> A full 20-screenshot walkthrough covering desktop, mobile (`375px`), tablet (`768px`), and every role workflow is available in [`docs/screenshots/`](docs/screenshots/).

## Engineering Highlights

- **Concurrency-Safe Checkout:** Atomic line-by-line stock reservation (`$gte` guard + `$inc`) with compensating rollback on partial failure, stale-total detection, and `Idempotency-Key` deduplication to prevent double orders.
- **Strict Separation of Duties (RBAC):** Four non-inheritable roles (`customer`, `staff`, `pharmacist`, `admin`) enforced centrally in middleware (`backend/src/middleware/permissions.js`). Even admins cannot review prescriptions unless explicitly granted `prescriptions:override` by another admin, with a mandatory justification logged on every action.
- **Tamper-Evident Audit Trail:** Append-only audit log recording actor, action, target entity, justification, and outcome across account lifecycle events, role changes, prescription decisions, override access, product edits, and order transitions.
- **Prescription Integrity:** Magic-byte file signature validation (JPG, PNG, PDF up to 4 MB), Cloudinary signed storage with MongoDB fallback, and atomic single-use binding (`usedByOrder: null`) so one approved prescription can never be reused across multiple orders.
- **Payment Gateway Integration:** Paymob Accept integration with `AbortSignal.timeout` protection, `crypto.timingSafeEqual` HMAC-SHA512 webhook verification, and an automatic Luhn-validated sandbox fallback when gateway keys are not configured.
- **Automated Quality Gates:** 155 backend integration/security tests (**94.02% statements / 97.79% lines**), 13 frontend unit tests, 26 Playwright E2E browser tests, and a live permission matrix verifier (`npm run matrix`) running in GitHub Actions across Node 20 and 22.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React 19 SPA] -->|HTTPS /api/v1<br/>JWT + HttpOnly refresh cookie| V[Vercel<br/>Static SPA + Express Serverless]
  V -->|Mongoose 8| D[(MongoDB Atlas M0<br/>13 collections + JSON Schema)]
  V -->|Upload / Signed Read| C[Cloudinary<br/>Prescription Files]
  V -->|Payment Intent / HMAC Webhook| P[Paymob Accept<br/>or Built-in Sandbox]
  V -->|SMTP / Queue| M[Nodemailer]
  J[Vercel Cron Daily<br/>node-cron when self-hosted] -->|GET /api/v1/jobs/daily| V
```

### Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, custom client-side router with route guards, esbuild |
| Backend | Node.js `>= 20`, Express 4, Zod, Helmet, CORS, express-rate-limit, Multer, XSS sanitizer |
| Database | MongoDB Atlas (13 collections), Mongoose 8, JSON-schema validators, migrations & seed scripts |
| Integrations | Cloudinary (file storage), Paymob Accept (payments + HMAC webhooks), Nodemailer (SMTP), Vercel Cron / `node-cron` |
| Testing & CI | Jest, Supertest, mongodb-memory-server, Playwright, GitHub Actions (Node 20 & 22) |
| Deployment | Vercel (same-origin static build + `/api/index.js` serverless function) |

Detailed ERD, request lifecycles, and API contracts are documented in [`docs/TECHNICAL_REPORT.md`](docs/TECHNICAL_REPORT.md).

## Roles & Permission Matrix

Nothing is inherited between roles. Missing or invalid tokens return `401`; authenticated users lacking the required permission return `403`.

| Capability | `customer` | `staff` | `pharmacist` | `admin` | `admin` + override |
|---|:-:|:-:|:-:|:-:|:-:|
| Shop, cart, addresses, orders, own prescriptions, cancel own order | yes | no | no | no | no |
| Access another customer's data | no | no | no | no | no |
| Create, edit, hide products & update stock (audited) | no | yes | no | yes | yes |
| View orders for fulfillment (customer email hidden from staff) | no | yes | no | yes | yes |
| Advance order status to next valid step (audited) | no | yes | no | yes (reason) | yes (reason) |
| Dashboard | no | operational only | no | full + sales | full + sales |
| Review prescriptions (queue, file view, approve/reject, correction) | no | no | yes | no | yes (reason) |
| Create staff/pharmacist accounts, change roles, disable/enable | no | no | no | yes | yes |
| Toggle `prescriptions:override` for another admin | no | no | no | yes | yes |
| Read append-only audit log | no | no | no | yes | yes |
| Reports, email queue, background jobs | no | no | no | yes | yes |

Verify the full matrix live against any running instance:

```bash
npm run matrix
```

## Demo Accounts & Sandbox Cards

> **Public Sandbox Notice:** All accounts below are synthetic demo credentials for testing the live deployment. Payments run in sandbox mode (no real money moves). For real deployments, override default passwords via `SEED_*_PASSWORD` environment variables.

| Role | Email | Password | Scope |
|---|---|---|---|
| `admin` | `admin@curacare.test` | `Admin@12345` | Users, roles, sales dashboard, products, orders, reports, audit log |
| `admin` (override) | `override.admin@curacare.test` | `Override@12345` | Admin capabilities + audited `prescriptions:override` |
| `pharmacist` | `pharmacist@curacare.test` | `Pharma@12345` | Prescription review queue and decisions only |
| `staff` | `staff@curacare.test` | `Staff@12345` | Products, inventory, and order fulfillment |
| `customer` | `user@curacare.test` | `User@12345` | Storefront, cart, checkout, orders, own prescriptions |

**Sandbox Payment Cards:**
- **Approved:** `4242 4242 4242 4242` (any future expiry, any CVV)
- **Declined:** `4000 0000 0000 0002`

## Security Architecture

- **Authentication:** `bcrypt` (cost 12), short-lived JWT access tokens (15 min, explicit `HS256` verification), rotating refresh tokens stored in `HttpOnly`, `Secure`, `SameSite` cookies with token reuse detection, and account lockout after 5 consecutive failed logins.
- **Live Account Enforcement:** Every authenticated request verifies `user.isActive` against the database so disabled accounts are cut off immediately.
- **Input & Transport Hardening:** `helmet`, strict Content Security Policy headers (configured in both Express and `vercel.json`), strict CORS allowlist with credentials, strict `zod` schemas (unknown fields rejected), NoSQL operator stripping, HTML/XSS sanitization, MongoDB JSON-schema validators, and rate limiting on `/api`, `/auth/login`, and `/auth/register`.
- **Secrets Hygiene:** Zero secrets committed; `.env` is gitignored and all required/optional variables are documented in [`.env.example`](.env.example).
- **Scaling Note:** Default rate limiting uses an in-memory store suitable for single-instance/demo workloads; for high-traffic serverless deployments, swap in a shared store such as Redis (e.g., Upstash).

## Running Locally

**Prerequisites:** Node.js `>= 20` and npm.

```bash
git clone [https://github.com/ashraflamie414-maker/shifacare.git](https://github.com/ashraflamie414-maker/shifacare.git)
cd shifacare

npm install
cp .env.example .env          # fill JWT_ACCESS_SECRET and MONGODB_URI
npm run dev:db                # optional: local MongoDB on port 27018 (leave running)
npm run migrate               # create collections, validators, and indexes
npm run seed                  # seed catalog and demo accounts
npm run build                 # build React 19 SPA into frontend/dist
npm start                     # http://localhost:5000 (frontend + API)
```

For full production deployment steps (MongoDB Atlas + Vercel), see [`docs/DEPLOYMENT_RUNBOOK.md`](docs/DEPLOYMENT_RUNBOOK.md).

## Testing & CI

Every push and pull request to `main` runs the full backend and frontend suites in GitHub Actions (`.github/workflows/ci.yml`) on Node 20 and 22.

| Suite | Command | Scope & Results |
|---|---|---|
| Backend API & Security | `npm test` | 155 tests passing (auth, RBAC, orders, security, external services, unit) |
| Backend Coverage | `npm run test:coverage` | **94.02%** Statements · **82.37%** Branches · **91.30%** Functions · **97.79%** Lines |
| Frontend Unit Tests | `npm run test:frontend` | 13 pure-logic unit tests passing |
| Browser E2E (Playwright) | `cd frontend && npx playwright test` | 26 end-to-end browser tests passing (run after `npm run build`) |
| Live Permission Matrix | `npm run matrix` | Live role-by-role endpoint authorization audit |

Full test evidence is archived in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md) and [`docs/coverage-output.txt`](docs/coverage-output.txt).

## Project Structure

```text
api/index.js          Vercel serverless entry point wrapping the Express app
backend/src/          Express API (routes, models, services, middleware, OpenAPI spec)
backend/scripts/      DB migration, seed, local MongoDB runner, permission & UI proof scripts
frontend/             React 19 SPA (esbuild) + unit and Playwright E2E test suites
tests/                Jest + Supertest backend integration, security, and unit tests
docs/                 Technical report, deployment runbook, screenshots, test outputs
.github/workflows/    GitHub Actions CI pipeline
```

## Team

| Member | Role |
|---|---|
| [Ashraf Khalil Lamie](https://github.com/ashraflamie414-maker) | Team Lead |
| Jonier Ayman Gerges | Contributor |
| Nouran Hany | Contributor |
| Mayar Mohamed | Contributor |
| Renad Yasser | Contributor |
| Armya Abdelshahed | Contributor |
| Ahmed Ayman Ismail | Contributor |

## License

This project is licensed under the [MIT License](LICENSE).
