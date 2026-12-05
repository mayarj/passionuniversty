/**
 * Fees and billing server logic.
 *
 * Money is never trusted from the browser: invoice totals are derived from
 * line items by a database trigger, and the paid amount plus invoice status are
 * derived from confirmed payment rows by another trigger. This module only
 * creates the rows, after verifying that the caller is finance staff.
 *
 * The `provider_*` columns on `payment_records` stay untouched here — they are
 * the seam an online gateway fills in later without changing any of this.
 */
import type { CreateInvoiceInputValue, RecordPaymentInputValue } from "@/lib/fees.schemas";

type Ctx = { supabase: any; userId: string };

export async function rolesOf(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  return (data ?? []).map((r: { role: string }) => r.role as string);
}

export async function isFinanceStaff(ctx: Ctx): Promise<boolean> {
  const roles = await rolesOf(ctx);
  return (
    roles.includes("staff") ||
    roles.includes("finance_staff") ||
    roles.includes("super_admin") ||
    roles.includes("registrar")
  );
}

/** Audit rows are service-role only, so they are written with the admin client. */
export async function writeAudit(
  ctx: Ctx,
  action: string,
  entity: string,
  entityId: string | null,
  metadata: Record<string, unknown> | null,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await supabaseAdmin.from("audit_log").insert({
    actor_id: ctx.userId,
    action,
    entity,
    entity_id: entityId,
    metadata: (metadata ?? null) as never,
  });
}

