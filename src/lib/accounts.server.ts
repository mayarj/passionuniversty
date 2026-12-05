/**
 * Account approval pipeline — server-only logic.
 *
 * New sign-ups land as `guest` with a `requested_role` recorded by the
 * `handle_new_user` trigger. No role is granted until an admin approves the
 * account here, which is the only place a role is attached to an approval.
 *
 * Role *management* (arbitrary grant/revoke) stays founder-only in
 * `admin.functions.ts`; this module only performs the one grant implied by an
 * approval decision.
 */
import type { Database } from "@/integrations/supabase/types";

export type AppRole = Database["public"]["Enums"]["app_role"];
export type AccountStatus = Database["public"]["Enums"]["account_status"];
export type StaffDepartment = Database["public"]["Enums"]["staff_department"];

/** Roles an applicant may be approved into from the queue. */
export const APPROVABLE_ROLES = ["student", "teacher", "trainer", "staff"] as const;

/** Roles allowed to decide account approvals. */
export const ACCOUNT_ADMIN_ROLES: AppRole[] = ["admin", "super_admin"];

export interface PendingAccount {
  id: string;
  email: string | null;
  fullNameEn: string | null;
  fullNameAr: string | null;
  phone: string | null;
  status: AccountStatus;
  requestedRole: AppRole | null;
  department: StaffDepartment | null;
  employeeId: string | null;
  jobTitle: string | null;
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
}

type ProfileRow = {
  id: string;
  email: string | null;
  full_name_en: string | null;
  full_name_ar: string | null;
  phone: string | null;
  account_status: AccountStatus;
  requested_role: AppRole | null;
  department: StaffDepartment | null;
  employee_id: string | null;
  job_title: string | null;
  status_reason: string | null;
  created_at: string;
  status_decided_at: string | null;
};

export function mapAccount(row: ProfileRow): PendingAccount {
  return {
    id: row.id,
    email: row.email,
    fullNameEn: row.full_name_en,
    fullNameAr: row.full_name_ar,
    phone: row.phone,
    status: row.account_status,
    requestedRole: row.requested_role,
    department: row.department,
    employeeId: row.employee_id,
    jobTitle: row.job_title,
    reason: row.status_reason,
    createdAt: row.created_at,
    decidedAt: row.status_decided_at,
  };
}

const PROFILE_COLUMNS =
  "id,email,full_name_en,full_name_ar,phone,account_status,requested_role,department,employee_id,job_title,status_reason,created_at,status_decided_at";

/** True when the caller holds an account-governance role. */
export async function callerIsAccountAdmin(
  supabase: { from: (t: string) => any },
  userId: string,
): Promise<boolean> {
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  const roles: AppRole[] = (data ?? []).map((r: { role: AppRole }) => r.role);
  return roles.some((r) => ACCOUNT_ADMIN_ROLES.includes(r));
}

export async function fetchAccounts(status: AccountStatus): Promise<PendingAccount[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("account_status", status)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as unknown as ProfileRow[]).map(mapAccount);
}

export interface DecisionInput {
  userId: string;
  approve: boolean;
  role?: AppRole | null;
  department?: StaffDepartment | null;
  reason?: string | null;
}

export async function applyDecision(actorId: string, input: DecisionInput) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: profile, error: readError } = await supabaseAdmin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", input.userId)
    .maybeSingle();
  if (readError) throw readError;
  if (!profile) throw new Error("not_found");
  const account = mapAccount(profile as unknown as ProfileRow);
  if (account.status === "approved") return account;

  if (input.approve) {
    const role = (input.role ?? account.requestedRole ?? "student") as AppRole;
    if (!(APPROVABLE_ROLES as readonly string[]).includes(role)) {
      throw new Error("role_not_approvable");
    }
    const department =
      role === "staff" ? (input.department ?? account.department ?? "general") : null;

    // A user may hold at most two roles (enforced by trigger too).
    const { data: existing } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", input.userId);
    const already = (existing ?? []).some((r: { role: AppRole }) => r.role === role);
    if (!already) {
      if ((existing ?? []).length >= 2) throw new Error("max_two_roles");
      const { error: grantError } = await supabaseAdmin
        .from("user_roles")
        .insert({ user_id: input.userId, role });
      if (grantError) throw grantError;
    }

    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({
        account_status: "approved",
        requested_role: role,
        department,
        status_reason: input.reason ?? null,
        status_decided_at: new Date().toISOString(),
        status_decided_by: actorId,
      })
      .eq("id", input.userId);
    if (updateError) throw updateError;
  } else {
    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({
        account_status: "rejected",
        status_reason: input.reason ?? null,
        status_decided_at: new Date().toISOString(),
        status_decided_by: actorId,
      })
      .eq("id", input.userId);
    if (updateError) throw updateError;
  }

  // Decision notice: in-app notification (source of truth) + branded email.
  // Never let a delivery problem fail the approval itself.
  try {
    const { notifyAndEmail } = await import("@/lib/email.server");
    const grantedRole = (input.role ?? account.requestedRole ?? "student") as AppRole;
    const grantedDepartment =
      grantedRole === "staff" ? (input.department ?? account.department ?? "general") : null;
    await notifyAndEmail(supabaseAdmin as never, {
      userId: input.userId,
      sourceSystem: "accounts",
      title: input.approve ? "Account approved" : "Account request declined",
      message: input.approve
        ? `Your account is active as ${grantedRole}${grantedDepartment ? ` (${grantedDepartment})` : ""}.`
        : input.reason?.trim() || "Your account request was not approved.",
      link: input.approve ? "/dashboard" : "/pending",
      template: input.approve ? "account_approved" : "account_rejected",
      vars: {
        role: grantedRole,
        departmentNote: grantedDepartment ? ` — ${grantedDepartment}` : "",
        note: input.reason?.trim() ?? "",
      },
    });
  } catch {
    // best effort
  }

  await supabaseAdmin.from("audit_log").insert({
    actor_id: actorId,
    action: input.approve ? "account.approve" : "account.reject",
    entity: "profiles",
    entity_id: input.userId,
    metadata: {
      role: input.approve ? (input.role ?? account.requestedRole ?? "student") : null,
      department: input.department ?? account.department ?? null,
      reason: input.reason ?? null,
    } as never,
  });

  const refreshed = await supabaseAdmin
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", input.userId)
    .maybeSingle();
  return refreshed.data ? mapAccount(refreshed.data as unknown as ProfileRow) : account;
}

/** Rejected applicants may ask for one more review; the row returns to the queue. */
export async function reopenOwnAccount(userId: string, note?: string | null) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("account_status")
    .eq("id", userId)
    .maybeSingle();
  if (!profile) throw new Error("not_found");
  if (profile.account_status !== "rejected") return { status: profile.account_status };

  const { error } = await supabaseAdmin
    .from("profiles")
    .update({
      account_status: "guest",
      status_reason: note?.trim() || null,
      status_decided_at: null,
      status_decided_by: null,
    })
    .eq("id", userId);
  if (error) throw error;

  await supabaseAdmin.from("audit_log").insert({
    actor_id: userId,
    action: "account.reapply",
    entity: "profiles",
    entity_id: userId,
    metadata: { note: note?.trim() || null } as never,
  });
  return { status: "guest" as AccountStatus };
}
