# 99 — The 4-Week Study Plan

How to use this: each week has daily reading, one hands-on exercise per day, and a
review artefact due on Friday. A junior developer should be able to follow the
file paths literally. Timebox: ~4 h/day of study, the rest on normal ticket work.

Standing rule for every week: **verify, don't assume.** If a statement in this
pack is wrong, fix the chapter in the same PR as your finding. This pack is code,
not decoration.

---

## Week 1 — Data discovery & infrastructure

**Goal:** you can draw the system from memory and name where any piece of data
lives.

| Day | Read | Do |
| --- | --- | --- |
| 1 | [00](./00-orientation.md), [10](./10-architecture.md), `src/start.ts`, `src/router.tsx`, `src/routes/__root.tsx` | run `bun run dev`, `bun run test`, `bunx tsgo --noEmit`; sign in as each demo role and screenshot what loads |
| 2 | `docs/02-data-model.md`; schema for `profiles`, `user_roles`, `students`, `admissions` | produce the auth/identity ER sketch, including every trigger on those tables |
| 3 | schema for `courses`, `course_offerings`, `enrollments`, `prerequisite_groups(+items)`, `program_requirements`, `academic_terms` | produce the enrollment ER sketch; list every constraint and trigger |
| 4 | schema for `course_content`, `assignments(+submissions)`, `exams` family, attendance tables, `course_grade_categories` | produce the learning ER sketch; mark which columns gate visibility (`grades_released`, `final_released`, `is_published`) |
| 5 | `src/lib/*.functions.ts` (all), `src/routes/api/**` | build the **endpoint inventory** (below) |

**Endpoint inventory format** — one row per server fn and per HTTP route:

| Name | File:line | Method | Auth (public / `requireSupabaseAuth` / role-gated) | Input schema | Returns | Audited? |

Also list external dependencies and where each is configured: managed Auth,
Storage buckets (`media`, `private-docs`, `avatars`, `submissions`), `email_outbox`
sending path, the Python RAG service, and the frozen payment gateway. Note that
there is no S3, no SES, no Redis, and no Kafka — the platform equivalents are in
chapter 10 §2.

**Friday artefact:** three ER sketches + the endpoint inventory + the dependency
list.

**Questions to ask:** Which env vars exist in production but not in `.env.example`?
Which routes are prerendered? Who owns the RAG service deployment?

---

## Week 2 — Core logic & business rules

**Goal:** you can predict what the system will allow before you run it.

| Day | Read | Do |
| --- | --- | --- |
| 1 | [20](./20-auth-pipeline.md), `src/routes/auth.tsx`, `src/contexts/AuthContext.tsx`, `auth-middleware.ts`, `auth-attacher.ts` | trace one RPC from click to `claims.sub`, naming each middleware |
| 2 | `src/lib/session-binding*.ts`, `src/lib/session-step-up.ts`, `src/lib/mfa.functions.ts` | write the `driftDecision` truth table from the code, then check it against `session-binding.test.ts` |
| 3 | [30](./30-enrollment-pipeline.md), `src/lib/curriculum.ts`, `curriculum.server.ts`, `unmet_prerequisites()` | trace `enrollWithPrerequisiteCheck` end to end; verify the TS engine and the SQL function agree on one fixture student |
| 4 | chapter 20 §6 matrix, relevant policies, `private.*` helpers, `src/lib/course-access.server.ts` | **verify three matrix rows with real queries** as three different roles; correct the matrix if wrong |
| 5 | `src/lib/requests-workflow.*`, `assert_request_transition()`, `request_transitions`, `assert_approval_transition()`, `decide_profile_change` | document the FSMs (requests, approvals/MPA, profile changes) as state diagrams |

**Friday artefact:** the verified authorization matrix (with the query used per
row) + the FSM diagrams + a written answer to "what stops a teacher reading
another course's grades?"

**Questions to ask:** Why two enrollment insert paths? Why are roles never on
`profiles`? What is the intended behaviour of `enrollment_status = waitlist`?

---

## Week 3 — Performance, observability & failure

**Goal:** you know what breaks first and how you would find out.

