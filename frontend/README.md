# Shifacare Frontend

React 19 single-page application bundled with `esbuild` for the [Shifacare](https://www.google.com/search?q=..%2FREADME.md) online pharmacy platform.

> For full project setup, live demo links, demo accounts, architecture, and deployment details, see the root [README.md](https://www.google.com/search?q=..%2FREADME.md).

## Commands

Run inside `frontend/`:

```bash
npm install
npm run dev       # http://localhost:5173 (proxies /api to http://localhost:5000)
npm run build     # production bundle -> frontend/dist/
npm run test:unit # pure-logic unit tests (node --test)
npm run test:e2e  # Playwright browser tests (run after npm run build)
npm test          # unit tests + build + Playwright E2E
```

First-time Playwright setup:

```bash
npx playwright install chromium
```

**Build-time variables:**
- `API_BASE` (default: `/api/v1`)
- `WS_URL` (optional; falls back to 30s notification polling when empty)
- `BACKEND_URL` (local dev proxy target, default: `http://localhost:5000`)

## Structure

```text
src/api/         HTTP client (access token handling, refresh rotation, normalized errors)
src/state/       AuthContext and ShopContext
src/router.jsx   Client-side router (role-based route guards live in App.jsx)
src/components/  Reusable UI components (Layout, AccountMenu, ProductCard, Table, BarChart)
src/pages/       Screen components (staff/ contains admin, staff, and pharmacist workspaces)
src/utils/       Pure helper modules (validation, pagination, permissions, stats)
tests/           Unit tests (tests/unit/) and Playwright E2E suite (tests/e2e/)
```

## Deployment

Production builds are orchestrated from the repository root via `vercel.json` (`npm run build` outputs to `frontend/dist`, served on the same origin as the `/api` serverless function).
