# 04 — Domain modules

Per-module behaviour: the rules, the state machines, the edge cases, and the
routes that expose them. Route paths under `_authenticated` are written without
the layout segment (`/fees` = `src/routes/_authenticated/fees.tsx`).

## 4.1 Admissions

Routes: `/admissions` (staff pipeline + applicant view), public `/admissions-info`.

Pipeline: `submitted → under_review → conditional_accept | final_accept | rejected`
(`admission_status`), with a recorded `admission_decision` and an applicant
`offer_response` (`accepted` / `declined`).

- Interviews: `interview_slots` are published, an applicant books one, and the
  interviewer records `interview_result` (`pass` / `fail` / `inconclusive`).
- Decisions fan out a bilingual email through the outbox and a notification.
- Accepting an offer is what makes a `students` record meaningful downstream;
  everything from enrolment onward keys off it.

## 4.2 Academic structure

Routes: `/faculties`, `/programs`, `/courses`, `/courses/$courseId`, `/teachers`,
`/students`, `/students/$studentId`.

- Catalogue CRUD for faculties → programs → courses, with credits on the course.
- `/courses/$courseId` is the course overview: content, assignments, roster,
  attendance summary, grade categories.
- `/students/$studentId` is the consolidated student record assembled by
  `src/lib/student-record.server.ts`: profile, program, enrolments, grades, GPA,
  attendance, invoices/balance, documents, requests.
- Both list routes are server-side paginated (`src/hooks/usePagination.ts` with
  URL search params, so a page is linkable and back/forward works).

## 4.3 Enrolment, curriculum and prerequisites

Routes: `/enrollments`, `/curriculum`.

- `/curriculum` has two faces: staff manage `program_requirements` (categories
  `core`, `major`, `elective`, `general`, `capstone`) and prerequisite groups;
  students see a **degree audit** — credits earned per category versus required,
  and what is still outstanding.
- Prerequisite evaluation lives in `src/lib/curriculum.ts` (pure, unit-tested) and
  mirrors the SQL routine `unmet_prerequisites`, which is the enforcement point.
- Enrolment is a **hard block**: the trigger raises `PREREQUISITES_NOT_MET` and the
  UI surfaces the missing course codes. A registrar override is an explicit,
  audited action that performs the write with elevated privilege — never a
  client-side bypass.
- Corequisites are satisfied by concurrent enrolment; minimum letter grades are
  compared through `grade_points_for_letter`.

## 4.4 Learning (LMS)

Routes: `/learning`, `/assignments`, `/gradebook`, `/grading`, `/documents`.

- `/learning`: lessons and materials per course (`content_type` text/file/video/
  mixed), paginated, with signed-URL downloads from private storage.
- `/assignments`: students submit files/text within the window; teachers grade with
  feedback. Late state is derived from the due date, not stored.
- `/grading`: the marking queue for everything that cannot auto-grade — essay and
  short-answer exam answers plus assignments — grouped by course and age.
- `/gradebook`: weighted course grades. Weights come from
  `course_grade_categories` (total capped at 100 by trigger). All arithmetic —
  category rollup, weighted percent, letter mapping, GPA — is in
  `src/lib/grading.ts`, the single mathematical source of truth, with dedicated
  tests (`grading.test.ts`, `grading-weights.test.ts`).
- Special codes `I` (incomplete), `P`/`NC` (pass/no-credit), `AU` (audit) are
  carried in `grade_code` and excluded from GPA while still affecting credits per
  the `student_credits_earned` definition.
- **Grade release is dual-mode**: grades can be entered and held, then released
  per course/term. Release is audited and notifies students.

## 4.5 Attendance

Routes: `/attendance`.

- Teachers take roll-call per `class_sessions` entry: `present`, `absent`, `late`,
  `excused`. Bulk "mark all present" then correct exceptions.
- `src/lib/attendance-calc.ts` computes attendance percentage and at-risk
  thresholds; `excused` is excluded from the penalty base rather than counted as
  present, which is the distinction most implementations get wrong.
- `course_attendance_summary` is the rollup students and advisors read.
- A printable roster PDF is available per session.

## 4.6 Exams and integrity

Routes: `/exams`, `/proctoring`.

- **Question bank** (`question_bank`): reusable, tagged by `question_type` and
  `question_difficulty`.
- **Assembly**: an exam has `exam_sections` (each weighted) and ordered
  `exam_questions`; per-attempt question sets are materialised in
  `exam_attempt_questions` so shuffling is reproducible and gradable.
- **Attempt lifecycle**: eligibility check → MFA confirmation → attempt created
  with server-side timing → answers saved incrementally → submit → auto-grade
  objective questions → manual queue for the rest → `exam_results`.
- **Timing is server-authoritative.** The client clock is display only; expiry is
  recomputed from the attempt row.
- **Soft-lockdown proctoring** (`src/hooks/useProctor.ts`): tab/visibility change,
  blur, fullscreen exit, copy/paste, and navigation attempts are recorded as
  `exam_violations`. It deters and evidences; it does not claim to prevent.
  `/proctoring` aggregates violation KPIs per exam and flags outlier attempts.
- `src/lib/exam-integrity.ts` holds the scoring/flagging rules, unit-tested.

## 4.7 Requests and support

Routes: `/requests`, `/support`.

