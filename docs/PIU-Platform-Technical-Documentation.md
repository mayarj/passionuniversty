# Passion International University — Master Technical Documentation

> Generated 2026-08-24. This is the single-source deep reference for the whole
> platform: codebase, database, security, UI/UX, user flows, pages, functions,
> and features. It consolidates `docs/system-bible/*`, `docs/01..08-*.md`, and a
> full static inventory of the repository. Inventory figures reconciled with
> the code on 2026-12-03 (audit M04/M08): 149 SQL migrations in
> `supabase/migrations/` plus 12 in `drizzle/migrations/` (161 total), 132
> route files (54 signed-in pages under `_authenticated/`), 54
> server-function modules, 13 `app_role` values, 6 storage buckets.

## Table of contents

1. System overview & architecture
2. Codebase structure & conventions
3. Database layer (tables, enums, functions, RLS, storage, realtime, triggers)
4. Server logic (server functions, server modules, pure engines, API routes)
5. Security architecture
6. Pages & navigation
7. UI/UX & internationalization system
8. End-to-end user flows
9. Feature catalogue
10. Testing, operations, and known gaps

---

## 1. System overview & architecture

One deployed web application for Passion International University: student
information system (SIS), learning management (LMS), online exams, service
requests, admissions/intake, finance (invoices + on-site payment attestation;
online ShamCash checkout live behind `FEATURE_FLAGS.onlinePayments`), a bilingual public website with CMS, and an in-house AI
assistant grounded in a pgvector knowledge base.

It is **not** a microservice fleet. One Vite-built TanStack Start app renders
the UI and executes server logic, deployed to a Cloudflare Worker, talking to
one managed Postgres + Auth + Storage backend (Lovable Cloud / Supabase).

### The four execution tiers

```text
Tier 1  Browser (React 19, TanStack Router + Query, i18next, Tailwind v4)
        └─ src/routes/**, src/components/**, src/contexts/**, src/hooks/**
Tier 2  Worker (SSR + createServerFn RPC + api routes)
        └─ src/lib/*.functions.ts (thin) → src/lib/*.server.ts (logic)
Tier 3  Postgres (RLS policies, SECURITY DEFINER helpers in `private`, triggers)
        └─ the actual authorization and invariant layer
Tier 4  External (Auth, Storage buckets, email outbox, Lovable AI Gateway,
        ShamCash payment gateway — live credentials)
```

Rule of thumb: **UI checks are cosmetic, Worker checks are the contract,
Postgres checks are the truth.** If a permission question matters, the answer is
a policy or a trigger, not a component.

### Tech stack

| Layer | Technology |
| --- | --- |
| Framework | TanStack Start v1 (React 19), Vite 7 |
| Data fetching | TanStack Query (`ensureQueryData` loaders + `useSuspenseQuery`) |
| Backend | Lovable Cloud (Supabase): Postgres + RLS, Auth, Storage, Realtime |
| AI | Lovable AI Gateway: `openai/text-embedding-3-small` (1536-dim) embeddings, `google/gemini-2.5-flash` chat (SSE streaming) |
| Vector search | pgvector (`kb_chunks`, `private.match_kb_chunks` / `kb_search` RPC) |
| Styling | Tailwind CSS v4 (config-free, `@theme` in `src/styles.css`), shadcn/Radix primitives |
| i18n | i18next, Arabic default (RTL) + English, cookie-based SSR-safe detection |
| PDF | `pdf-lib` (pure JS, Worker-safe) for transcripts, invoices, receipts, rosters, ID cards |
| Email | `email_outbox` table + Resend dispatch seam (`email.server.ts`) |
| Tests | Vitest (377 passing / 9 skipped across 35 files), Playwright e2e |

### Run, test, debug

```bash
bun run dev            # dev server on :8080
bun run test           # Vitest unit suite
bunx tsgo --noEmit     # typecheck
bun run lint           # ESLint incl. logical-properties rule
bun run test:e2e       # Playwright
```

Debugging order: (1) browser console/network — a failing page usually shows one
failed RPC with a code from `src/lib/server-errors.ts`; (2) read the code, not
the message — errors are deliberately opaque; (3) ask the database — most
"returns empty" bugs are RLS or a missing `EXECUTE` grant on a `private.*`
helper.

---

## 2. Codebase structure & conventions

```text
src/
  routes/                 file-based routes
    index.tsx, about.tsx … public, SSR on
    _authenticated/       every signed-in surface (54 pages)
    api/rag.$.ts          RAG gateway (in-house engine)
    api/public/payments/  ShamCash webhook (live, FEATURE_FLAGS.onlinePayments)
  lib/
    *.schemas.ts          Zod, isomorphic (browser + Worker share the rules)
    *.server.ts           server-only logic; may import client.server
    *.functions.ts        createServerFn wrappers ONLY (thin by rule)
    pure engines          grading.ts, curriculum.ts, attendance-calc.ts,
                          session-binding.ts, cms-blocks.ts, site-search.ts
  components/ui/          shadcn primitives (RTL-hardened, lint-exempt vendored)
  components/common/      DataState, EmptyState, PageHeader, skeletons, …
  contexts/               AuthContext, I18nProvider
  integrations/supabase/  generated clients + middleware — DO NOT EDIT
  services/               ragApi.ts — the only RAG client (BASE_URL="/api/rag")
  i18n/                   ar.json (default, RTL), en.json (2,782 lines each)
e2e/                      Playwright: public.spec, authenticated.spec, journeys.spec
docs/                     reference docs; docs/system-bible/ = onboarding pack
supabase/migrations/      149 migrations, main schema history
drizzle/migrations/       12 further migrations (session revocation, ShamCash
                          settlement, component marks, storage hardening)
```

### Naming convention that carries real meaning

| Suffix | Runs where | May import `client.server`? | Imported by routes? |
| --- | --- | --- | --- |
| `*.schemas.ts` | both | no | yes |
| `*.server.ts` | Worker only | yes | never directly |
| `*.functions.ts` | Worker entry, called from browser | only inside a handler via `await import()` | yes |

Breaking this leaks the service-role key path into a client bundle or breaks
route splitting. See `AGENTS.md`.

### Vocabulary

