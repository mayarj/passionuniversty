# 08 — Online payments (ShamCash)

Live. Implemented to the ShamCash E-Payment spec v1.0.0 (2026-06-01). Mobile contract:
[mobile/08-online-payments-shamcash.md](./mobile/08-online-payments-shamcash.md).

## Structure
- `src/lib/payment-gateways/types.ts` — provider-neutral `PaymentGateway` contract.
- `src/lib/payment-gateways/shamcash.server.ts` — ShamCash adapter (createBill, getBillInfo, webhook parsing).
- `src/lib/payment-gateways/shamcash-jwe.ts` — Direct JWE (dir / A256GCM) via WebCrypto.
- `src/lib/payment-gateways/registry.server.ts` — adding a provider = adapter + registry entry + `payment_providers` row.
- `src/lib/payments.server.ts` — checkout, refresh, cancel, reconciliation (provider-neutral).
- `src/routes/api/public/payments/shamcash.ts` — webhook (`callbackUrl`).
- Ops job `payments_reconcile` (frequent tick) settles pending attempts past expiry via getBillInfo.

## Secrets
`SHAMCASH_AGENT_KEY`, `SHAMCASH_SECRET_KEY` (base64, 32 bytes), `SHAMCASH_BASE_URL`;
optional `PUBLIC_SITE_URL` (default `https://www.piu-syr.education`). **Production
credentials are configured** (confirmed 2026-12-03); the staging set
(`https://dev.shamlogix.tech/services`) is used only by tests and verification scripts via
the `SHAMCASH_TEST_*` variables. `FEATURE_FLAGS.onlinePayments` is `true`.

## Guarantees
- Attempts are written only server-side (`authenticated` has SELECT only).
- Money is recorded only by `settle_payment_attempt` (advisory lock), only after ShamCash
  confirms (authenticated webhook re-verified with getBillInfo, or direct getBillInfo), with
  an amount cross-check.
- Late payment on a locally expired/cancelled attempt, overpayment, or changed invoice is
  still recorded and flagged `needs_review` — money is never dropped.
- Idempotent checkout (`idempotency_key`), one open checkout per invoice, de-duplicated webhooks.
- Forged/tampered/expired webhooks → 401. `onlinePayments` flag in `src/lib/feature-flags.ts`
  closes every entry point if needed.
