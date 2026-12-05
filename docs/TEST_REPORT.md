# Shifacare: Test Report

All numbers below come from real runs on 5 December 2026 (Node 22, MongoDB started by the test tooling, no external accounts). The last update adds the account menu; its runs are in the same tables. Raw output is in `docs/test-output.txt`, `docs/coverage-output.txt` and `docs/permission-matrix-output.txt`.

## 1. Review: what exists and what each part needs

| Part | Technology | Test tool already in the project | Needs |
|---|---|---|---|
| Backend API | Node 22, Express 4, Mongoose 8 | Jest 29 + Supertest | a MongoDB (throw-away, started by `mongodb-memory-server`, or `TEST_MONGO_URI`) |
| Database | MongoDB (Atlas in production) | same | validators and indexes come from the same migrations as production |
| Frontend | React 19, esbuild | `node --test` (unit), Playwright (browser) | a built `dist`, a static server, Chromium |
| Payment | Paymob adapter plus a built-in sandbox gateway | Jest, `fetch` replaced by a mock | nothing real |
| Files | Cloudinary adapter plus database fallback | Jest, `cloudinary` module mocked | nothing real |
| Email | nodemailer queue plus background job | Jest, `nodemailer` mocked | nothing real |

No framework or package was added. That round added only tests, one script and docs. The account-menu round that followed added two frontend files (`components/AccountMenu.jsx`, `pages/Profile.jsx`) and a `/profile` route, again with no new package.

**Documents used as the reference:** the capstone rubric PDF, the technical report (`docs/TECHNICAL_REPORT.md`), the user's role and permission specification (WhatsApp, 5 Dec) and this test brief. **The SRS file was not available to me**, so requirements from it are not mapped (see section 8).

## 2. Isolation

- The suite starts its own throw-away MongoDB for each run (or uses `TEST_MONGO_URI`). Each test file uses its own database called `shifacare_test_<name>`, seeded from a known state, and drops it at the end. Runs are repeatable.
- A guard in `tests/helpers.js` refuses any database whose name is not `shifacare_test_*`, and refuses `mongodb+srv` or `mongodb.net` hosts (unit test `test database isolation guard`). The suite cannot touch the development or production database, even if `MONGODB_URI` points to Atlas.
- All data is synthetic (`@curacare.test`, `@synthetic.test`). Passwords in tests are demo ones. No secret or key appears in a test file.
- Payment: sandbox gateway rules, plus a mocked Paymob over a mocked `fetch`. Storage: mocked `cloudinary`. Email: mocked `nodemailer`. A test checks that every gateway call goes to the mock host.

## 3. Requirement to test map