- **server fn** — RPC declared with `createServerFn`; bearer auto-attached in
  the browser by `attachSupabaseAuth` (`src/start.ts`).
- **`requireSupabaseAuth`** — middleware validating the bearer and injecting
  `{ supabase, userId, claims }`; the injected client is RLS-scoped **as the
  caller**. `userId` comes only from `claims.sub`, never the request body.
- **`requireBoundSession`** — adds session-fingerprint verification on top;
  used for destructive/financial mutations.
- **`supabaseAdmin`** — service-role client, **bypasses RLS**; used only for
  audit writes, rate-limit ledger, deliberate overrides, role grants.
- **step-up** — a privileged session that changed network must re-prove TOTP
  (`forbidden:requires_mfa`).

### Error code system (`src/lib/server-errors.ts`)

Stable client-safe codes (never leak Postgres/gateway detail):
`unauthorized`, `forbidden`, `not_found`, `invalid_input`, `rate_limited`,
`credits_exhausted`, `upstream_failed`, `internal_error`.
`fail(code, detail?)` logs full detail server-side, throws only the code.

### Feature flags (`src/lib/feature-flags.ts`)

`FEATURE_FLAGS.onlinePayments = false` — freezes the ShamCash surface (checkout,
attempts ledger, reconciliation, webhook) without deleting code/tests/schema.
Flipping the flag is the only re-enable step. Invoices, balances, manually
recorded payments, and receipts are unaffected.

---

## 3. Database layer

91 `public.*` tables, 27 enum types, 23 `private.*` SECURITY DEFINER helpers
plus public helper functions, 204 `CREATE POLICY` statements, 4 storage
buckets, and a deliberately narrowed `supabase_realtime` publication. Every
domain enforces invariants with triggers rather than app code; time-dependent
and cross-row rules never live in `CHECK` constraints.

### 3.1 Tables by domain

**Identity, roles, security**
| Table | Purpose | Notes |
| --- | --- | --- |
| `profiles` | 1 row per auth user | triggers `profiles_protect_identity_fields`, `profiles_protect_mfa_flag` |
| `user_roles` | sole role store | unique `(user_id, role)`; `enforce_max_two_roles_trg` caps at 2 roles |
| `roles_permissions` | capability matrix reference | |
| `mfa_recovery_codes` | hashed single-use TOTP backup codes | service-role write only |
| `data_change_requests` | locked-identity-field change requests | decided only via `decide_profile_change()` |
| `audit_log` | append-only audit trail | insert-only via triggers/service role |
| `rate_limit_events` | sliding-window abuse counters | written with service role only |
| `session_fingerprints` | device/network binding | unique `token_hash`; status `active/step_up_required/revoked` |
| `approval_requests` | MPA dual-control envelope | FSM guard trigger; 48h expiry |
| `national_id_registry` | cross-table national-ID uniqueness authority | PK `national_id_normalized`; service-role only |

**SIS — academic structure & records**
`faculties`, `programs`, `courses`, `academic_terms`, `students`, `admissions`,
`interview_slots`/`interviews`, `enrollments`, `course_offerings`,
`instructor_assignments`/`course_instructors`, `study_plans`/
`study_plan_courses`, `program_requirements`/`prerequisite_groups`/
`prerequisite_group_items`, `transcripts`, `student_documents`,
`student_id_cards`.

Key invariants:
- `enrollments_enforce_prerequisites` trigger raises `PREREQUISITES_NOT_MET:`
  unless `service_role`; `unmet_prerequisites(student, course)` is the central
  evaluation function (grade thresholds, corequisites, min credits/standing).
- `enrollments_enforce_capacity` + `enrollments_sync_offering_count` enforce
  `course_offerings.capacity` and maintain `enrolled_count` at write time.
- `enrollments_bill` / `enrollments_unbill` auto-create/reverse the tuition
  invoice line on enrollment insert/drop; never rewrite an issued/partly-paid
  invoice.
- `admissions_protect_decision_fields`, `interview_slots_protect_fields`,
  `students_protect_sensitive_fields` block client tampering of
  decision-bearing columns.

**LMS — teaching, assessment, attendance**
`course_content`, `assignments`/`assignment_submissions`,
`course_grade_categories`, `class_sessions`, `attendance_records`,
`course_attendance_summary`, `lesson_progress`.
Invariant: `enforce_category_weight_total()` rejects grade-category weights
pushing a course total >100% (0.0001 tolerance).

**Exams & integrity**
`question_bank`, `exams`, `exam_sections`, `exam_questions`, `exam_attempts`,
`exam_attempt_questions`, `exam_answer_grades` (manual marks), `exam_results`,
`exam_violations` (soft-lockdown proctoring). `question_type` drives auto-grade
vs. human grading queue. Exams can demand MFA (`exams.requires_mfa`,
`exam_attempts.mfa_verified`).

**Requests, support, workflow**
`requests`, `request_transitions` (data-driven FSM: legal `(type, from, to)`
triples), `request_stage_definitions` (multi-stage SLA metadata),
`request_history` (immutable stage trail), `request_payments` (unique per
request), `support_tickets`/`support_ticket_messages` (with `internal_note`),
`print_jobs`, `notifications`.
Invariants: `requests_assert_transition` raises `ILLEGAL_TRANSITION:`;
`support_ticket_messages_touch` advances `last_activity_at`, recomputes ticket
status, notifies the requester; `claim_print_job()` uses `FOR UPDATE SKIP
LOCKED` + advisory lock for single-claim; idempotency partial unique indexes on
support tickets and print jobs.

**Finance**
`fee_items`, `fee_schedules`, `fee_export_log`, `fee_filter_presets`,
`invoices`, `invoice_lines`, `invoice_line_items`, `payment_records`,
`receipts`, `student_balances`, `payment_providers` (service-role only),
`payment_attempts` (unique `idempotency_key`), `payment_webhook_events`
(unique `(provider_code, event_ref)`).

Money rules:
1. `invoice_lines_recompute_totals` — `subtotal = SUM(line_total)`,
   `total = GREATEST(subtotal - discount, 0)`; totals never client-writable.
2. `payment_records_recompute_invoice` — derives `paid_amount` and
   `invoice_status` (paid/partial/overdue/issued; cancelled/draft sticky).
