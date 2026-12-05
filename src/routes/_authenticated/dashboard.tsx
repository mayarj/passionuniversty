import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/common/PageHeader";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";
import { CardSkeleton, ListSkeleton } from "@/components/common/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/contexts/AuthContext";
import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { WidgetView } from "@/components/dashboard/widgets";
import { getDashboard } from "@/lib/dashboard.functions";
import { useLocaleName } from "@/lib/sis";
import type { DashboardPayload } from "@/lib/dashboard.server";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "PIU | Dashboard" },
      { name: "description", content: "Your PIU academic dashboard and student services." },
      { property: "og:title", content: "PIU | Dashboard" },
      { property: "og:description", content: "Your PIU academic dashboard and student services." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // Perf: warm the default-role payload while the page chunk is still loading,
  // so the widgets paint with data instead of skeletons on first render.
  loader: ({ context }) => {
    context.queryClient.prefetchQuery({
      queryKey: ["dashboard", null],
      queryFn: () => getDashboard({ data: {} }) as Promise<DashboardPayload>,
    });
  },
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: Dashboard,
});

/** Widgets that span the full grid width (KPI strips) versus half-width cards. */
const FULL_WIDTH = new Set([
  "student_identity",
  "kpi_totals",
  "teacher_grading_queue",
  "scope_summary",
  "no_student_record",
  "staff_ops_summary",
  "desk_queue_summary",
  "no_dashboard_scope",
]);

const QUICK_ACTIONS: Record<
  string,
  Array<{ to: string; key: string; search?: Record<string, string> }>
> = {
  student: [
    // Deep link: lands on /requests with the composer already open.
    { to: "/requests", key: "dash.actionNewRequest", search: { new: "1" } },
    { to: "/learning", key: "dash.actionCourses" },
    { to: "/exams", key: "dash.actionExams" },
    { to: "/documents", key: "dash.actionDocuments" },
  ],
  teacher: [
    { to: "/grading", key: "dash.actionGrading" },
    { to: "/gradebook", key: "dash.actionGradebook" },
    { to: "/learning", key: "dash.actionContent" },
    { to: "/exams", key: "dash.actionExams" },
  ],
  registrar: [
    { to: "/students", key: "dash.actionStudents" },
    { to: "/requests", key: "dash.actionQueue" },
    { to: "/admissions", key: "dash.actionAdmissions" },
    { to: "/reports", key: "dash.actionReports" },
  ],
  staff: [
    { to: "/students", key: "dash.actionStudents" },
    { to: "/requests", key: "dash.actionQueue" },
    { to: "/reports", key: "dash.actionReports" },
  ],
  dean: [
    { to: "/analytics", key: "dash.actionAnalytics" },
    { to: "/reports", key: "dash.actionReports" },
    { to: "/requests", key: "dash.actionQueue" },
  ],
  department_head: [
    { to: "/analytics", key: "dash.actionAnalytics" },
    { to: "/courses", key: "dash.actionCourses" },
    { to: "/requests", key: "dash.actionQueue" },
  ],
  finance_staff: [
    { to: "/requests", key: "dash.actionQueue" },
    { to: "/fees", key: "dash.actionFees" },
    { to: "/fees-exports", key: "dash.actionFeeExports" },
  ],
  exam_board: [
    { to: "/requests", key: "dash.actionQueue" },
    { to: "/exams", key: "dash.actionExams" },
  ],
  student_affairs: [
    { to: "/requests", key: "dash.actionQueue" },
    { to: "/admissions", key: "dash.actionAdmissions" },
    { to: "/id-cards", key: "dash.actionIdCards" },
  ],
};

function Dashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const pick = useLocaleName();
  const fetchDashboard = useServerFn(getDashboard);
  const [role, setRole] = useState<string | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery<DashboardPayload>({
    queryKey: ["dashboard", role],
    queryFn: () => fetchDashboard({ data: role ? { role } : {} }) as Promise<DashboardPayload>,
  });

  // Reflect other people's writes (approvals, released grades, payments) live.
  useRealtimeRefresh("dashboard", [
    { table: "requests", invalidate: [["dashboard"]] },
    { table: "enrollments", invalidate: [["dashboard"]] },
    { table: "attendance_records", invalidate: [["dashboard"]] },
  ]);

  const activeRole = data?.role ?? "student";
  const actions = QUICK_ACTIONS[activeRole] ?? [];

  return (
    <>
      <PageHeader
        title={t("nav.dashboard")}
        description={user?.email ?? ""}
        actions={
          data?.term ? (
            <Badge variant="outline">
              {pick({ name_ar: data.term.name_ar, name_en: data.term.name_en })}
            </Badge>
          ) : undefined
        }
      />

      {data && data.availableRoles.length > 1 && (
        <Tabs value={activeRole} onValueChange={setRole} className="w-full">
          <TabsList>
            {data.availableRoles.map((r) => (
              <TabsTrigger key={r} value={r}>
                {t(`roles.${r}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) => (
            <Button key={a.to + a.key} asChild size="sm" variant="outline">
              <Link to={a.to} search={a.search}>
                {t(a.key)}
              </Link>
            </Button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="my-4 flex items-center gap-3 text-destructive">
          <span>{t("common.error")}</span>
          <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>
            {t("errors.retry")}
          </Button>
        </div>
      )}
      {isLoading ? (
        <div className="space-y-4">
          <CardSkeleton count={4} />
          <ListSkeleton rows={4} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {(data?.widgets ?? []).map((w) => (
            <div key={w.type} className={FULL_WIDTH.has(w.type) ? "lg:col-span-2" : undefined}>
              <WidgetView widget={w} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