| Requirement (from the brief, spec and rubric) | Tests that prove it | Status |
|---|---|---|
| Customer: account, cart, addresses, orders, card test payment, prescription upload and status | `orders.test.js` (10), `auth.test.js` (9), `permissions.test.js` customer rules | covered |
| Customer sees only own orders, prescriptions, notifications | `security.test.js` ownership (6 tests): orders, addresses, checkout address, notifications, prescriptions | covered |
| Customer cannot see others, change products or stock, review, change role, reach admin | `security.test.js`, `permissions.test.js` matrix | covered |
| Staff: products and stock, orders, allowed transitions only | `staff.test.js`, `catalog.test.js`, `security.test.js` all 25 status pairs | covered |
| Staff cannot open or decide prescriptions, cannot manage accounts | `permissions.test.js` staff rules and matrix | covered |
| Pharmacist: queue, open file, approve, reject with reason, minimum data | `permissions.test.js` pharmacist rules (4) | covered |
| Pharmacist has no staff powers | matrix (every staff endpoint refused), `unit.test.js` (no shared permission) | covered |
| Admin: accounts, roles, reports, audit | `permissions.test.js` admin (5), `staff.test.js` | covered |
| Admin has no prescription access by default; override locked, never self-granted | `permissions.test.js` override (4), matrix | covered |
| Override needs a reason each time; user, prescription, decision, reason, time in the audit log | `permissions.test.js`, `permission-matrix.mjs` (live) | covered |
| 401 without token, 403 wrong role, on every API group | matrix test (34 endpoints x 5 account types), live matrix (198 checks) | covered |
| Expired, tampered, wrong-secret, `none`-algorithm tokens; role claim not trusted | `security.test.js` tokens (4) | covered |
| Failed logins and lockout | `auth.test.js`, `security.test.js` | covered |
| Invalid input, NoSQL injection (body, query string, ids) | `security.test.js` injection (7) | covered |
| XSS without damaging normal text | `security.test.js`, `unit.test.js` input cleaning (4) | covered, one defect found and fixed (D5) |
| Order and prescription transitions allowed and forbidden | `security.test.js`, `unit.test.js`, `permissions.test.js` | covered |
| Duplicate order on resend, concurrency, last unit | `orders.test.js`, `security.test.js` concurrency (3: five parallel submits with one key, one prescription used twice at once, last unit) | covered |
| Price and stock checks at order time | `orders.test.js`, `unit.test.js` delivery fee | covered |
| Payment: success, failure, timeout, invalid response | `external.test.js` (8) | covered, three defects found (D1, D2, D4) |
| Storage: success, failure, timeout | `external.test.js` (3) | covered, one defect found (D3) |
| Email: success, failure, retry, timeout | `external.test.js` (5) | covered |
| End-to-end through the UI | Playwright 26 (mocked API), and `npm run proof`: real browser, real API, real database, 34 screenshots | covered |
| Account button: shows the signed-in name, opens a menu instead of logging out, only that role's links, log out only from its own item, keyboard path, narrow screens, signed-out state | 9 Playwright tests, `npm run proof` screenshots for each role, keyboard and 375 px | covered |
| Real HTTP matrix against a running server | `npm run matrix`: 198 of 198 | covered |
| Performance | no number in the requirements | not tested on purpose (section 8) |

## 4. Tests added or changed, by type

| Type | File | Tests | New in this round |
|---|---|---|---|
| Unit | `tests/unit.test.js` | 15 | all new: card rules, Luhn, Paymob signature, file type by content, input cleaning, helpers, delivery fee, status table, permission rules, database guard |
| Integration (API + database) | `auth`, `catalog`, `orders`, `staff`, `system`, `permissions` | 101 | `system.test.js` setup adjusted (see D4 note) |
| Integration, security and ownership | `tests/security.test.js` | 23 | all new |
| External services (mocks) | `tests/external.test.js` | 16 | all new |
| Frontend unit | `frontend/tests/unit` | 13 | +1: `accountLinks` gives each role only its own links |
| Frontend browser (mocked API) | `frontend/tests/e2e` | 26 | +9: account menu per role with the exact item list, the icon and a click outside never log out, keyboard path (Enter, arrows, Escape), signed out shows Log in, 375 px with a long name, profile page |
| End to end, real stack | `backend/scripts/ui-proof.mjs` | 1 script | extended: admin intervention with reason, users and audit screens, admin without override sees no Prescriptions, staff screens, override reason then queue, audit rows, then the account menu open for customer, staff, pharmacist and admin with the real name and email, log out from its own item, signed-out state, 375 px, keyboard focus on Log out |
| Live HTTP matrix | `backend/scripts/permission-matrix.mjs` | 198 checks | unchanged |

Backend Jest: **9 suites, 155 tests** (was 6 suites, 101 tests).

## 5. How to run

```
npm test                          # all backend tests (155)
npm run test:coverage             # same, with coverage
npm run test:frontend             # frontend unit (13)
cd frontend && npx playwright test   # browser tests (26), needs: npm run build once
npm run proof                     # real browser + real API + real database, 34 screenshots
npm run migrate && npm run seed && npm start    # then, in a second terminal:
npm run matrix                    # live HTTP permission matrix
```

## 6. Actual results