3. `settle_payment_attempt()` — sole path converting a gateway result into a
   `payment_records` row; advisory-locked; idempotent against terminal states.
4. `payment_attempts_protect_fields`, `payment_records_protect_fields` block
   post-write status/amount mutation.
5. Partial unique index `payment_records_one_pending_per_invoice` guarantees
   one pending on-site claim per invoice.

**CMS, media, communication**
`cms_pages` (bilingual, versioned `blocks jsonb`), `media_assets` (bilingual
alt text required), `knowledge_base`, `kb_documents`/`kb_chunks` (RAG corpus),
`email_templates`/`email_outbox`, `conversations`/`conversation_participants`/
`messages`, `ai_usage`, `ai_conversations`/`ai_messages`, `contact_messages`.
Invariants: `cms_pages_validate_blocks_media` walks block JSON and raises
`MEDIA_ASSET_NOT_FOUND`/`MEDIA_ASSET_MISSING_ALT`;
`protect_media_asset_ownership` makes `uploaded_by` immutable;
`private.is_published_media_reference()` gates anon media reads.

**Rooms & timetable**
`buildings`, `rooms`, `room_schedules`. Conflict detection (double-booking,
instructor clash, section clash) is app logic in `src/lib/timetable.ts`,
applied before write — not DB-enforced.

**Intake & preference allocation**
`instructor_applications` (generated `national_id_normalized`, competencies
array `CHECK array_length >= 1`), `instructor_application_files`,
`preference_rounds`, `preference_submissions`, `preference_items`.
Invariants: `preference_items_protect_outcome`;
`assert_preference_count_on_submit`; `preference_submissions_assert_transition`;
`allocate_preference_round()` runs whole-round allocation in one transaction
under an advisory lock, seats consumed against `course_offerings.capacity`;
`national_id_registry` enforces cross-table national-ID uniqueness.

### 3.2 Enums (27 types)

- `app_role`: `student, teacher, staff, trainer, company, super_admin,
  registrar, department_head, dean, student_affairs, exam_board, finance_staff`
  (12 values).
- `admission_status`: submitted → under_review → conditional_accept /
  final_accept / rejected; `admission_decision`: admit/reject/conditional;
  `offer_response`: accepted/declined.
- `content_type`: text/file/video/mixed. `question_type`: mcq_single,
  mcq_multi, true_false, short_answer, essay. `question_difficulty`:
  easy/medium/hard.
- `request_type`: document, grade_objection, grievance, scholarship, other;
  `request_status`: open, in_review, approved, rejected, closed.
- `interview_mode/status/result`, `email_status` (queued/sent/failed/skipped),
  `data_change_status`, `profile_change_field` (names, email, phone),
  `support_ticket_status/category/priority`, `print_job_status`,
  `payment_attempt_status`, `intake_status`, `competency_code` (management,
  marketing_sales, software_engineering, database_systems,
  networking_infrastructure), `intake_file_category`, and the three
  preference-round enums.
- `approval_requests.status` and `session_fingerprints.status` are deliberately
  text + `CHECK` so values can extend without an enum migration.

### 3.3 `private.*` SECURITY DEFINER helpers

All `STABLE SECURITY DEFINER SET search_path`, with `REVOKE ALL FROM PUBLIC,
anon` and `GRANT EXECUTE TO authenticated, service_role`. Purpose: bypass
RLS recursion by centralizing role/ownership checks so policies never query
`user_roles` directly.

- `has_role` — the atomic role check (public wrapper also exists).
- `is_member` — any assigned role → "provisioned user" gate.
- Role shortcuts: `is_registrar`, `is_registry_officer`, `is_support_agent`,
  `is_finance_staff`, `is_kb_manager`, `is_intake_reviewer`,
  `is_selection_officer`.
- Scoped checks: `is_instructor_of_course`, `is_enrolled_in_course`,
  `teaches_student`, `is_grader`, `can_grade_attempt`, `can_grade_course`,
  `is_conversation_participant`, `owns_attempt`, `owns_student_row`,
  `owns_preference_submission`, `preference_submission_is_editable`.
- `is_published_media_reference` — anon media visibility gate.
- `uuid_or_null` — IMMUTABLE regex cast for parsing course IDs from storage
  paths without raising.
- `match_kb_chunks` — vector similarity search over RAG chunks.

Public SECURITY DEFINER helpers include `set_updated_at()`, `handle_new_user()`
(creates profile + default `student` role on signup), `enforce_max_two_roles()`,
`assert_request_transition()`, `assert_approval_transition()`,
`touch_support_ticket()`, `recompute_invoice_totals()`,
`recompute_invoice_payment_state()`, `settle_payment_attempt()`,
`enforce_enrollment_capacity()`, `sync_offering_enrolled_count()`,
`bill_enrollment()`/`unbill_enrollment()`, `enforce_category_weight_total()`,
`validate_cms_blocks_media()`, the `protect_*` field guards, and
`allocate_preference_round()`.

### 3.4 RLS policy summary (204 policies)

- Every table: `ENABLE ROW LEVEL SECURITY` immediately after `CREATE TABLE` +
  matching `GRANT`s; grants match policies exactly.
- Self-scoped tables (`profiles`, `session_fingerprints`, `ai_usage`,
  `notifications`, `data_change_requests`): owner + privileged roles.
- Academic reference data: SELECT gated to `private.is_member(auth.uid())`;
  writes staff/super_admin only.
- `course_offerings`: finance staff, the course's instructor, or provisioned
  members when not `draft`; never anon.
- `enrollments`: student sees own; instructor sees taught courses;
  staff/registrar full; INSERT additionally gated by the prerequisites trigger.
- `requests`/`support_*`: requester + assigned agent + staff; `internal_note`
  excluded from requester feeds.
- Finance: students read own invoices/payments; finance staff manage;
  `payment_providers` service-role only.
- `media_assets`: authenticated read; anon only for `cms/%` paths referenced by
  a published page.
- `national_id_registry`, `payment_providers`: `FOR ALL TO service_role` only.
- Preference tables: owner-only edits while editable; officer roles manage.
- `kb_chunks`, `ai_messages`: RLS enabled with **zero policies on purpose** —
  reachable only via service role from the RAG engine.

### 3.5 Storage buckets

