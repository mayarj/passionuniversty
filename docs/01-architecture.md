# 01 — Architecture

## 1.1 Stack

| Layer | Technology | Notes |
| --- | --- | --- |
| Framework | TanStack Start v1 (React 19) | SSR + server functions + server routes |
| Build | Vite 8, Tailwind CSS v4 (`src/styles.css`) | No `tailwind.config.js`; theme via `@theme` |
| Routing | TanStack Router, file-based (`src/routes`) | `src/routeTree.gen.ts` is generated — never edit |
| Data fetching | TanStack Query v5 | `queryOptions` + `ensureQueryData` + `useSuspenseQuery`/`useQuery` |
| Backend | Lovable Cloud (Postgres, Auth, Storage, Realtime) | Accessed through generated Supabase clients |
| Server runtime | Cloudflare Worker (`workerd`) with `nodejs_compat` | No child processes, no native modules |
| Validation | Zod 3 + `react-hook-form` via `@hookform/resolvers` | Same schema on client and server |
| PDF | `pdf-lib` | Transcripts, invoices, rosters, CR80 ID cards |
| Charts | Recharts | Analytics dashboards |
| i18n | i18next / react-i18next | `en` + `ar`, RTL-aware |
| Tests | Vitest (unit), Playwright (E2E) | 136 unit tests across 13 files |

## 1.2 Runtime topology

```text
Browser (React 19, Query cache, Supabase browser client)
   |  RPC (TanStack serialized) + Authorization: Bearer <supabase JWT>
   v
Cloudflare Worker  -- SSR render --+
   |-- createServerFn handlers     |  server-only modules (*.server.ts)
   |-- server routes /api/public/* |  supabaseAdmin (service role, RLS bypass)
   v                               v
Postgres (RLS + triggers + SECURITY DEFINER functions)
   |-- Storage buckets: avatars, media, private-docs, submissions (all private)
   +-- Realtime (messaging, live refresh)

External: Lovable AI Gateway (assistant), RAG service (SSE), ShamCash (live, feature-flagged)
```

## 1.3 Execution model — the rules that prevent whole classes of bugs

**Loaders are isomorphic.** A route `loader` runs on the server during SSR and in
the browser during client navigation. It may never touch secrets, the service
role client, or `window`.

**Three client flavours, chosen by caller identity:**

| Client | Where | Identity | RLS |
| --- | --- | --- | --- |
| `@/integrations/supabase/client` | components, hooks, realtime | signed-in user | enforced |
| `context.supabase` from `requireSupabaseAuth` | `createServerFn` handlers | same user, verified server-side | enforced |
| `supabaseAdmin` (`client.server.ts`) | privileged server paths only | service role | **bypassed** |

`supabaseAdmin` is imported *inside* handler bodies (`await import(...)`) because
the module scope of a `*.functions.ts` file is reachable from client bundles.

**Environment variables.** The browser reads `import.meta.env.VITE_*` only. The
server reads `process.env['X']` *inside* handlers — a module-scope read returns
`undefined` on Workers, where env is injected per request.

**Browser globals** (`window`, `localStorage`, `document`) are touched only in
`useEffect`, event handlers, or behind `<ClientOnly>`. A `typeof window` guard in
a `useState` initialiser still produces a hydration mismatch and is banned.

## 1.4 Module layout convention

Each domain follows the same four-file shape:

```text
src/lib/<domain>.ts            pure logic + display helpers (isomorphic, unit-tested)
src/lib/<domain>.schemas.ts    Zod input contracts (shared by form and handler)
src/lib/<domain>.server.ts     server-only logic: queries, authorisation, RPCs
src/lib/<domain>.functions.ts  thin createServerFn wrappers (the only route-facing import)
```

Why the split:

- The pure file is testable without a database — that is where the *rules* live:
  `grading.ts`, `curriculum.ts`, `timetable.ts`, `attendance-calc.ts`,
  `exam-integrity.ts`, `cms-blocks.ts`, `email-templates.ts`, `sanitize.ts`,
  `payments.ts`.
- The `.server.ts` suffix is blocked from client bundles by the build, so a
  mistaken import fails at build time instead of leaking code.
- The `.functions.ts` file stays a wrapper so the server-fn Vite plugin can strip
  handler bodies from the client bundle without deleting live siblings.

## 1.5 Two request lifecycles

### A. Authenticated read (e.g. `/fees`)

1. The route sits under `src/routes/_authenticated/`. The integration-managed
   `_authenticated/route.tsx` layout (`ssr: false`) calls
   `supabase.auth.getUser()` and redirects to `/auth` when there is no user.
2. The component builds `queryOptions` and calls a `*.functions.ts` server fn.
3. `src/start.ts` registers `functionMiddleware: [attachSupabaseAuth]`, which
   attaches the Supabase bearer token to every server-fn call.
4. `requireSupabaseAuth` verifies that token and injects `supabase`, `userId`,
   `claims` into `context`.
5. The handler dynamically imports `*.server.ts`, which authorises by role and
   queries — RLS re-checks every row as that user.
6. A plain DTO returns. Failures throw a stable `ErrorCode` the UI translates.

### B. External callback (the ShamCash webhook)

1. `POST /api/public/payments/shamcash` — the `api/public` prefix bypasses
   published-site auth, so the handler owns its own security.
2. Feature-flag gate (currently answers `503 provider_disabled`).
3. HMAC-SHA256 over `<timestamp>.<raw body>`, constant-time compare, plus a
   freshness window on the signed timestamp to defeat replay.
4. Insert into `payment_webhook_events`; a unique index makes retries idempotent.
5. Settle through the `settle_payment_attempt` RPC, which holds an advisory lock
   on the gateway reference.
6. Record the outcome on the event row and answer the gateway.

## 1.6 Worker runtime constraints

Safe: `crypto`, `path`, `Buffer`, `stream`, `zlib`, `fetch`, virtual `fs`.
Unusable: `child_process`, `sharp`/`canvas`/`puppeteer`, `fs.watch`, `os.cpus()`,
and anything needing native addons or a real filesystem. This is why PDFs use the
pure-JS `pdf-lib` and bulk ID-card export is a queued batch job (`print_jobs` +
`claim_print_job()`) rather than a spawned process.

No module-scope randomness or I/O: a top-level `Math.random()` or
`crypto.randomUUID()` throws "Disallowed operation called within global scope" in
production even though `vite dev` on Node tolerates it.

## 1.7 Error and boundary strategy

- `src/lib/server-errors.ts` — the `ErrorCode` union plus `fail(code, detail)`,
  which logs the true cause server-side and throws only the code.
- Routes with loaders define `errorComponent` / `notFoundComponent`, so a backend
  failure degrades to a panel instead of a blank document.
- `src/lib/error-capture.ts` and `lovable-error-reporting.ts` funnel client errors.
- Redirects happen client-side after a call resolves; a `redirect()` thrown across
  the RPC boundary from an event handler surfaces as `Error: [object Response]`.

## 1.8 Feature flags

`src/lib/feature-flags.ts` is the only place a surface is retired. A flag keeps the
schema, server logic, tests and types alive while every entry point refuses to run.

| Flag | State | Gates |
| --- | --- | --- |
| `onlinePayments` | **on (live)** | `PayInvoiceDialog`, `PaymentAttempts`, `ReconcileButton` on `/fees`; all six payment server functions; the ShamCash webhook route |

See [08 — ShamCash online payments](./08-payments-shamcash.md).
