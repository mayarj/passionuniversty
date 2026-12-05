import { enrollmentResult, enrollmentGpaCode } from "@/lib/enrollment-result";
/**
 * Dashboard aggregation.
 *
 * One call returns the whole dashboard for the signed-in user as a list of
 * widgets, so adding or reordering a widget later is server-side work only and
 * the page stays a dumb renderer.
 *
 * Every query runs through the caller's own Supabase client, so row-level
 * rules still apply underneath; role checks here decide *which* queries run,
 * not whether the data is allowed out.
 */
import { gpa } from "@/lib/grading";
import { isTeachingRole } from "@/lib/roles";

export type DashboardRole =
  | "student"
  | "teacher"
  | "registrar"
  | "dean"
  | "department_head"
  | "staff"
  | "finance_staff"
  | "exam_board"
  | "student_affairs"
  | "company";

export type Widget = {
  type: string;
  data: any;
  updatedAt: string;
};

export type DashboardPayload = {
  role: DashboardRole;
  availableRoles: DashboardRole[];
  term: {
    id: string;
    name_ar: string;
    name_en: string;
    start_date: string;
    end_date: string;
  } | null;
  widgets: Widget[];
};

type Ctx = { supabase: any; userId: string };

const PRIORITY: DashboardRole[] = [
  "registrar",
  "dean",
  "department_head",
  "staff",
  "student_affairs",
  "finance_staff",
  "exam_board",
  "teacher",
  "student",
  "company",
];

/**
 * Operational desks that work through the Requests FSM. Each gets its own
 * dashboard without needing the umbrella `staff` role (audit H05). They are
 * built only from the caller's RLS-scoped client, never the service role.
 */
const DESK_ROLES = ["student_affairs", "finance_staff", "exam_board"] as const;

/** Highest-privilege dashboard the user's roles entitle them to. */
export function resolveRole(roles: string[], requested?: string | null): DashboardRole {
  const available = dashboardRolesFor(roles);
  if (requested && available.includes(requested as DashboardRole))
    return requested as DashboardRole;
  return available[0] ?? "student";
}

export function dashboardRolesFor(roles: string[]): DashboardRole[] {
  const set = new Set<DashboardRole>();
  if (roles.includes("super_admin") || roles.includes("admin") || roles.includes("registrar"))
    set.add("registrar");
  if (roles.includes("dean")) set.add("dean");
  if (roles.includes("department_head")) set.add("department_head");
  if (roles.includes("staff") && !set.has("registrar")) set.add("staff");
  if (isTeachingRole(roles)) set.add("teacher");
  for (const desk of DESK_ROLES) if (roles.includes(desk)) set.add(desk);
  if (roles.includes("student")) set.add("student");
  // `company` is reserved for the partner portal: it must never inherit the
  // student (or staff) view just because it holds no other role.
  if (roles.includes("company") && set.size === 0) set.add("company");
  if (set.size === 0) set.add("student");
  return PRIORITY.filter((r) => set.has(r));
}

const now = () => new Date().toISOString();
const widget = (type: string, data: any): Widget => ({ type, data, updatedAt: now() });

