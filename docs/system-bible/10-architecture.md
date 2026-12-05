# 10 — Architecture

## Topology (textual diagram)

```text
                          ┌──────────────────────────────┐
                          │  Browser (React 19)          │
                          │  TanStack Router + Query     │
                          │  i18next (ar default, RTL)   │
                          └───┬──────────────┬───────────┘
             server fn RPC    │              │  direct Data API + Storage
        (Authorization: JWT)  │              │  (publishable key, RLS as user)
                              ▼              ▼
        ┌─────────────────────────────┐   ┌──────────────────────────────┐
        │ Cloudflare Worker           │   │ Lovable Cloud (Supabase)     │
        │  • SSR of public routes     │──▶│  Postgres + RLS + triggers   │
        │  • createServerFn handlers  │   │  Auth (JWT, TOTP/AAL2)       │
        │  • /api/rag/*  (gateway)    │   │  Storage: media, private-docs│
        │  • /api/public/payments/*   │   │   avatars, submissions,      │
        │    (live, flagged)          │   │  applicant-docs, app-releases│
        │                             │   └──────────────────────────────┘
        └──────────┬──────────────────┘
                   │ X-RAG-Service-Token, X-Actor-Id
                   ▼
        ┌─────────────────────────────┐
        │ External Python RAG service │  embeddings, vector store, LLM calls,
        │ (separate repo/deployment)  │  conversation history  → out of repo
        └─────────────────────────────┘
```

There is **no** Redis, **no** Kafka/queue broker, **no** CDN video pipeline, and
**no** APM vendor (Datadog/New Relic) in this system today. Where the brief
assumes them, see the gap blocks below — do not go looking for config that does
not exist.

## What replaces the usual supporting services

| Usual component | What this system actually uses |
| --- | --- |
| Redis cache | TanStack Query client cache (`src/router.tsx`: `staleTime` 60s, `gcTime` 10m, no refetch on focus) + HTTP `no-store` on gateway responses |
| Kafka / queue | Postgres tables as work ledgers: `print_jobs` (claimed with `claim_print_job()` + advisory lock, `FOR UPDATE SKIP LOCKED`), `email_outbox`, `payment_webhook_events` |
| Rate limiter (Redis) | `rate_limit_events` table + rolling window in `src/lib/rate-limit.server.ts` |
| Feature flag service | Build-time constants in `src/lib/feature-flags.ts` |
| Secrets manager (Vault) | Platform-managed env: server-only `SUPABASE_*`, `RAG_SERVICE_URL`, `RAG_SERVICE_TOKEN`, `SHAMCASH_*`; browser-visible `VITE_*` only |

**Gap / open question:** the rate limiter and the job ledgers are Postgres-based
and therefore serialize on the database. If load grows, this is the first thing
to move. Ask the EM whether a queue is on the roadmap before designing around it.

## Request lifecycles

### A. Public page (SSR on)

1. Worker receives `GET /programs-info`.
2. `src/routes/__root.tsx` resolves locale server-side (`src/lib/locale.functions.ts`)
   and sets `<html lang dir>` before paint — this is why there is no RTL flash.
3. Route `loader` (if any) calls a **public** server fn; no bearer exists during
   SSR/prerender, so public loaders must never use `requireSupabaseAuth`.
4. HTML streams to the browser, hydrates, Query takes over.

### B. Signed-in page (client-gated)

1. Route is under `src/routes/_authenticated/`. The layout
   (`_authenticated/route.tsx`) reads `useAuth()` and redirects to `/auth` when
   there is no user, rendering a placeholder while `loading`.
2. Components call server fns through `useQuery`/`useMutation`.
3. `attachSupabaseAuth` (registered as `functionMiddleware` in `src/start.ts`)
   adds `Authorization: Bearer <access_token>` to every RPC.
4. On the Worker, `requireSupabaseAuth` validates the token
   (`src/integrations/supabase/auth-middleware.ts`), then domain logic runs with
   an RLS-scoped client.

### C. Server-fn RPC internals

```text
browser call
  → attachSupabaseAuth (client middleware, adds bearer)
  → errorMiddleware (request middleware, converts unexpected throws to a 500 page)
  → requireSupabaseAuth (server middleware; 401 semantics)
  → [optional] session binding assertions (src/lib/session-binding.server.ts)
  → *.server.ts logic  → Postgres (RLS as caller)  → audit_log write
  → returns plain JSON, or throws an ErrorCode string
```

### D. RAG call

`AssistantChat` → `src/services/ragApi.ts` → same-origin `POST /api/rag/chat` →
`src/routes/api/rag.$.ts` → `src/lib/rag-engine.server.ts` (path allow-list,
bearer auth, KB role gate, injection pre-filter, pgvector retrieval) → Lovable
AI Gateway → SSE streamed straight back through. Details in chapter 50.

## Trust boundaries

| Boundary | Enforced by | Notes |
| --- | --- | --- |
| Browser → Worker | `requireSupabaseAuth`, Zod input validators | Nothing from the client is trusted, including role claims |
| Worker → Postgres | RLS policies + `private.*` `SECURITY DEFINER` helpers + BEFORE UPDATE guard triggers | `supabaseAdmin` deliberately crosses this boundary; every use is a reviewed exception |
| Worker → Lovable AI Gateway | `LOVABLE_API_KEY` read inside the handler; never reaches the browser | Usage recorded in `ai_usage` |
| Engine → browser | SSE carries tokens, citations and typed error events only | Sources are KB metadata, never raw storage URLs |

## Error contract

`src/lib/server-errors.ts` defines the whole client-visible vocabulary:
`unauthorized`, `forbidden`, `not_found`, `invalid_input`, `rate_limited`,
`credits_exhausted`, `upstream_failed`, `internal_error`. `fail(code, detail)`
logs the detail server-side and throws only the code. Postgres and gateway text
must never reach the browser — if you see raw SQL text in the UI, that is a bug.

## Deployment and environments

- Build: `vite build` (`build:dev` prerenders in development mode). All npm code
  must bundle — the Worker has no runtime module resolution.
- Worker constraints matter: no `child_process`, no `sharp`/`canvas`, no
  `fs.watch`. PDF generation uses `pdf-lib`, hashing uses Web Crypto
  (`crypto.subtle`) — see `src/lib/session-binding.server.ts`.
- Preview and production are separate deployments of the same code; the database
  is shared per project.

## Reading list for this chapter

`src/start.ts`, `src/router.tsx`, `src/routes/__root.tsx`,
`src/routes/_authenticated/route.tsx`, `src/lib/server-errors.ts`,
`src/lib/feature-flags.ts`, `docs/01-architecture.md`.