| Bucket | Access |
| --- | --- |
| `media` | SELECT: owner, staff/super_admin, published `cms/` (incl. anon via `is_published_media_reference`), `course/<id>/` for instructor/enrolled. INSERT: `cms/` staff-only; `course/<id>/` staff or that course's instructor. UPDATE/DELETE: owner or role+folder match. |
| `private-docs` | own folder or staff/super_admin (teacher blanket access revoked); INSERT own folder; DELETE own or super_admin |
| `avatars` | owner or staff/super_admin reads; writes own folder only |
| `submissions` | student writes own folder; reads by owner, teacher/staff/super_admin |

`src/lib/media-access-guards.ts` is a pure, testable mirror of the `media`
bucket policies — the DB policies remain the real boundary.

### 3.6 Realtime publication

Current membership: `messages, conversations, notifications, enrollments,
requests, request_history, attendance_records`. Financial tables (`invoices`,
`payment_records`) were explicitly **removed** — financial state is never
fanned out to subscribers.

### 3.7 Other invariants

- Partial unique idempotency indexes: support tickets, print jobs, payment
  attempts, webhook events.
- `idx_request_payments_request`: at most one payment row per request.
- `session_fingerprints.token_hash` unique.
- Convention: no `CHECK` constraints for time-dependent rules — triggers only.

---
## 4. Server logic

### 4.1 Server functions by module (`*.functions.ts`)

All use `createServerFn`. Financial/grade/onsite-payment/MPA mutations use
`requireBoundSession`; everything else authenticated uses `requireSupabaseAuth`;
`contact` and `locale` are public.

| Module | Functions (purpose) |
| --- | --- |
| `admin` | recordAudit, setUserRole (max-2-roles enforced), generateTranscript |
| `admissions-audit` | listAdmissionsAudit (filterable audit trail reader) |
| `admissions-workflow` | interview slots CRUD, bookInterviewSlot, completeInterview, cancelInterview, decideAdmission, respondToAdmissionOffer |
| `attendance` | markable offerings, sessions CRUD, roll-call sheet load/save, offering + student reports |
| `bulk` | CSV import (students/courses/enrollments), roster/gradebook export, export targets — all audited in `fee_export_log` |
| `calendar` | getCalendar — unified aggregation of sessions/deadlines/exams/milestones |
| `cms-blocks` | saveCmsBlocks, getCmsBlocks, registerMediaAsset, updateMediaAsset, listMediaAssets |
| `contact` | submitContactMessage (public, rate-limited 5/hr) |
| `courses` | getCourseOverview — single-call course page assembly |
| `curriculum` | program requirements + prerequisite CRUD, getDegreeAudit, getEnrollmentEligibility, enrollWithPrerequisiteCheck |
| `dashboard` | getDashboard — role-driven widget aggregation |
| `exams` | openExamAttempt, logExamViolation, submitExamAttempt, voidExamAttempt, clearExamFlags |
| `fees-exports` | logFeeExport, listFeeExports, filter presets CRUD |
| `fees` *(bound)* | createInvoice, issueInvoice, cancelInvoice, recordPayment, getStudentFees |
| `gdpr` | exportMyData, requestAccountErasure, executeErasureRequest |
| `grading` *(bound)* | gradeExamAnswer, gradeAssignmentSubmission, releaseAssessmentGrades, recomputeCourseTotals, releaseFinalGrades, setSpecialGrade |
| `id-cards` | list/get/issue/revoke cards, single + bulk PDF, print jobs |
| `intake` | submitInstructorApplication, queue listing, decideInstructorApplication, amIIntakeReviewer |
| `locale` | getRequestLocale — reads `piu.locale` cookie (public) |
| `messaging` | findChatParticipant — PII-minimized email→participant lookup |
| `mfa` | syncMfaState, issueRecoveryCodes, redeemRecoveryCode, startExamAttempt, unlockExamAttempt |
| `mpa` *(bound)* | proposeApproval, decideApproval, cancelApproval, listApprovals |
| `mufadala` | preference rounds CRUD, ranked list save/submit/withdraw, decidePreferenceSubmission, allocatePreferenceRound |
| `onsite-payments` *(bound)* | declareOnsitePayment, withdraw, listPending, confirm, reject |
| `payments` | ShamCash checkout/attempts/reconcile/webhook events — feature-flagged off |
| `pdf-docs` | transcript/invoice/receipt/roster PDF documents, emailFeeDocument |
| `proctoring` | getProctoringOverview, getAttemptIntegrity |
| `profile-changes` | create/cancel/decide/list locked-identity-field change requests |
| `rate-limit` | guardAuthAction, guardUpload — client pre-checks |
| `requests-workflow` | submitRequest, decideRequest, assignRequest, escalateOverdueRequests, getRequestWorkflow |
| `search` | globalSearch across domain tables |
| `security-audit` | listSecurityAudit, securityAuditSummary, acknowledgeSecurityAlert |
| `security-events` | reportSecurityEvent, readSecurityMetrics — sink for denied-permission events |
| `seed-demo` | one-shot demo dataset builder |
| `session-binding` | middleware `requireBoundSession`, fn `confirmSessionStepUp` |
| `student-record` | getStudentRecord, getMyStudentId |
| `support` | ticket list/get/open/reply/triage |
| `timetable` | buildings/rooms CRUD, offerings, timetable, schedule preview/save, room usage |

### 4.2 Server modules (`*.server.ts`) — highlights

- **ai-gateway.server** — Lovable AI Gateway client (`embedTexts`, `embedOne`,
  `streamChatCompletion`); the key never leaves the server.
- **rag-engine.server / rag.server** — the entire in-house RAG pipeline (see
  §5.6 and §8g).
- **admissions-workflow.server** — interview booking + decisions; reads via the
  caller's RLS client, privileged writes via admin after explicit role check.
- **intake.server** — ownership from session not payload; national-ID
  uniqueness enforced by the DB constraint (no TOCTOU race).
- **mufadala.server** — round CRUD; allocation delegated to
  `allocate_preference_round()` under advisory lock.
- **onsite-payments.server** — trust/attestation model: student declares,
  finance confirms; confirmation re-validates against the invoice's *current*
  outstanding and moves `pending→confirmed` via conditional update
  (double-confirmation race loses); `confirmed_by/at` audit fields.
