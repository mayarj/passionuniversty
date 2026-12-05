# 05 — API contracts

Two boundary types exist. Choose by caller identity:

| Boundary | Use for | Auth |
| --- | --- | --- |
| `createServerFn` in `src/lib/*.functions.ts` | everything the app itself calls | `requireSupabaseAuth` middleware + bearer token attached by `src/start.ts` |
| Server route in `src/routes/api/public/*` | external callers (gateways, cron) | handler-owned (HMAC, dedupe, freshness) |

There are no Supabase Edge Functions in this project by design.

## 5.1 Calling convention

```ts
// definition (src/lib/<domain>.functions.ts)
export const doThing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    const parsed = DoThingInput.safeParse(input);
    if (!parsed.success) throw new Error(ErrorCode.INVALID_INPUT);
    return parsed.data;
  })
  .handler(async ({ data, context }) => {
    const mod = await import("@/lib/<domain>.server");
    try {
      return await mod.doThing({ supabase: context.supabase, userId: context.userId }, data);
    } catch (error) {
      fail(ErrorCode.INTERNAL, error);
    }
  });
```

```tsx
// call from a component
const doThingFn = useServerFn(doThing);
await doThingFn({ data: { id } });

// call from a protected loader (only under _authenticated)
loader: () => listThings({ data: { page: 1 } })
```

Rules that are not optional:

- Arguments are always wrapped: `{ data: ... }`.
- Never `fetch()` a server function URL — the RPC payload is TanStack-serialised,
  not plain JSON. If a caller needs raw HTTP (`keepalive`, webhooks, fixed URL),
  it must be a server route.
- Never call a protected server function from a **public** route loader: SSR and
  prerender have no bearer token and the call 401s, failing the build.
- Return plain DTOs. No `Response`, streams, class instances, or SDK clients.

## 5.2 Error codes

`src/lib/server-errors.ts`:

| Code | Meaning | Typical UI |
| --- | --- | --- |
| `unauthorized` | no valid session | redirect to `/auth` |
| `forbidden` | authenticated but not permitted (also: feature frozen) | inline denial |
| `not_found` | target row absent or invisible under RLS | empty state |
| `invalid_input` | Zod rejection | field errors |
| `rate_limited` | throttle tripped | retry-later toast |
| `credits_exhausted` | AI quota | assistant notice |
| `upstream_failed` | external service failed | retry affordance |
| `internal_error` | anything else | generic toast |

Domain-specific failures surface as prefixed database exceptions the server maps
to codes and the UI explains: `PREREQUISITES_NOT_MET: <codes>`,
`ILLEGAL_TRANSITION: <from> -> <to> for <type>`, `MEDIA_ASSET_MISSING_ALT: <id>`.

## 5.3 Server function inventory

Grouped by module (`src/lib/*.functions.ts`). All require an authenticated session
and re-check authorisation server-side.

| Module | Responsibilities |
| --- | --- |
| `dashboard.functions.ts` | Role-shaped KPI bundle for `/dashboard` |
| `search.functions.ts` | Global search across students, courses, requests, pages (role-scoped) |
| `courses.functions.ts` | Course overview, roster, content aggregation |
| `student-record.functions.ts` | Consolidated student record for `/students/$studentId` |
| `curriculum.functions.ts` | Requirements CRUD, degree audit, guarded enrolment + registrar override |
| `attendance.functions.ts` | Session roll-call read/write, summaries |
| `grading.functions.ts` | Weighted gradebook, marking queue, grade entry |
| `grade-release.server.ts` | Held vs released grades, audited release |
| `exams.functions.ts` | Assembly, attempt lifecycle, submission, auto-grade |
| `proctoring.functions.ts` | Violation recording and integrity aggregates |
| `admissions-workflow.functions.ts` | Application review, interviews, decisions, offers |
| `requests-workflow.functions.ts` | Request creation, stage decisions, FSM-safe transitions |
| `support.functions.ts` | Tickets, threaded replies, internal notes, triage |
| `fees.functions.ts` | Catalogue, invoices, lines, payments, balances |
| `payments.functions.ts` | Online checkout, attempts, cancel, reconcile, sandbox, webhook log — **live behind `onlinePayments`** |
| `timetable.functions.ts` | Conflict-checked scheduling, weekly grids |
| `calendar.functions.ts` | Merged personal calendar feed |
| `cms-blocks.functions.ts` | Block document read/write with sanitisation |
| `id-cards.functions.ts` | Issue/revoke, single PDF, bounded bulk export |
| `pdf-docs.functions.ts` | Transcript, invoice, roster PDFs |
| `profile-changes.functions.ts` | Submit / review identity change requests |
| `mfa.functions.ts` | TOTP enrol, verify, recovery codes |
| `rate-limit.functions.ts` | Sliding-window checks for sensitive actions |
| `admin.functions.ts` | Role grants, email log, reference data |
| `locale.functions.ts` | SSR locale resolution |
| `seed-demo.functions.ts` | Demo data helpers (non-production use) |

