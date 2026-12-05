/**
 * Office hours / meeting booking (Phase 4.3).
 *
 * Correctness lives in the database, as the plan requires:
 *  - `office_hour_bookings_slot_uq` (partial unique on status = 'booked') is
 *    what actually prevents a double booking. Two students clicking at the same
 *    instant both pass any application-level check; one of them gets a unique
 *    violation, which this module turns into a friendly "just taken".
 *  - `enforce_office_hour_booking` rejects closed or past slots and enforces the
 *    2-hour student cancellation window.
 *  - RLS decides who may host, read and book. This module shapes reads, resolves
 *    display names with the service role, notifies the other party, and writes
 *    the audit row.
 *
 * Recurring availability is stored as a template and materialised into concrete
 * slots by the `office_hours_materialize` ops job with a rolling horizon, so a
 * weekly office hour never runs out of bookable dates.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type {
  BookSlotValue,
  CancelBookingValue,
  ListSlotsValue,
  SaveSlotValue,
  SaveTemplateValue,
} from "@/lib/office-hours.schemas";
import { log, logWarn } from "@/lib/log.server";

type Ctx = {
  supabase: SupabaseClient<Database>;
  userId: string;
  correlationId?: string | null;
};

/** Syria has no DST; template wall-clock times are interpreted at UTC+3. */
const CAMPUS_OFFSET_MINUTES = 180;

const SLOT_ROW =
  "id,teacher_id,template_id,course_id,starts_at,ends_at,mode,location_or_url,note,is_open,created_at";
const BOOKING_ROW =
  "id,slot_id,student_user_id,student_id,topic,status,cancel_reason,cancelled_at,created_at";

const MATERIALISE_TEMPLATES = 200;

export type OfficeHourSlot = {
  id: string;
  teacher_id: string;
  template_id: string | null;
  course_id: string | null;
  starts_at: string;
  ends_at: string;
  mode: string;
  location_or_url: string | null;
  note: string | null;
  is_open: boolean;
  created_at: string;
  course?: { id: string; code: string; title_ar: string; title_en: string } | null;
  teacher_name?: string | null;
  booking?: {
    id: string;
    student_user_id: string | null;
    student_name?: string | null;
    topic: string | null;
    status: string;
  } | null;
};

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function writeAudit(
  ctx: Ctx,
  action: string,
  entity: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  const db = await admin();
  await db.from("audit_log").insert({
    actor_id: ctx.userId,
    action,
    entity,
    entity_id: entityId,
    metadata: {
      ...metadata,
      ...(ctx.correlationId ? { correlation_id: ctx.correlationId } : {}),
    } as never,
  });
}

/** Resolves display names for a set of user ids (service role: profiles are RLS-scoped). */
async function namesOf(userIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return new Map();
  const db = await admin();
  const { data } = await db
    .from("profiles")
    .select("id,full_name_ar,full_name_en")
    .in("id", unique);
  return new Map(
    (data ?? []).map((p) => [p.id, (p.full_name_ar || p.full_name_en || "") as string]),
  );
}

/* ---------------------------------------------------------------- templates */

export type OfficeHourTemplate = {
  id: string;
  teacher_id: string;
  course_id: string | null;
  weekday: number;
  start_time: string;
  end_time: string;
  slot_minutes: number;
  mode: string;
  location_or_url: string | null;
  horizon_days: number;
  is_active: boolean;
  course?: OfficeHourSlot["course"];
};

export async function listTemplates(ctx: Ctx): Promise<OfficeHourTemplate[]> {
  const { data, error } = await ctx.supabase
    .from("office_hour_templates")
    .select(
      "id,teacher_id,course_id,weekday,start_time,end_time,slot_minutes,mode,location_or_url,horizon_days,is_active,courses(id,code,title_ar,title_en)",
    )
    .eq("teacher_id", ctx.userId)
    .order("weekday")
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => {
    const { courses, ...rest } = row as Record<string, unknown> & { courses?: unknown };
    return {
      ...rest,
      course: (courses ?? null) as OfficeHourSlot["course"],
    } as OfficeHourTemplate;
  });
}

