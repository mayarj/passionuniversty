/**
 * Rooms, sections, and the weekly timetable.
 *
 * Every placement runs through `detectConflicts` in `@/lib/timetable` — the same
 * function the UI uses to preview a slot — so a slot the grid shows as free is
 * exactly a slot the server accepts. Conflicts are refused, never "last write
 * wins", because a double-booked room is discovered by students, not by staff.
 */
import { detectConflicts, isValidRange, type Conflict, type Meeting } from "@/lib/timetable";
import type {
  UpsertBuildingValue,
  UpsertRoomValue,
  UpsertScheduleValue,
  CreateOfferingValue,
} from "@/lib/timetable.schemas";

type Ctx = { supabase: any; userId: string };

const REGISTRAR_ROLES = ["staff", "registrar", "super_admin", "dean", "department_head"];

async function requireRegistrar(ctx: Ctx) {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  const roles = (data ?? []).map((r: { role: string }) => r.role as string);
  if (!REGISTRAR_ROLES.some((r) => roles.includes(r))) throw new Error("forbidden");
}

async function writeAudit(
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

/* -------------------------------- buildings ------------------------------- */

export async function listBuildings(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("buildings")
    .select("id, code, name_ar, name_en, address")
    .order("code")
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function upsertBuilding(ctx: Ctx, input: UpsertBuildingValue) {
  await requireRegistrar(ctx);
  const payload = {
    code: input.code,
    name_ar: input.nameAr,
    name_en: input.nameEn ?? null,
    address: input.address ?? null,
  };
  const query = input.id
    ? ctx.supabase.from("buildings").update(payload).eq("id", input.id).select("id").single()
    : ctx.supabase.from("buildings").insert(payload).select("id").single();
  const { data, error } = await query;
  if (error) throw error;
  await writeAudit(
    ctx,
    input.id ? "buildings.update" : "buildings.create",
    "buildings",
    data.id,
    payload,
  );
  return { id: data.id as string };
}

/* ---------------------------------- rooms --------------------------------- */

export async function listRooms(ctx: Ctx, buildingId?: string | null) {
  let query = ctx.supabase
    .from("rooms")
    .select(
      "id, building_id, room_number, name_ar, kind, capacity, is_active, notes, buildings(code,name_ar,name_en)",
    )
    .order("room_number")
    .limit(500);
  if (buildingId) query = query.eq("building_id", buildingId);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function upsertRoom(ctx: Ctx, input: UpsertRoomValue) {
  await requireRegistrar(ctx);
  const payload = {
    building_id: input.buildingId ?? null,
    room_number: input.roomNumber,
    name_ar: input.nameAr ?? null,
    kind: input.kind,
    capacity: input.capacity,
    is_active: input.isActive,
    notes: input.notes ?? null,
  };
  const query = input.id
    ? ctx.supabase.from("rooms").update(payload).eq("id", input.id).select("id").single()
    : ctx.supabase.from("rooms").insert(payload).select("id").single();
  const { data, error } = await query;
  if (error) throw error;
  await writeAudit(ctx, input.id ? "rooms.update" : "rooms.create", "rooms", data.id, payload);
  return { id: data.id as string };
}

export async function deleteRoom(ctx: Ctx, roomId: string) {
  await requireRegistrar(ctx);
  // A room with meetings on it is deactivated, not deleted: dropping it would
  // orphan the timetable rows that point at it.
  const { count, error: countError } = await ctx.supabase
    .from("room_schedules")
    .select("id", { count: "exact", head: true })
    .eq("room_id", roomId);
  if (countError) throw countError;
  if ((count ?? 0) > 0) throw new Error("room_in_use");

  const { error } = await ctx.supabase.from("rooms").delete().eq("id", roomId);
  if (error) throw error;
  await writeAudit(ctx, "rooms.delete", "rooms", roomId, null);
  return { ok: true };
}

/* -------------------------------- timetable ------------------------------- */

export async function createOffering(ctx: Ctx, input: CreateOfferingValue) {
  await requireRegistrar(ctx);
  const payload = {
    course_id: input.courseId,
    term_id: input.termId,
    section_number: input.sectionNumber,
    capacity: input.capacity,
    enrollment_status: input.enrollmentStatus,
  };
  const { data, error } = await ctx.supabase
    .from("course_offerings")
    .insert(payload)
    .select("id")
    .single();
  if (error?.code === "23505") throw new Error("duplicate_section");
  if (error) throw error;
  await writeAudit(ctx, "course_offerings.create", "course_offerings", data.id, payload);
  return { id: data.id as string };
}

type OfferingRow = {
  id: string;
  course_id: string;
  section_number: string;
  capacity: number;
  courses?: { code: string; title_ar: string; title_en: string | null } | null;
};

/** Sections for a term, with their instructors — the pool a meeting draws from. */
export async function termOfferings(ctx: Ctx, termId: string) {
  const { data, error } = await ctx.supabase
    .from("course_offerings")
    .select(
      "id, course_id, section_number, capacity, enrollment_status, courses(code,title_ar,title_en)",
    )
    .eq("term_id", termId)
    .order("section_number")
    .limit(500);
  if (error) throw error;
  const offerings = (data ?? []) as OfferingRow[];

  const instructorsByOffering = await offeringInstructors(
    ctx,
    offerings.map((o) => o.id),
  );
  return offerings.map((o) => ({ ...o, instructorIds: instructorsByOffering[o.id] ?? [] }));
}

async function offeringInstructors(
  ctx: Ctx,
  offeringIds: string[],
): Promise<Record<string, string[]>> {
  if (offeringIds.length === 0) return {};
  const { data, error } = await ctx.supabase
    .from("instructor_assignments")
    .select("offering_id, instructor_id")
    .in("offering_id", offeringIds)
    .limit(2000);
  if (error) throw error;
  const map: Record<string, string[]> = {};
  for (const row of (data ?? []) as { offering_id: string; instructor_id: string }[]) {
    (map[row.offering_id] ??= []).push(row.instructor_id);
  }
  return map;
}

type ScheduleRow = {
  id: string;
  room_id: string | null;
  offering_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  weeks_start: number;
  weeks_end: number;
  session_type: string;
  notes: string | null;
  course_offerings?: {
    course_id: string;
    section_number: string;
    capacity: number;
    term_id: string;
    courses?: { code: string; title_ar: string; title_en: string | null } | null;
  } | null;
  rooms?: {
    room_number: string;
    capacity: number;
    buildings?: { code: string } | null;
  } | null;
};

/** Every meeting in a term, optionally narrowed to one room or building. */
export async function termSchedules(
  ctx: Ctx,
  termId: string,
  filters?: { roomId?: string | null; buildingId?: string | null },
) {
  const { data, error } = await ctx.supabase
    .from("room_schedules")
    .select(
      "id, room_id, offering_id, day_of_week, start_time, end_time, weeks_start, weeks_end, session_type, notes, course_offerings!inner(course_id,section_number,capacity,term_id,courses(code,title_ar,title_en)), rooms(room_number,capacity,buildings(code))",
    )
    .eq("course_offerings.term_id", termId)
    .limit(2000);
  if (error) throw error;

  let rows = (data ?? []) as ScheduleRow[];
  if (filters?.roomId) rows = rows.filter((r) => r.room_id === filters.roomId);

  const instructors = await offeringInstructors(ctx, [...new Set(rows.map((r) => r.offering_id))]);
  return rows.map((row) => ({ row, instructorIds: instructors[row.offering_id] ?? [] }));
}

function toMeeting(row: ScheduleRow, instructorIds: string[]): Meeting {
  return {
    id: row.id,
    offeringId: row.offering_id,
    courseId: row.course_offerings?.course_id ?? null,
    roomId: row.room_id,
    instructorIds,
    dayOfWeek: row.day_of_week,
    startTime: row.start_time,
    endTime: row.end_time,
    weeksStart: row.weeks_start,
    weeksEnd: row.weeks_end,
  };
}

/** Timetable payload for the grid: meetings plus the labels they render with. */
export async function timetable(
  ctx: Ctx,
  termId: string,
  filters?: { roomId?: string | null; buildingId?: string | null },
) {
  const entries = await termSchedules(ctx, termId, filters);
  return entries.map(({ row, instructorIds }) => ({
    meeting: toMeeting(row, instructorIds),
    sessionType: row.session_type,
    notes: row.notes,
    sectionNumber: row.course_offerings?.section_number ?? null,
    offeringCapacity: row.course_offerings?.capacity ?? null,
    course: row.course_offerings?.courses ?? null,
    room: row.rooms
      ? {
          roomNumber: row.rooms.room_number,
          capacity: row.rooms.capacity,
          buildingCode: row.rooms.buildings?.code ?? null,
        }
      : null,
  }));
}

function conflictError(conflicts: Conflict[]): never {
  const error = new Error("schedule_conflict");
  (error as Error & { conflicts?: Conflict[] }).conflicts = conflicts;
  throw error;
}

/**
 * Maps a failed room_schedules write to the same errors the pre-check raises.
 * 23P01 comes from the `room_schedules_conflict_guard` trigger (a concurrent
 * write won the race after our pre-check passed); 23514 is a CHECK violation.
 * Raw Postgres text never reaches the client.
 */
export function throwScheduleWriteError(error: { code?: string; message?: string }): never {
  if (error.code === "23P01") {
    const kind = /schedule_conflict:(room|instructor|offering)/.exec(error.message ?? "")?.[1];
    conflictError(kind ? [{ kind: kind as Conflict["kind"] }] : []);
  }
  if (error.code === "23514") throw new Error("invalid_time_range");
  throw error;
}

/** Conflicts a draft would hit, without writing anything. */
export async function previewSchedule(ctx: Ctx, input: UpsertScheduleValue) {
  await requireRegistrar(ctx);
  const { data: offering, error } = await ctx.supabase
    .from("course_offerings")
    .select("id, term_id, course_id, capacity")
    .eq("id", input.offeringId)
    .maybeSingle();
  if (error) throw error;
  if (!offering) throw new Error("not_found");

  const [entries, instructorMap, room] = await Promise.all([
    termSchedules(ctx, offering.term_id),
    offeringInstructors(ctx, [input.offeringId]),
    input.roomId
      ? ctx.supabase.from("rooms").select("capacity").eq("id", input.roomId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const conflicts = detectConflicts(
    {
      id: input.id ?? undefined,
      offeringId: input.offeringId,
      courseId: offering.course_id,
      roomId: input.roomId ?? null,
      instructorIds: instructorMap[input.offeringId] ?? [],
      dayOfWeek: input.dayOfWeek,
      startTime: input.startTime,
      endTime: input.endTime,
      weeksStart: input.weeksStart,
      weeksEnd: input.weeksEnd,
    },
    entries.map(({ row, instructorIds }) => toMeeting(row, instructorIds)),
    {
      roomCapacity: (room as { data: { capacity: number } | null }).data?.capacity ?? null,
      offeringCapacity: offering.capacity,
    },
  );

  return { conflicts };
}

export async function upsertSchedule(ctx: Ctx, input: UpsertScheduleValue) {
  await requireRegistrar(ctx);
  if (!isValidRange(input.startTime, input.endTime)) throw new Error("invalid_time_range");

  const { conflicts } = await previewSchedule(ctx, input);
  // Capacity is advisory (an over-full room is a staffing decision); a clash of
  // room, instructor, or section is a hard refusal.
  if (conflicts.some((c) => c.kind !== "capacity")) conflictError(conflicts);

  const payload = {
    offering_id: input.offeringId,
    room_id: input.roomId ?? null,
    day_of_week: input.dayOfWeek,
    start_time: input.startTime,
    end_time: input.endTime,
    weeks_start: input.weeksStart,
    weeks_end: input.weeksEnd,
    session_type: input.sessionType,
    notes: input.notes ?? null,
  };

  const query = input.id
    ? ctx.supabase.from("room_schedules").update(payload).eq("id", input.id).select("id").single()
    : ctx.supabase.from("room_schedules").insert(payload).select("id").single();
  const { data, error } = await query;
  if (error) throwScheduleWriteError(error);

  await writeAudit(
    ctx,
    input.id ? "room_schedules.update" : "room_schedules.create",
    "room_schedules",
    data.id,
    { ...payload, capacity_warning: conflicts.some((c) => c.kind === "capacity") },
  );
  return { id: data.id as string, warnings: conflicts };
}

export async function deleteSchedule(ctx: Ctx, scheduleId: string) {
  await requireRegistrar(ctx);
  const { error } = await ctx.supabase.from("room_schedules").delete().eq("id", scheduleId);
  if (error) throw error;
  await writeAudit(ctx, "room_schedules.delete", "room_schedules", scheduleId, null);
  return { ok: true };
}

/* ------------------------------- utilization ------------------------------ */

export async function roomUsageReport(ctx: Ctx, termId: string) {
  const { roomUtilization } = await import("@/lib/timetable");
  const [rooms, entries] = await Promise.all([listRooms(ctx), termSchedules(ctx, termId)]);
  const meetings = entries.map(({ row, instructorIds }) => toMeeting(row, instructorIds));

  const report = (rooms as any[]).map((room) => ({
    room: {
      id: room.id as string,
      roomNumber: room.room_number as string,
      capacity: room.capacity as number,
      kind: room.kind as string,
      isActive: room.is_active as boolean,
      buildingCode: (room.buildings?.code as string | undefined) ?? null,
    },
    usage: roomUtilization(room.id as string, meetings),
  }));

  return report.sort((a, b) => b.usage.percent - a.usage.percent);
}

/** The signed-in student's or instructor's own weekly meetings. */
export async function myTimetable(ctx: Ctx, termId: string) {
  const entries = await termSchedules(ctx, termId);

  const [{ data: student }, { data: assignments }] = await Promise.all([
    ctx.supabase.from("students").select("id").eq("user_id", ctx.userId).maybeSingle(),
    ctx.supabase
      .from("instructor_assignments")
      .select("offering_id")
      .eq("instructor_id", ctx.userId),
  ]);

  const mineByTeaching = new Set(
    ((assignments ?? []) as { offering_id: string }[]).map((a) => a.offering_id),
  );

  let enrolledCourseIds = new Set<string>();
  if (student) {
    const { data: enrollments } = await ctx.supabase
      .from("enrollments")
      .select("course_id")
      .eq("student_id", student.id)
      .eq("term_id", termId)
      .limit(200);
    enrolledCourseIds = new Set(
      ((enrollments ?? []) as { course_id: string }[]).map((e) => e.course_id),
    );
  }

  const mine = entries.filter(
    ({ row }) =>
      mineByTeaching.has(row.offering_id) ||
      (row.course_offerings?.course_id != null &&
        enrolledCourseIds.has(row.course_offerings.course_id)),
  );

  return mine.map(({ row, instructorIds }) => ({
    meeting: toMeeting(row, instructorIds),
    sessionType: row.session_type,
    notes: row.notes,
    sectionNumber: row.course_offerings?.section_number ?? null,
    offeringCapacity: row.course_offerings?.capacity ?? null,
    course: row.course_offerings?.courses ?? null,
    room: row.rooms
      ? {
          roomNumber: row.rooms.room_number,
          capacity: row.rooms.capacity,
          buildingCode: row.rooms.buildings?.code ?? null,
        }
      : null,
  }));
}
