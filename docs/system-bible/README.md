# System Bible — engineering onboarding pack

A code-referenced deep dive into the platform's major user pipelines, written for
an engineer joining the team. Scope by direction: **Authentication /
Authorization**, **Course Enrollment**, **Content Access / Learning**, and the
**AI Chatbot & RAG** system. The **payments pipeline is excluded** and marked
Under Development.

| Chapter | Topic |
| --- | --- |
| [00 — Orientation](./00-orientation.md) | What this system is, repo map, the four execution tiers, how to debug |
| [10 — Architecture](./10-architecture.md) | Textual topology diagram, request lifecycles, trust boundaries, what replaces Redis/Kafka/APM |
| [20 — Auth pipeline](./20-auth-pipeline.md) | Sign-in, JWT/session/refresh, MFA & AAL2, session anomaly binding, RBAC, authorization matrix, secrets |
| [30 — Enrollment pipeline](./30-enrollment-pipeline.md) | State flow, prerequisite engine (TS + SQL), the two insert paths, concurrency and the capacity gap |
| [40 — Content & learning](./40-content-learning-pipeline.md) | Course assembly, storage/signed URLs, exam attempt lifecycle, caching, progress-tracking gap |
| [50 — RAG chatbot](./50-rag-chatbot.md) | Ownership split, gateway security, injection filter, ingestion, hallucination fallbacks |
| [55 — Student services](./55-student-services.md) | Scholarships, library, alumni, surveys (anonymity + thresholds), offline reading |
| [60 — Payments](./60-payments-frozen.md) | Online checkout now live (see `docs/08-payments-shamcash.md`); chapter kept for history |
| [70 — Observability](./70-observability-and-failure-modes.md) | Real signals vs. missing ones, SPOFs, partial-failure catalogue |
| [80 — Privacy](./80-privacy-gdpr.md) | Personal-data inventory, GDPR/CCPA gaps, engineering rules |
| [90 — Testing & QA](./90-testing-qa.md) | Coverage baseline, critical-path targets, integration strategy, RAG accuracy prompts |
| [95 — Runbooks](./95-runbooks.md) | Template + failed enrollment, sign-in/step-up, assistant runbooks |
| [99 — 4-week study plan](./99-4-week-study-plan.md) | Day-by-day plan, weekly artefacts, exit criteria, resulting backlog |

## Conventions

- Every current-state claim points at a file (usually `path:line`) or a database
  object. Where something could not be verified, the text carries a
  **Gap / open question** block instead of a confident sentence — those are your
  interview questions, and several of them are real defects.
- This pack is task-oriented onboarding. The reference set
  (`docs/01-architecture.md` … `docs/08-payments-shamcash.md`) remains
  the per-domain source of truth.
- Update the relevant chapter in the same PR that changes documented behaviour.

## Known gaps this pack surfaces (summary for reviewers)

1. ~~Course-offering capacity~~ — resolved: `enforce_enrollment_capacity()` and
   `sync_offering_enrolled_count()` triggers enforce capacity and maintain
   `enrolled_count` at write time (ch. 30).
2. Enrollment insert and its audit write are **not in one transaction** (ch. 30, 70).
3. ~~No per-lesson progress tracking~~ — resolved: `lesson_progress` with
   student/instructor RLS, video resume, and roster aggregates (ch. 40).
   **Still open:** no CDN/adaptive streaming for video (ch. 40 §3).
4. ~~No bulk import/export tooling~~ — resolved: the `/bulk` console validates
   and commits CSV imports (students, courses, enrollments) and exports
   rosters/gradebooks, all audited in `fee_export_log`.
5. **No APM/alerting/correlation ids** — a broken policy grant fails silently
   across many pages (ch. 70).
6. **No erasure/export path** and no retention schedule for personal data;
   chat transcripts live outside this system (ch. 80).
7. RAG **fallback/threshold behaviour is owned externally** and undocumented
   (ch. 50).
8. **No OAuth providers** are wired today, despite the assumption in most briefs
   (ch. 20).
9. **No database-level authorization tests**, which is how the recent
   403-across-17-pages regression escaped (ch. 90).