export async function saveTemplate(ctx: Ctx, input: SaveTemplateValue) {
  const columns = {
    teacher_id: ctx.userId,
    course_id: input.courseId ?? null,
    weekday: input.weekday,
    start_time: input.startTime,
    end_time: input.endTime,
    slot_minutes: input.slotMinutes,
    mode: input.mode,
    location_or_url: input.locationOrUrl ?? null,
    horizon_days: input.horizonDays,
    is_active: input.isActive,
  };

  const { data, error } = input.id
    ? await ctx.supabase
        .from("office_hour_templates")
        .update(columns)
        .eq("id", input.id)
        .select("id")
        .maybeSingle()
    : await ctx.supabase.from("office_hour_templates").insert(columns).select("id").maybeSingle();

  if (error) throw new Error(error.message || "forbidden");
  if (!data) throw new Error("forbidden");

  await writeAudit(
    ctx,
    input.id ? "office_hours.template_update" : "office_hours.template_create",
    "office_hour_templates",
    data.id,
    { weekday: input.weekday, start_time: input.startTime, end_time: input.endTime },
  );

  // Fill the horizon immediately so the teacher sees bookable slots at once.
  const created = await materialiseTemplate(data.id);
  return { id: data.id, created };
}

export async function deleteTemplate(ctx: Ctx, id: string) {
  const { error, count } = await ctx.supabase
    .from("office_hour_templates")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) throw new Error(error.message);
  if (!count) throw new Error("forbidden");
  await writeAudit(ctx, "office_hours.template_delete", "office_hour_templates", id, {});
  return { ok: true };
}

/* ------------------------------------------------------------ materialising */

function campusInstant(date: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), h ?? 0, m ?? 0) -
      CAMPUS_OFFSET_MINUTES * 60_000,
  );
}

/**
 * Generates the missing slots for one template up to its rolling horizon.
 * Idempotent: `office_hour_slots_template_start_uq` plus `ignoreDuplicates`
 * means re-running a tick creates nothing new.
 */