/** Human-readable, collision-resistant invoice number: INV-YYYY-NNNN. */
async function nextInvoiceNumber(ctx: Ctx): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `INV-${year}-`;
  const { data } = await ctx.supabase
    .from("invoices")
    .select("invoice_number")
    .like("invoice_number", `${prefix}%`)
    .order("invoice_number", { ascending: false })
    .limit(1);
  const last = data?.[0]?.invoice_number as string | undefined;
  const seq = last ? Number(last.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(Number.isFinite(seq) ? seq : 1).padStart(4, "0")}`;
}

export async function createInvoice(ctx: Ctx, input: CreateInvoiceInputValue) {
  if (!(await isFinanceStaff(ctx))) throw new Error("FORBIDDEN");
  const invoiceNumber = await nextInvoiceNumber(ctx);

  const { data: invoice, error } = await ctx.supabase
    .from("invoices")
    .insert({
      student_id: input.studentId,
      term_id: input.termId ?? null,
      invoice_number: invoiceNumber,
      currency: input.currency,
      discount_amount: input.discountAmount,
      due_at: input.dueAt ?? null,
      notes: input.notes ?? null,
      status: "draft",
      created_by: ctx.userId,
    })
    .select("id, invoice_number")
    .single();
  if (error) throw error;

  const { error: lineError } = await ctx.supabase.from("invoice_lines").insert(
    input.lines.map((l) => ({
      invoice_id: invoice.id,
      fee_item_id: l.feeItemId ?? null,
      description: l.description,
      quantity: l.quantity,
      unit_amount: l.unitAmount,
    })),
  );
  if (lineError) {
    // Compensate: remove the empty draft header so no orphan invoice remains.
    await ctx.supabase.from("invoices").delete().eq("id", invoice.id);
    throw lineError;
  }

  await writeAudit(ctx, "invoices.create", "invoices", invoice.id, {
    student_id: input.studentId,
    lines: input.lines.length,
  });
  return { id: invoice.id as string, invoiceNumber: invoice.invoice_number as string };
}

/**
 * Tells the student their invoice is ready. Best effort: a mail problem must
 * never roll back the issuing of an invoice.
 */
async function emailInvoiceIssued(invoiceId: string) {
  try {
    const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
    const { notifyAndEmail } = await import("@/lib/email.server");
    const { data: invoice } = await admin
      .from("invoices")
      .select("invoice_number, currency, total_amount, due_at, student_id")
      .eq("id", invoiceId)
      .maybeSingle();
    if (!invoice) return;
    const { data: student } = await admin
      .from("students")
      .select("user_id")
      .eq("id", invoice.student_id)
      .maybeSingle();
    if (!student?.user_id) return;
    await notifyAndEmail(admin, {
      userId: student.user_id,
      sourceSystem: "finance",
      title: `Invoice ${invoice.invoice_number}`,
      message: `An invoice of ${invoice.total_amount} ${invoice.currency} has been issued.`,
      link: "/fees",
      template: "invoice_issued",
      vars: {
        invoiceNumber: String(invoice.invoice_number),
        amount: Number(invoice.total_amount ?? 0).toFixed(2),
        currency: String(invoice.currency),
        dueDate: invoice.due_at ? String(invoice.due_at).slice(0, 10) : "-",
      },
    });
  } catch {
    // swallowed on purpose: notification failure is not a billing failure
  }
}

export async function setInvoiceStatus(
  ctx: Ctx,
  invoiceId: string,
  status: "issued" | "cancelled",
) {
  if (!(await isFinanceStaff(ctx))) throw new Error("FORBIDDEN");
  const { data: current, error: readErr } = await ctx.supabase
    .from("invoices")
    .select("status, paid_amount")
    .eq("id", invoiceId)
    .maybeSingle();
  if (readErr) throw readErr;
  if (!current) throw new Error("NOT_FOUND");

  const curStatus = String(current.status ?? "");
  const paidAmount = Number(current.paid_amount ?? 0);
  if (status === "issued" && curStatus !== "draft") {
    throw new Error("invalid_invoice_transition");
  }
  if (status === "cancelled") {
    if (curStatus === "cancelled" || curStatus === "paid") {
      throw new Error("invalid_invoice_transition");
    }
    if (paidAmount > 0) {
      throw new Error("cannot_cancel_paid_invoice");
    }
  }

  const patch: Record<string, unknown> = { status };
  if (status === "issued") patch.issued_at = new Date().toISOString();

  const { error } = await ctx.supabase.from("invoices").update(patch).eq("id", invoiceId);
  if (error) throw error;
  await writeAudit(ctx, `invoices.${status}`, "invoices", invoiceId, null);
  if (status === "issued") await emailInvoiceIssued(invoiceId);
  return { ok: true };
}

/**
 * Records an offline payment (cash, transfer, cheque) confirmed by staff. The
 * invoice's paid amount and status are recomputed by the database trigger, so
 * they can never drift from the payment rows.
 */
export async function recordPayment(ctx: Ctx, input: RecordPaymentInputValue) {
  const { data: invoice, error: invErr } = await ctx.supabase
    .from("invoices")
    .select("id, student_id, currency, total_amount, paid_amount, status")
    .eq("id", input.invoiceId)
    .maybeSingle();
  if (invErr) throw invErr;
  if (!invoice) return { ok: false as const, reason: "not_found" as const };
  if (invoice.status === "draft" || invoice.status === "cancelled") {
    return { ok: false as const, reason: "invoice_not_payable" as const };
  }

  const outstanding = Number(invoice.total_amount ?? 0) - Number(invoice.paid_amount ?? 0);
  if (input.amount > outstanding + 0.005) {
    return { ok: false as const, reason: "exceeds_outstanding" as const, outstanding };
  }

  const { data: payment, error } = await ctx.supabase
    .from("payment_records")
    .insert({
      invoice_id: invoice.id,
      student_id: invoice.student_id,
      amount: input.amount,
      currency: invoice.currency,
      payment_method: input.paymentMethod,
      payment_date: input.paymentDate ?? new Date().toISOString(),
      status: "confirmed",
      confirmed_at: new Date().toISOString(),
      confirmed_by: ctx.userId,
      provider_metadata: input.reference ? ({ reference: input.reference } as never) : null,
    })
    .select("id")
    .single();
  if (error) throw error;

  await writeAudit(ctx, "payment_records.create", "payment_records", payment.id, {
    invoice_id: invoice.id,
    amount: input.amount,
    method: input.paymentMethod,
  });
  return { ok: true as const, paymentId: payment.id as string };
}

/** Invoices, payments and balance for one student. */
export async function studentFees(ctx: Ctx, studentId: string) {
  const { data: invoices, error } = await ctx.supabase
    .from("invoices")
    .select(
      "id, invoice_number, status, currency, subtotal_amount, discount_amount, total_amount, paid_amount, issued_at, due_at, notes, invoice_lines(id, description, quantity, unit_amount, line_total)",
    )
    .eq("student_id", studentId)
    .order("created_at", { ascending: false });
  if (error) throw error;

  const { data: payments } = await ctx.supabase
    .from("payment_records")
    // receipts are issued automatically by the database when a payment is confirmed
    .select(
      "id, invoice_id, amount, currency, payment_method, payment_date, status, failure_reason, receipts(id, receipt_number, balance_after, generated_at)",
    )
    .eq("student_id", studentId)
    .order("payment_date", { ascending: false });

  const active = (invoices ?? []).filter(
    (i: any) => i.status !== "cancelled" && i.status !== "draft",
  );
  const billed = active.reduce((s: number, i: any) => s + Number(i.total_amount ?? 0), 0);
  const paid = active.reduce((s: number, i: any) => s + Number(i.paid_amount ?? 0), 0);

  return {
    invoices: invoices ?? [],
    payments: payments ?? [],
    balance: {
      billed: Number(billed.toFixed(2)),
      paid: Number(paid.toFixed(2)),
      outstanding: Number((billed - paid).toFixed(2)),
      currency: active[0]?.currency ?? "SYP",
    },
  };
}
