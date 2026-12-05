# 07 — Operations

## 7.1 Environments

| Environment | URL | Notes |
| --- | --- | --- |
| Sandbox dev | `http://localhost:8080` | `vite dev`, Node runtime, most permissive |
| Preview | `id-preview--<id>.lovable.app` | latest build, production-like Worker |
| Production | `https://passionuniversty.lovable.app` | published deployment |

Stable machine-facing hosts for external callers:
`project--<project-id>.lovable.app` (production) and
`project--<project-id>-dev.lovable.app` (preview). These survive project renames
and are what should be configured in third-party dashboards.

**Dev is more permissive than production.** Node tolerates module-scope
randomness, Node-only packages, and `__dirname`; the Worker does not. Anything
suspicious must be verified against a production build.

## 7.2 Configuration and secrets

| Name | Scope | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` | browser | generated client config |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | server | server-side clients |
| `SUPABASE_SERVICE_ROLE_KEY` | server | privileged client; not retrievable, never logged |
| `LOVABLE_API_KEY` | server | AI Gateway; platform-provisioned |
| `SHAMCASH_WEBHOOK_SECRET` | server | webhook HMAC — **required while `onlinePayments` is on** |

Rules: `process.env` reads happen inside handler bodies; secrets never carry a
`VITE_` prefix; after adding or changing an unprefixed secret the app must be
published before production picks it up (preview picks it up immediately).

## 7.3 Verification suite

```bash
bun run test          # Vitest — 1,022 tests in 76 files (2026-12-03: 1,010 pass, 12 skipped)
bunx tsgo --noEmit    # typecheck
bun run lint          # ESLint (prettier + RTL + no-explicit-any rules)
bun run test:e2e      # Playwright — e2e/public, authenticated, journeys
bun run build         # production build (Worker constraints apply)
```

**Skipped tests.** All 12 skipped tests are in `src/lib/db-authz.live.test.ts`,
the live database-authorization suite. It talks to the real Postgres as `anon`
and as a seeded student, so it only runs with
`RUN_DB_AUTHZ=1 DB_AUTHZ_STUDENT_EMAIL=… DB_AUTHZ_STUDENT_PASSWORD=…`. Without
those variables every test in it reports as skipped by design. No other test is
skipped.

Unit-test coverage concentrates on pure rule engines, because those are where a
silent wrong answer is most expensive:

| Suite | Guards |
| --- | --- |
| `grading.test.ts`, `grading-weights.test.ts` | weighted grades, GPA, letter mapping, special codes |
| `curriculum.test.ts` | prerequisite groups, any/all logic, credit and standing gates |
| `timetable.test.ts` | room/instructor/section conflicts, half-open intervals |
| `attendance-calc.test.ts` | percentages, excused handling, at-risk thresholds |
| `exam-integrity.test.ts` | violation scoring and flagging |
| `cms-blocks.test.ts` | block schema validation |
| `email-templates.test.ts` | bilingual rendering and placeholders |
| `sanitize.test.ts` | markdown/HTML sanitisation |
| `payments.test.ts` | status mapping, outstanding rounding, signature payload |
| `usePagination.test.ts` | page math and bounds |
| `db.test.ts` | query builder helpers |

Lint policy: `@typescript-eslint/no-explicit-any` is an **error** by default; a
short, explicit allow-list in `eslint.config.js` downgrades it to a warning for
server modules that bridge untyped Supabase responses. Adding a file to that list
is a deliberate decision, not a default.

## 7.4 CI/CD

Pipeline stages: install → lint → typecheck → unit tests → build → E2E. A red
stage blocks the merge. Playwright runs against a built app so Worker-only
failures surface in CI rather than in production.

## 7.5 Migrations

- Two migration folders exist: `supabase/migrations/` (149 files) and
  `drizzle/migrations/` (12 files, including
  `revoke_user_sessions` and the ShamCash live settlement). New migrations go in
  `supabase/migrations/`.
- Schema changes go through the migration tool only; data changes go through the
  insert/update tool. Never mix them.
- Mandatory order for a new `public` table: `CREATE TABLE` → `GRANT` →
  `ENABLE ROW LEVEL SECURITY` → `CREATE POLICY`. A missing `GRANT` yields a
  permission error at runtime even with correct policies.
- Seed/demo rows that must exist on first render belong in the migration as literal
  `INSERT` statements — never seeded on page load or by a server function.
- Never touch the `auth`, `storage`, `realtime`, `supabase_functions`, or `vault`
  schemas, and never add triggers to them (`auth.users` insert trigger for
  `handle_new_user()` is the single pre-existing exception).
- After a migration, generated types are refreshed; code depending on new columns
  lands afterwards.

## 7.6 Observability

| Signal | Where |
| --- | --- |
| Browser console + network | preview inspection tools |
| Server function / route logs | published logs first, preview only as fallback |
| Dev server log | `/tmp/dev-server-logs/dev-server.log`, or the `vite` daemon rows in `/tmp/sandbox-state.db` |
| Audit trail | `audit_log` |
| Email delivery | `email_outbox` (`queued`/`sent`/`failed`/`skipped`) + admin Emails log |
| Webhook traffic | `payment_webhook_events` (signature verified, result, processed_at) |
| AI usage | `ai_usage` |
| DB health | linter / db-health / slow-query tooling |

Log discipline: never log secrets, tokens, or full PII. Provider error text stays
server-side; the client receives an `ErrorCode`.

## 7.7 Runbooks

**A student says "my grade/attendance is wrong."**
1. Check the raw rows (`enrollments`, `assignment_submissions`,
   `attendance_records`) — is the input wrong or the computation?
2. If the input is right, reproduce the number in the pure engine's unit tests.
   A wrong number there is a code bug; a right number there means release state
   (grades held vs released) or the weight configuration.
3. Check `course_grade_categories` totals and `audit_log` for a recent change.

**"I can't enrol" / `PREREQUISITES_NOT_MET`.**
Run `unmet_prerequisites(student, course)` — it returns the exact missing codes,
credit, or standing requirement. A legitimate exception is a registrar override,
which is audited; never disable the trigger.

**"Request is stuck" / `ILLEGAL_TRANSITION`.**
The `(type, from, to)` triple is missing from `request_transitions`. Decide whether
the workflow should allow it and insert the row — do not patch application code.

**A CMS page refuses to save.**
`MEDIA_ASSET_NOT_FOUND` → the referenced media row was deleted;
`MEDIA_ASSET_MISSING_ALT` → add Arabic and English alt text on the asset.

**Email did not arrive.**
Check `email_outbox`: `queued` (not yet processed), `failed` (see the stored
error), `skipped` (suppressed or missing address). Domain and suppression checks
are available through the email tooling.

**Payment webhook returns 503.**
Expected only if `onlinePayments` is switched off (`provider_disabled`). With the flag on (current setting), `not_configured`
means `SHAMCASH_WEBHOOK_SECRET` is absent. See
[08 — ShamCash online payments](./08-payments-shamcash.md).

**Bulk ID card export stalls.**
Inspect `print_jobs` for rows stuck in `processing`. Each batch is bounded to 200
cards; jobs are claimed one at a time by `claim_print_job()`. Re-queue by setting
the row back to `pending`.

**App feels slow / times out.**
First look for engineering causes: missing indexes, N+1 queries in a server
function, heavy RLS predicates, unbounded reads (messaging history, analytics
scans), client waterfalls. Only when the bottleneck is genuinely compute
(saturated connections or memory pressure) consider increasing the Lovable Cloud
instance size — a frontend problem is never fixed by a bigger backend.

## 7.8 Release checklist

1. `bun run test`, `bunx tsgo --noEmit`, `bun run lint` clean.
2. `bun run build` succeeds (catches Worker-only breakage).
3. Migrations applied, with grants and policies verified for new tables.
4. New/changed keys present in **both** `en.json` and `ar.json`.
5. New public routes have unique `head()` metadata.
6. Sanity-check the affected screens in both LTR and RTL.
7. Security scan reviewed; findings fixed or explicitly recorded.
8. Publish, then confirm secrets-dependent paths against production.