export async function materialiseTemplate(templateId: string): Promise<number> {
  const db = await admin();
  const { data: template } = await db
    .from("office_hour_templates")
    .select("*")
    .eq("id", templateId)
    .maybeSingle();
  if (!template || !template.is_active) return 0;

  const now = Date.now();
  const rows: Database["public"]["Tables"]["office_hour_slots"]["Insert"][] = [];

  for (let day = 0; day <= template.horizon_days; day += 1) {
    const cursor = new Date(now + day * 86_400_000);
    if (cursor.getUTCDay() !== template.weekday) continue;

    let start = campusInstant(cursor, template.start_time.slice(0, 5));
    const windowEnd = campusInstant(cursor, template.end_time.slice(0, 5));
    const step = template.slot_minutes * 60_000;

    while (start.getTime() + step <= windowEnd.getTime()) {
      const end = new Date(start.getTime() + step);
      if (start.getTime() > now) {
        rows.push({
          teacher_id: template.teacher_id,
          template_id: template.id,
          course_id: template.course_id,
          starts_at: start.toISOString(),
          ends_at: end.toISOString(),
          mode: template.mode,
          location_or_url: template.location_or_url,
        });
      }
      start = end;
    }
  }

  if (!rows.length) return 0;
  const { data, error } = await db
    .from("office_hour_slots")
    .upsert(rows, { onConflict: "template_id,starts_at", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  return data?.length ?? 0;
}

/** Ops job body: keeps every active template's horizon filled. Bounded per run. */
export async function materialiseOfficeHours(): Promise<number> {
  const db = await admin();
  const { data } = await db
    .from("office_hour_templates")
    .select("id")
    .eq("is_active", true)
    .limit(MATERIALISE_TEMPLATES);

  let total = 0;
  for (const row of data ?? []) {
    try {
      total += await materialiseTemplate(row.id);
    } catch (error) {
      logWarn({
        event: "office_hours.materialise_failed",
        detail: { template_id: row.id, message: (error as Error).message },
      });
    }
  }
  return total;
}

/* -------------------------------------------------------------------- slots */

/**
 * `mine` returns the slots the caller hosts (including booked and closed ones);
 * `available` leans on the read policy, which only exposes open upcoming slots
 * and slots the caller has booked.
 */
export async function listSlots(ctx: Ctx, input: ListSlotsValue): Promise<OfficeHourSlot[]> {
  let query = ctx.supabase
    .from("office_hour_slots")
    .select(`${SLOT_ROW},courses(id,code,title_ar,title_en)`)
    .order("starts_at")
    .limit(input.limit);

  if (input.scope === "mine") {
    query = query
      .eq("teacher_id", ctx.userId)
      .gte("ends_at", new Date(Date.now() - 30 * 86_400_000).toISOString());
  } else {
    query = query.gt("ends_at", new Date().toISOString()).eq("is_open", true);
    if (input.teacherId) query = query.eq("teacher_id", input.teacherId);
  }
  if (input.courseId) query = query.eq("course_id", input.courseId);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const slots = (data ?? []).map((row) => {
    const { courses, ...rest } = row as Record<string, unknown> & { courses?: unknown };
    return { ...rest, course: (courses ?? null) as OfficeHourSlot["course"] } as OfficeHourSlot;
  });
  if (!slots.length) return slots;

  // Active bookings, so `available` can hide taken slots and `mine` can show who booked.
  const db = await admin();
  const { data: bookings } = await db
    .from("office_hour_bookings")
    .select("id,slot_id,student_user_id,topic,status")
    .in(
      "slot_id",
      slots.map((s) => s.id),
    )
    .eq("status", "booked");

  const names = await namesOf([
    ...slots.map((s) => s.teacher_id),
    ...(bookings ?? []).map((b) => b.student_user_id),
  ]);
  const bySlot = new Map((bookings ?? []).map((b) => [b.slot_id, b]));

  return slots.map((slot) => {
    const booking = bySlot.get(slot.id);
    const canSeeBookingDetails =
      !!booking && (slot.teacher_id === ctx.userId || booking.student_user_id === ctx.userId);
    return {
      ...slot,
      teacher_name: names.get(slot.teacher_id) ?? null,
      booking: booking
        ? {
            id: booking.id,
            student_user_id: canSeeBookingDetails ? booking.student_user_id : null,
            student_name:
              slot.teacher_id === ctx.userId ? (names.get(booking.student_user_id) ?? null) : null,
            topic: canSeeBookingDetails ? booking.topic : null,
            status: booking.status,
          }
        : null,
    };
  });
}

export async function saveSlot(ctx: Ctx, input: SaveSlotValue) {
  const { data: roles } = await ctx.supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", ctx.userId);
  const hostRoles = [
    "teacher",
    "trainer",
    "staff",
    "registrar",
    "admin",
    "super_admin",
    "department_head",
    "dean",
  ];
  if (!(roles ?? []).some((r: { role: string }) => hostRoles.includes(r.role))) {
    throw new Error("forbidden");
  }
  const columns = {
    teacher_id: ctx.userId,
    course_id: input.courseId ?? null,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    mode: input.mode,
    location_or_url: input.locationOrUrl ?? null,
    note: input.note ?? null,
    is_open: input.isOpen,
  };

  const { data, error } = input.id
    ? await ctx.supabase
        .from("office_hour_slots")
        .update(columns)
        .eq("id", input.id)
        .select(SLOT_ROW)
        .maybeSingle()
    : await ctx.supabase.from("office_hour_slots").insert(columns).select(SLOT_ROW).maybeSingle();

  if (error) throw new Error(error.message || "forbidden");
  if (!data) throw new Error("forbidden");

  await writeAudit(
    ctx,
    input.id ? "office_hours.slot_update" : "office_hours.slot_create",
    "office_hour_slots",
    (data as OfficeHourSlot).id,
    { starts_at: input.startsAt, mode: input.mode },
  );
  return data as OfficeHourSlot;
}

export async function deleteSlot(ctx: Ctx, id: string) {
  const { error, count } = await ctx.supabase
    .from("office_hour_slots")
    .delete({ count: "exact" })
    .eq("id", id);
  if (error) throw new Error(error.message);
  if (!count) throw new Error("forbidden");
  await writeAudit(ctx, "office_hours.slot_delete", "office_hour_slots", id, {});
  return { ok: true };
}

/* ----------------------------------------------------------------- bookings */

/** Maps database-enforced refusals to codes the UI can phrase kindly. */
function bookingError(error: { code?: string; message?: string }): never {
  const message = error.message ?? "";
  if (error.code === "23505" || message.includes("office_hour_bookings_slot_uq")) {
    throw new Error("slot_taken");
  }
  if (message.includes("slot_closed") || message.includes("slot_in_past")) {
    throw new Error("slot_unavailable");
  }
  if (message.includes("cancellation_window_closed")) throw new Error("cancel_window_closed");
  if (message.includes("slot_not_found")) throw new Error("not_found");
  throw new Error(message || "forbidden");
}

export async function bookSlot(ctx: Ctx, input: BookSlotValue) {
  // The student row is optional: staff and applicants may also book.
  const { data: student } = await ctx.supabase
    .from("students")
    .select("id")
    .eq("user_id", ctx.userId)
    .maybeSingle();

  const { data, error } = await ctx.supabase
    .from("office_hour_bookings")
    .insert({
      slot_id: input.slotId,
      student_user_id: ctx.userId,
      student_id: student?.id ?? null,
      topic: input.topic ?? null,
    })
    .select(BOOKING_ROW)
    .maybeSingle();

  if (error) bookingError(error);
  if (!data) throw new Error("forbidden");

  const db = await admin();
  const { data: slot } = await db
    .from("office_hour_slots")
    .select("teacher_id,starts_at")
    .eq("id", input.slotId)
    .maybeSingle();

  if (slot) {
    const names = await namesOf([ctx.userId]);
    await db.from("notifications").insert({
      user_id: slot.teacher_id,
      source_system: "lms" as never,
      title: "طلب موعد مكتبي جديد",
      message: `${names.get(ctx.userId) ?? "طالب"} — ${new Date(slot.starts_at).toISOString()}`,
      link: "/office-hours",
    });
  }

  await writeAudit(ctx, "office_hours.book", "office_hour_bookings", data.id, {
    slot_id: input.slotId,
  });
  log({ event: "office_hours.booked", detail: { slot_id: input.slotId } });
  return data;
}

export async function cancelBooking(ctx: Ctx, input: CancelBookingValue) {
  const { data, error } = await ctx.supabase
    .from("office_hour_bookings")
    .update({ status: "cancelled", cancel_reason: input.reason ?? null })
    .eq("id", input.bookingId)
    .eq("status", "booked")
    .select(BOOKING_ROW)
    .maybeSingle();

  if (error) bookingError(error);
  if (!data) throw new Error("not_found");

  // Tell the other party: the host when a student cancels, the student otherwise.
  const db = await admin();
  const { data: slot } = await db
    .from("office_hour_slots")
    .select("teacher_id,starts_at")
    .eq("id", data.slot_id)
    .maybeSingle();

  const recipient =
    slot && slot.teacher_id === ctx.userId ? data.student_user_id : (slot?.teacher_id ?? null);
  if (recipient) {
    await db.from("notifications").insert({
      user_id: recipient,
      source_system: "lms" as never,
      title: "إلغاء موعد مكتبي",
      message: slot ? new Date(slot.starts_at).toISOString() : "",
      link: "/office-hours",
    });
  }

  await writeAudit(ctx, "office_hours.cancel", "office_hour_bookings", data.id, {
    slot_id: data.slot_id,
  });
  return data;
}

/** The caller's own bookings, upcoming first. */
export type OfficeHourBooking = {
  id: string;
  slot_id: string;
  student_user_id: string;
  student_id: string | null;
  topic: string | null;
  status: string;
  cancel_reason: string | null;
  cancelled_at: string | null;
  created_at: string;
  slot: OfficeHourSlot | null;
};

export async function myBookings(ctx: Ctx, limit = 50): Promise<OfficeHourBooking[]> {
  const { data, error } = await ctx.supabase
    .from("office_hour_bookings")
    .select(`${BOOKING_ROW},office_hour_slots(${SLOT_ROW})`)
    .eq("student_user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);

  const rows = (data ?? []).map((row) => {
    const { office_hour_slots, ...rest } = row as Record<string, unknown> & {
      office_hour_slots?: unknown;
    };
    return {
      ...rest,
      slot: (office_hour_slots ?? null) as OfficeHourSlot | null,
    } as OfficeHourBooking;
  });

  const names = await namesOf(rows.map((r) => r.slot?.teacher_id ?? "").filter(Boolean));
  return rows.map((r) => ({
    ...r,
    slot: r.slot ? { ...r.slot, teacher_name: names.get(r.slot.teacher_id) ?? null } : null,
  }));
}

/** Hosts with at least one open upcoming slot, for the student-side filter. */
export async function bookableHosts(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("office_hour_slots")
    .select("teacher_id")
    .gt("ends_at", new Date().toISOString())
    .eq("is_open", true)
    .limit(500);
  if (error) throw new Error(error.message);

  const ids = [...new Set((data ?? []).map((r) => r.teacher_id))];
  const names = await namesOf(ids);
  return ids.map((id) => ({ id, name: names.get(id) ?? "" }));
}