- **payments.server** — idempotent checkout via client UUID + unique
  `idempotency_key`; settlement only via `settle_payment_attempt`.
- **course-access.server** — per-course teacher scoping; a `teacher` can never
  grade a course they don't teach.
- **pdf-docs.server** — pdf-lib rendering (transcript/invoice/receipt/roster);
  money pinned to `en-US` digits in documents.
- **gdpr.server** — export reads the caller's bundle under RLS; erasure
  (staff-gated) anonymizes the profile, nulls national IDs, deletes registry
  entries, sessions, MFA codes, notifications, AI history, and owned storage
  objects — each step individually try/caught, one audit row at the end.
- **email.server** — single seam for outgoing email; always writes
  `email_outbox`; sends only when `RESEND_API_KEY`+`EMAIL_FROM` configured,
  else `status: skipped`.
- **rate-limit.server** — single rolling-window limiter; every throttled
  action writes one service-role ledger row; `hashSubject` SHA-256 keys so raw
  emails aren't stored. Buckets: `ai.ask` 10/60s, `auth.sign_in` 8/5min,
  `auth.sign_up` 5/60min, `auth.recovery` 4/60min, `auth.magic_link` 5/60min,
  `auth.mfa` 10/5min, `storage.upload` 40/10min + 200MB bytes cap,
  `admissions.*` (slot booking, cancel, offer response, decision),
  `gdpr.export` 3/hr, `gdpr.erasure` 3/day, `fees.onsite_declare` 6/hr,
  `messaging.lookup` 20/10min, `contact.submit` 5/hr.

### 4.3 Pure engines (isomorphic, unit-tested)

- **grading.ts** — letter scale (A+ ≥95 … D ≥50, else F), grade points
  (A+/A=4.0 … F=0), special codes `I/P/NC/AU` excluded from GPA; `courseTotal`
  averages graded items per category and renormalizes weights when categories
  have no graded work; `gpa` is credit-weighted and tracks earned credits.
- **curriculum.ts** — `evaluatePrerequisites` (completion + min-grade,
  corequisite-in-progress, all/any group logic, min credits/standing shortfalls;
  verdicts `ok/not_taken/in_progress/grade_too_low`); `buildDegreeAudit`
  per-requirement status rolled up by category.
- **attendance-calc.ts** — present/absent/late/excused; late counts as
  attended, excused removed from denominator; `ABSENCE_THRESHOLD = 0.25`
  at-risk rule.
- **session-binding.ts** — drift decision table (see §5.2).
- **cms-blocks.ts** — block document schema v1.0.0: hero, rich_text, image,
  list, cta (href restricted to `/`, `http(s)://`, `mailto:`, `tel:`);
  `parseDocument` never throws (falls back to empty).
- **site-search.ts** — public search index + Arabic-aware matching: diacritic/
  tatweel stripping, letter folding (أإآ→ا, ىي→ي, ة→ه), full Arabic→Latin
  transliteration (longest-match digraphs), vowel-stripped skeletons, and a
  hardcoded bilingual ALIASES bridge.

### 4.4 API routes

- **`/api/rag/$`** — dispatcher to `handleRagRequest`. Path allow-list
  (`/chat`, `/conversations[/:id]`, `/knowledge-base/documents[...]`); bearer
  verified against Supabase; roles read via a second RLS-scoped client (never
  trusted from payload); `/knowledge-base*` requires
  `staff|super_admin|teacher|trainer`; injection pre-filter before any model
  call; SSE streaming; conversation ownership re-verified before append.
- **`/api/public/payments/shamcash`** — live while `FEATURE_FLAGS.onlinePayments`
  is `true` (current setting); with the flag `false` it returns
  `503 {error:"provider_disabled"}` before touching DB/secret. When enabled it
  requires `SHAMCASH_WEBHOOK_SECRET`, HMAC-SHA256 over `timestamp.rawBody` via
  constant-time compare, fresh-timestamp check, dedupe via
  `payment_webhook_events`, settlement only via `settle_payment_attempt`.

### 4.5 Zod schema modules

`admissions` (ComprehensiveAdmissionSchema + wizard steps), `admissions-workflow`,
`attendance`, `curriculum`, `fees` (invoice/payment/onsite payloads), `id-cards`,
`intake` (national-ID normalize, file descriptors, competencies), `mpa`
(action registry + payload map + state helpers), `mufadala`, `payments`,
`profile-changes`, `rag` (`ChatMessageInput` 1–4000 chars + `detectInjection`),
`security-events` (discriminated union media/realtime), `support`, `auth`,
`cms`, `contact`, `profile`, `requests`, `academics`.

---

## 5. Security architecture

Doctrine: **the database is the last line of defence.** UI and Worker checks
are convenience; every meaningful restriction is re-enforced by RLS,
SECURITY DEFINER functions/triggers, and service-role-only tables.

### 5.1 Authentication pipeline

- Email/password + magic link + recovery only; OAuth documented but not wired.
- Sign-in: Zod → `guardAuthAction` rate limit → `supabase.auth.signInWithPassword`
  (password never touches this repo) → AAL read via
  `mfa.getAuthenticatorAssuranceLevel()` → navigation blocked until
  `user && !mfaChallengeRequired`.
- Sessions in localStorage (browser only); protected routes are a client-side
  gate (`_authenticated/route.tsx` redirects to `/auth?redirect=…` with a
  sanitized same-origin path) because the Worker cannot read localStorage.
- Bearer attached to every RPC by `attachSupabaseAuth`; server identity from
  `claims.sub` only.
- MFA/TOTP via Supabase Auth native factors; `profiles.mfa_enabled` is
  display-only (trigger reverts non-service writes); recovery codes hashed,
  single-use, rate-limited.
- Exams can demand MFA; `startExamAttempt`/`unlockExamAttempt` gate on it.

### 5.2 Session anomaly detection (session binding)

- Fingerprint = SHA-256(access token), SHA-256(user-agent), IP prefix
  (`/24` IPv4, `/48` IPv6) — deliberate minimization, tolerant of NAT roaming.
- Privileged tier: super_admin, staff, registrar, finance_staff, teacher,
  student_affairs, exam_board, department_head, dean.
