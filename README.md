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

## Security & Data-Minimization Decisions

- **Public `/` directory (`tools.listPublic`)**: returns only `{ _id, name, category }`. Owner identity, descriptions, pickup locations, and availability stay behind Clerk authentication so unauthenticated visitors cannot harvest member PII or infer when items are away from home.
- **Minimal overdue webhook payload (`GET /webhooks/n8n/overdue`)**: returns only `{ requestId, toolName, endDate, status }` for approved loans past `endDate`. Emails, Clerk IDs, locations, and messages are excluded so automation only sees what it needs to trigger a reminder.
- **Server-side RBAC (`convex/lib/rbac.ts`)**: UI hiding is only a convenience; `requireAuth`, `requireAdmin`, and `assertOwnerOrAdmin` run inside Convex queries and mutations against `users.role` in the database so a modified client cannot escalate privileges or mutate another user's records.
- **HMAC-SHA256 + replay protection (`convex/lib/hmac.ts`)**: every outbound/inbound webhook signs `<timestamp>.<rawBody>` as `X-LendLoop-Signature: sha256=<hex>`, rejects timestamps older than 5 minutes, and compares digests in constant time to prevent spoofing, tampering, and timing attacks.
- **Idempotent write-backs (`processedIdempotencyKeys`)**: `POST /webhooks/n8n/callback` deduplicates deliveries by `idempotencyKey` (or `X-LendLoop-Event-Id`), so n8n retries and duplicate webhook deliveries never double-apply state changes.
- **Secret isolation**: secrets live in environment variables (`.env.local`, Convex Dashboard env vars, and `$env.*` in n8n) and are never hardcoded in workflow JSONs or client bundles.

## What I Would Change for Production

- **Permanent HTTPS automation hosting**: replace the Cloudflare quick tunnel with self-hosted n8n behind a proper HTTPS reverse proxy (or n8n Cloud / AWS ECS with a stable domain and health checks).
- **Managed secrets & key rotation**: rotate the development keys and move `WEBHOOK_SIGNING_SECRET`, Clerk keys, and integration credentials into a managed secrets store (e.g., AWS Secrets Manager) with automated rotation.
- **Real notification channels**: remove or gate the public `/api/mock-logger` endpoint and swap in real email/Slack/SMS delivery with proper bounce/failure handling.
- **Production Clerk instance**: switch from a development instance to a production Clerk instance on a custom domain with stricter session policies and MFA for admins.
- **Observability & immutable auditing**: add structured logging, error tracking, and alerting (e.g., Sentry/Datadog) and stream audit events to append-only/immutable storage (CloudTrail-style).
- **Rate limiting, CI & testing**: add rate limiting on HTTP webhook endpoints, automated unit/integration tests for RBAC/HMAC/idempotency in CI, and branch protection.
- **CORS, retention & compliance**: enforce strict CORS, define data-retention/deletion policies for logs and completed loans, and apply applicable privacy/compliance controls (GDPR/POPIA, or HIPAA if ever handling healthcare-adjacent data).
