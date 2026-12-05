# 20 — Authentication & Authorization Pipeline

The highest-risk pipeline in the system. Study it end to end before touching
anything else.

## 1. Surfaces

| Surface | File | Purpose |
| --- | --- | --- |
| `/auth` | `src/routes/auth.tsx` | sign in, magic link, forgot password; `?mode=signup` bounces to `/apply` |
| `/apply` | `src/routes/apply.tsx` | account creation + admissions wizard (registration is an admissions flow, not a bare form) |
| `/reset-password` | `src/routes/reset-password.tsx` | recovery landing; sets a new password |
| `_authenticated` layout | `src/routes/_authenticated/route.tsx` | client-side gate for all 54 signed-in pages |
| Account menu | `src/components/layout/AccountMenu.tsx` | session-aware affordance + sign out |
| MFA | `src/components/auth/MfaChallenge.tsx`, `MfaSettingsCard.tsx`, `src/lib/mfa.functions.ts` | TOTP enrol + challenge |
| Step-up | `src/components/auth/SessionStepUpDialog.tsx`, `src/lib/session-step-up.ts` | reacts to `forbidden:requires_mfa` from any query/mutation |

## 2. Sign-in flow, step by step

1. `AuthPage` validates the form with `src/schemas/auth.ts` (`signInSchema`,
   `signUpSchema`, `emailOnlySchema`) via `zodResolver`; the resolver follows the
   mode so the password rule only applies where a password is collected.
2. Before calling Auth, the page calls `guardAuthAction` →
   `src/lib/rate-limit.functions.ts`. Server-side buckets
   (`src/lib/rate-limit.server.ts`):

   | Action | Limit | Window |
   | --- | --- | --- |
   | `auth.sign_in` | 8 | 5 min |
   | `auth.sign_up` | 5 | 60 min |
   | `auth.recovery` | 4 | 60 min |
   | `auth.magic_link` | 5 | 60 min |
   | `auth.mfa` | 10 | 5 min |

   Events are written with the **service role** into `rate_limit_events` so a
   caller can never edit their own usage ledger.
3. `supabase.auth.signInWithPassword` runs in the browser. Password hashing,
   storage, and comparison are entirely inside managed Auth — this repo never
   sees or stores a password. Email confirmation is the platform default.
4. `AuthContext` (`src/contexts/AuthContext.tsx`) receives the session via
   `onAuthStateChange`, then reads the assurance level with
   `supabase.auth.mfa.getAuthenticatorAssuranceLevel()`.
5. The page only navigates away when `user && !mfaChallengeRequired`. That is the
   reason the redirect is not simply "on session" — otherwise the TOTP step would
   be skippable by navigating manually.
6. Destination: `/admissions` when the browser carries the
   `piu.pendingAdmission` localStorage marker (a brand-new applicant), else
   `/dashboard`.

## 3. Session and token management

- Storage: the Supabase JS client persists the session in `localStorage`
  (browser only). The Worker cannot read it — which is why the protected layout
  is a client gate and not an SSR `beforeLoad` redirect.
- Refresh: handled by the Supabase client (`autoRefreshToken`). `TOKEN_REFRESHED`
  fires roughly hourly and on tab focus; the root subscriber deliberately filters
  to identity transitions only so the router and query cache are not thrashed.
- Attachment: `attachSupabaseAuth` reads `getSession()` and sets the bearer on
  **every** server-fn call (`src/start.ts`).
- Validation: `requireSupabaseAuth` rejects a missing header, a non-Bearer
  scheme, a non-JWT-shaped token, and finally verifies with
  `supabase.auth.getClaims(token)`. `userId` comes from `claims.sub` — never from
  the request body.
- Expiry: an expired token yields `unauthorized`; the browser client refreshes or
  the user is bounced by the layout gate on next navigation.

**Gap / open question:** there is no idle-timeout / absolute-session-lifetime
policy in app code. If the institution requires one (common for registrar
consoles), it must be added — ask before assuming it exists.

## 4. MFA and assurance levels

- Factors are enrolled through `src/lib/mfa.functions.ts` + `MfaSettingsCard`.
- `AuthContext` exposes `mfaChallengeRequired` (`next === "aal2" && current !== "aal2"`)
  and `mfaSatisfied` (`current === "aal2"`).
- `profiles.mfa_enabled` is a **display flag only**: the trigger
  `protect_profile_mfa_flag()` reverts any non-service-role write, so the UI can
  never lie about MFA state.
- Exams can demand MFA: `exams.requires_mfa` + `exam_attempts.mfa_verified`.

## 5. Session anomaly detection (IP/UA binding)

Pure rules in `src/lib/session-binding.ts`, I/O in `session-binding.server.ts`,
persistence in `session_fingerprints`.

- Fingerprint = SHA-256 of the access token, SHA-256 of the user-agent, and an
  IP **prefix** (`/24` IPv4, `/48` IPv6) so carrier/NAT roaming is not an
  anomaly. Client IP is read from `cf-connecting-ip`, then `x-forwarded-for`,
  then `x-real-ip`.
- First sight registers the fingerprint (a duplicate-key race is treated as
  benign, not an attack).
- Drift outcomes: **user-agent change → revoke** (a session cannot change
  browser); **IP-prefix change** → `step_up` for privileged tiers, tolerated
  (with prefix refresh) otherwise. Privileged tier =
  `PRIVILEGED_ROLES` (super_admin, staff, registrar, finance_staff, teacher,
  student_affairs, exam_board, department_head, dean).