## 5.4 Payment functions (live behind `onlinePayments`)

All six begin with `assertEnabled()`, which throws `ErrorCode.FORBIDDEN` while
`FEATURE_FLAGS.onlinePayments` is `false`. Contracts are preserved for resume:

| Function | Input | Success | Notes |
| --- | --- | --- | --- |
| `startCheckout` | `{ invoiceId, amount, idempotencyKey }` | attempt + `checkout_url` | reuses a reusable pending attempt for the same key |
| `listInvoiceAttempts` | `{ invoiceId }` | attempt list | student sees own, finance sees all |
| `cancelCheckout` | `{ attemptId }` | updated attempt | only from a non-terminal state |
| `reconcilePayments` | — | swept count | finance only; shares the settle lock |
| `simulateGatewayCallback` | `{ attemptId, outcome }` | settle result | sandbox only |
| `listWebhookEvents` | — | recent events | admin diagnostics |

Domain errors: `not_found`, `invoice_not_payable`, `exceeds_outstanding`,
`nothing_due`, `forbidden`, `attempt_already_settled`.

## 5.5 HTTP route: `POST /api/public/payments/shamcash`

**Live while `FEATURE_FLAGS.onlinePayments` is `true` (current setting). With
the flag off it answers `503 {"ok":false,"error":"provider_disabled"}` before
touching the database or the secret.**

Request headers when live:

| Header | Meaning |
| --- | --- |
| `x-shamcash-signature` | hex HMAC-SHA256 of `<timestamp>.<raw body>` |
| `x-shamcash-timestamp` | unix seconds; must be inside the freshness window |

Body (Zod-validated):

```json
{
  "event_id": "evt_123",
  "transaction_ref": "txn_abc",
  "status": "paid",
  "amount": 250.00,
  "currency": "SYP",
  "failure_reason": null
}
```

Responses:

| Status | Body | Cause |
| --- | --- | --- |
| 200 | `{ ok: true, result }` | settled |
| 200 | `{ ok: true, duplicate: true }` | replayed `event_id` (unique index hit) |
| 400 | `invalid_body` / `unknown_status` | malformed or unmapped status |
| 401 | `invalid_signature` | bad HMAC, missing headers, or stale timestamp |
| 500 | `settlement_failed` | RPC error; the event row is marked `error` |
| 503 | `provider_disabled` / `not_configured` | flag off / secret missing |

Processing order is deliberate: flag → signature → freshness → parse → status map
→ dedupe insert → settle under advisory lock → record result. Each step is cheap
before the expensive one, and no step can be skipped by input shape.

## 5.6 Database RPCs called from server code

| RPC | Guarantee |
| --- | --- |
| `settle_payment_attempt(provider, ref, status, payload, failure_reason)` | advisory lock per reference; terminal states are no-ops; the only writer of gateway-driven `payment_records` |
| `decide_profile_change(request_id, approve, note)` | applies the identity change, flips the request, and writes `audit_log` in one transaction |
| `claim_print_job()` | pops exactly one pending job (`FOR UPDATE SKIP LOCKED` + advisory lock) |
| `unmet_prerequisites(student, course)` | authoritative prerequisite evaluation |
| `student_credits_earned(student)` | authoritative earned-credit definition |
| `is_registry_officer(uid)` / `is_support_agent(uid)` | non-recursive role checks for policies |

## 5.7 AI services

- **In-project RAG engine** — SSE streaming chat with citations, served by
  `src/lib/rag-engine.server.ts` behind `/api/rag/$` (allow-listed paths, bearer
  auth, knowledge-base manager role gate, injection pre-filter). Client:
  `src/services/ragApi.ts` (+ `ragApi.types.ts`). Full walkthrough in
  [System Bible 50](./system-bible/50-rag-chatbot.md). Failures degrade to a
  typed `upstream_failed` SSE event rather than an exception.
- **Lovable AI Gateway** — model calls with `LOVABLE_API_KEY`, read inside the
  handler. Usage recorded in `ai_usage`; quota exhaustion maps to
  `credits_exhausted`.
