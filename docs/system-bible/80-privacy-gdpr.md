# 80 — Data Privacy (GDPR / CCPA)

Not legal advice. This is an engineering inventory plus the gaps an engineer must
raise before a compliance review.

## 1. Personal data inventory

| Category | Where | Sensitivity |
| --- | --- | --- |
| Account identity | managed Auth (`auth.users`), mirrored into `profiles` (`email`, `full_name_ar/en`, `avatar_url`) | standard |
| Government identity | `students.national_id_enc/_hash/_last4`, `national_id_registry`, admissions and instructor-intake identity columns (no plaintext anywhere) | **high** — national ID numbers |
| Admission dossier | `admissions` (identity, contact, decisions, reasons, conditions) | high |
| Instructor intake | `instructor_applications`, `instructor_application_files` (CVs, certificates, ID scans) | high |
| Documents | Storage `private-docs`, `submissions`, `avatars`, `media` | high |
| Academic record | `enrollments`, grades, `exam_attempts` + `answers`, `exam_violations`, attendance | high (education records) |
| Behavioural/proctoring | `exam_violations`, `session_fingerprints` (UA hash, IP prefix) | high |
| Finance | `invoices`, `payment_records`, balances (online ShamCash gateway live) | high |
| Support/communications | `support_tickets(+messages)`, `messages`, `conversations`, `notifications`, `email_outbox` | medium/high |
| Audit | `audit_log` metadata (may embed old/new field values) | high |
| AI usage | `ai_usage` (user_id, prompt_chars) locally; **transcripts on the external RAG service** | high |

### 1b. The register is executable, not prose

The table above is the human view. The enforceable version is
`src/lib/data-classification.ts`: three classes (`restricted`, `confidential`,
`internal`), the named treatment of every Restricted column, and name patterns
that classify a column nobody has written code for yet.

`src/lib/data-classification.test.ts` reads the generated schema and fails the
build when:

- any column named for health, accommodation, disability, allergy, diagnosis or
  blood type exists — the plan's Phase 0 audit item, now checked on every change
  instead of once (today: none exist, and no date-of-birth column exists either);
- a column matching a Restricted pattern (`national_id`, `passport`, …) is added
  without a register entry stating how it is protected;
- a plaintext national-ID column reappears after the Phase 1.7 drop;
- the register still names a column that has been dropped.

What is **not** encrypted, deliberately (plan §0): phone numbers, physical and
emergency-contact details, nationality and gender are Confidential — RLS-scoped,
never reachable by `anon`, audited when staff read another person's row — but
they stay in plaintext. That is a stated priority call in favour of the single
highest-severity identifier, not an oversight. `buildings.address` is estate,
not a person, and classifies as Internal.

## 2. Privacy-positive design already in place


- Identity fields are immutable to the data subject and to most staff; changes go
  through `data_change_requests` and `decide_profile_change`, which records old and
  new values with an actor — a clean rectification trail (Art. 16).
- Session binding stores a **hash** of the user-agent and only an IP **prefix**
  (`/24`, `/48`) — deliberate data minimisation on a security signal.
- Injection audit stores a 280-character excerpt, not the full prompt.
- All Storage buckets are private; access is via short-lived signed URLs;
  DB columns hold `bucket::path` refs, not public URLs.
- Grades are hidden until explicit release (`grades_released`, `final_released`).
- Teacher access is course-scoped (`private.teaches_student`,
  `src/lib/course-access.server.ts`) — no blanket "all students" read.
- Errors are opaque codes, so PII does not leak through error text.
- The RAG gateway sends only `X-Actor-Id` and the validated message upstream — no
  academic record is forwarded.

## 2b. Who may read a full national ID

Entitlement is a **permission**, not a role list: `roles_permissions` row
`national_id / read_full` (held today by `admin`, `registrar`,
`student_affairs`, `staff`; `super_admin` via its blanket `*/*` grant). It is
checked inside `revealNationalId` in `src/lib/national-id.server.ts`, so no
screen can drift from it, and it is granted or revoked in
Administration → Permissions.

Three exceptions, all still logged:

- `system: true` — a path that carries a sealed identifier between rows on
  nobody's behalf (provisioning, key rotation).
- `ownerUserId === actorId` — a subject reading their own identifier.
- Bulk reveals go through `recordBulkReveal`; above `BULK_REVEAL_THRESHOLD`
  subjects they raise the `national_id.bulk_reveal` operator alert.

Declaring a run as bulk is not the only safeguard, because the failure mode is
a caller that never declares anything. `revealNationalId` therefore counts the
actor's `national_id_access_log` rows over `REVEAL_BURST_WINDOW_MS` (10 minutes)
after each reveal and raises the same `national_id.bulk_reveal` alert once the
count passes `BULK_REVEAL_THRESHOLD`. A loop reading one row at a time pages
operators exactly like a declared export; `raiseAlert`'s cooldown keeps a long
legitimate run to one page. `src/lib/national-id-burst.test.ts` pins the
behaviour.


