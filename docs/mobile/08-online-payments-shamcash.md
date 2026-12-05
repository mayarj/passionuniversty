# 08 — Online payments (ShamCash) for the mobile app

**Audience:** mobile app developers. **Status:** live in the backend, verified end-to-end
against the ShamCash sandbox on 2026-10-08. **API base:** `https://www.piu-syr.education/api/mobile/v1`.

All endpoints use the existing conventions: `Authorization: Bearer <access token>`,
`Accept-Language: ar|en`, and the envelope `{ "ok": true, "data": … }` /
`{ "ok": false, "error": { "code", "message" } }`.

## 1. What changed

Students can now pay an invoice (fully or partly) online through ShamCash. The app
never talks to ShamCash directly and never holds any ShamCash key: it asks our backend
for a checkout link, opens it, and then asks our backend for the result. The backend
is the only party that can record money, and it does so only after ShamCash itself
confirms the bill.

The design is provider-neutral: `provider` is a field everywhere, so further methods
(e.g. Syriatel Cash, cards) will appear in `GET /payments/providers` without new endpoints.

## 2. Flow

```text
App                         PIU backend                       ShamCash
 | GET /payments/providers ->|                                  |
 | POST /payments/checkout ->| createBill (encrypted) --------->|
 |<- attempt.checkoutUrl ----|<- paymentUrl --------------------|
 | open checkoutUrl (external browser / ShamCash app deep link) |
 |                          user confirms with transfer code -->|
 |                           |<- webhook (encrypted) -----------|  settles invoice
 |<- user returns to app ----------------------------------------|
 | POST /payments/attempts/{id}/refresh ->| getBillInfo ------->|
 |<- attempt.status = succeeded           |                     |
 | GET /fees (balances + receipt)         |                     |
```

## 3. Endpoints

### 3.1 `GET /payments/providers`
Online methods the app may show. Empty list = hide the "Pay online" button.

```json
{ "ok": true, "data": { "items": [
  { "code": "shamcash", "nameAr": "شام كاش", "nameEn": "ShamCash",
    "currencies": ["USD", "SYP"], "checkoutTtlMinutes": 10 }
], "page": 1, "pageSize": 1, "total": 1 } }
```

### 3.2 `POST /payments/checkout`
Body:

```json
{ "invoiceId": "uuid", "amount": 675000, "idempotencyKey": "uuid-v4", "provider": "shamcash" }
```

- `idempotencyKey`: generate **one UUID per "Pay" intent** and reuse it for retries
  (timeouts, double taps). Same key ⇒ same checkout, never a second bill.
- `amount`: 0.01 … outstanding balance of the invoice (in the invoice currency).

Success (`200`):

```json
{ "ok": true, "data": { "reused": false, "attempt": {
  "id": "uuid", "invoiceId": "uuid", "provider": "shamcash",
  "reference": "SC-422D9939BAA44E2F98268A1F",
  "checkoutUrl": "https://…shamcash…/payment?agentKey=…&billNo=SC-…",
  "amount": 675000, "currency": "SYP", "status": "pending",
  "failureReason": null, "needsReview": false, "transactionId": null,
  "expiresAt": "2026-10-08T10:09:00Z", "settledAt": null, "createdAt": "…" } } }
```

Refusals (`409` unless noted) carry `error.reason`:

| reason | meaning / what to show |
| --- | --- |
| `provider_unavailable` | online payment off right now — hide the button |
| `unsupported_currency` | invoice currency not USD/SYP |
| `nothing_due` | invoice already fully paid |
| `exceeds_outstanding` | amount larger than the balance |
| `invoice_not_payable` | draft/cancelled invoice |
| `checkout_in_progress` | another open checkout exists; `data.attempt` is returned — offer "Resume" with its `checkoutUrl` |
| `attempt_already_settled` | this idempotency key was already used and closed; mint a new key |
| `gateway_error` | ShamCash refused/unreachable; let the user retry (new key) |
| `forbidden` (`403`) | not the caller's invoice |
| `not_found` (`404`) | invoice not visible to the caller |

### 3.3 `POST /payments/attempts/{attemptId}/refresh`
Asks ShamCash for the real status and settles if final. Returns `{ attempt }`.
Call it **once** when the user comes back to the app (and from a manual "Check status"
button). **Do not poll in a loop** — ShamCash explicitly forbids it; the webhook
does the settlement in the background.

### 3.4 `GET /payments/attempts?invoiceId=<uuid>`
History of checkouts for an invoice (`items` of the attempt object above).
`checkoutUrl` is only present while `status = "pending"`.

### Statuses
`pending` (open, ≤ 10 min) · `succeeded` (paid; receipt exists) · `expired` (not paid in
time) · `failed` (bill could not be created) · `cancelled`.
`needsReview = true` means money arrived but finance must look at it (e.g. the invoice
changed meanwhile) — show "Under finance review", not an error.

## 4. Opening the checkout

- Open `checkoutUrl` **outside** the WebView (Capacitor `Browser.open` or the system
  browser). If ShamCash ≥ 2.2.5 is installed it deep-links into the ShamCash app,
  otherwise it falls back to ShamCash web.
- Only open URLs that start with `https://`.
- Before switching apps show a one-line hint ("You'll confirm with your ShamCash transfer code, then come back here").
- After payment ShamCash redirects the browser to
  `https://www.piu-syr.education/m?payment=<reference>`. In the app, handle return on
  `App` resume (`appStateChange` → active) or via that link: call **refresh** for the
  latest pending attempt, then reload `GET /fees`.

## 5. Receipts and invoices

Nothing new: a succeeded attempt creates a confirmed payment (`payment_method =
"shamcash"`) and a receipt. `GET /fees`, `GET /fees/invoices/{id}` and
`POST /documents/receipts/{receiptId}` already return them.

## 6. Security notes (for reviewers)

- No ShamCash credentials ever reach the device; the app only sees a one-time checkout URL.
- The app cannot mark anything paid: attempts are written server-side only, and money is
  recorded only after ShamCash confirms (encrypted webhook or direct status query) and the
  paid amount matches.
- Webhooks are AES-256-GCM (Direct JWE) sealed; forged, tampered or replayed (expired)
  notifications are rejected with `401`; retries are de-duplicated.
- One open checkout per invoice prevents paying the same balance twice in parallel.
- A late payment on an expired/cancelled checkout is still recorded (flagged for review),
  so no student money is ever lost.

## 7. Testing (sandbox)

The production backend uses **live** ShamCash credentials, so real payments are charged
there. End-to-end tests run against the ShamCash **staging** environment (the
`SHAMCASH_TEST_*` credential set). On the staging payment page enter confirmation code
**`000000`**. Use the test student account
(`test.student@piu-syr.education`). Verified on 2026-10-08: invoice INV-2026-0004
(675,000 SYP) → bill created → paid with `000000` → refresh returned `succeeded`,
ShamCash transaction 3921473 recorded, invoice marked paid, one receipt generated.

## 8. Suggested app checklist

1. Show "Pay online" per invoice only when providers list is non-empty and balance > 0.
2. Amount sheet (default = outstanding), mint `idempotencyKey` when the sheet opens.
3. `POST /payments/checkout` → open `checkoutUrl` externally.
4. On resume → `POST /payments/attempts/{id}/refresh` → show result → reload fees.
5. Attempts list with "Resume" (pending, has `checkoutUrl`) and "Check status".
6. Arabic/English strings for every `reason` in §3.2.
