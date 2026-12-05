# API reference — PIU platform

Every HTTP endpoint this project exposes, what it is for, what it accepts and
what it returns.

Base URLs:

- Production: `https://passionuniversty.lovable.app` (also `https://www.piu-syr.education`)
- Preview: `https://id-preview--52f418b1-6eab-4300-af2f-22e87812493a.lovable.app`

There are three families:

| Family | Path prefix | Caller | Authentication |
| --- | --- | --- | --- |
| Mobile REST facade | `/api/mobile/v1/*` | the mobile app | `Authorization: Bearer <access token>` |
| Machine / public endpoints | `/api/public/*`, `/lovable/email/*`, `/sitemap.xml` | schedulers, payment gateway, email service, crawlers | shared secret / HMAC signature / none |
| Assistant stream | `/api/rag/*` | signed-in web + mobile clients | bearer token |

The web app itself does **not** use HTTP endpoints for its own data. It calls
typed server functions (`src/lib/*.functions.ts`) — see
[`docs/05-api-contracts.md`](./05-api-contracts.md). Those are not URLs and must
not be called with `fetch`.

---

## 1. Common contract for `/api/mobile/v1/*`

**Request headers**

| Header | Required | Meaning |
| --- | --- | --- |
| `Authorization: Bearer <jwt>` | yes | the signed-in user's access token |
| `Accept-Language: ar` \| `en` | no | language of returned labels and error text; Arabic is the default |
| `Idempotency-Key: <string>` | on writes | a replayed create returns the original row instead of a duplicate |
| `Content-Type: application/json` | on writes | request bodies are JSON |

**Success response** — always HTTP 200:

```json
{ "ok": true, "data": { } }
```

**Error response** — JSON on every path, including crashes:

```json
{ "ok": false, "error": { "code": "not_found", "message": "العنصر غير موجود.", "ref": "…" } }
```

| `code` | HTTP | When |
| --- | --- | --- |
| `unauthorized` | 401 | missing, malformed or expired token |
| `forbidden` | 403 | signed in but not permitted (e.g. not enrolled, not a student) |
| `not_found` | 404 | the row does not exist or is not visible to this caller |
| `invalid_input` | 422 | body or query failed validation |
| `rate_limited` | 429 | throttled |
| `credits_exhausted` | 429 | AI quota spent |
| `upstream_failed` | 502 | an external service failed |
| `internal_error` | 500 | unexpected failure; `ref` is a support lookup id |

**Paged lists** return:

```json
{ "items": [ ], "page": 1, "pageSize": 20, "total": 87 }
```

**Data rules that apply to all mobile endpoints**

- Every query runs through a database client scoped to the caller's own token,
  so row-level rules — not the route — decide visibility. The privileged
  service key is never used.
- Field names are camelCase.
- A National ID value is never returned; only the boolean `nationalIdOnFile`.
- Online payment (ShamCash) is live behind `FEATURE_FLAGS.onlinePayments`; see [mobile/08-online-payments-shamcash.md](./mobile/08-online-payments-shamcash.md). On-site (cash/transfer) declaration also exists.

---

## 2. Mobile endpoints

### GET `/api/mobile/v1/me`
**Purpose:** the first call after sign-in — who the user is and whether their
account may proceed.
**Request:** no body.
**Response `data`:**

```json
{
  "id": "uuid",
  "email": "student@example.com",
  "fullName": "…",
  "phone": "+963…",
  "nationalIdOnFile": true,
  "accountStatus": "approved",
  "roles": ["student"]
}
```

`accountStatus` is `guest` | `approved` | `rejected`. Only `approved` unlocks the
app; anything else means the app shows the pending / rejected screen instead of
the dashboard.

### GET `/api/mobile/v1/dashboard`
**Purpose:** the home screen bundle, shaped by the caller's roles.
**Request:** none.
**Response `data`:** `{ "term": { "id", "name", "startDate", "endDate" } | null, "dashboard": { …role widgets/KPIs… } }`

### GET `/api/mobile/v1/timetable`
**Purpose:** the weekly class schedule.
**Query:** `termId` (optional; defaults to the active term).
**Response `data`:** `{ "term", "termId", "entries": [ { course, room, instructor, dayOfWeek, startTime, endTime, … } ] }`
**Errors:** `not_found` when no term is active.

### GET `/api/mobile/v1/courses`
**Purpose:** the courses the caller is enrolled in.
**Query:** `scope=current|all` (default `current`), `termId` (optional).
**Response `data`:** `{ "term", "items": [ { "enrollmentId", "termId", "course": { "id", "code", "title", "credits" } } ] }` (there is no `status` field on an item)