Every reveal writes a `national_id_access_log` row (actor, subject, purpose,
correlation id). Every refusal writes a `security.national_id.read_denied`
audit row and counts into the `security.denied` metric, where
`security_denial_watch` alerts after 3 attempts in 10 minutes.

## 3. Gaps to raise before a compliance review

1. ~~**No erasure mechanism (Art. 17).**~~ **Implemented.** `requestAccountErasure`
   files a staff-approved workflow request (`metadata.kind = "gdpr_erasure"`);
   `executeErasureRequest` anonymises the profile, nulls the national ID, drops
   the registry entry, session fingerprints, MFA recovery codes, notifications,
   AI conversations and user-owned storage objects, then stamps the request
   executed. Academic and financial records are retained (statutory retention),
   and deleting `auth.users` remains a manual DBA step — see the retention
   schedule below. See `src/lib/gdpr.server.ts`.
2. ~~**No export / portability (Art. 15/20).**~~ **Implemented.** `exportMyData`
   (Settings → Privacy & data) returns the caller's bundle across the
   `EXPORT_SECTIONS` tables in `src/lib/gdpr.ts`, read as the caller under RLS,
   rate-limited (`gdpr.export`) and audited (`gdpr.export`).
3. ~~**No retention schedule enforcement.**~~ **Implemented.** The daily
   `retention_prune` job (`/api/public/ops/cron?tick=daily`, `job_leases`
   protected, recorded in `job_runs`) prunes `rate_limit_events` (30d),
   `session_fingerprints` (90d), `notifications` (12mo) and `email_outbox`
   (12mo) through `ops_prune_table`. Rows of a subject under an active legal
   hold are kept, and queued email is never pruned. `audit_log` (7yr) has no
   pruning job yet. Confirm the scheduler is live by checking `job_runs` for
   recent `retention_prune` rows.
4. **Chat transcripts live outside this system.** The app cannot enumerate or
   delete them; the RAG service owner must document retention, and a processor
   agreement is needed.
5. ~~**National IDs are stored in plaintext columns.**~~ **Resolved.** National
   IDs are encrypted at the application layer (AES-256-GCM, bound to the row,
   versioned keys; see `src/lib/national-id.server.ts`), and the plaintext
   column was dropped in Phase 1.7. Uniqueness uses a keyed HMAC in
   `national_id_registry`, and every read is logged in
   `national_id_access_log`. The mobile API exposes only `nationalIdOnFile`.
   The public `/privacy` page's "encrypted in transit and at rest" statement
   matches these controls.
6. **`audit_log.metadata` may contain personal values** (e.g. old/new name and
   email in profile-change decisions). Access is restricted; identifier-class
   values are now redacted at write time (see "Audit payload redaction"), but a
   retention rule for the remaining Confidential values is still undefined.
7. **Proctoring data** (`exam_violations`, plus whatever `useProctor` captures)
   needs a documented lawful basis, a student-facing notice, and a retention
   limit.
8. **No consent/notice surfaces** in the app: no privacy policy route, no cookie
   or storage notice (the app stores a session and locale in `localStorage`), no
   DPA register.
9. **Cross-border transfer** — Worker edge + managed Postgres region + RAG service
   region must be documented; data residency for student records is frequently a
   regulatory requirement in this sector.

## 4. Retention schedule (authoritative, September 2026 decision)

Enforced in code by `src/lib/gdpr-retention.ts`. This table **overrides every
earlier figure**, including the 1-year appeal window previously used for rejected
applicants: admissions files and ID scans carry a statutory 5-year obligation.

| Situation | Retention | Erasure refused during |
| --- | --- | --- |
| Rejected applicant | 5 years from the final admissions decision | 5 years |
| Withdrawn applicant | 5 years from the withdrawal date | 5 years |
| Enrolled | enrolment, plus 6 years after last activity | enrolment + 6 years |
| Graduated | transcripts permanent; supporting records 6 years from graduation | permanently (transcripts), 6 years (supporting) |
| Dismissed | 6 years from the dismissal decision | 6 years |

"Last activity" is a concrete column chain, not a sentence — see
`LAST_ACTIVITY_COLUMNS` in `src/lib/gdpr-retention.ts` (admissions decision date
→ admissions row timestamps for applicants; latest enrollment computation →
attendance session date → student row for enrolled subjects).

Erasure is refused regardless of the clock while an open row exists in
`legal_holds` (legal hold, audit, complaint, litigation, regulatory
investigation, accreditation, statutory reporting). `audit_log` stays at 7 years
deliberately and must not be shortened by any of this.

