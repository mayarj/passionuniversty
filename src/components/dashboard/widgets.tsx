import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { AnimatedNumber } from "@/components/common/AnimatedNumber";
import { useLocaleName } from "@/lib/sis";
import type { Widget } from "@/lib/dashboard.server";

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 py-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="pb-4">{children}</CardContent>
    </Card>
  );
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  // Plain counts count up when the tile scrolls into view; anything richer
  // (money, dashes, badges) renders exactly as given.
  const plainCount =
    typeof value === "string" && /^[\d,\u0660-\u0669\u066b\u066c]+$/.test(value)
      ? Number(value.replace(/[^\d]/g, ""))
      : null;
  return (
    <div className="rounded-lg border border-border bg-card p-4 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold text-foreground">
        {plainCount != null && Number.isFinite(plainCount) ? (
          <AnimatedNumber value={plainCount} />
        ) : (
          value
        )}
      </div>
      {hint ? <div className="mt-1 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

function Empty() {
  const { t } = useTranslation();
  return <p className="text-sm text-muted-foreground">{t("dash.nothingHere")}</p>;
}

const num = (v: unknown) => (v == null ? "—" : Number(v).toLocaleString());
const money = (v: unknown, currency = "SYP") =>
  v == null ? "—" : `${Number(v).toLocaleString()} ${currency}`;

/** Renders one dashboard widget by its server-assigned type. */
export function WidgetView({ widget }: { widget: Widget }) {
  const { t } = useTranslation();
  const pick = useLocaleName();
  const d = widget.data as any;

  switch (widget.type) {
    case "no_student_record":
      return (
        <Panel title={t("dash.studentRecord")}>
          <p className="text-sm text-muted-foreground">{t("dash.noStudentRecord")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("dash.noStudentRecordHint")}</p>
          <div className="mt-3">
            <Button asChild size="sm">
              <Link to="/requests" search={{ request: undefined }}>
                {t("dash.contactRegistrar")}
              </Link>
            </Button>
          </div>
        </Panel>
      );

    case "no_dashboard_scope":
      return (
        <Panel title={t("nav.dashboard")}>
          <p className="text-sm text-muted-foreground">{t("dash.noDashboardScope")}</p>
        </Panel>
      );

    case "desk_queue_summary":
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Stat label={t("dash.openRequests")} value={num(d.openRequests)} />
          <Stat label={t("dash.overdue")} value={num(d.overdueRequests)} />
        </div>
      );

    case "student_identity":
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={t("sis.studentNumber")} value={d.studentNumber} />
          <Stat
            label={t("sis.program")}
            value={<span className="text-base">{d.program ? pick(d.program) : "—"}</span>}
          />
          <Stat label={t("dash.gpa")} value={d.gpa == null ? "—" : d.gpa.toFixed(2)} />
          <Stat label={t("dash.earnedCredits")} value={num(d.earnedCredits)} />
        </div>
      );

    case "student_courses":
      return (
        <Panel
          title={t("dash.currentCourses")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/learning">{t("dash.open")}</Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-border">
              {d.map((e: any) => (
                <li key={e.id} className="flex items-center justify-between py-2 text-sm">
                  <span>
                    <span className="font-medium">{e.courses?.code}</span> —{" "}
                    {e.courses ? pick(e.courses) : ""}
                  </span>
                  <Badge variant={e.final_released ? "default" : "outline"}>
                    {e.final_released
                      ? (e.grade_code ?? e.grade_letter ?? num(e.grade))
                      : t("dash.inProgress")}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "student_grades":
      return (
        <Panel title={t("dash.recentGrades")}>
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-1 text-sm">
              {d.map((e: any, i: number) => (
                <li key={i} className="flex justify-between">
                  <span>{e.courses?.code ?? "—"}</span>
                  <span className="font-medium">
                    {e.grade_code ?? e.grade_letter ?? num(e.grade)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "student_attendance":
      return (
        <Panel title={t("dash.attendance")}>
          {d.breaches > 0 && (
            <p className="mb-2 text-sm font-medium text-destructive">
              {t("dash.attendanceWarning", { count: d.breaches })}
            </p>
          )}
          {d.rows.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.rows.map((a: any) => (
                <li key={a.course_id}>
                  <div className="flex justify-between">
                    <span>{a.courses?.code ?? "—"}</span>
                    <span className={a.meets_threshold ? "" : "text-destructive"}>
                      {Math.round(Number(a.absence_rate) * 100)}% {t("dash.absent")}
                    </span>
                  </div>
                  <Progress value={100 - Number(a.absence_rate) * 100} className="mt-1 h-1.5" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "student_finance":
      return (
        <Panel title={t("dash.finance")}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">{t("dash.outstanding")}</div>
              <div className="text-lg font-semibold">
                {money(d.balance?.outstanding_balance ?? 0, d.balance?.currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">{t("dash.nextDue")}</div>
              <div className="text-lg font-semibold">
                {d.nextDue ? new Date(d.nextDue.due_at).toLocaleDateString() : "—"}
              </div>
            </div>
          </div>
        </Panel>
      );

    case "student_requests":
      return (
        <Panel
          title={t("dash.openRequests")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/requests" search={{ request: undefined }}>
                {t("dash.open")}
              </Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.map((r: any) => (
                <li key={r.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{r.title}</span>
                  <Badge variant="outline">{t(`requestStatus.${r.status}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "announcements":
      return (
        <Panel title={t("dash.announcements")}>
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.map((p: any) => (
                <li key={p.slug} className="flex justify-between gap-3">
                  <span className="truncate">
                    {pick({ name_ar: p.title_ar, name_en: p.title_en })}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(p.updated_at).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "teacher_courses":
      return (
        <Panel title={t("dash.myCourses")}>
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-border">
              {d.map((c: any) => (
                <li
                  key={c.course?.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span>
                    <span className="font-medium">{c.course?.code}</span> —{" "}
                    {c.course ? pick(c.course) : ""}
                  </span>
                  <span className="flex gap-2 text-xs">
                    <Badge variant="outline">{t("dash.enrolled", { count: c.enrolled })}</Badge>
                    {c.awaitingRelease > 0 && (
                      <Badge variant="secondary">
                        {t("dash.awaitingRelease", { count: c.awaitingRelease })}
                      </Badge>
                    )}
                    {c.attendanceBreaches > 0 && (
                      <Badge variant="destructive">
                        {t("dash.attendanceRisk", { count: c.attendanceBreaches })}
                      </Badge>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "teacher_grading_queue":
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Stat label={t("dash.ungradedSubmissions")} value={num(d.assignments)} />
          <Stat label={t("dash.ungradedEssays")} value={num(d.essays)} />
        </div>
      );

    case "teacher_recent_grades":
      return (
        <Panel
          title={t("dash.recentlyComputed")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/gradebook">{t("dash.open")}</Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-1 text-sm">
              {d.map((r: any, i: number) => (
                <li key={i} className="flex justify-between">
                  <span>{r.students?.student_number ?? "—"}</span>
                  <span>{r.grade_letter ?? num(r.grade)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "kpi_totals":
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Stat label={t("dash.students")} value={num(d.students)} />
          <Stat label={t("dash.enrolments")} value={num(d.enrolments)} />
          <Stat label={t("dash.openRequests")} value={num(d.openRequests)} />
          <Stat label={t("dash.overdue")} value={num(d.overdueRequests)} />
          <Stat label={t("dash.outstanding")} value={money(d.outstandingTotal)} />
        </div>
      );

    case "enrollment_by_program":
      return (
        <Panel title={t("dash.byProgram")}>
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.map((row: any, i: number) => (
                <li key={i} className="flex justify-between">
                  <span className="truncate">{row.program ? pick(row.program) : "—"}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {t("dash.studentsAndEnrolments", {
                      students: row.students,
                      enrolments: row.enrolments,
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "at_risk_students":
      return (
        <Panel title={t("dash.atRisk")}>
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-border">
              {d.map((s: any) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <Link
                    to="/students/$studentId"
                    params={{ studentId: s.id }}
                    className="font-medium text-primary hover:underline"
                  >
                    {s.studentNumber}
                  </Link>
                  <span className="flex flex-wrap gap-1 text-xs">
                    {s.attendanceBreaches > 0 && (
                      <Badge variant="destructive">
                        {t("dash.attendanceRisk", { count: s.attendanceBreaches })}
                      </Badge>
                    )}
                    {s.failing > 0 && (
                      <Badge variant="secondary">{t("dash.failing", { count: s.failing })}</Badge>
                    )}
                    {s.outstanding > 0 && <Badge variant="outline">{money(s.outstanding)}</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "approvals_by_stage":
      return (
        <Panel
          title={t("dash.approvalsByStage")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/requests" search={{ request: undefined }}>
                {t("dash.open")}
              </Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.map((s: any) => (
                <li key={s.stage} className="flex justify-between">
                  <span>{pick({ name_ar: s.label_ar, name_en: s.label_en })}</span>
                  <span>
                    {s.count}
                    {s.overdue > 0 && (
                      <span className="ms-2 text-destructive">
                        {t("dash.overdueCount", { count: s.overdue })}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "recent_admissions":
      return (
        <Panel
          title={t("dash.recentAdmissions")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/admissions">{t("dash.open")}</Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-2 text-sm">
              {d.map((a: any) => (
                <li key={a.id} className="flex justify-between gap-2">
                  <span className="truncate">
                    {a.students?.student_number ?? "—"}
                    {a.students?.profiles
                      ? ` · ${pick({
                          name_ar: a.students.profiles.full_name_ar,
                          name_en: a.students.profiles.full_name_en,
                        })}`
                      : ""}
                  </span>
                  <Badge variant="outline">{t(`admissionStatus.${a.status}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "scope_summary":
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={t("dash.programs")}
            value={num(d.programs)}
            hint={d.scoped ? t("dash.scoped") : undefined}
          />
          <Stat label={t("dash.students")} value={num(d.students)} />
          <Stat label={t("dash.courses")} value={num(d.courses)} />
          <Stat label={t("dash.attendanceBreaches")} value={num(d.attendanceBreaches)} />
        </div>
      );

    case "programs_overview":
      return (
        <Panel title={t("dash.programsOverview")}>
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-border">
              {d.map((p: any, i: number) => (
                <li
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span className="truncate">{pick(p.program)}</span>
                  <span className="flex gap-2 text-xs text-muted-foreground">
                    <span>
                      {t("dash.students")}: {p.students}
                    </span>
                    <span>
                      {t("dash.courses")}: {p.courses}
                    </span>
                    <span>
                      {t("dash.avgGrade")}: {p.averageGrade ?? "—"}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "faculty_workload":
      return (
        <Panel title={t("dash.workload")}>
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-1 text-sm">
              {d.map((w: any, i: number) => (
                <li key={i} className="flex justify-between">
                  <span>
                    {w.instructor
                      ? pick({
                          name_ar: w.instructor.full_name_ar,
                          name_en: w.instructor.full_name_en,
                        })
                      : "—"}
                  </span>
                  <span>{t("dash.coursesCount", { count: w.courses })}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "staff_ops_summary":
      return (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={t("dash.pendingBroadcasts")}
            value={num(d.pendingBroadcasts)}
            hint={
              d.expiringBroadcasts > 0
                ? `${d.expiringBroadcasts} ${t("dash.expiringBroadcasts")}`
                : undefined
            }
          />
          <Stat label={t("dash.upcomingBookings")} value={num(d.upcomingBookings)} />
          <Stat label={t("dash.unassignedCourses")} value={num(d.unassignedCourses)} />
          <Stat label={t("dash.instructorsAssigned")} value={num(d.instructorsAssigned)} />
        </div>
      );

    case "pending_broadcasts":
      return (
        <Panel
          title={t("dash.pendingBroadcastsTitle")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/administration">{t("dash.reviewQueue")}</Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-border">
              {d.map((r: any) => (
                <li key={r.id} className="py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">
                      {pick({ name_ar: r.title_ar, name_en: r.title_en })}
                    </span>
                    {r.expired ? (
                      <Badge variant="destructive">{t("dash.expiredRequest")}</Badge>
                    ) : (
                      <Badge variant="outline">{new Date(r.createdAt).toLocaleDateString()}</Badge>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {t("dash.requestedBy")}: {r.requestedBy ? pick(r.requestedBy) : "—"}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "office_hour_bookings":
      return (
        <Panel
          title={t("dash.officeHourBookings")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/office-hours">{t("dash.open")}</Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-border">
              {d.map((b: any) => (
                <li key={b.id} className="py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{new Date(b.startsAt).toLocaleString()}</span>
                    <span className="flex flex-wrap gap-1 text-xs">
                      {b.courseCode && <Badge variant="outline">{b.courseCode}</Badge>}
                      <Badge variant="secondary">{String(b.mode)}</Badge>
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {b.student ? pick(b.student) : "—"} {t("dash.withHost")}{" "}
                    {b.host ? pick(b.host) : "—"}
                    {b.topic ? ` · ${b.topic}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    case "teaching_load_gaps":
      return (
        <Panel
          title={t("dash.teachingLoadGaps")}
          action={
            <Button asChild size="sm" variant="ghost">
              <Link to="/courses">{t("dash.open")}</Link>
            </Button>
          }
        >
          {d.length === 0 ? (
            <Empty />
          ) : (
            <ul className="divide-y divide-border">
              {d.map((row: any) => (
                <li
                  key={row.course?.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span className="truncate">
                    <span className="font-medium">{row.course?.code}</span> —{" "}
                    {row.course ? pick(row.course) : ""}
                  </span>
                  <span className="flex flex-wrap gap-1 text-xs">
                    <Badge variant="destructive">{t("dash.noInstructor")}</Badge>
                    <Badge variant="outline">{t("dash.enrolled", { count: row.students })}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      );

    default:
      return null;
  }
}
