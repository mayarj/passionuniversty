import { ListSkeleton, TableSkeleton } from "@/components/common/DataState";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { usePagination, paginationMeta } from "@/hooks/usePagination";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { Pagination } from "@/components/common/Pagination";

import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { db } from "@/lib/db";
import { useAuth, type AppRole } from "@/contexts/AuthContext";
import { setUserRole } from "@/lib/admin.functions";
import { PageHeader } from "@/components/common/PageHeader";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ACCOUNT_ADMIN_ROLES, PROFILE_REVIEWER_ROLES, isFounderEmail } from "@/lib/roles";
import { AdminAccountCreator } from "@/components/admin/AdminAccountCreator";
import { AccountApprovalQueue } from "@/components/admin/AccountApprovalQueue";
import { ProfileChangeReview } from "@/components/admin/ProfileChangeReview";
import { InstructorApplicationQueue } from "@/components/intake/InstructorApplicationQueue";
import { ApprovalQueue } from "@/components/admin/ApprovalQueue";
import { CompetencyRegisters } from "@/components/admin/CompetencyRegisters";
import { COMPETENCY_CURATOR_ROLES } from "@/lib/competency-roles";
import { ScholarshipsAdmin } from "@/components/admin/ScholarshipsAdmin";
import { MobileAppReleaseAdmin } from "@/components/common/MobileAppRelease";
import { SCHOLARSHIP_FINANCE_ROLES, SCHOLARSHIP_OFFICER_ROLES } from "@/lib/scholarship-roles";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";

export const Route = createFileRoute("/_authenticated/administration")({
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: AdministrationPage,
});

const ROLES: AppRole[] = [
  "student",
  "teacher",
  "staff",
  "trainer",
  "company",
  "admin",
  "super_admin",
  "registrar",
  "department_head",
  "dean",
  "student_affairs",
  "exam_board",
  "finance_staff",
];

function AdministrationPage() {
  const { t } = useTranslation();
  const { hasRole, user } = useAuth();
  const isAdmin = hasRole("super_admin");
  // Role management is founder-only; other super admins keep the rest.
  const isFounder = isFounderEmail(user?.email);
  // Student affairs reviews identity changes without full administration access.
  const isReviewer = PROFILE_REVIEWER_ROLES.some((r) => hasRole(r));
  // `admin` can decide account approvals but never manage roles.
  const isAccountAdmin = ACCOUNT_ADMIN_ROLES.some((r) => hasRole(r));
  // Registry, heads and deans curate the qualification registers behind
  // substitute eligibility (leave → timetable).
  const isCurator = COMPETENCY_CURATOR_ROLES.some((r) => hasRole(r as AppRole));
  // Finance decides scholarship awards and appeals; registry may only propose.
  const isScholarshipOfficer = SCHOLARSHIP_OFFICER_ROLES.some((r) => hasRole(r as AppRole));
  const canDecideScholarships = SCHOLARSHIP_FINANCE_ROLES.some((r) => hasRole(r as AppRole));

  if (!isAdmin && !isReviewer && !isAccountAdmin && !isCurator && !isScholarshipOfficer) {
    return (
      <>
        <PageHeader title={t("nav.administration")} />
        <EmptyState title={t("analytics.restricted")} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t("nav.administration")} description={t("admin.subtitle")} />
      <Tabs
        defaultValue={
          isFounder
            ? "users"
            : isAdmin
              ? "perms"
              : isAccountAdmin
                ? "accounts"
                : isReviewer
                  ? "changes"
                  : isCurator
                    ? "competencies"
                    : "scholarships"
        }
        className="mt-4"
      >
        <TabsList>
          {isFounder && <TabsTrigger value="users">{t("admin.users")}</TabsTrigger>}
          {isFounder && <TabsTrigger value="admin-accounts">{t("adminAccounts.tab")}</TabsTrigger>}
          {isAccountAdmin && (
            <TabsTrigger value="accounts">
              {t("account.queue", { defaultValue: "Account approvals" })}
            </TabsTrigger>
          )}
          {isAdmin && <TabsTrigger value="perms">{t("admin.permissions")}</TabsTrigger>}
          {isAdmin && <TabsTrigger value="audit">{t("admin.audit")}</TabsTrigger>}
          {isAdmin && <TabsTrigger value="emails">{t("admin.emails")}</TabsTrigger>}
          <TabsTrigger value="changes">{t("dcr.queue")}</TabsTrigger>
          <TabsTrigger value="approvals">{t("mpa.queue")}</TabsTrigger>
          <TabsTrigger value="intake">{t("intake.review.title")}</TabsTrigger>
          {isCurator && <TabsTrigger value="competencies">{t("competencies.tab")}</TabsTrigger>}
          {isScholarshipOfficer && (
            <TabsTrigger value="scholarships">{t("scholarships.tab")}</TabsTrigger>
          )}
          {isAccountAdmin && (
            <TabsTrigger value="mobile-app">
              {t("admin.mobileApp", { defaultValue: "Mobile app" })}
            </TabsTrigger>
          )}
        </TabsList>
        {isAccountAdmin && (
          <TabsContent value="mobile-app" className="mt-4">
            <MobileAppReleaseAdmin />
          </TabsContent>
        )}
        {isFounder && (
          <TabsContent value="admin-accounts" className="mt-4">
            <AdminAccountCreator />
          </TabsContent>
        )}
        {isCurator && (
          <TabsContent value="competencies" className="mt-4">
            <CompetencyRegisters />
          </TabsContent>
        )}
        {isScholarshipOfficer && (
          <TabsContent value="scholarships" className="mt-4">
            <ScholarshipsAdmin canDecide={canDecideScholarships} />
          </TabsContent>
        )}
        {isAdmin && (
          <>
            {isFounder && (
              <TabsContent value="users" className="mt-4">
                <UsersTab />
              </TabsContent>
            )}
            <TabsContent value="perms" className="mt-4">
              <PermissionsTab />
            </TabsContent>
            <TabsContent value="audit" className="mt-4">
              <AuditTab />
            </TabsContent>
            <TabsContent value="emails" className="mt-4">
              <EmailsTab />
            </TabsContent>
          </>
        )}
        {isAccountAdmin && (
          <TabsContent value="accounts" className="mt-4">
            <AccountApprovalQueue />
          </TabsContent>
        )}
        <TabsContent value="approvals" className="mt-4">
          <ApprovalQueue />
        </TabsContent>
        <TabsContent value="changes" className="mt-4">
          <ProfileChangeReview />
        </TabsContent>
        <TabsContent value="intake" className="mt-4">
          <InstructorApplicationQueue />
        </TabsContent>
      </Tabs>
    </>
  );
}

function UsersTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const { page, limit, setPage, setLimit, reset, from, to } = usePagination();
  const grant = useServerFn(setUserRole);

  useEffect(() => {
    reset();
  }, [debouncedSearch, reset]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["admin-users", debouncedSearch, page, limit],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase
        .from("profiles")
        .select("id, email, full_name_ar, full_name_en", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);
      if (debouncedSearch)
        q = q.or(
          `email.ilike.%${debouncedSearch}%,full_name_ar.ilike.%${debouncedSearch}%,full_name_en.ilike.%${debouncedSearch}%`,
        );
      const { data: profiles, error, count } = await q;
      if (error) throw error;
      const ids = (profiles ?? []).map((p) => p.id);
      const map = new Map<string, AppRole[]>();
      if (ids.length) {
        const { data: roles } = await supabase
          .from("user_roles")
          .select("user_id, role")
          .in("user_id", ids);
        roles?.forEach((r) => {
          map.set(r.user_id, [...(map.get(r.user_id) ?? []), r.role]);
        });
      }
      return {
        rows: (profiles ?? []).map((p) => ({ ...p, roles: map.get(p.id) ?? [] })),
        meta: paginationMeta(page, limit, count ?? 0),
      };
    },
  });

  const mutate = useMutation({
    mutationFn: (v: { userId: string; role: AppRole; grant: boolean }) => grant({ data: v }),
    onSuccess: () => {
      toast.success(t("admin.roleUpdated"));
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      qc.invalidateQueries({ queryKey: ["admin-audit"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = data?.rows ?? [];

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <Input
          className="max-w-sm"
          placeholder={t("sis.search")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("common.email")}</TableHead>
                <TableHead>{t("common.fullName")}</TableHead>
                {ROLES.map((r) => (
                  <TableHead key={r} className="text-center text-xs">
                    {t(`roles.${r}`)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableSkeleton columns={ROLES.length + 2} />}
              {rows.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="text-xs">{u.email}</TableCell>
                  <TableCell className="text-xs">
                    {u.full_name_en || u.full_name_ar || "—"}
                  </TableCell>
                  {ROLES.map((r) => (
                    <TableCell key={r} className="text-center">
                      <Checkbox
                        checked={u.roles.includes(r)}
                        disabled={mutate.isPending}
                        onCheckedChange={(v) =>
                          mutate.mutate({ userId: u.id, role: r, grant: !!v })
                        }
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              {!isLoading && rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={ROLES.length + 2}
                    className="text-center text-sm text-muted-foreground"
                  >
                    {t("empty.title")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <Pagination
          meta={data?.meta}
          onPageChange={setPage}
          onLimitChange={setLimit}
          isFetching={isFetching}
        />
      </CardContent>
    </Card>
  );
}

function PermissionsTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [resource, setResource] = useState("");
  const [action, setAction] = useState("");
  const [role, setRole] = useState<AppRole>("staff");

  const { data = [] } = useQuery({
    queryKey: ["admin-perms"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roles_permissions")
        .select("*")
        .order("role")
        .limit(500);
      if (error) throw error;
      return data;
    },
  });

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("roles_permissions").insert({ role, resource, action });
      if (error) throw error;
    },
    onSuccess: () => {
      setResource("");
      setAction("");
      qc.invalidateQueries({ queryKey: ["admin-perms"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db("roles_permissions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-perms"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <div className="grid gap-2 sm:grid-cols-4">
          <select
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            value={role}
            onChange={(e) => setRole(e.target.value as AppRole)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`roles.${r}`)}
              </option>
            ))}
          </select>
          <Input
            placeholder={t("admin.resource")}
            value={resource}
            onChange={(e) => setResource(e.target.value)}
          />
          <Input
            placeholder={t("admin.action")}
            value={action}
            onChange={(e) => setAction(e.target.value)}
          />
          <Button onClick={() => add.mutate()} disabled={!resource || !action || add.isPending}>
            {t("common.save")}
          </Button>
        </div>
        <div className="divide-y divide-border rounded-md border border-border">
          {data.map((p) => (
            <div key={p.id} className="flex items-center justify-between p-2 text-sm">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{t(`roles.${p.role}`)}</Badge>
                <span className="font-mono text-xs">
                  {p.resource}.{p.action}
                </span>
              </div>
              <Button size="sm" variant="ghost" onClick={() => remove.mutate(p.id)}>
                {t("admin.remove")}
              </Button>
            </div>
          ))}
          {data.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">{t("empty.title")}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function AuditTab() {
  const { t } = useTranslation();
  const { page, limit, setPage, setLimit, reset, from, to } = usePagination();
  const [filter, setFilter] = useState("");
  const debouncedFilter = useDebouncedValue(filter, 300);

  useEffect(() => {
    reset();
  }, [debouncedFilter, reset]);

  const { data, isFetching } = useQuery({
    queryKey: ["admin-audit", page, limit, debouncedFilter],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let q = supabase
        .from("audit_log")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .range(from, to);
      if (debouncedFilter) q = q.ilike("action", `%${debouncedFilter}%`);
      const { data, error, count } = await q;
      if (error) throw error;
      return { rows: data ?? [], meta: paginationMeta(page, limit, count ?? 0) };
    },
  });

  const rows = data?.rows ?? [];

  return (
    <Card>
      <CardContent className="space-y-4 p-4">
        <Input
          className="max-w-sm"
          placeholder={t("admin.filterAction")}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <div className="divide-y divide-border rounded-md border border-border">
          {rows.map((row) => (
            <div key={row.id} className="p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{row.action}</Badge>
                <span className="text-xs text-muted-foreground">{row.entity}</span>
                <span className="ms-auto text-xs text-muted-foreground">
                  {new Date(row.created_at).toLocaleString()}
                </span>
              </div>
              {row.metadata ? (
                <pre className="mt-1 overflow-x-auto text-[11px] text-muted-foreground">
                  {JSON.stringify(row.metadata)}
                </pre>
              ) : null}
            </div>
          ))}
          {rows.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">{t("admin.noAudit")}</p>
          )}
        </div>
        <Pagination
          meta={data?.meta}
          onPageChange={setPage}
          onLimitChange={setLimit}
          isFetching={isFetching}
        />
      </CardContent>
    </Card>
  );
}

/**
 * Outgoing transactional email log. Rows appear even before a sender domain is
 * configured (status "skipped"), so staff can see exactly what would be sent.
 */
function EmailsTab() {
  const { t } = useTranslation();
  const { data = [], isLoading } = useQuery({
    queryKey: ["email-outbox"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("email_outbox")
        .select("id, to_email, template, locale, subject, status, error, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });

  const skipped = data.filter((r) => r.status === "skipped").length;

  return (
    <Card>
      <CardContent className="pt-6">
        {skipped > 0 ? (
          <p className="mb-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">
            {t("admin.emailsPending")}
          </p>
        ) : null}
        {isLoading ? (
          <ListSkeleton rows={3} />
        ) : data.length === 0 ? (
          <EmptyState title={t("admin.noEmails")} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("admin.emailTo")}</TableHead>
                <TableHead>{t("admin.emailTemplate")}</TableHead>
                <TableHead>{t("admin.emailSubject")}</TableHead>
                <TableHead>{t("admin.emailStatus")}</TableHead>
                <TableHead>{t("admin.emailSent")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.to_email}</TableCell>
                  <TableCell>{row.template}</TableCell>
                  <TableCell className="max-w-[260px] truncate">{row.subject}</TableCell>
                  <TableCell>
                    <Badge variant={row.status === "sent" ? "default" : "secondary"}>
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell>{new Date(row.created_at).toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