Refusals quote the approved wording verbatim (`refusalMessage`, and
`TRANSCRIPT_REFUSAL` for a graduate's transcripts), naming the date or event and
the Data Protection Office address.

### Technical-data windows

| Data | Window | Rationale |
| --- | --- | --- |
| `rate_limit_events` | 30 days | abuse forensics only |
| `session_fingerprints` | 90 days after last seen | anomaly detection window |
| `notifications` | 12 months | user-facing history |
| `audit_log` | 7 years | financial/identity dispute trail |
| `email_outbox` | 12 months | delivery disputes |
| Admissions files, ID scans (Storage) | 5 years after decision | statutory admissions record |
| Enrollments, invoices, receipts, payments | statutory minimum (≥ 7 years) | education + tax record — never erased, only de-identified |

Erasure de-identifies (names, email, phone, national ID, behavioural data,
user-owned storage); it never deletes retained academic/financial rows.

## 4b. Searching for a national ID

Encryption removed `LIKE '%1234%'` on the identifier. What registry staff have
instead, gated on the `national_id / read_full` permission:

- **Exact match** — the query is normalised (`normalizeNationalIdV1`), HMAC'd and
  matched against the unique hash index. One index probe, no decryption.
- **Last-4 match** — a four-digit query filters `national_id_last4` and returns a
  shortlist to narrow by name. It is a shortlist, not an answer.
Middle-digit (substring) search remains **out of scope by decision**. Before it
could be reconsidered, the registry must supply real, repeated use-case
examples, and because it is a privacy widening it would have to ship with rate
limiting and per-query audit logging from day one.

- **Substring match** — not supported, and not a bug to be fixed later. An n-gram
  blind index would leak more than the plaintext this phase removed; adding it is
  a scope change with its own threat review.

Both supported paths are treated as an oracle: a refused exact probe is audited
as a security denial, and every successful probe writes a
`national_id_access_log` row with the match count. Four-digit queries fail quiet
when unentitled, because they are indistinguishable from a student-number
fragment and would otherwise flood the security board.

The plaintext columns (`students.national_id`, `admissions.applicant_national_id`,
`instructor_applications`, `national_id_registry.national_id_normalized`) are
dropped. `audit_log.metadata` was checked for plaintext identifier payloads and
contains none. Plaintext remains recoverable only from backups/PITR until that
retention window rolls over.

### Audit payload redaction

`audit_log.metadata` is written by roughly twenty server modules with the
service role, so redacting at a call site proves nothing about the next module
someone adds. The guarantee is enforced in the database instead: trigger
`audit_log_redact_metadata_trg` (BEFORE INSERT OR UPDATE OF metadata) runs
`private.redact_audit_metadata`, which walks the JSON recursively, replaces any
key ending in a national-ID/password/token/secret/OTP/card name with
`[redacted]`, and masks bare digit runs of 9–20 characters inside string values.
The same helper scrubbed the historical rows in the migration that introduced
it. Execute is revoked from `anon`/`authenticated`; the trigger function is
`security definer` with `search_path = ''`.

`src/lib/audit-redaction.test.ts` pins the helper, the trigger and the revoke in
the migration history, so removing any of them fails the build. This is the
database-side twin of `src/lib/redact.ts`, which covers logs and `app_events`.

### Subject access to their own identifier

The Art. 15 personal-data export applies the owner-self-read rule: the student
receives `national_id` in plaintext without holding `national_id.read_full`,
and never receives the storage columns (`national_id_enc`, `national_id_hash`,
`national_id_keyver`) — the subject is entitled to their identifier, not to our
key handling. The self-read goes through `revealNationalId` like any other, so
it writes a `national_id_access_log` row with purpose `gdpr.export`. Bulk
reveals (exports, print runs) use `recordBulkReveal`, which logs one row with a
subject count and raises the `national_id.bulk_reveal` operator alert above
`BULK_REVEAL_THRESHOLD`.

## 5. Engineering rules to follow now (non-negotiable)

- Never log PII, tokens, national IDs, or full prompt text. `fail(code, detail)`
  logs server-side — keep `detail` free of personal data.
- Never widen an `anon` policy to reach student data. Public reads are CMS content
  and published programme information only.
- Never move personal data into a client-visible `VITE_*` variable or into route
  search params.
- When adding a table with personal data, ship in the same migration: `GRANT`s,
  RLS, owner-scoped policies, and a note in this chapter's inventory.
- New behavioural tracking requires a lawful basis and a retention rule **before**
  implementation.

## 6. Week 1/3 exercises

1. Extend the inventory table with column-level detail for the three highest-risk
   tables, including who can read each column and via which policy.
2. Write the deletion runbook you *would* need for one student, listing every
   table, bucket, and external system involved — then mark which steps are
   currently impossible.
3. Propose retention windows for `rate_limit_events`, `session_fingerprints`, and
   `notifications`, with the pruning SQL (do not deploy).