### GET `/api/mobile/v1/courses/{courseId}`
**Purpose:** one course in full — lessons, assignments, exams, own marks.
**Response `data`:** the course overview object.
**Errors:** `forbidden` if not enrolled/teaching, `not_found` if the course is gone.

### GET `/api/mobile/v1/grades`
**Purpose:** the caller's grade history. Unreleased marks are withheld.
**Response `data`:** `{ "items": [ { "enrollmentId", "course", "termId", "released", "score", "letter" } ] }`
(`score` and `letter` are `null` while `released` is `false`.)

### GET `/api/mobile/v1/attendance`
**Purpose:** own attendance summary per course/session.
**Response `data`:** the attendance summary object.
**Errors:** `forbidden` when the caller has no student record.

### GET `/api/mobile/v1/fees`
**Purpose:** the money screen — balance, invoices, payments.
**Response `data`:**

```json
{
  "balance": { },
  "invoices": [ { "id", "invoiceNumber", "status", "currency", "subtotalAmount",
                  "discountAmount", "totalAmount", "paidAmount", "issuedAt",
                  "dueAt", "lines": [ { "id", "description", "quantity",
                  "unitAmount", "lineTotal" } ] } ],
  "payments": [ { "id", "invoiceId", "amount", "currency", "method",
                  "paymentDate", "status",
                  "receipt": { "id", "receiptNumber", "balanceAfter", "generatedAt" } } ]
}
```

### GET `/api/mobile/v1/fees/invoices/{invoiceId}`
**Purpose:** one invoice with its payments and receipts.
**Response `data`:** `{ "invoice": {…as above…}, "payments": [ … ] }`
**Errors:** `not_found` for another person's invoice (invisible, not refused).

### GET `/api/mobile/v1/id-card`
**Purpose:** the caller's active student ID card for in-app display.
**Response `data`:** the card record (number, status, validity, holder details).

### GET `/api/mobile/v1/notifications`
**Purpose:** the notification inbox.
**Query:** `page` (1–500, default 1), `pageSize` (5–50, default 20), `unreadOnly=true`.
**Response `data`:** paged `items` of
`{ "id", "title", "message", "link", "sourceSystem", "read", "createdAt" }`.

### PATCH `/api/mobile/v1/notifications`
**Purpose:** mark notifications read.
**Body:** `{ "all": true }` **or** `{ "ids": ["uuid", …] }` (1–200 ids).
**Response `data`:** `{ "updated": true }`

### POST `/api/mobile/v1/documents/transcript`
**Purpose:** generate the caller's own transcript PDF.
**Body:** none.
**Response `data`:** `{ "filename", "contentType": "application/pdf", "base64" }`

### POST `/api/mobile/v1/documents/invoices/{invoiceId}`
**Purpose:** the printable invoice PDF. Same response shape as the transcript.

### POST `/api/mobile/v1/documents/receipts/{receiptId}`
**Purpose:** the printable payment receipt PDF. Same response shape.

> PDFs are generated on demand and returned base64-encoded inside the JSON
> envelope; there is no stored file to sign a URL for.

### GET `/api/mobile/v1/requests`
**Purpose:** the caller's own service requests (staff queues stay on the web app).
**Response `data`:** `{ "items": [ { "id", "type", "title", "description", "status", "currentStage", "dueAt", "createdAt" } ] }`

### POST `/api/mobile/v1/requests`
**Purpose:** open a request; it enters the same approval chain as the web app.
**Headers:** `Idempotency-Key` recommended.
**Body:** `{ "type": "…", "title": "…", "description": "…"?, "metadata": { }? }`
(`type` 2–60 chars, `title` 4–200, `description` ≤ 4000)
**Response `data`:** the created request, same shape as the list item.

### GET `/api/mobile/v1/support/tickets`
**Purpose:** own help-desk tickets.
**Query:** `status` (`open`, `awaiting_student`, `answered`, … or `all`), `page`, `pageSize`.
**Response `data`:** paged `items` of
`{ "id", "subject", "category", "priority", "status", "createdAt", "lastActivityAt" }`.

### POST `/api/mobile/v1/support/tickets`
**Purpose:** open a ticket.
**Headers:** `Idempotency-Key` (or `idempotencyKey` in the body) prevents a double submit creating two tickets.
**Body:**

```json
{
  "subject": "4–200 chars",
  "body": "4–4000 chars",
  "category": "technical | academic | financial | other",
  "priority": "low | normal | high | urgent"
}
```

**Response `data`:** the created ticket summary.

### GET `/api/mobile/v1/support/tickets/{ticketId}`
**Purpose:** the ticket conversation. Internal staff notes are never included.
**Response `data`:** ticket plus its visible messages.

### POST `/api/mobile/v1/support/tickets/{ticketId}`
**Purpose:** reply to own ticket.
**Body:** `{ "body": "1–4000 chars" }`
**Response `data`:** the created reply.