async function activeTerm(ctx: Ctx) {
  const { data } = await ctx.supabase
    .from("academic_terms")
    .select("id,name_ar,name_en,start_date,end_date")
    .eq("is_active", true)
    .order("start_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

/* ------------------------------ student ------------------------------ */

async function studentWidgets(ctx: Ctx, termId: string | null): Promise<Widget[]> {
  const { data: student } = await ctx.supabase
    .from("students")
    .select("id,student_number,program_id,admission_status,programs(name_ar,name_en)")
    .eq("user_id", ctx.userId)
    .maybeSingle();

  if (!student) {
    return [widget("no_student_record", { message: "no_student_record" })];
  }

  const [enrolCur, enrolAll, attendance, balance, invoices, requests, news] = await Promise.all([
    termId
      ? ctx.supabase
          .from("enrollments")
          .select(
            "id,course_id,grade,grade_letter,grade_code,computed_total,final_released,courses(code,title_ar,title_en,credits),enrollment_marks(*)",
          )
          .eq("student_id", student.id)
          .eq("term_id", termId)
      : Promise.resolve({ data: [] }),
    ctx.supabase
      .from("enrollments")
      .select(
        "grade,grade_letter,grade_code,final_released,term_id,courses(code,title_ar,title_en,credits),enrollment_marks(*)",
      )
      .eq("student_id", student.id),
    ctx.supabase
      .from("course_attendance_summary")
      .select(
        "course_id,absences,total_sessions,absence_rate,meets_threshold,courses(code,title_ar,title_en)",
      )
      .eq("student_id", student.id),
    ctx.supabase
      .from("student_balances")
      .select("outstanding_balance,paid_amount,credit_amount,currency")
      .eq("student_id", student.id)
      .maybeSingle(),
    ctx.supabase
      .from("invoices")
      .select("id,invoice_number,status,total_amount,paid_amount,due_at,currency")
      .eq("student_id", student.id)
      .order("due_at", { ascending: true })
      .limit(5),
    ctx.supabase
      .from("requests")
      .select("id,title,type,status,current_stage,due_at,created_at")
      .eq("requester_id", ctx.userId)
      .in("status", ["open", "in_review"])
      .order("created_at", { ascending: false })
      .limit(5),
    ctx.supabase
      .from("cms_pages")
      .select("slug,title_ar,title_en,updated_at")
      .eq("is_published", true)
      .order("updated_at", { ascending: false })
      .limit(4),
  ]);

  const released = (enrolAll.data ?? [])
    .map(enrollmentResult)
    .filter((e: any) => e.final_released && e.grade != null);
  const gpaResult = gpa(
    released.map((e: any) => ({
      credits: e.courses?.credits ?? 3,
      letter: e.grade_letter ?? null,
      code: enrollmentGpaCode(e) ?? null,
      grade: e.grade ?? null,
    })) as never,
  );

  const risky = (attendance.data ?? []).filter((a: any) => !a.meets_threshold);
  const nextDue = (invoices.data ?? []).find((i: any) => i.status !== "paid" && i.due_at) ?? null;

  return [
    widget("student_identity", {
      studentNumber: student.student_number,
      admissionStatus: student.admission_status,
      program: student.programs ?? null,
      gpa: gpaResult.gpa,
      earnedCredits: gpaResult.earnedCredits ?? null,
      studentId: student.id,
    }),
    widget("student_courses", (enrolCur.data ?? []).map(enrollmentResult)),
    widget("student_grades", released.slice(-5).reverse()),
    widget("student_attendance", { rows: attendance.data ?? [], breaches: risky.length }),
    widget("student_finance", { balance: balance.data ?? null, nextDue }),
    widget("student_requests", requests.data ?? []),
    widget("announcements", news.data ?? []),
  ];
}

/* ------------------------------ teacher ------------------------------ */

async function teacherWidgets(ctx: Ctx, termId: string | null): Promise<Widget[]> {
  const { data: assigned } = await ctx.supabase
    .from("course_instructors")
    .select("course_id,term_id,courses(id,code,title_ar,title_en,credits)")
    .eq("teacher_id", ctx.userId);

  const mine = (assigned ?? []).filter((a: any) => !termId || a.term_id === termId);
  const courseIds = Array.from(new Set(mine.map((m: any) => m.course_id)));

  if (courseIds.length === 0) {
    return [
      widget("teacher_courses", []),
      widget("teacher_grading_queue", { assignments: 0, essays: 0 }),
    ];
  }

  const [enrol, assignments, attendance, recent] = await Promise.all([
    ctx.supabase
      .from("enrollments")
      .select("course_id,student_id,final_released")
      .in("course_id", courseIds),
    ctx.supabase
      .from("assignments")
      .select("id,course_id,title_ar,title_en,due_date,grades_released")
      .in("course_id", courseIds),
    ctx.supabase
      .from("course_attendance_summary")
      .select("course_id,student_id,absence_rate,meets_threshold")
      .in("course_id", courseIds),
    ctx.supabase
      .from("enrollments")
      .select(
        "course_id,grade,grade_letter,computed_at,students(student_number),enrollment_marks(*)",
      )
      .in("course_id", courseIds)
      .not("computed_at", "is", null)
      .order("computed_at", { ascending: false })
      .limit(6),
  ]);

  const assignmentIds = (assignments.data ?? []).map((a: any) => a.id);
  let ungradedSubmissions = 0;
  if (assignmentIds.length) {
    const { count } = await ctx.supabase
      .from("assignment_submissions")
      .select("id", { count: "exact", head: true })
      .in("assignment_id", assignmentIds)
      .is("score", null);
    ungradedSubmissions = count ?? 0;
  }

  const { count: ungradedEssays } = await ctx.supabase
    .from("exam_answer_grades")
    .select("id", { count: "exact", head: true })
    .is("score", null);

  const courses = mine.map((m: any) => {
    const roster = (enrol.data ?? []).filter((e: any) => e.course_id === m.course_id);
    const att = (attendance.data ?? []).filter((a: any) => a.course_id === m.course_id);
    return {
      course: m.courses,
      enrolled: roster.length,
      awaitingRelease: roster.filter((r: any) => !r.final_released).length,
      attendanceBreaches: att.filter((a: any) => !a.meets_threshold).length,
    };
  });

  return [
    widget("teacher_courses", courses),
    widget("teacher_grading_queue", {
      assignments: ungradedSubmissions,
      essays: ungradedEssays ?? 0,
    }),
    widget("teacher_recent_grades", recent.data ?? []),
  ];
}

/* ---------------------------- campus operations ---------------------------- */

/**
 * Cross-cutting operational view for office staff and leadership: broadcasts
 * waiting for a second pair of eyes, upcoming office-hours bookings, and
 * courses running this term without a named instructor.
 *
 * These three reads deliberately use the service role: approval requests are
 * readable only by their initiator, and bookings only by the slot owner, so a
 * registrar or dean could otherwise never see the queue they are accountable
 * for. The gate is the caller's dashboard role, resolved before this runs.
 */
async function campusOpsWidgets(ctx: Ctx, termId: string | null): Promise<Widget[]> {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const nowIso = now();

  const [pending, bookings, instructors, enrol] = await Promise.all([
    db
      .from("approval_requests")
      .select("id,action_key,status,reason,initiator_id,created_at,expires_at,mutation_payload")
      .eq("action_key", "announcement.broadcast_all")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(10),
    db
      .from("office_hour_bookings")
      .select(
        "id,topic,status,created_at,student_user_id,office_hour_slots(id,teacher_id,starts_at,ends_at,mode,location_or_url,courses(code))",
      )
      .eq("status", "booked")
      .order("created_at", { ascending: false })
      .limit(60),
    termId
      ? db.from("course_instructors").select("course_id,teacher_id").eq("term_id", termId)
      : Promise.resolve({ data: [] as any[] }),
    termId
      ? db
          .from("enrollments")
          .select("course_id,courses(id,code,title_ar,title_en)")
          .eq("term_id", termId)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  // ---- pending campus-wide notices
  const initiatorIds = (pending.data ?? []).map((r: any) => r.initiator_id).filter(Boolean);
  const teacherIds = (bookings.data ?? [])
    .map((b: any) => b.office_hour_slots?.teacher_id)
    .filter(Boolean);
  const studentUserIds = (bookings.data ?? []).map((b: any) => b.student_user_id).filter(Boolean);
  const { data: profileRows } = await db
    .from("profiles")
    .select("id,full_name_ar,full_name_en")
    .in("id", [...new Set([...initiatorIds, ...teacherIds, ...studentUserIds])] as string[]);
  const nameOf = new Map(
    (profileRows ?? []).map((p: any) => [
      p.id,
      { name_ar: p.full_name_ar ?? "", name_en: p.full_name_en ?? "" },
    ]),
  );

  const pendingRows = (pending.data ?? []).map((r: any) => {
    const payload = (r.mutation_payload ?? {}) as Record<string, unknown>;
    return {
      id: r.id,
      title_ar: (payload.titleAr as string) ?? "",
      title_en: (payload.titleEn as string) ?? "",
      reason: r.reason ?? null,
      requestedBy: nameOf.get(r.initiator_id) ?? null,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      expired: r.expires_at ? new Date(r.expires_at).getTime() < Date.now() : false,
    };
  });

  // ---- upcoming office-hours bookings
  const upcoming = (bookings.data ?? [])
    .filter((b: any) => b.office_hour_slots?.ends_at && b.office_hour_slots.ends_at > nowIso)
    .sort((a: any, b: any) =>
      a.office_hour_slots.starts_at < b.office_hour_slots.starts_at ? -1 : 1,
    );

  const bookingRows = upcoming.slice(0, 8).map((b: any) => ({
    id: b.id,
    startsAt: b.office_hour_slots.starts_at,
    endsAt: b.office_hour_slots.ends_at,
    mode: b.office_hour_slots.mode,
    place: b.office_hour_slots.location_or_url ?? null,
    courseCode: b.office_hour_slots.courses?.code ?? null,
    topic: b.topic ?? null,
    host: nameOf.get(b.office_hour_slots.teacher_id) ?? null,
    student: nameOf.get(b.student_user_id) ?? null,
  }));

  // ---- teaching-load gaps: courses with enrolments this term and no instructor
  const assignedCourseIds = new Set((instructors.data ?? []).map((r: any) => r.course_id));
  const loadByTeacher = new Map<string, number>();
  for (const r of instructors.data ?? []) {
    loadByTeacher.set(r.teacher_id, (loadByTeacher.get(r.teacher_id) ?? 0) + 1);
  }
  const enrolByCourse = new Map<string, { course: any; students: number }>();
  for (const e of (enrol.data ?? []) as any[]) {
    if (!e.courses) continue;
    const row = enrolByCourse.get(e.course_id) ?? { course: e.courses, students: 0 };
    row.students += 1;
    enrolByCourse.set(e.course_id, row);
  }
  const gapRows = Array.from(enrolByCourse.entries())
    .filter(([courseId]) => !assignedCourseIds.has(courseId))
    .map(([, row]) => row)
    .sort((a, b) => b.students - a.students)
    .slice(0, 8);

  return [
    widget("staff_ops_summary", {
      pendingBroadcasts: pendingRows.length,
      expiringBroadcasts: pendingRows.filter((r) => r.expired).length,
      upcomingBookings: upcoming.length,
      unassignedCourses: Array.from(enrolByCourse.keys()).filter((id) => !assignedCourseIds.has(id))
        .length,
      instructorsAssigned: loadByTeacher.size,
    }),
    widget("pending_broadcasts", pendingRows),
    widget("office_hour_bookings", bookingRows),
    widget("teaching_load_gaps", gapRows),
  ];
}

/* --------------------------- registrar/staff --------------------------- */

async function registrarWidgets(ctx: Ctx, termId: string | null): Promise<Widget[]> {
  const [students, enrol, attendance, balances, requests, stageDefs, admissions] =
    await Promise.all([
      ctx.supabase
        .from("students")
        .select("id,student_number,program_id,admission_status,programs(name_ar,name_en)"),
      termId
        ? ctx.supabase
            .from("enrollments")
            .select(
              "student_id,course_id,grade,grade_code,final_released,courses(credits,program_id)",
            )
            .eq("term_id", termId)
        : Promise.resolve({ data: [] }),
      ctx.supabase
        .from("course_attendance_summary")
        .select("student_id,absence_rate,meets_threshold"),
      ctx.supabase.from("student_balances").select("student_id,outstanding_balance,currency"),
      ctx.supabase
        .from("requests")
        .select("id,title,type,status,current_stage,due_at,created_at,assigned_to")
        .in("status", ["open", "in_review"]),
      ctx.supabase
        .from("request_stage_definitions")
        .select("request_type,stage_key,label_ar,label_en,position")
        .order("position"),
      ctx.supabase
        .from("admissions")
        .select(
          "id,status,created_at,decision_date,students(student_number,profiles:user_id(full_name_ar,full_name_en))",
        )
        .order("created_at", { ascending: false })
        .limit(6),
    ]);

  const allStudents = students.data ?? [];
  const byProgram = new Map<string, { program: any; students: number; enrolments: number }>();
  for (const s of allStudents) {
    const key = s.program_id ?? "none";
    const row = byProgram.get(key) ?? { program: s.programs ?? null, students: 0, enrolments: 0 };
    row.students += 1;
    byProgram.set(key, row);
  }
  for (const e of enrol.data ?? []) {
    const st = allStudents.find((s: any) => s.id === e.student_id);
    const key = st?.program_id ?? "none";
    const row = byProgram.get(key);
    if (row) row.enrolments += 1;
  }

  // at-risk = attendance breach, or an unpaid balance, or a failing released grade
  const breachBy = new Map<string, number>();
  for (const a of attendance.data ?? []) {
    if (!a.meets_threshold) breachBy.set(a.student_id, (breachBy.get(a.student_id) ?? 0) + 1);
  }
  const owedBy = new Map<string, number>();
  for (const b of balances.data ?? []) {
    if (Number(b.outstanding_balance) > 0) owedBy.set(b.student_id, Number(b.outstanding_balance));
  }
  const failingBy = new Map<string, number>();
  for (const e of enrol.data ?? []) {
    if (e.final_released && e.grade != null && Number(e.grade) < 60) {
      failingBy.set(e.student_id, (failingBy.get(e.student_id) ?? 0) + 1);
    }
  }

  const atRisk = allStudents
    .map((s: any) => ({
      id: s.id,
      studentNumber: s.student_number,
      program: s.programs ?? null,
      attendanceBreaches: breachBy.get(s.id) ?? 0,
      outstanding: owedBy.get(s.id) ?? 0,
      failing: failingBy.get(s.id) ?? 0,
    }))
    .filter((s: any) => s.attendanceBreaches > 0 || s.outstanding > 0 || s.failing > 0)
    .sort((a: any, b: any) => b.attendanceBreaches + b.failing - (a.attendanceBreaches + a.failing))
    .slice(0, 8);

  const nowMs = Date.now();
  const stageBuckets = approvalsByStage(requests.data ?? [], stageDefs.data ?? [], nowMs);

  return [
    widget("kpi_totals", {
      students: allStudents.length,
      enrolments: (enrol.data ?? []).length,
      openRequests: (requests.data ?? []).length,
      overdueRequests: (requests.data ?? []).filter(
        (r: any) => r.due_at && new Date(r.due_at).getTime() < nowMs,
      ).length,
      outstandingTotal: Array.from(owedBy.values()).reduce((a, b) => a + b, 0),
    }),
    widget(
      "enrollment_by_program",
      Array.from(byProgram.values())
        .sort((a, b) => b.students - a.students)
        .slice(0, 8),
    ),
    widget("at_risk_students", atRisk),
    widget("approvals_by_stage", stageBuckets),
    widget("recent_admissions", admissions.data ?? []),
  ];
}

/* ------------------------- request queue helpers ------------------------- */

type StageBucket = {
  stage: string;
  label_ar: string;
  label_en: string;
  count: number;
  overdue: number;
};

/** Open requests grouped by their current FSM stage, busiest first. */
export function approvalsByStage(requests: any[], stageDefs: any[], nowMs: number): StageBucket[] {
  const stageBuckets = new Map<string, StageBucket>();
  for (const r of requests) {
    const def = stageDefs.find(
      (d: any) => d.request_type === r.type && d.stage_key === r.current_stage,
    );
    const key = r.current_stage;
    const row = stageBuckets.get(key) ?? {
      stage: key,
      label_ar: def?.label_ar ?? key,
      label_en: def?.label_en ?? key,
      count: 0,
      overdue: 0,
    };
    row.count += 1;
    if (r.due_at && new Date(r.due_at).getTime() < nowMs) row.overdue += 1;
    stageBuckets.set(key, row);
  }
  return Array.from(stageBuckets.values()).sort((a, b) => b.count - a.count);
}

/* ---------------- finance / exam board / student affairs ---------------- */

/**
 * Desk dashboards for operational roles held without `staff`. Only the
 * caller's RLS client is used, so each desk sees exactly the requests its
 * stage policies expose — nothing from the campus-wide service-role widgets.
 */
async function deskWidgets(ctx: Ctx): Promise<Widget[]> {
  const [requests, stageDefs] = await Promise.all([
    ctx.supabase
      .from("requests")
      .select("id,type,status,current_stage,due_at")
      .in("status", ["open", "in_review"]),
    ctx.supabase
      .from("request_stage_definitions")
      .select("request_type,stage_key,label_ar,label_en,position")
      .order("position"),
  ]);
  const nowMs = Date.now();
  const open = requests.data ?? [];
  return [
    widget("desk_queue_summary", {
      openRequests: open.length,
      overdueRequests: open.filter((r: any) => r.due_at && new Date(r.due_at).getTime() < nowMs)
        .length,
    }),
    widget("approvals_by_stage", approvalsByStage(open, stageDefs.data ?? [], nowMs)),
  ];
}

/* --------------------------- dean / dept head --------------------------- */

async function leadershipWidgets(
  ctx: Ctx,
  termId: string | null,
  scope: { facultyIds: string[]; programIds: string[] },
): Promise<Widget[]> {
  let programIds = scope.programIds;
  if (scope.facultyIds.length) {
    const { data } = await ctx.supabase
      .from("programs")
      .select("id")
      .in("faculty_id", scope.facultyIds);
    programIds = Array.from(new Set([...programIds, ...(data ?? []).map((p: any) => p.id)]));
  }

  const programFilter = programIds.length > 0;
  const { data: programs } = programFilter
    ? await ctx.supabase.from("programs").select("id,name_ar,name_en,code").in("id", programIds)
    : await ctx.supabase.from("programs").select("id,name_ar,name_en,code").limit(50);

  const scopedIds = (programs ?? []).map((p: any) => p.id);

  const [students, courses, attendance] = await Promise.all([
    ctx.supabase.from("students").select("id,program_id").in("program_id", scopedIds),
    ctx.supabase.from("courses").select("id,code,program_id").in("program_id", scopedIds),
    ctx.supabase.from("course_attendance_summary").select("course_id,meets_threshold"),
  ]);

  const courseIds = (courses.data ?? []).map((c: any) => c.id);
  const { data: enrol } = courseIds.length
    ? await ctx.supabase
        .from("enrollments")
        .select("course_id,student_id,grade,final_released")
        .in("course_id", courseIds)
        .eq("term_id", termId ?? "00000000-0000-0000-0000-000000000000")
    : { data: [] };

  const { data: instructors } = courseIds.length
    ? await ctx.supabase
        .from("course_instructors")
        .select("teacher_id,course_id,profiles:teacher_id(full_name_ar,full_name_en)")
        .in("course_id", courseIds)
    : { data: [] };

  const perProgram = (programs ?? []).map((p: any) => {
    const pStudents = (students.data ?? []).filter((s: any) => s.program_id === p.id);
    const pCourses = (courses.data ?? [])
      .filter((c: any) => c.program_id === p.id)
      .map((c: any) => c.id);
    const graded = (enrol ?? []).filter(
      (e: any) => pCourses.includes(e.course_id) && e.final_released && e.grade != null,
    );
    const avg = graded.length
      ? graded.reduce((a: number, e: any) => a + Number(e.grade), 0) / graded.length
      : null;
    return {
      program: p,
      students: pStudents.length,
      courses: pCourses.length,
      enrolments: (enrol ?? []).filter((e: any) => pCourses.includes(e.course_id)).length,
      averageGrade: avg == null ? null : Math.round(avg * 10) / 10,
    };
  });

  const workload = new Map<string, { instructor: any; courses: number }>();
  for (const i of instructors ?? []) {
    const row = workload.get(i.teacher_id) ?? { instructor: i.profiles ?? null, courses: 0 };
    row.courses += 1;
    workload.set(i.teacher_id, row);
  }

  const breaches = (attendance.data ?? []).filter(
    (a: any) => !a.meets_threshold && courseIds.includes(a.course_id),
  ).length;

  return [
    widget("scope_summary", {
      programs: (programs ?? []).length,
      students: (students.data ?? []).length,
      courses: courseIds.length,
      attendanceBreaches: breaches,
      scoped: programFilter,
    }),
    widget(
      "programs_overview",
      perProgram.sort((a: any, b: any) => b.students - a.students),
    ),
    widget(
      "faculty_workload",
      Array.from(workload.values())
        .sort((a, b) => b.courses - a.courses)
        .slice(0, 10),
    ),
  ];
}

/* ------------------------------- entry ------------------------------- */

export async function buildDashboard(
  ctx: Ctx,
  requestedRole?: string | null,
): Promise<DashboardPayload> {
  const { data: roleRows } = await ctx.supabase
    .from("user_roles")
    .select("role,scope_faculty_id,scope_program_id")
    .eq("user_id", ctx.userId);

  const roles = (roleRows ?? []).map((r: any) => r.role as string);
  const role = resolveRole(roles, requestedRole);
  const term = await activeTerm(ctx);
  const termId = term?.id ?? null;

  const scope = {
    facultyIds: (roleRows ?? []).map((r: any) => r.scope_faculty_id).filter(Boolean) as string[],
    programIds: (roleRows ?? []).map((r: any) => r.scope_program_id).filter(Boolean) as string[],
  };

  let widgets: Widget[];
  if (role === "company") widgets = [widget("no_dashboard_scope", {})];
  else if (role === "finance_staff" || role === "exam_board" || role === "student_affairs")
    widgets = await deskWidgets(ctx);
  else if (role === "student") widgets = await studentWidgets(ctx, termId);
  else if (role === "teacher") widgets = await teacherWidgets(ctx, termId);
  else if (role === "dean" || role === "department_head")
    widgets = [
      ...(await campusOpsWidgets(ctx, termId)),
      ...(await leadershipWidgets(ctx, termId, scope)),
    ];
  else
    widgets = [...(await campusOpsWidgets(ctx, termId)), ...(await registrarWidgets(ctx, termId))];

  return { role, availableRoles: dashboardRolesFor(roles), term, widgets };
}
