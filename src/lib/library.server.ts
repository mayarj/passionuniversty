/**
 * Library — server logic.
 *
 * Lending rules (condition, borrowing limits, overdue block, renewal limits,
 * one active loan per copy, the 7-day hold on the next reservation) are all
 * enforced by database triggers. Nothing here re-implements them; this layer
 * checks who is asking, calls the database and turns its refusals into
 * readable messages.
 */
import { ErrorCode, fail } from "@/lib/server-errors";
import { LENDABLE_CONDITIONS } from "@/lib/library.schemas";

type Ctx = { supabase: any; userId: string; correlationId?: string | null };

/** Runs the desk: issues, returns, catalogue and write-offs. */
export const LIBRARY_STAFF_ROLES = ["super_admin", "admin", "registrar", "staff"] as const;

async function rolesOf(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  return (data ?? []).map((r: { role: string }) => r.role as string);
}

async function assertLibrarian(ctx: Ctx, reason: string) {
  const roles = await rolesOf(ctx);
  if (!roles.some((r) => LIBRARY_STAFF_ROLES.includes(r as never))) {
    const { denyForbidden } = await import("@/lib/deny");
    denyForbidden(ctx, reason);
  }
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

async function audit(
  action: string,
  ctx: Ctx,
  entityId: string | null,
  metadata: Record<string, unknown>,
) {
  const db = await admin();
  await db.from("audit_log").insert({
    actor_id: ctx.userId,
    action,
    entity: "library",
    entity_id: entityId,
    metadata: {
      ...metadata,
      ...(ctx.correlationId ? { correlation_id: ctx.correlationId } : {}),
    } as never,
  });
}

/* ------------------------------ catalogue ------------------------------ */

export async function searchCatalogue(
  ctx: Ctx,
  input: {
    search?: string;
    subject?: string;
    availableOnly?: boolean;
    page: number;
    pageSize: number;
  },
) {
  const from = (input.page - 1) * input.pageSize;
  let query = ctx.supabase
    .from("library_titles")
    .select("*", { count: "exact" })
    .order("title_en")
    .range(from, from + input.pageSize - 1);

  if (input.search) {
    // Strip PostgREST filter syntax so the term stays a plain search value.
    const safe = input.search
      .replace(/[,()*%\\:."']/g, " ")
      .trim()
      .slice(0, 100);
    const term = `%${safe}%`;
    query = query.or(
      `title_en.ilike.${term},title_ar.ilike.${term},author.ilike.${term},isbn.ilike.${term}`,
    );
  }
  if (input.subject) query = query.eq("subject", input.subject);

  const { data, error, count } = await query;
  if (error) fail(ErrorCode.INTERNAL, error);

  // Copy-level rows (barcode, condition) are library-staff data: read them with
  // the privileged client and expose only the availability counts.
  const titleIds = (data ?? []).map((t: any) => t.id as string);
  const db = await admin();
  const copiesByTitle = new Map<string, { id: string; condition: string }[]>();
  const onLoan = new Set<string>();
  if (titleIds.length) {
    const { data: copies } = await db
      .from("library_copies")
      .select("id,title_id,condition")
      .in("title_id", titleIds);
    for (const c of (copies ?? []) as any[]) {
      copiesByTitle.set(c.title_id, [
        ...(copiesByTitle.get(c.title_id) ?? []),
        { id: c.id, condition: c.condition },
      ]);
    }
    const copyIds = ((copies ?? []) as any[]).map((c) => c.id as string);
    if (copyIds.length) {
      const { data: loans } = await db
        .from("library_loans")
        .select("copy_id")
        .eq("status", "active")
        .in("copy_id", copyIds);
      for (const l of (loans ?? []) as any[]) onLoan.add(l.copy_id as string);
    }
  }

  const rows = (data ?? []).map((t: any) => {
    const copies = copiesByTitle.get(t.id) ?? [];
    const lendable = copies.filter((c) => LENDABLE_CONDITIONS.includes(c.condition as never));
    const available = lendable.filter((c) => !onLoan.has(c.id));
    return {
      ...t,
      copies_total: copies.length,
      copies_available: available.length,
    };
  });

  const filtered = input.availableOnly ? rows.filter((r: any) => r.copies_available > 0) : rows;
  return { rows: filtered, total: count ?? filtered.length };
}

export async function saveTitle(ctx: Ctx, input: any) {
  await assertLibrarian(ctx, "not library staff");
  const db = await admin();
  const payload = {
    title_ar: input.titleAr,
    title_en: input.titleEn,
    author: input.author ?? null,
    isbn: input.isbn ?? null,
    subject: input.subject ?? null,
    language: input.language ?? "ar",
    shelf_location: input.shelfLocation ?? null,
  };
  const { data, error } = input.id
    ? await db.from("library_titles").update(payload).eq("id", input.id).select().single()
    : await db.from("library_titles").insert(payload).select().single();
  if (error) fail(ErrorCode.INTERNAL, error);
  await audit(input.id ? "library.title.updated" : "library.title.created", ctx, data.id, {});
  return data;
}

export async function saveCopy(ctx: Ctx, input: any) {
  await assertLibrarian(ctx, "not library staff");
  const db = await admin();
  const payload = {
    title_id: input.titleId,
    barcode: input.barcode,
    condition: input.condition ?? "good",
  };
  const { data, error } = input.id
    ? await db.from("library_copies").update(payload).eq("id", input.id).select().single()
    : await db.from("library_copies").insert(payload).select().single();
  if (error) fail(ErrorCode.INVALID_INPUT, error);
  await audit("library.copy.saved", ctx, data.id, { barcode: input.barcode });
  return data;
}

/* -------------------------------- desk -------------------------------- */

export async function lendCopy(ctx: Ctx, input: { barcode: string; borrowerId: string }) {
  await assertLibrarian(ctx, "not library staff");
  const db = await admin();

  const { data: copy } = await db
    .from("library_copies")
    .select("id, title_id")
    .eq("barcode", input.barcode)
    .maybeSingle();
  if (!copy) fail(ErrorCode.NOT_FOUND, "unknown_barcode");

  const { data: staffRole } = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", input.borrowerId);
  const isStaff = !(staffRole ?? []).some((r: any) => r.role === "student");
  const dueOn = new Date(Date.now() + (isStaff ? 42 : 21) * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const { data, error } = await db
    .from("library_loans")
    .insert({
      copy_id: copy.id,
      borrower_id: input.borrowerId,
      due_on: dueOn,
      issued_by: ctx.userId,
    })
    .select()
    .single();
  if (error) fail(ErrorCode.INVALID_INPUT, error);

  // A reservation held for this borrower is satisfied by the loan.
  await db
    .from("library_reservations")
    .update({ status: "fulfilled" })
    .eq("title_id", copy.title_id)
    .eq("borrower_id", input.borrowerId)
    .in("status", ["waiting", "ready_for_pickup"]);

  await audit("library.loan.issued", ctx, data.id, { barcode: input.barcode });
  return data;
}

export async function returnCopy(ctx: Ctx, input: { barcode: string }) {
  await assertLibrarian(ctx, "not library staff");
  const db = await admin();
  const { data: copy } = await db
    .from("library_copies")
    .select("id")
    .eq("barcode", input.barcode)
    .maybeSingle();
  if (!copy) fail(ErrorCode.NOT_FOUND, "unknown_barcode");

  const { data, error } = await db
    .from("library_loans")
    .update({ returned_at: new Date().toISOString(), status: "returned" })
    .eq("copy_id", copy.id)
    .eq("status", "active")
    .select()
    .maybeSingle();
  if (error) fail(ErrorCode.INVALID_INPUT, error);
  if (!data) fail(ErrorCode.NOT_FOUND, "copy_not_on_loan");
  await audit("library.loan.returned", ctx, data.id, { barcode: input.barcode });
  return data;
}

export async function renewLoan(ctx: Ctx, input: { loanId: string }) {
  const db = await admin();
  const { data: loan } = await db
    .from("library_loans")
    .select("id, borrower_id, renewals, status")
    .eq("id", input.loanId)
    .maybeSingle();
  if (!loan) fail(ErrorCode.NOT_FOUND, "unknown_loan");

  // A borrower may renew their own loan; library staff may renew any loan.
  if (loan.borrower_id !== ctx.userId) await assertLibrarian(ctx, "not own loan");

  const { data, error } = await db
    .from("library_loans")
    .update({ renewals: (loan.renewals ?? 0) + 1 })
    .eq("id", input.loanId)
    .select()
    .single();
  if (error) fail(ErrorCode.INVALID_INPUT, error);
  await audit("library.loan.renewed", ctx, data.id, { renewals: data.renewals });
  return data;
}

export async function reportIncident(ctx: Ctx, input: any) {
  await assertLibrarian(ctx, "not library staff");
  const db = await admin();
  const { data, error } = await db
    .from("library_incidents")
    .insert({
      copy_id: input.copyId,
      incident_type: input.incidentType,
      description: input.description,
      borrower_id: input.borrowerId ?? null,
      reported_by: ctx.userId,
    })
    .select()
    .single();
  if (error) fail(ErrorCode.INVALID_INPUT, error);
  await audit("library.incident.recorded", ctx, data.id, { type: input.incidentType });
  return data;
}

/* ----------------------------- reservations ---------------------------- */

export async function reserveTitle(ctx: Ctx, input: { titleId: string }) {
  const { data, error } = await ctx.supabase
    .from("library_reservations")
    .insert({ title_id: input.titleId, borrower_id: ctx.userId })
    .select()
    .single();
  if (error) fail(ErrorCode.INVALID_INPUT, error);
  await audit("library.reservation.placed", ctx, data.id, { title_id: input.titleId });
  return data;
}

export async function cancelReservation(ctx: Ctx, input: { reservationId: string }) {
  const { data, error } = await ctx.supabase
    .from("library_reservations")
    .update({ status: "cancelled", cancelled_reason: "cancelled by borrower" })
    .eq("id", input.reservationId)
    .select()
    .maybeSingle();
  if (error) fail(ErrorCode.INVALID_INPUT, error);
  if (!data) fail(ErrorCode.NOT_FOUND, "unknown_reservation");
  return data;
}

/* ------------------------------ my shelf ------------------------------- */

export async function myLibrary(ctx: Ctx) {
  const { data: loans, error } = await ctx.supabase
    .from("library_loans")
    .select("*, library_copies(barcode, title_id, library_titles(title_ar, title_en, author))")
    .eq("borrower_id", ctx.userId)
    .order("due_on");
  if (error) fail(ErrorCode.INTERNAL, error);

  const { data: reservations } = await ctx.supabase
    .from("library_reservations")
    .select("*, library_titles(title_ar, title_en, author)")
    .eq("borrower_id", ctx.userId)
    .in("status", ["waiting", "ready_for_pickup"])
    .order("created_at");

  const titleIds = (loans ?? []).map((l: any) => l.library_copies?.title_id).filter(Boolean);
  const waitingByTitle = new Map<string, number>();
  if (titleIds.length) {
    const { data: waiting } = await ctx.supabase
      .from("library_reservations")
      .select("title_id")
      .in("title_id", titleIds)
      .in("status", ["waiting", "ready_for_pickup"]);
    for (const r of waiting ?? []) {
      waitingByTitle.set(r.title_id, (waitingByTitle.get(r.title_id) ?? 0) + 1);
    }
  }

  return {
    loans: (loans ?? []).map((l: any) => ({
      ...l,
      reservations_waiting: waitingByTitle.get(l.library_copies?.title_id) ?? 0,
    })),
    reservations: reservations ?? [],
  };
}

/* -------------------------------- desk view ---------------------------- */

export async function deskOverview(ctx: Ctx) {
  await assertLibrarian(ctx, "not library staff");
  const db = await admin();
  const { data: loans } = await db
    .from("library_loans")
    .select("*, library_copies(barcode, library_titles(title_ar, title_en))")
    .eq("status", "active")
    .order("due_on")
    .limit(200);
  const { data: reservations } = await db
    .from("library_reservations")
    .select("*, library_titles(title_ar, title_en)")
    .in("status", ["waiting", "ready_for_pickup"])
    .order("created_at")
    .limit(200);
  return { loans: loans ?? [], reservations: reservations ?? [] };
}