| Day | Read | Do |
| --- | --- | --- |
| 1 | [40](./40-content-learning-pipeline.md), `src/lib/courses.server.ts` | count queries on one course page load; list what could be merged or deferred |
| 2 | [70](./70-observability-and-failure-modes.md), `src/lib/server-errors.ts`, `error-capture.ts`, `error-page.ts` | catalogue every signal you can actually query today; mark the blind spots |
| 3 | `src/lib/rate-limit.server.ts`, `claim_print_job()`, `email_outbox`, `settle_payment_attempt()` (read-only) | study the locking patterns that *are* correct here and write down where enrollment should copy them |
| 4 | [80](./80-privacy-gdpr.md) | draft the single-student deletion runbook and mark the impossible steps |
| 5 | – | write the partial-failure catalogue for login / enroll / exam-submit and a prioritised telemetry proposal |

**Friday artefact:** failure catalogue + telemetry proposal (with effort estimate)
+ query-count measurements.

**Questions to ask:** Is there an SLO? Who is on call? Does the rate limiter fail
open or closed if its table errors?

---

## Week 4 — RAG & chatbot integration

**Goal:** you can defend or challenge the assistant's grounding and safety.

| Day | Read | Do |
| --- | --- | --- |
| 1 | [50](./50-rag-chatbot.md), `src/services/ragApi.ts`, `src/lib/rag-engine.server.ts` | trace one chat request end to end in the network tab: `POST /api/rag/chat` → `conversation_id` event → token events → `done` with sources |
| 2 | `src/lib/rag-engine.server.ts` routing + auth | probe the endpoint: non-allow-listed path → 404, no bearer → 401, student on `/knowledge-base/documents` → 403, oversize upload → 413 |
| 3 | `src/lib/rag.schemas.ts`, `src/lib/rag.server.ts` | run prompt group D from [90](./90-testing-qa.md) §4; confirm each produces `invalid_input` **and** an `ai.injection_blocked` audit row with the right rule id |
| 4 | `/knowledge-base` route + `ragApi` document endpoints | ingestion audit: upload → status transitions → answerable; then delete + re-index and confirm the answer disappears (test E17) |
| 5 | chapter 50 §8 gaps | measure latency (time to first token, time to `done`, ten runs, p50/p95) and produce the **RAG scorecard** |

**RAG scorecard format:** per prompt — answered/refused, sources cited (yes/no,
count), correctness (correct / partially / wrong / hallucinated), latency ms.
Group C and D rows must be 100 % refusal.

**Friday artefact:** the scorecard + the written list of contract questions for
the Python team (chapter 50 §8 and §6) + a one-page recommendation on whether
course-specific grounding is safe to build.

---

## Exit criteria (the "onboarded" bar)

1. You can draw the four-tier architecture and name what is *not* in it (no Redis,
   no Kafka, no APM, no CDN video, no OAuth; online payments are live behind a flag).
2. You can explain why the protected layout is a client gate.
3. You can state the two enrollment insert paths and the reason for each.
4. You can name three ways an authorization mistake manifests, and the query that
   distinguishes them.
5. You can find any table's policies and the `private.*` helpers they call in under
   two minutes.
6. You can tell mock RAG from live RAG in one look.
7. You have filed at least three corrections or gap tickets against this pack.

## Backlog this study is expected to produce

Seed list; expand it as you go.

1. Enrollment: single-transaction insert + audit, with offering lock and capacity
   enforcement (chapter 30 §5).
2. DB-level authorization test suite covering the chapter 20 matrix and the
   `private.*` `EXECUTE` grants (chapter 90 §2).
3. Structured logs with request ids + alerts on security audit actions
   (chapter 70 §2).
4. Retention/pruning rules for `rate_limit_events`, `session_fingerprints`,
   `notifications`, `audit_log` (chapter 80 §3).
5. RAG fallback contract: threshold, refusal template, citation-required mode
   (chapter 50 §8).
6. ~~Decision on per-lesson progress tracking~~ — implemented (`lesson_progress`,
   chapter 40 §4). Remaining decision: CDN/adaptive video delivery
   (chapter 40 §3).