### GET `/api/mobile/v1/profile-changes`
**Purpose:** own identity-change requests (name / email / phone need approval).
**Query:** `status` (default `pending`).
**Response `data`:** the caller's change requests.

### POST `/api/mobile/v1/profile-changes`
**Purpose:** ask registry to change one identity field.
**Body:** `{ "field": "full_name_ar" | "full_name_en" | "email" | "phone", "requestedValue": "2–200 chars", "reason": "≤500 chars"? }`
**Response `data`:** the created request.

### DELETE `/api/mobile/v1/profile-changes/{requestId}`
**Purpose:** cancel own still-pending change request.
**Response `data`:** the cancelled request.
**Errors:** `forbidden`/`not_found` for someone else's or an already-decided request.

### POST `/api/mobile/v1/payments/onsite`
**Purpose:** declare a cash or bank-transfer payment. This is an attestation
only — finance must confirm it before the balance changes. Online ShamCash
checkout is a separate flow (`/payments/checkout`).
**Body:** `{ "invoiceId": "uuid", "amount": 250000, "method": "cash" | "bank_transfer", "reference": "≤200 chars"? }`
**Response `data`:** the pending declaration record.

### GET `/api/mobile/v1/assignments/{assignmentId}/submissions`
**Purpose:** the caller's own submission and its mark, if any.
**Response `data`:** `{ "submission": { "id", "assignmentId", "content", "fileUrl", "score", "feedback", "submittedAt", "gradedAt" } | null }`

### POST `/api/mobile/v1/assignments/{assignmentId}/submissions`
**Purpose:** submit work.
**Body:** `{ "content": "≤20000 chars"?, "fileUrl": "https://…"? }` — at least one is required.
**Response `data`:** `{ "id", "assignmentId", "submittedAt" }`
**Errors:** `invalid_input` when both fields are empty; `forbidden` when the
assignment is closed or not the caller's course.

---

## 3. Machine / public endpoints

### POST · GET `/api/public/ops/cron`
**Purpose:** scheduler entry point for background operations jobs.
**Query:** `tick=frequent` (every 5 minutes) or `tick=daily`.
**Headers:** `x-ops-cron-secret: <OPS_CRON_SECRET>` (required, compared in constant time), optional `x-correlation-id`.
**Response:** `{ "ok": true, "data": { "tick", "correlationId", "results": [ … ] } }` — HTTP 500 if any job failed, 401 without the secret.

### POST `/api/public/payments/shamcash`
**Purpose:** payment-gateway settlement webhook. **Live** while
`FEATURE_FLAGS.onlinePayments` is `true` (current setting); with the flag off it
answers `503 { "ok": false, "error": "provider_disabled" }` before touching the database.
Request format details: [08-payments-shamcash.md](./08-payments-shamcash.md).
**Headers when live:** `x-shamcash-signature` (hex HMAC-SHA256 of `<timestamp>.<raw body>`), `x-shamcash-timestamp` (unix seconds, freshness-checked).
**Body:** `{ "event_id", "transaction_ref", "status", "amount", "currency", "failure_reason" }`
**Responses:** 200 `{ ok: true, result }` · 200 `{ ok: true, duplicate: true }` (replay) · 400 `invalid_body` / `unknown_status` · 401 `invalid_signature` · 500 `settlement_failed` · 503 `provider_disabled` / `not_configured`.

### GET · POST `/api/rag/*`
**Purpose:** the in-app assistant. Streams answers with citations over
server-sent events.
**Auth:** bearer token; paths are allow-listed and the knowledge-base manager
role gates authoring paths.
**Response:** `text/event-stream`. Upstream failures arrive as a typed
`upstream_failed` event rather than a broken stream.

### POST `/lovable/email/auth/webhook`
**Purpose:** renders sign-in / password-reset emails for the managed email
service. Called by the platform, not by the app.

### POST `/lovable/email/auth/preview` · POST `/lovable/email/transactional/preview`
**Purpose:** template preview rendering used by the email tooling.

### GET `/sitemap.xml`
**Purpose:** search-engine sitemap of the public pages. No auth, returns XML.

---

## 4. Things deliberately absent

- No endpoint returns or accepts a plain National ID value; reveals are
  server-side and audited.
- No endpoint uses the privileged service key on behalf of a mobile caller.
- No staff queues, grading writes, or admin actions over the mobile facade —
  those stay in the signed-in web app.

Related reading: [`05-api-contracts.md`](./05-api-contracts.md) (server
functions), [`mobile/00-handoff.md`](./mobile/00-handoff.md) (mobile
integration), [`03-security-model.md`](./03-security-model.md).
