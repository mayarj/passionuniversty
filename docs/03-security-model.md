# 03 — Security model

Security posture: **the database is the last line of defence.** UI role checks are
convenience. Every restriction that matters is a policy, a trigger, or a
`SECURITY DEFINER` function.

## 3.1 Authentication

- Email/password, magic link and password recovery. **No OAuth provider is
  wired** (verified 2026-12-03: no `signInWithOAuth` call exists). If Google
  sign-in is added later it must go through the Lovable broker
  (`lovable.auth.signInWithOAuth`) with a full same-origin public
  `redirect_uri`, the intended destination stored separately and applied after
  the session hydrates — see `docs/system-bible/20-auth-pipeline.md` §8.
- `/auth` handles sign-in, sign-up, and password reset; `/reset-password`
  completes the recovery link. Inputs are validated with Zod +
  `react-hook-form`; action names are snake_case on the wire (a camelCase
  mismatch previously produced spurious `invalid_input`).
- Route protection: everything under `src/routes/_authenticated/` is gated by the
  integration-managed `route.tsx` layout (`ssr: false`,
  `supabase.auth.getUser()`, redirect to `/auth`). No per-page guard, no
  `useEffect` redirect, no `beforeLoad` auth gate on a top-level SSR route — those
  produce refresh loops because the server cannot read `localStorage`.
- Server-side identity always uses `getUser()` (revalidates with Auth), not
  `getSession()`. `getSession()` is only used client-side for bearer attachment.

## 3.2 MFA (TOTP)

Real TOTP enrolment and verification via `src/lib/mfa.functions.ts`:

- Enrolment produces a secret + QR provisioning URI; the flag `profiles.mfa_enabled`
  is only writable by the server (trigger `protect_profile_mfa_flag()`).
- Recovery codes are stored hashed in `mfa_recovery_codes` and are single use.
- MFA is required to start a proctored exam attempt, which ties exam identity
  assurance to the same mechanism as account security.

## 3.3 Authorisation model

Roles come from `user_roles` only. `src/lib/roles.ts` defines the functional
groups the UI and server share:

| Group | Members (indicative) | Typical powers |
| --- | --- | --- |
| Registry officers | `super_admin`, `student_affairs`, `registrar` | Enrolment, overrides, ID cards |
| Support agents | `super_admin`, `staff`, `student_affairs` | Ticket triage, internal notes |
| Finance | `super_admin`, `staff`, `finance_staff` | Invoices, payments, reconciliation |
| Exam board | `super_admin`, `exam_board` | Exam assembly, grade release |
| Academic leadership | `dean`, `department_head` | Program oversight, reports |
| Teaching | `teacher`, `trainer` | Own courses only |
| Student | `student` | Own records only |

Policy-side helpers (all `SECURITY DEFINER`, `search_path = public`):
`private.has_role(uid, role)`, `public.is_registry_officer(uid)`,
`public.is_support_agent(uid)`. Using a definer function is what breaks the
recursive-RLS trap of querying `user_roles` from inside a `user_roles` policy.

## 3.4 RLS doctrine

Rules applied consistently across the 76 tables:

1. **Students see their own rows**, matched through `students.profile_id` /
   `auth.uid()`, never through a client-supplied id.
2. **Teachers are course-scoped.** Access to assignments, submissions, exams,
   attendance, and grade categories is granted only for courses the user teaches
   (`instructor_assignments` / `course_instructors`). This closed a real
   cross-course read finding — a plain `authenticated` predicate is not enough.
3. **Reference and configuration tables are authenticated-only or service-role
   only.** `rooms`, `buildings`, and similar are not readable by `anon`;
   `payment_providers` config and `email_outbox` (which carries recipient PII) are
   service-role only.
4. **`anon` gets `SELECT` on public CMS content only** — published `cms_pages` and
   `media_assets` used by public routes, with safe-column projections.
5. **Internal notes are invisible to requesters.** `support_ticket_messages`
   policies hide `internal_note = true` rows from the ticket owner.
6. **Write-own never implies read-own.** Any table with visibility-gating state
   (draft/pending/private) carries an explicit owner-scoped `SELECT` policy, plus
   owner-scoped fetchers, or authors cannot see or edit their own hidden rows.
7. **Grants match policies.** `authenticated` gets only the verbs its policies
   allow; `service_role` gets `ALL` on anything touched by privileged code;
   `anon` grants exist only where an anon policy exists.

## 3.5 Input validation and sanitisation

- Every mutation validates with Zod on both sides: the form via
  `@hookform/resolvers`, the server inside `.inputValidator()`. Failure throws
  `ErrorCode.INVALID_INPUT` and never reaches the database.
- Bounds are explicit (string `max`, numeric `min`/`max`, enum membership) so a
  hostile payload cannot allocate unbounded work.
- Rendered rich text goes through `src/lib/sanitize.ts` and the `RichText`
  component (`react-markdown` + `rehype-sanitize`). `dangerouslySetInnerHTML` is
  not used with user content anywhere.
- Uploads use the shared `FileUpload` component: MIME allow-list, size ceiling,
  and a server-side re-check before the object is accepted.

## 3.6 Storage

There are six buckets: `avatars`, `media`, `private-docs`, `submissions`,
`applicant-docs` and `app-releases`. None is public.

- Access is via signed URLs minted server-side after an authorisation check —
  never a public URL.
- `submissions` policies scope objects to the owning student and the teachers of
  that course.
- `avatars` reads are scoped rather than open to all authenticated users.
- `media` objects must have a `media_assets` row with bilingual alt text before a
  CMS page may reference them.

## 3.7 Transport and browser hardening

- CSP and HSTS response headers are configured for the app shell.
- `/api/public/*` handlers verify their own callers (HMAC signatures, freshness
  windows, replay dedupe) because that prefix bypasses site auth.
- CORS is only opened deliberately, per route, with an `OPTIONS` handler and the
  same headers on error responses.
- Rate limiting (`rate_limit_events` + `src/lib/rate-limit.server.ts`) protects
  auth actions and other abusable endpoints.

## 3.8 Auditing

`src/lib/audited-mutation.ts` wraps privileged mutations so the write and its
`audit_log` entry travel together. `decide_profile_change()` does the same inside
SQL: it applies the profile update and writes
`profile.change.approve|reject` with old and new values in one transaction, so an
identity change can always be attributed.

Audited actions include role grants, profile identity decisions, grade release,
enrolment overrides, request stage decisions, invoice and payment changes, ID card
issue/revoke, and CMS publishing.

## 3.9 Secrets

| Secret | Used by | Notes |
| --- | --- | --- |
| `LOVABLE_API_KEY` | AI assistant via the AI Gateway | Provisioned by the platform; never requested from users |
| `SHAMCASH_WEBHOOK_SECRET` | ShamCash webhook HMAC | **Required while `onlinePayments` is on (live)** |

Service role key and database password are not retrievable and never appear in
code, logs, or responses. Secrets are read with `process.env['X']` inside handler
bodies only.

## 3.10 Threat notes worth remembering

- **Privilege escalation via profile edit** — blocked by the identity-lock trigger
  plus the request/approval ledger; the client literally cannot write those fields.
- **Cross-course data access** — blocked by course-scoped policies rather than a
  role predicate.
- **Double billing** — blocked by the unique `idempotency_key`, the advisory lock
  in `settle_payment_attempt`, and the unique webhook event index.
- **Workflow bypass** — blocked by `assert_request_transition()`, so a crafted
  status update fails in the database.
- **PII in email logs** — `email_outbox` is service-role only; the admin UI reads
  it through a privileged server function that projects safe columns.