- Decision table: revoked → revoke; UA mismatch → **revoke** unconditionally
  (`user_agent_drift`); IP change on privileged tier → **step_up**
  (`forbidden:requires_mfa`); IP change on standard tier → tolerated, prefix
  refreshed.
- Client side: `src/router.tsx` QueryCache/MutationCache `onError` →
  `handlePossibleStepUp` → global `SessionStepUpDialog` (never signs out).
- `rebindSession` requires a genuine AAL2 session **and** matching UA hash — a
  different browser cannot regain trust with a TOTP code.
- All outcomes audited: `session.revoked`, `session.step_up_required`,
  `session.step_up_verified`.

### 5.3 RBAC

- Roles live **only** in `user_roles` (never on `profiles`) — 13-role enum: student, teacher, trainer, staff, company, super_admin,
  admin, registrar, department_head, dean, student_affairs, exam_board,
  finance_staff. Each operational role gets its own dashboard without the
  umbrella `staff` role; `company` is reserved and gets an empty view.
- **2-role maximum enforced twice**: app layer in `setUserRole`
  (`max_two_roles`) and DB trigger `enforce_max_two_roles()`.
- Role checks through `private.*` helpers to avoid recursive RLS; `anon`/
  `PUBLIC` EXECUTE revoked; a missing `authenticated` grant silently empties
  pages (known SPOF).

### 5.4 RLS & grants doctrine

Seven rules: own-row via `auth.uid()` never client-supplied id; course-scoped
teacher access; config tables authenticated/service-role; anon limited to
published CMS safe columns; internal notes hidden from ticket owners;
write-own ≠ read-own; grants match policies exactly.

### 5.5 Media/storage security

