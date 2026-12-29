# LendLoop

Neighborhood tool-lending app built with **Next.js 16 (App Router, TypeScript, Tailwind CSS v4)**, **Clerk**, **Convex**, and **n8n**.

## Architecture

- **Next.js App Router** (`src/app/`): public directory + Clerk-protected routes via `src/proxy.ts`.
- **Clerk** (`@clerk/nextjs` + `convex/auth.config.ts`): identity provider; syncs users into Convex via `users.syncCurrentUser`.
- **Convex** (`convex/`): real-time database, server-side RBAC (`user` vs `admin`), owner/admin listing moderation, Trusted Lender badges, scheduled outbound webhooks, HMAC-SHA256 signing/verification, and idempotent write-backs.
- **n8n** (`n8n/`): receives HMAC-signed webhook events, runs daily overdue loan reminders, handles workflow errors with Retry on Fail enabled, and writes back to Convex idempotently.

## Pages

| Route | Auth | Purpose |
| --- | --- | --- |
| `/` | Public | Tool directory showing **name + category only** |
| `/tools` | Signed in | Full catalog, search/filter, Trusted Lender badge, borrow requests |
| `/my-listings` | Signed in | Create, edit (`name`, `category`, `condition`, `description`), toggle availability, delete own tools |
| `/my-requests` | Signed in | Outgoing borrow requests, cancel pending, latest automation activity |
| `/incoming` | Signed in | Incoming borrow requests (approve, decline, mark returned), latest automation activity |
| `/admin` | Admin only | Users (role + Trusted Lender toggle), Listings (delete any), All Requests, Webhooks (inspect + retry using current `N8N_WEBHOOK_URL`), Audit Logs |
| `/api/mock-logger` | Public (dev) | Mock notification logger (`POST` logs payload + headers, `GET` returns latest 50) |

## Convex Webhooks & Security

- **Server-side RBAC** (`convex/lib/rbac.ts`): `requireAuth`, `requireAdmin`, and `assertOwnerOrAdmin` enforce authorization inside every Convex function using DB `users.role`.
- **HMAC-SHA256** (`convex/lib/hmac.ts`): Web Crypto signs `<timestamp>.<rawBody>` as `X-LendLoop-Signature: sha256=<hex>` with constant-time compare and a 5-minute replay window.
- **HTTP Endpoints** (`convex/http.ts`):
  - `GET /health` — health check.
  - `GET /webhooks/n8n/overdue` — HMAC-verified (signs `${timestamp}.`); returns overdue approved loans with minimal fields only (`requestId`, `toolName`, `endDate`, `status`).
  - `POST /webhooks/n8n/callback` — HMAC-verified idempotent write-back via `processedIdempotencyKeys`; updates loan `status` (optional) and records `lastAutomationAction` / `lastAutomationAt`.
- **Scheduled Dispatch** (`convex/webhooks.ts`): mutations schedule `internal.webhooks.dispatchOutbound` via `ctx.scheduler.runAfter(0, ...)`. Admin **Retry** always uses the current `process.env.N8N_WEBHOOK_URL`.

## n8n Workflows (`n8n/workflows/`)

Import each JSON into its **own separate workflow** in n8n and publish/activate it:
1. `lendloop-events.json` — `POST /webhook/lendloop-events` → verify HMAC → mock logger → `200 OK`
2. `lendloop-overdue-reminders.json` — daily schedule (`09:00 UTC`) → signed `GET /webhooks/n8n/overdue` → mock reminder → signed idempotent write-back
3. `lendloop-error-handler.json` — `Error Trigger` → log error payload to mock endpoint

All HTTP Request nodes have **Retry on Fail** enabled (`maxTries: 3`, `waitBetweenTries: 5000`) and use `$env.*` (no hardcoded secrets).

## Local Setup

1. **Install dependencies & configure env**
   ```bash
   npm install
   cp .env.example .env.local
   ```
   Fill in your Clerk, Convex, and `WEBHOOK_SIGNING_SECRET` (`openssl rand -hex 32`) values. Mirror `CLERK_JWT_ISSUER_DOMAIN`, `WEBHOOK_SIGNING_SECRET`, `N8N_WEBHOOK_URL`, `NOTIFICATION_MOCK_URL`, and optional `ADMIN_EMAILS` in your Convex Dashboard environment variables.

2. **Clerk JWT Template**
   Create a JWT template named **`convex`** in Clerk Dashboard and copy its Issuer URL into `CLERK_JWT_ISSUER_DOMAIN`.

3. **Start Convex & Next.js**
   ```bash
   npx convex dev
   npm run dev
   ```

4. **Start n8n (choose either option)**

   **Option A — Docker**
   ```bash
   npm run n8n:up
   ```
   `n8n/docker-compose.yml` sets `NODE_FUNCTION_ALLOW_BUILTIN=crypto` and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`.

   **Option B — Local `npx n8n` (PowerShell)**
   ```powershell
   $env:NODE_FUNCTION_ALLOW_BUILTIN="crypto"
   $env:N8N_BLOCK_ENV_ACCESS_IN_NODE="false"
   $env:WEBHOOK_SIGNING_SECRET="<same value as .env.local>"
   $env:NOTIFICATION_MOCK_URL="http://localhost:3000/api/mock-logger"
   $env:CONVEX_OVERDUE_URL="https://<your-deployment>.convex.site/webhooks/n8n/overdue"
   $env:CONVEX_WRITEBACK_URL="https://<your-deployment>.convex.site/webhooks/n8n/callback"
   npx n8n
   ```

5. **Expose local n8n to Convex Cloud (Cloudflare Tunnel)**
   ```powershell
   winget install --id Cloudflare.cloudflared
   cloudflared tunnel --url http://localhost:5678
   ```
   Set `N8N_WEBHOOK_URL` to `https://<tunnel>.trycloudflare.com/webhook/lendloop-events` in both `.env.local` and Convex:
   ```powershell
   npx convex env set N8N_WEBHOOK_URL https://<tunnel>.trycloudflare.com/webhook/lendloop-events
   ```