- `request_type`: `document`, `grade_objection`, `grievance`, `scholarship`,
  `other`. Status: `open → in_review → approved | rejected → closed`.
- **The FSM is data.** Legal transitions live in `request_transitions` and are
  enforced by `assert_request_transition()`; adding a path is an insert.
- Multi-stage approvals use `request_stage_definitions` with an immutable
  `request_history` trail; `request_payments` attaches a fee where required.
- Students see their own requests; staff see a triage queue with filters.
- Support tickets (`support_tickets`) are threaded, with `support_ticket_category`
  and `support_ticket_priority`. Agents can post `internal_note` messages that RLS
  hides from the requester. Status transitions and requester notification are
  performed by the `touch_support_ticket()` trigger, so the thread and the status
  can never disagree.

## 4.8 Finance

Routes: `/fees`.

- Catalogue: `fee_items` (`fee_category` includes waivers/scholarships/discounts)
  and `fee_schedules` per program/term.
- Invoicing: create an invoice, add lines; totals recompute by trigger. Statuses:
  `draft`, `issued`, `sent`, `partial`, `paid`, `overdue`, `cancelled`.
- Payments: `payment_records` with `payment_status`; confirming one recomputes
  `paid_amount` and the derived invoice status, and issues a `receipt`.
- Students see their balance, invoices, outstanding amounts, and can download an
  invoice PDF.
- **Online checkout (ShamCash) is live** behind `FEATURE_FLAGS.onlinePayments`
  (currently `true`, live credentials). Setting the flag to `false` hides the UI
  affordances and makes the server functions refuse. See
  [08 — ShamCash online payments](./08-payments-shamcash.md).

## 4.9 Rooms and timetable

Routes: `/timetable`, `/calendar`.

- `buildings` → `rooms` (`room_kind`, capacity) → `room_schedules`.
- `src/lib/timetable.ts` detects three conflict classes before a write: room
  double-booking, instructor clash, and section clash, using half-open interval
  overlap so back-to-back slots are legal.
- `/timetable` renders weekly grids per room / instructor / section;
  `/calendar` is the personal view merging sessions, assignment due dates, and exams.

## 4.10 CMS, public site and media

Routes (public): `/`, `/about`, `/programs-info`, `/admissions-info`, `/news`,
`/faqs`, `/accreditations`, `/contact`. Admin: `/cms`.

- `cms_pages` carries bilingual fields plus a versioned `blocks` jsonb document
  (schema `1.0.0`, validated by `src/lib/cms-blocks.ts`).
- `BlockEditor.tsx` is the admin builder (add/reorder/remove blocks, pick media);
  `CmsBlocks.tsx` renders publicly with per-field language fallback.
- Media must exist in `media_assets` with Arabic **and** English alt text, enforced
  by the `validate_cms_blocks_media()` trigger — accessibility cannot be skipped.
- Public routes are SSR with their own `head()` metadata; they read published rows
  through narrow anon-readable policies.

## 4.11 Communication

Routes: `/messaging`, `/notifications`.

- `conversations` / `conversation_participants` / `messages` with Supabase Realtime
  subscriptions; queries are capped to avoid unbounded history fetches.
- `notifications` is the unified inbox tagged by `notification_source`
  (`sis`, `lms`, `exams`, `requests`, `system`, `mail`), written by triggers and
  server flows rather than by the client.
- Transactional email: bilingual templates in `src/lib/email-templates.ts`
  (unit-tested), queued into `email_outbox` with `email_status`
  (`queued`/`sent`/`failed`/`skipped`) and visible in the admin Emails log.

## 4.12 AI assistant

Routes: `/assistant`, `/assistant/$conversationId`, `/knowledge-base`.

- Chat streams over SSE via `src/services/ragApi.ts` against the in-project
  engine (`src/lib/rag-engine.server.ts` behind `/api/rag/$`); retrieval runs
  against `kb_chunks` with pgvector and answers come from the Lovable AI
  Gateway.
- Answers are grounded in `knowledge_base`; citations are rendered with the reply.
- Model calls go through the Lovable AI Gateway using `LOVABLE_API_KEY`; usage is
  recorded in `ai_usage`. The earlier duplicate `/ai` route was retired to keep a
  single assistant path.

## 4.13 Identity documents

Routes: `/id-card` (student), `/id-cards` (registry).

- `student_id_cards` tracks issue/revoke state; the PDF is CR80 (85.6 × 54 mm)
  print-exact, produced with `pdf-lib`.
- Bulk export is asynchronous: a `print_jobs` row per batch, claimed by
  `claim_print_job()` (advisory lock + `SKIP LOCKED`), bounded to 200 cards per
  batch so a Worker invocation cannot run out of time or memory.

## 4.14 Administration and analytics

Routes: `/administration`, `/analytics`, `/reports`, `/settings`, plus global
search (Cmd/Ctrl-K).

- `/administration`: roles, profile-change review queue, email log, reference data.
- `/analytics`: ~10 KPIs with Recharts (enrolment, grade distribution, attendance,
  finance, exam integrity).
- `/reports`: tabular summaries intended for export/printing.
- `/settings`: profile (identity fields read-only with a "request change" path),
  language, MFA enrolment.
- Global search (`src/lib/search.server.ts`) queries students, courses, requests
  and pages with role-scoped result filtering — a student's search never surfaces
  another student.
