/**
 * Online payment server logic, provider-neutral (see payment-gateways/).
 *
 * Invariants:
 * 1. **Idempotency.** Every checkout carries a client-generated UUID; a retry
 *    resolves to the same attempt (unique index on `idempotency_key`).
 * 2. **Server-only writes.** Browsers can read their own attempts but cannot
 *    insert or update them; rows are written here after authorisation.
 * 3. **Gateway is the source of truth.** Money is recorded only by
 *    `settle_payment_attempt` (advisory-locked), and only after the gateway
 *    itself confirmed the bill — via an authenticated webhook or a direct
 *    status query. No client or staff action can mark an online payment paid.
 */
import { isReusable, outstandingOf, providerRefFor } from "@/lib/payments";
import type { StartCheckoutInputValue } from "@/lib/payments.schemas";
import { gatewayFor, publicSiteUrl } from "@/lib/payment-gateways/registry.server";
import { GatewayError } from "@/lib/payment-gateways/types";
import { logError } from "@/lib/log.server";

type Ctx = { supabase: any; userId: string };
export type CheckoutSurface = "web" | "mobile";

const ATTEMPT_COLUMNS =
  "id, invoice_id, student_id, provider_code, provider_ref, checkout_url, amount, currency, status, failure_reason, needs_review, gateway_tran_id, expires_at, settled_at, created_at";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

export async function rolesOf(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  return (data ?? []).map((r: { role: string }) => String(r.role));
}

export async function isFinanceStaff(ctx: Ctx): Promise<boolean> {
  const roles = await rolesOf(ctx);
  return ["staff", "super_admin", "registrar", "finance_staff"].some((r) => roles.includes(r));
}

/** Reads with the caller's client, so RLS decides visibility. */
async function attemptByKey(ctx: Ctx, idempotencyKey: string) {
  const { data } = await ctx.supabase
    .from("payment_attempts")
    .select(ATTEMPT_COLUMNS)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  return data ?? null;
}

async function providerActive(code: string): Promise<boolean> {
  const db = await admin();
  const { data } = await db
    .from("payment_providers")
    .select("is_active")
    .eq("code", code)
    .maybeSingle();
  return Boolean(data?.is_active);
}

/** Online providers a student can choose, for the UI and the mobile app. */
export async function listOnlineProviders(ctx: Ctx) {
  const { ONLINE_PROVIDER_CODES } = await import("@/lib/payment-gateways/registry.server");
  const { data } = await ctx.supabase
    .from("payment_providers")
    .select("code, name_ar, name_en, is_active, config")
    .in("code", ONLINE_PROVIDER_CODES)
    .eq("is_active", true);
  return (data ?? [])
    .filter((p: { code: string }) => gatewayFor(p.code).isConfigured())
    .map((p: any) => ({
      code: p.code,
      nameAr: p.name_ar,
      nameEn: p.name_en,
      currencies: (p.config?.currencies as string[] | undefined) ?? [],
      checkoutTtlMinutes: gatewayFor(p.code).checkoutTtlMinutes,
    }));
}

/**
 * Starts (or re-returns) an online checkout for one invoice.
 * Expected refusals come back as `{ ok: false, reason }`.
 */
