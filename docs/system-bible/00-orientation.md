# 00 — Orientation

> Read this first. Thirty minutes here saves a week of wrong assumptions.

## What this system is

One deployed web application for Passion International University: student
information system (SIS), learning management (LMS), online exams, service
requests, admissions/intake, finance (invoices — online ShamCash checkout live), a
bilingual public website with CMS, and an AI assistant grounded in an external
retrieval service.

It is **not** a microservice fleet. There is one Vite-built TanStack Start app
that both renders the UI and executes server logic, deployed to a Cloudflare
Worker, talking to one managed Postgres + Auth + Storage backend (Lovable
Cloud / Supabase) and one external Python RAG service.

## The four execution tiers

Every feature in this repository is a slice through these four tiers. When you
debug, always name the tier first.

```text
Tier 1  Browser (React 19, TanStack Router + Query, i18next, Tailwind v4)
        └─ src/routes/**, src/components/**, src/contexts/**, src/hooks/**
Tier 2  Worker (SSR + createServerFn RPC + api routes)
        └─ src/lib/*.functions.ts (thin) → src/lib/*.server.ts (logic)
Tier 3  Postgres (RLS policies, SECURITY DEFINER helpers in `private`, triggers)
        └─ the actual authorization and invariant layer
Tier 4  External (Auth, Storage buckets, email outbox, Python RAG service,
        ShamCash payment gateway, live)
```

Rule of thumb: **UI checks are cosmetic, Worker checks are the contract,
Postgres checks are the truth.** If a permission question matters, the answer is
a policy or a trigger, not a component.

## Repository map

```text
src/
  routes/                 file-based routes
    index.tsx, about.tsx … public, SSR on
    _authenticated/       every signed-in surface (33 pages)
    api/rag.$.ts          RAG gateway (only non-payment HTTP route)
    api/public/payments/  ShamCash webhook (live, flagged)
  lib/
    *.schemas.ts          Zod, isomorphic (browser + Worker share the rules)
    *.server.ts           server-only logic; may import client.server
    *.functions.ts        createServerFn wrappers ONLY (thin by rule)
    pure engines          grading.ts, curriculum.ts, attendance-calc.ts,
                          session-binding.ts, cms-blocks.ts, site-search.ts
  components/ui/          shadcn primitives (RTL-hardened)
  contexts/               AuthContext, I18nProvider
  integrations/supabase/  generated clients + middleware — DO NOT EDIT
  services/               ragApi.ts (+ mock) — the only RAG client
  i18n/                   ar.json (default, RTL), en.json
e2e/                      Playwright: public.spec, authenticated.spec, journeys.spec
docs/                     reference docs; docs/system-bible/ = this pack
```

## Naming convention that carries real meaning

| Suffix | Runs where | May import `client.server`? | Imported by routes? |
| --- | --- | --- | --- |
| `*.schemas.ts` | both | no | yes |
| `*.server.ts` | Worker only | yes | never directly |
| `*.functions.ts` | Worker entry, called from browser | only inside a handler via `await import()` | yes |

Breaking this leaks the service-role key path into a client bundle or breaks the
build during route splitting. See `AGENTS.md`.

## Run, test, debug

```bash
bun run dev            # dev server on :8080
bun run test           # Vitest unit suite (202 tests at time of writing)
bunx tsgo --noEmit     # typecheck
bun run lint           # ESLint, incl. the logical-properties rule
bun run test:e2e       # Playwright
```

Debugging order that works for this codebase:

1. **Browser console + network tab.** A failing page usually shows one failed
   RPC (`POST /_serverFn/...`) with a code from `src/lib/server-errors.ts`.
2. **Read the code, not the message.** Errors are deliberately opaque
   (`forbidden`, `invalid_input`); the real cause is `console.error`-ed
   server-side.
3. **Ask the database.** Most "it returns empty" bugs are RLS: run the same
   query as that user and check the policy and the `EXECUTE` grants on the
   `private.*` helper the policy calls.

## Vocabulary

- **server fn** — an RPC declared with `createServerFn`, auto-bearer-attached in
  the browser by `attachSupabaseAuth` (`src/start.ts`).
- **`requireSupabaseAuth`** — middleware that validates the bearer and injects
  `{ supabase, userId, claims }`; the injected client is RLS-scoped **as the
  caller**.
- **`supabaseAdmin`** — service-role client, **bypasses RLS**. Used only for
  audit writes, rate-limit ledger, deliberate overrides, and role grants.
- **step-up** — a privileged session that changed network must re-prove TOTP
  (`forbidden:requires_mfa`).

## Chapter index

| Chapter | Topic |
| --- | --- |
| [10](./10-architecture.md) | Architecture and request lifecycles |
| [20](./20-auth-pipeline.md) | Authentication & authorization pipeline |
| [30](./30-enrollment-pipeline.md) | Course enrollment pipeline |
| [40](./40-content-learning-pipeline.md) | Content access & learning pipeline |
| [50](./50-rag-chatbot.md) | AI chatbot & RAG system |
| [60](./60-payments-frozen.md) | Payments — under development (excluded) |
| [70](./70-observability-and-failure-modes.md) | Observability, SPOFs, failure modes |
| [80](./80-privacy-gdpr.md) | Data privacy (GDPR/CCPA) |
| [90](./90-testing-qa.md) | Testing & QA strategy |
| [95](./95-runbooks.md) | Runbook template + worked runbooks |
| [99](./99-4-week-study-plan.md) | The 4-week study plan |

Every factual claim in this pack points at a file (and usually a line) or a
database object. Where we could not verify something, you will find a
**Gap / open question** block instead of a confident sentence. Treat those as
your interview questions for the team.
