# Shifacare frontend (React)

## Run
    npm install
    npm run dev        # http://localhost:5173, proxies /api to http://localhost:5000
    npm run build      # output in dist/
    npx playwright install chromium   # once
    npm test           # unit + end-to-end tests

Build-time variables: `API_BASE` (default `/api/v1`), `WS_URL` (empty = poll every 30 s), `BACKEND_URL` (dev proxy).

## Structure
    src/api         HTTP client (token, refresh, errors)
    src/state       AuthContext, ShopContext
    src/router.jsx  client-side router; route guards are in App.jsx
    src/components  reusable UI
    src/pages       one file per screen (staff/ = dashboard and management)
    src/utils       pure logic (validation, paging, stats), unit tested

## Architecture
```mermaid
flowchart LR
  B[Browser: React SPA] -->|HTTPS /api/v1| S[API server] --> D[(Managed database)]
  S -.->|WebSocket, optional| B
```

## What the backend must provide
| Need | Contract expected by this frontend |
|---|---|
| Versioning | all routes under `/api/v1` |
| Health check | `GET /api/health` |
| Server-side pagination | `GET /products`, `/orders`, `/staff/orders`, `/staff/products` accept `page`, `limit` and filters, return `{ items, total, page, pages }`. A plain array also works (paged in the browser). |
| Product filters | `search`, `audience`, `need`, `availability`, `minPrice`, `maxPrice` |
| Refresh token rotation | `POST /auth/refresh` with an HTTP-only cookie, returns `{ token, user }`; `POST /auth/logout` |
| Real-time notifications | WebSocket: client sends `{ "type": "auth", "token" }`; any message from the server makes the client reload notifications |
| RBAC | server middleware for roles customer, staff, pharmacist (admin optional) |

Product details, favorites and the featured list read `GET /products` without parameters, so with server pagination that call should still return the products they need (or add `GET /products/:id`).

## Deployment
Vercel: replace `YOUR-BACKEND.example.com` in `vercel.json`. If Express serves the site instead, serve `dist/` and send `index.html` for unknown non-API paths.

## Before submission
- [ ] Live URL:
- [ ] Test accounts (admin/staff, pharmacist, customer):
- [ ] Commit `package-lock.json` after the first `npm install`