export async function startCheckout(
  ctx: Ctx,
  input: StartCheckoutInputValue,
  surface: CheckoutSurface = "web",
) {
  const providerCode = input.provider ?? "shamcash";
  const gateway = gatewayFor(providerCode);
  if (!gateway.isConfigured() || !(await providerActive(providerCode))) {
    return { ok: false as const, reason: "provider_unavailable" as const };
  }

  const existing = await attemptByKey(ctx, input.idempotencyKey);
  if (existing) {
    return isReusable(existing)
      ? { ok: true as const, reused: true as const, attempt: existing }
      : { ok: false as const, reason: "attempt_already_settled" as const, attempt: existing };
  }

  const { data: invoice, error } = await ctx.supabase
    .from("invoices")
    .select("id, invoice_number, student_id, currency, status, total_amount, paid_amount")
    .eq("id", input.invoiceId)
    .maybeSingle();
  if (error) throw error;
  if (!invoice) return { ok: false as const, reason: "not_found" as const };
  if (invoice.status === "draft" || invoice.status === "cancelled") {
    return { ok: false as const, reason: "invoice_not_payable" as const };
  }

  // Only the invoice owner pays online. Staff record payments manually.
  const { data: student } = await ctx.supabase
    .from("students")
    .select("id, user_id")
    .eq("id", invoice.student_id)
    .maybeSingle();
  if (student?.user_id !== ctx.userId) return { ok: false as const, reason: "forbidden" as const };

  const currency = String(invoice.currency ?? "SYP");
  if (!gateway.supportsCurrency(currency)) {
    return { ok: false as const, reason: "unsupported_currency" as const };
  }

  const outstanding = outstandingOf(invoice);
  if (outstanding <= 0) return { ok: false as const, reason: "nothing_due" as const };
  if (input.amount > outstanding + 0.005) {
    return { ok: false as const, reason: "exceeds_outstanding" as const, outstanding };
  }

  // One open checkout per invoice: a second live bill could be paid twice.
  const db = await admin();
  const { data: open } = await db
    .from("payment_attempts")
    .select(ATTEMPT_COLUMNS)
    .eq("invoice_id", invoice.id)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .limit(1)
    .maybeSingle();
  if (open) return { ok: false as const, reason: "checkout_in_progress" as const, attempt: open };

  const reference = providerRefFor(input.idempotencyKey);
  const site = publicSiteUrl();
  const expiresAt = new Date(Date.now() + gateway.checkoutTtlMinutes * 60_000).toISOString();

  // Reserve the row first so the idempotency key is claimed before money flows.
  const { data: reserved, error: insertError } = await db
    .from("payment_attempts")
    .insert({
      invoice_id: invoice.id,
      student_id: invoice.student_id,
      provider_code: providerCode,
      idempotency_key: input.idempotencyKey,
      provider_ref: reference,
      amount: input.amount,
      currency,
      expires_at: expiresAt,
      created_by: ctx.userId,
    })
    .select(ATTEMPT_COLUMNS)
    .single();
  if (insertError) {
    const winner = await attemptByKey(ctx, input.idempotencyKey);
    if (winner) return { ok: true as const, reused: true as const, attempt: winner };
    throw insertError;
  }

  try {
    const checkout = await gateway.createCheckout({
      reference,
      amount: input.amount,
      currency,
      note: `PIU ${invoice.invoice_number ?? invoice.id}`,
      callbackUrl: `${site}/api/public/payments/${providerCode}`,
      redirectUrl:
        surface === "mobile"
          ? `${site}/m?payment=${encodeURIComponent(reference)}`
          : `${site}/fees?payment=${encodeURIComponent(reference)}`,
    });
    const { data: updated } = await db
      .from("payment_attempts")
      .update({ checkout_url: checkout.checkoutUrl, provider_payload: checkout.raw })
      .eq("id", reserved.id)
      .select(ATTEMPT_COLUMNS)
      .single();
    return { ok: true as const, reused: false as const, attempt: updated ?? reserved };
  } catch (err) {
    const code = err instanceof GatewayError ? err.code : "gateway_error";
    const indeterminate =
      code === "gateway_unreachable" ||
      code === "gateway_unavailable" ||
      code === "gateway_bad_response";
    if (indeterminate) {
      // Gateway may have created the bill before timing out; keep pending for reconciliation.
      await db
        .from("payment_attempts")
        .update({ failure_reason: code })
        .eq("id", reserved.id)
        .eq("status", "pending");
    } else {
      // Deterministic rejection: close the attempt so it is not mistaken for open.
      await db
        .from("payment_attempts")
        .update({
          status: "failed",
          failure_reason: code,
          settled_at: new Date().toISOString(),
        })
        .eq("id", reserved.id)
        .eq("status", "pending");
    }
    logError({ event: "payments.create_checkout_failed", detail: err });
    return {
      ok: false as const,
      reason: "gateway_error" as const,
      detail: err instanceof GatewayError ? err.code : undefined,
    };
  }
}