- Revocations and step-ups write to `audit_log`
  (`session.revoked`, `session.step_up_required`, `session.step_up_verified`).
- `rebindSession` requires a genuine AAL2 session **and** a matching UA hash — a
  different browser cannot buy its way back with a TOTP code.
- The client side is global: `src/router.tsx` wires `QueryCache`/`MutationCache`
  `onError` → `handlePossibleStepUp`, so every screen gets the TOTP prompt for
  free.

## 6. Authorization model

Roles live **only** in `public.user_roles` (never on `profiles`). Enum
`app_role`: `student, teacher, staff, trainer, company, super_admin, registrar,
department_head, dean, student_affairs, exam_board, finance_staff`.

- Max two roles per user: enforced twice — `grantRole` in
  `src/lib/admin.functions.ts` and the `enforce_max_two_roles()` trigger.
- Policy checks call `SECURITY DEFINER` helpers in the **`private`** schema
  (`private.has_role`, `private.is_registrar`, `private.is_registry_officer`,
  `private.is_support_agent`, `private.teaches_student`, `private.is_member`) to
  avoid recursive RLS. `public.is_registry_officer` / `public.is_support_agent`
  are thin wrappers.
- `anon` and `PUBLIC` have `EXECUTE` revoked on these helpers; `authenticated`
  needs it wherever a policy calls the helper — a missing grant shows up as
  *"permission denied for function …"* and silently empties pages.
- `trainer` is a **permission alias for** `teacher` until the training-centre
  phase exists: `TEACHING_ROLES` / `isTeachingRole` in `src/lib/roles.ts`, and
  every role list that names `teacher` must name `trainer` beside it. The alias
  fails *closed*, so a forgotten `trainer` denies access without erroring —
  `src/lib/trainer-alias.test.ts` scans the source and fails the build instead.
  Ownership checks (`teacher_id = auth.uid()`) never name the role and are fine.


### Authorization matrix (verify each row yourself in Week 2)

| Data | student (own) | teacher | registrar / staff / super_admin | anon |
| --- | --- | --- | --- | --- |
| `profiles` identity fields (`full_name_*`, `email`) | read own, **cannot write** (`protect_profile_identity_fields`) | – | write; also via `decide_profile_change` RPC | no |
| `students` sensitive fields (`national_id`, `student_number`, `program_id`, `admission_status`) | read own, writes reverted (`protect_student_sensitive_fields`) | read only students they teach (`private.teaches_student`) | full | no |
| `enrollments` | own | assigned courses | full | no |
| `course_offerings` | non-draft only | non-draft | full | **revoked** |
| `academic_terms` (active) | members only (`private.is_member`) | members | full | no |
| `fee_schedules` | own programme only | – | finance/staff | no |
| `admissions` decision fields | reverted (`protect_admission_decision_fields`) | – | staff / registry officer | no |
| `user_roles` | read own | read own | manage (audited) | no |
| `media_assets` metadata | signed-in | signed-in | full | only `cms/` paths |
| RAG knowledge base | – | manage | staff/super_admin/teacher/trainer | no |

## 7. Profile mutability & data-change requests

Users cannot self-edit identity fields. They file a row in
`data_change_requests`; a privileged reviewer calls
`public.decide_profile_change(_request_id, _approve, _note)`, which sets
`app.profile_change_approved` inside the transaction so the protective trigger
stands aside, applies the change, records the decision, and writes an audit row
with old and new values. UI: `src/components/profile/ProfileChangeRequests.tsx`,
`src/components/admin/ProfileChangeReview.tsx`.

## 8. Third-party OAuth

**Not enabled today.** No `signInWithOAuth` / `lovable.auth.signInWithOAuth` call
exists in the codebase; sign-in is email + password, magic link, and recovery.

**Gap / open question:** if Google/Apple/Microsoft sign-in is wanted, it needs
(a) provider configuration on the Auth side, (b) a public same-origin
`redirect_uri` (never a protected route), and (c) a decision on how OAuth
identities map onto the admissions flow that currently owns registration.

## 9. Secrets & encryption

- Server-only: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `RAG_SERVICE_URL`, `RAG_SERVICE_TOKEN`,
  `SHAMCASH_*` (live), `LOVABLE_API_KEY`. Read **inside** handlers, never at
  module scope.
- Browser-visible: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
  `VITE_RAG_API_URL`/`VITE_RAG_MOCK` (mode switches only — the real RAG origin
  stays server-side).
- No HashiCorp Vault; the platform env store is the secret manager. Service-role
  key and DB password are not retrievable by the team.
- Transport is TLS everywhere. At rest, Postgres and Storage encryption are
  platform-managed. Application-level column encryption is **not** used —
  including for `national_id` (see chapter 80).

## 10. Sign-out hygiene

`AccountMenu` → `signOut()`. Correct order is cancel in-flight queries, clear the
query cache, `supabase.auth.signOut()`, then navigate with `replace: true`.

**Gap / open question:** confirm the cache teardown is complete in
`AccountMenu.tsx`/`AuthContext.tsx`; a missing `queryClient.clear()` lets the
back button paint a shell hydrated from cached protected data.

## Questions a junior should ask

1. Why is the protected layout a client gate instead of `beforeLoad`? (Answer:
   the session lives in `localStorage`; SSR cannot see it.)
2. Where does `userId` come from on the server, and why never from the body?
3. Which `private.*` helper does the policy on the table I am touching call, and
   does `authenticated` have `EXECUTE` on it?
4. What happens to a registrar session that moves from office Wi-Fi to a phone
   hotspot mid-session?