Four private buckets, no public URLs; folder grammar `cms/…` (staff write) and
`course/<uuid>/…` (staff or that course's instructor); `media-access-guards.ts`
mirrors policies in pure TS for early refusal + audit (`security.media.denied`
events feed the security-audit page); bilingual alt text enforced by trigger
before a CMS page may reference an asset.

### 5.6 RAG security

- Path allow-list, bearer auth, role gate for knowledge-base writes —
  server-enforced, not hidden-UI.
- **Injection pre-filter**: zero-width/bidi stripping, ~20 English/Arabic
  jailbreak patterns, base64/hex blob (≥400 chars) rejection. Blocks write
  `ai.injection_blocked` audit rows (rule id + 280-char excerpt); caller sees
  only generic `invalid_input`; an audit-write failure never lets the message
  through.
- Rate limit `ai.ask` 10/60s/user. Browser never learns gateway details
  (`ragApi.ts` hard-codes `/api/rag`).
- **Grounding boundary**: no student academic/financial data is ever injected
  into prompts — deliberate PII isolation.
- `kb_chunks`/`ai_messages` zero-policy RLS; conversations owner-scoped (404
  for non-owners), GDPR-deletable.

### 5.7 Multi-party authorization (MPA)

Three high-blast-radius actions: `role.bulk_grant` (super_admin),
`grades.release_final` (super_admin/registrar/exam_board), `invoice.cancel`
(super_admin/finance_staff). Payload validated at proposal; **initiator ≠
approver** enforced; 48h expiry; approval claimed via conditional
`UPDATE … WHERE status='pending'` (concurrency-safe); execution runs with
service role; full lifecycle audited. UI: `ApprovalQueue.tsx`.

### 5.8 Rate limiting & audit logging

Rolling-window limiter with service-role-only ledger (§4.2). Audited mutations
include role grants/revokes, identity decisions, grade release, enrollment
overrides, request-stage decisions, invoice/payment changes, ID card
issue/revoke, CMS publishing, MPA lifecycle, GDPR export/erasure, and on-site
payment declare/confirm/reject. The `/security-audit` page (staff/super_admin)
offers paginated filtering, daily-series charts, top denial reasons, and
acknowledgement that appends an immutable row rather than mutating the alert.

### 5.9 Immutable-field triggers

`protect_profile_identity_fields`, `protect_profile_mfa_flag`,
`students_protect_sensitive_fields` (user_id, student_number,
admission_status, national_id, phone, enrolled_at),
`admissions_protect_decision_fields`, `interview_slots_protect_fields`,
`payment_attempts_protect_fields`, `payment_records_protect_fields`,
`preference_items_protect_outcome`, `protect_media_asset_ownership`.
`self-service-guards.ts` diff-checks patches against the same field lists
before they reach Postgres — early refusal + audit; the trigger is the truth.

### 5.10 GDPR / privacy

- **Export (Art. 15/20)**: bundle read as the caller under RLS, rate-limited
  3/hr, audited.
- **Erasure (Art. 17)**: request workflow (one pending per user, 3/day);
  staff-gated execution anonymizes profile, deletes registry/session/MFA/
  notification/AI/storage data; academic/financial records retained per
  statute; `auth.users` deletion is a manual DBA step.
- Retention policy: rate_limit_events 30d, session_fingerprints 90d,
  notifications 12mo, audit_log 7yr, email_outbox 12mo, admissions files 5yr,
  finance ≥7yr. The telemetry, session, notification and email windows are
  enforced by the `retention_prune` job on the daily
  `/api/public/ops/cron?tick=daily` tick (`RETENTION_DAYS` in
  `src/lib/ops-jobs.server.ts`), under a `job_leases` lease and recorded in
  `job_runs`. Notifications and email of a subject under an active legal hold
  are kept; queued email is never pruned. Whether the scheduler is actually
  calling the tick is an operations check: look for recent `retention_prune`
  rows in `job_runs`.
- National IDs are encrypted at the application layer (AES-256-GCM, bound to
  the row, versioned keys rotated by the `national_id_key_rotation` job); no
  plaintext column remains. Reads are logged in `national_id_access_log`, and
  uniqueness is enforced through the keyed hash in `national_id_registry`.
- Audit metadata is redacted twice: in the browser (`redactAuditMetadata`)
  and by the `audit_log_redact_metadata_trg` trigger (password, token,
  secret, national_id, authorization, … and identifier-length digit runs).
- Open gap: no cookie-consent surface.

### 5.11 Payments freeze & on-site attestation

`FEATURE_FLAGS.onlinePayments = false` freezes every ShamCash entry point.
Replacement: on-site attestation — a student declaration is only a claim; RLS
bounds it to own pending rows within current outstanding; the partial unique
index guarantees one pending claim per invoice; confirmation re-reads current
invoice state and records `confirmed_by/at`; every step audited.

---

## 6. Pages & navigation

### 6.1 Public routes (SSR, `PublicShell`, per-route `head()`)

| Path | Purpose |
| --- | --- |
| `/` | Landing: hero, "PIU Difference", pathway steps, live catalog stats (anon count query), news strip, accreditation teaser |
| `/about` | Vision/mission/goals + merged `#accreditations` and `#faqs` anchors, FAQPage JSON-LD |
| `/accreditations`, `/faqs` | Permanent redirects into `/about` anchors |
| `/admissions-info` | Steps, age-based tracks, cycles, scholarships |
| `/apply` | Applicant landing; role toggle student/instructor; embeds `AdmissionWizard` / `InstructorIntakeForm` after account creation |
| `/contact` | Directories + rate-limited contact form → `contact_messages` |
| `/news` | Published CMS posts (`slug LIKE 'news-%'`) |
| `/programs-info`, `/programs-info/$programId` | College/level filter UI (URL search params) + per-college detail (`notFound()` on bad slug) |
| `/privacy`, `/terms` | Bilingual legal content (GDPR-aligned) |
| `/auth` | signin / signup(→`/apply`) / forgot / magic-link + MFA challenge |
| `/reset-password` | Recovery completion, `noindex` |
| `/sitemap.xml` | Server-rendered XML sitemap |

### 6.2 Authenticated routes (under the `_authenticated` gate)

Gate (`_authenticated/route.tsx`): resolves Supabase session + AAL state;
unauthenticated → redirect to `/auth?redirect=<sanitized path>`; renders
`AppSidebar` + `AppHeader` + `<Outlet/>` only when authenticated.

- **Overview**: `/dashboard` (role-driven widgets), `/calendar` (unified events;
  mobile agenda list).
- **Academic**: `/admissions` (staff/super_admin/student decision workflow),
  `/admissions-audit` (staff/super_admin), `/students` + `/students/$id`
  (staff/super_admin/teacher), `/teachers`, `/programs`, `/faculties`,
  `/courses` + `/courses/$courseId`, `/enrollments`, `/course-selection`
  (Mufadala), `/curriculum` (degree audit).
- **Learning**: `/learning` (progress bars, video resume), `/assignments`,
  `/exams` (MFA-gated start), `/grading` + `/gradebook` (teacher/staff),
  `/attendance` (roll call + roster PDF), `/timetable`, `/proctoring`.
- **Services**: `/requests` (stage timeline), `/support`, `/id-card` (student),
  `/id-cards` (staff/registrar/student_affairs bulk), `/fees`,
  `/fees-exports`, `/documents` (transcripts), `/notifications`, `/messaging`,
  `/assistant` + `/assistant/$conversationId`.
- **Admin**: `/cms`, `/reports`, `/bulk` (CSV import/export), `/analytics`,
  `/administration` (super_admin: roles, instructor queue, approval queue,
  profile-change review), `/security-audit`, `/knowledge-base`, `/settings`
  (GDPR self-service).

Sidebar visibility is role-filtered client-side (`hasAnyRole`); server
functions re-enforce authorization. Mobile sidebar shows only `overview` +
the active section behind a "show more" toggle.

### 6.3 UX patterns

Wizards (`/apply`, `/course-selection`), paginated tables with
`keepPreviousData` + URL-param pagination, decision queues, chart dashboards
(recharts), PDF generation/download/preview, SSE chat with Stop/Regenerate,
`RouteError`/`RouteNotFound` on every route.

---

## 7. UI/UX & internationalization

### 7.1 Design system

- Tailwind v4, config-free (`@theme inline` in `src/styles.css`); semantic
  tokens only — no hardcoded color utilities in components.
- Brand palette: Deep Royal Blue `#003366` primary, Academic Red `#CC0000`
  destructive; public-site surfaces use navy/gold/cream (`#0b1226`, `#c9a84c`,
  `#f6f4ef` …).
- Typography: Cairo (Arabic/display) + Roboto (Latin body), loaded via `<link>`
  in root head; per-direction font-metric normalization so toggling language
  never shifts vertical rhythm.
- Radius scale derived from `--radius: 0.625rem`; class-based dark mode with
  WCAG fixes (destructive foreground flipped for 3.9:1 → ~5.6:1 contrast;
  accent recolored to avoid red-on-calendar clashes).

### 7.2 i18n & RTL

- Default locale `ar` (RTL), supported `en`; detector order cookie →
  localStorage only (SSR Arabic markup never mismatches).
- Locale resolved server-side (`locale.functions.ts`), applied pre-paint by
  `I18nProvider`; `DirectionSync` keeps `<html lang/dir>` in sync;
  `persistLocale()` writes cookie + localStorage.
- Catalogs: `ar.json` / `en.json`, 2,782 lines each, domain-namespaced; both
  updated together.
- Logical-properties-only rule enforced by custom ESLint (`ms-/me-/ps-/pe-/
  start-/end-`); `src/components/ui` exempt as vendored shadcn.
- `useDirection()` mirrors directional icons (arrows/chevrons swap; clocks and
  downloads do not); `.force-ltr` pins numeric/Latin cells LTR inside RTL pages.
- Money/documents pin Western digits (`en-US`) for financial PDFs; UI numbers
  use `Intl.NumberFormat(locale)`.

### 7.3 Component library

`DataState` (loading/empty/content switch) + `TableSkeleton`/`ListSkeleton`/
`CardSkeleton` (aria-busy, aria-live), `EmptyState` (+ `NoStudentRecordState`
with CTAs), `PageHeader`, `AppBreadcrumbs`, `Pagination` (URL-driven),
`FileUpload`, `PdfDownloadButton`/`PdfPreviewDialog`, `RichText`,
`LessonVideo` (signed-URL native `<video>` with range seeking + throttled
position save), `GlobalSearch`, `SiteSearchDialog`, `StageTimeline`,
`LanguageToggle`, `ThemeToggle`, `NotificationBell`, `AccountMenu`.

### 7.4 Accessibility & responsive

Single `<h1>` per page, landmark regions, Radix focus traps, status always
color + label, DB-enforced bilingual alt text, skeletons with accessible text,
mobile agenda view for calendar, dual-direction QA for charts/tables/grids.

---

## 8. End-to-end user flows

**(a) Applicant** — `/apply` → account → `AdmissionWizard` (react-hook-form +
Zod, step pills) → `students` row (`APP-<ts>` number, `submitted`) +
`admissions` row + `student_documents` uploads → staff schedule interview
(`admissions-workflow`) → decision (`decideAdmission`, protected fields) →
offer response → enrollment by staff (`enrollWithPrerequisiteCheck`) → learning
access derives purely from the `enrollments` row.

**(b) Instructor intake** — 5-step `InstructorIntakeForm` (identity, required
docs, optional docs, competencies, review) with manifest validation →
`submitInstructorApplication` re-validates server-side, national-ID uniqueness
via `national_id_registry` constraint → `InstructorApplicationQueue` review →
approval grants the `teacher` role via audited `setUserRole`.

**(c) Student learning** — dashboard → Mufadala course selection (one ranked
list per round; `allocate_preference_round` awards highest-ranked passing
offering with a free seat, one transaction, advisory lock) → enrollment →
`/courses/$id` overview (`resolveCourseAccess` = staff | instructor |
enrolled) → lessons with `lesson_progress` + video resume → exams
(`openExamAttempt` checks window + enrollment + MFA; violations via
`useProctor`; auto-grade vs. human queue; void/clear-flags audited) → grades
released via `releaseAssessmentGrades`/`releaseFinalGrades` (MPA for finals),
hidden until release.

**(d) Finance** — enrollment auto-bills invoice lines; totals recomputed by
triggers. Payment: student `declareOnsitePayment` (claim only) → finance queue
`confirmOnsitePayment`/`rejectOnsitePayment` → receipt PDF (`RCP-YYYY-XXXX`),
emailable via `emailFeeDocument`. Online ShamCash checkout is live (`FEATURE_FLAGS.onlinePayments = true`, live credentials).

**(e) Requests/service desk** — single-step `submitRequest` (+ attachment) →
data-driven FSM (`request_transitions`) with per-stage `canActOnStage`,
auto-escalation of overdue items, `StageTimeline` visualization, realtime
refresh; support tickets with internal notes hidden from requesters.

**(f) CMS** — `BlockEditor` (add/move/patch/delete blocks, live Zod validation,
server re-parses regardless) → media via `registerMediaAsset` + bilingual alt
enforcement → publish → public pages render via `useCmsPage`.

**(g) AI assistant** — `/assistant` streams via `/api/rag/$`: auth → role gate
→ Zod + injection filter → rate limit → `embedOne` → `kb_search` (cosine, top
6, ≥0.2) → `gemini-2.5-flash` SSE with last-8-message history → citations in
the terminal `done` frame as collapsible Sources; conversations persisted
owner-scoped; explicit "I don't know" fallback; Stop/Regenerate UX; typed
`RagApiError` surfacing. KB admin at `/knowledge-base`: upload/paste, chunk
(~1800 chars, 200 overlap), embed, transactional re-index.

**(h) Admin** — `/administration` (roles ≤2, instructor queue, MPA approval
queue, profile-change review), `/bulk` (CSV round-trip with per-row results,
BOM-prefixed for Excel/Arabic, everything logged to `fee_export_log`),
`/security-audit` (charts + filters + acknowledge), `/admissions-audit`.

---

## 9. Feature catalogue (status)

| Feature | Status |
| --- | --- |
| SIS: students, programs, faculties, terms, transcripts | Live |
| Admissions pipeline + interviews + audit trail | Live |
| Instructor intake + national-ID registry | Live |
| Enrollment with prerequisite engine + capacity triggers | Live |
| Mufadala ranked preference allocation | Live |
| LMS content, assignments, lesson progress, video resume | Live |
| Exams: attempts, proctoring flags, MFA gating, grading queues | Live |
| Gradebook, weighted grading, GPA, release workflow (MPA on finals) | Live |
| Attendance roll call + reports + 25% at-risk rule | Live |
| Timetable + rooms (app-level conflict detection) | Live |
| Requests FSM + support desk + SLAs | Live |
| Invoices, on-site payment attestation, receipts, exports | Live |
| ShamCash online checkout | **Live** (feature flag on, live credentials) |
| CMS blocks + media library + public site | Live |
| AI assistant (in-house RAG, pgvector, streaming) | Live |
| Knowledge-base management | Live |
| MFA/TOTP + recovery codes + session anomaly step-up | Live |
| MPA dual control | Live |
| GDPR export + erasure workflow | Live (retention pruning pending) |
| Bulk CSV import/export | Live |
| Security audit + admissions audit dashboards | Live |
| ID cards (CR80 PDF, bulk print jobs) | Live |
| Bilingual RTL/LTR site + transliteration-aware search | Live |

## 10. Testing, operations, known gaps

- **Tests**: 386 total (377 passed, 9 skipped, 35 files) — engines, guards,
  schemas, MPA, realtime guards, pagination, site search, session binding.
  Playwright e2e: public, authenticated, journeys.
- **CI**: `.github/workflows/ci.yml` — lint, typecheck (incl.
  `check-workflow-nulls.sh` strict-null gate), unit tests.
- **Observability**: audit_log + security-audit dashboard, `x-correlation-id`
  propagated into server logs, `job_runs` and `audit_log`, and ops alerting
  from the cron jobs; no third-party APM.
- **Open gaps**: no OAuth providers wired; video has no CDN/adaptive
  streaming (out of contract). Room-schedule conflicts are enforced in both
  app code and the `room_schedules_conflict_guard` trigger. The DB-level
  authorization suite (`src/lib/db-authz.live.test.ts`, 12 tests) only runs
  with `RUN_DB_AUTHZ=1` and live credentials; otherwise its tests report as
  skipped.
- **Reference docs**: `docs/01-architecture.md` … `docs/08-payments-shamcash.md` (per-domain source of truth) and `docs/system-bible/` (13-chapter
  onboarding pack with runbooks and a 4-week study plan).