| Run | Passed | Failed | Could not run |
|---|---|---|---|
| Backend Jest (`npm test`) | 155 | 0 | 0 |
| Frontend unit | 13 | 0 | 0 |
| Frontend Playwright | 26 | 0 | 0 |
| `npm run proof` (real stack) | all steps, 0 console errors, no horizontal scroll at 375 and 768 px | 0 | 0 |
| `npm run matrix` (live HTTP) | 198 | 0 | 0 |
| Update applied on a copy of the old package | migrate 004 and 005, seed, build, start, matrix 198 of 198, `.env` byte-identical | 0 | 0 |

**Stability note.** Twice today one test in `orders.test.js` (prescription flow) returned 409 instead of 400 at the line that expects the "prescription needed" answer. The 409 is the earlier stock check in `backend/src/services/orders.js:58` ("Some items are not available"), so the request was refused for stock, not for the missing prescription. It has never failed in 14 runs of that file alone and 8 full runs, so I have not reproduced it and I did not change the test. One of the two failures happened while the screenshot script's database was still running after a proof run; the proof script claimed to stop everything but left that database process alive, which I have fixed. I cannot prove that was the cause. If it appears again, send me the line.

## 7. Coverage (real, `npm run test:coverage`)

Scope: all backend source under `backend/src` (routes, services, middleware, models, utils, docs, app, config, db).
Excluded: `backend/src/server.js` (process start and port listen, 25 lines; it is exercised by the live matrix and `npm run proof`, not by Jest), `backend/scripts` (migrate, seed, dev database: used by every test run but not measured), and the whole frontend (no coverage tool is set up there; not measured).

| Metric | Result |
|---|---|
| Statements | 94.02% (1290 of 1372) |
| Branches | 82.37% (645 of 783) |
| Functions | 91.30% (210 of 230) |
| Lines | 97.79% (1063 of 1087) |

Two runs of the same code gave 94.16% and 94.02% statements (1292 and 1290 of 1372). The table shows the later run, and `docs/coverage-output.txt` is that run. The two statements that differ are behind a timing-dependent branch (a retry and a timeout path).

Before this round, same tool, with `server.js` included: statements 86.95%, branches 73.11%, functions 85.40%, lines 90.99%.

Critical modules after this round (statements / branches): permissions 95.2 / 91.7, payments 98.6 / 91.1, orders service 97.3 / 88.5, storage 93.5 / 89.3, sanitize 97.5 / 88.6, prescriptions route 93.9 / 87.7, jobs 81.0 / 78.3. The lowest is `middleware/auth.js` (78.6 / 71.4: the `authorize(...roles)` helper is no longer used by routes after the move to permissions) and `jobs.js` scheduler start and stop (lines 80 to 83, needs a real cron).

Suggested targets that are realistic for this project: 90% statements and 80% branches overall, 90% on permissions, payments, orders and prescriptions. The suite meets these. I did not add a coverage threshold to the project, because a threshold is the owner's decision and a failing number would block `npm test` on a machine with a different Node version.

## 8. Defects found and fixed

Each defect was found by a test. The fix is in application code. No test was weakened.

**D1. Payment gateway call has no timeout.**
Error: the adapter was written assuming Paymob always answers.
Fault: `fetch` in `services/payments.js` had no timeout.
Failure: if Paymob hangs, the checkout request hangs, the customer sees no result, and the order stays in an unknown state.
Found by: `external.test.js` timeout test (it hung and hit the 15 s test limit).
Fix: abort after `EXTERNAL_TIMEOUT_MS` (default 10 s) and mark the payment `failed` with the existing clear message. Re-run: passes in 0.3 s.

**D2. Invalid gateway answer treated as success.**
Error: assumed an HTTP 200 always has the expected fields.
Fault: the adapter used `token`, `order.id` and `key.token` without checking they exist.
Failure: a 200 with an unexpected body gave a pending order and a payment link containing `payment_token=undefined`.
Found by: `external.test.js` invalid response test (status was `pending`, expected `failed`).
Fix: each field is checked; a missing one fails the payment. Re-run: passes.