export async function listAttempts(ctx: Ctx, invoiceId: string) {
  const { data, error } = await ctx.supabase
    .from("payment_attempts")
    .select(ATTEMPT_COLUMNS)
    .eq("invoice_id", invoiceId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return data ?? [];
}

/**
 * Asks the gateway for the bill's real status and settles if terminal. Safe for
 * the owner to trigger (e.g. on return from checkout): the outcome comes from
 * the gateway, never from the caller.
 */
export async function refreshAttempt(ctx: Ctx, attemptId: string) {
  const { data: attempt } = await ctx.supabase
    .from("payment_attempts")
    .select(ATTEMPT_COLUMNS)
    .eq("id", attemptId)
    .maybeSingle();
  if (!attempt) return { ok: false as const, reason: "not_found" as const };
  if (attempt.status === "succeeded") return { ok: true as const, attempt };
  const result = await verifyAndSettle(attempt.provider_code, attempt.provider_ref, "refresh");
  const { data: fresh } = await ctx.supabase
    .from("payment_attempts")
    .select(ATTEMPT_COLUMNS)
    .eq("id", attemptId)
    .maybeSingle();
  return { ok: true as const, attempt: fresh ?? attempt, gateway: result.gatewayStatus };
}

export async function refreshByReference(ctx: Ctx, reference: string) {
  const { data } = await ctx.supabase
    .from("payment_attempts")
    .select("id")
    .eq("provider_ref", reference)
    .maybeSingle();
  if (!data) return { ok: false as const, reason: "not_found" as const };
  return refreshAttempt(ctx, data.id);
}

/**
 * Cancelling only hides a checkout locally once the gateway says it is no
 * longer payable; a still-live bill keeps its row so a late payment is never lost.
 */
export async function cancelAttempt(ctx: Ctx, attemptId: string) {
  const { data: attempt } = await ctx.supabase
    .from("payment_attempts")
    .select(ATTEMPT_COLUMNS)
    .eq("id", attemptId)
    .maybeSingle();
  if (!attempt) return { ok: false as const, reason: "not_found" as const };
  if (attempt.status !== "pending") return { ok: false as const, reason: "not_pending" as const };
  const result = await verifyAndSettle(attempt.provider_code, attempt.provider_ref, "cancel");
  if (result.gatewayStatus === null && new Date(attempt.expires_at).getTime() > Date.now()) {
    return { ok: false as const, reason: "still_payable" as const, expiresAt: attempt.expires_at };
  }
  if (result.gatewayStatus === null) {
    await settle(
      attempt.provider_code,
      attempt.provider_ref,
      "cancelled",
      { source: "cancel" },
      "cancelled_by_user",
    );
  }
  return { ok: true as const };
}

/** Single writer of money: delegates to the locking database routine. */
export async function settle(
  providerCode: string,
  providerRef: string,
  status: "succeeded" | "failed" | "expired" | "cancelled",
  payload: Record<string, unknown> = {},
  failureReason: string | null = null,
) {
  const db = await admin();
  const { data, error } = await db.rpc("settle_payment_attempt", {
    _provider_code: providerCode,
    _provider_ref: providerRef,
    _status: status,
    _payload: payload as never,
    _failure_reason: failureReason ?? undefined,
  });
  if (error) throw error;
  return data as Record<string, unknown>;
}

/**
 * Re-reads the bill from the gateway and settles on a terminal state. Also
 * cross-checks the paid amount and currency against our attempt before recording money.
 */
export async function verifyAndSettle(providerCode: string, reference: string, source: string) {
  const gateway = gatewayFor(providerCode);
  const db = await admin();
  const { data: attempt } = await db
    .from("payment_attempts")
    .select("id, amount, currency, status")
    .eq("provider_code", providerCode)
    .eq("provider_ref", reference)
    .maybeSingle();
  if (!attempt) return { ok: false as const, reason: "attempt_not_found", gatewayStatus: null };

  const bill = await gateway.fetchStatus(reference);
  if (bill.refunded) {
    logError({
      event: "payments.gateway_refunded",
      detail: { reference, source, raw: bill.raw },
    });
    await db
      .from("payment_attempts")
      .update({ needs_review: true, failure_reason: "gateway_refunded" })
      .eq("id", attempt.id);
    return { ok: false as const, reason: "gateway_refunded", gatewayStatus: null };
  }
  if (!bill.status) return { ok: true as const, reason: "pending", gatewayStatus: null };

  if (
    bill.status === "succeeded" &&
    bill.currency &&
    attempt.currency &&
    bill.currency.toUpperCase() !== String(attempt.currency).toUpperCase()
  ) {
    logError({
      event: "payments.currency_mismatch",
      detail: { reference, gateway: bill.currency, ours: attempt.currency },
    });
    await db
      .from("payment_attempts")
      .update({ needs_review: true, failure_reason: "currency_mismatch" })
      .eq("id", attempt.id);
    return { ok: false as const, reason: "currency_mismatch", gatewayStatus: bill.status };
  }

  if (
    bill.status === "succeeded" &&
    bill.amount !== null &&
    Math.abs(bill.amount - Number(attempt.amount)) > 0.005
  ) {
    logError({
      event: "payments.amount_mismatch",
      detail: { reference, gateway: bill.amount, ours: attempt.amount },
    });
    await db
      .from("payment_attempts")
      .update({ needs_review: true, failure_reason: "amount_mismatch" })
      .eq("id", attempt.id);
    return { ok: false as const, reason: "amount_mismatch", gatewayStatus: bill.status };
  }

  const result = await settle(
    providerCode,
    reference,
    bill.status,
    { ...bill.raw, source, tranId: bill.transactionId },
    bill.status === "succeeded" ? null : bill.status,
  );
  return { ok: true as const, result, gatewayStatus: bill.status };
}

/**
 * Fallback reconciliation (spec §3.1 step 7): checks pending attempts whose
 * checkout window has closed. Never polls live bills.
 */
export async function reconcilePendingSystem(limit = 100) {
  const db = await admin();
  const { data: stale } = await db
    .from("payment_attempts")
    .select("provider_code, provider_ref")
    .eq("status", "pending")
    .lt("expires_at", new Date(Date.now() - 60_000).toISOString())
    .not("provider_ref", "is", null)
    .limit(limit);
  let settled = 0;
  let errors = 0;
  for (const row of stale ?? []) {
    try {
      const r = await verifyAndSettle(row.provider_code, row.provider_ref, "reconciler");
      if (r.gatewayStatus) settled += 1;
      else if (r.reason === "attempt_not_found") continue;
      else {
        // Gateway still says pending well after expiry: treat as expired.
        await settle(
          row.provider_code,
          row.provider_ref,
          "expired",
          { source: "reconciler" },
          "timeout",
        );
        settled += 1;
      }
    } catch (err) {
      errors += 1;
      logError({
        event: "payments.reconcile_failed",
        detail: { ref: row.provider_ref, err: String(err) },
      });
    }
  }
  return { ok: true as const, checked: stale?.length ?? 0, settled, errors };
}

export async function reconcilePending(ctx: Ctx) {
  if (!(await isFinanceStaff(ctx))) return { ok: false as const, reason: "forbidden" as const };
  return reconcilePendingSystem();
}

/** Recent gateway callbacks, for the finance operations view. */
export async function recentWebhookEvents(ctx: Ctx, limit = 25) {
  const { data, error } = await ctx.supabase
    .from("payment_webhook_events")
    .select("id, event_ref, provider_ref, signature_verified, result, processed_at, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}