**D3. File download from storage has no timeout.**
Error and fault: same as D1, in `services/storage.js` (`read`).
Failure: a slow storage service holds the prescription download open without end.
Found by: `external.test.js` storage timeout test (hung).
Fix: abort after the same timeout. Re-run: passes.

**D4. A payment callback could turn a refunded order back into paid.**
Error: the webhook only checked "not already successful".
Fault: `routes/system.js` accepted any signed callback for an order whose payment was `refunded` or whose order was cancelled.
Failure: a late or replayed "success" callback after a cancellation marked a cancelled, refunded order as paid (money state wrong).
Found by: `external.test.js` refunded order test. I confirmed it by reverting the fix: the test fails with "expected refunded, received successful".
Fix: the callback only changes a payment that is `pending` or `failed` on an order that is not cancelled. Re-run: passes, and the older webhook test in `system.test.js` still passes. Note: that older test picked an arbitrary card order, which could be a cancelled one, so I set its status to `confirmed` in its setup. The assertions are unchanged.

**D5. The text cleaner damaged ordinary text.**
Error: HTML cleaning was delegated to a library configured to remove everything that looks like a tag and to escape the rest.
Fault: `middleware/sanitize.js` treated a lone `<` as the start of a tag and escaped `>`.
Failure: `5 < 6` was stored as `5 `, `a<b and c>d` as `ad`, `<3 you` as an empty string, and `pain > 5` as `pain &gt; 5`, which React shows literally.
Found by: my manual check of the cleaner while preparing the XSS tests (before the fix), then covered by `unit.test.js` regression tests. The failing outputs above are from that manual run, not from a saved failing test.
Fix: a small cleaner that removes script and style with their content, comments and real tags (even unclosed ones), repeats until stable (so `<<b>script>` cannot rebuild a tag), and leaves everything else exactly as typed. Re-run: unit tests and the XSS API test pass; the live proof shows no console errors.

**D6. The account icon logged the user out on a single click.**
Reported by the owner from use, not found by a test. The person icon in the header called `logout()` directly, so one click (or one stray tap on a phone) ended the session with no confirmation and no way to reach a profile.
Failure: the user could not see which account was signed in, and a mis-tap signed them out mid-order.
Fix: the icon is now a menu button that opens a panel with the real signed-in name, the email, the role and only that role's links, plus a separate Log out item that is the only thing that ends the session. Signed out, the header shows a Log in link instead. Covered now by 9 browser tests and the screenshots in `docs/screenshots`.

## 9. Not verifiable without outside accounts

| Item | Why | What was tested instead |
|---|---|---|
| Real Paymob (card page, signed callback format) | needs a merchant account and keys | adapter against a mock, signature algorithm per Paymob's documented field order |
| Real Cloudinary upload and signed read | needs an account | mocked module, behaviour on success, error, 404, timeout |
| Real SMTP delivery | needs a mail account | mocked nodemailer: success, failure, retry to 3, timeout |
| Vercel deployment, cron, HTTPS | needs his Vercel account | none; the local server serves the same Express app |
| MongoDB Atlas | needs his cluster | local MongoDB, same migrations |

## 10. Undecided requirements and open questions

1. **The SRS file was not provided.** I mapped the rubric, the technical report and the role specification. If the SRS says something different, send it and I will list each difference and its effect before changing anything.
2. **Field limits.** Only limits that exist in code were tested (name 3 to 80, password 8 to 72, address fields, 4 MB upload, 10 addresses, page size 50). No document I have gives limits for quantity per line or for product text. Quantity is limited only by stock. Tell me if a maximum is required.
3. **Gateway timeout of 10 seconds** is my technical default (`EXTERNAL_TIMEOUT_MS`), not a business rule.
4. **Payment callback amount.** The callback is not compared with the order total. Nothing documents this rule, so I did not invent it.
5. **What the pharmacist sees.** The specification says "the minimum". I implemented: customer name and the prescription items of the linked order or cart. Confirm that is enough for review.
6. **Performance.** No number is required, so no performance test exists and performance is not proven.
7. **Admin cancelling shipped orders** is not allowed by the status table (shipped can only become delivered). Confirm this is intended.
