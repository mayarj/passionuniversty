/**
 * Academic & Training Portal intake — server-only logic.
 *
 * Applicants are already authenticated when they submit (the `/apply` flow
 * creates the account first), so ownership comes from the session, never from
 * the payload. National ID uniqueness is enforced by the database:
 * `national_id_registry` holds one row per normalized identifier, so a
 * duplicate loses the insert instead of being decided by a read-then-write
 * race in application code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { ErrorCode, fail } from "@/lib/server-errors";
import { checkIntakeManifest, INTAKE_FILE_CATEGORIES } from "@/lib/intake-files";
import { hashNationalId, sealNationalId, revealNationalId } from "@/lib/national-id.server";
import { maskNationalId } from "@/lib/national-id";
import type {
  DecideIntakeValue,
  GetIntakeValue,
  InstructorApplicationValue,
  ListIntakeValue,
} from "@/lib/intake.schemas";

type Ctx = { supabase: SupabaseClient<Database>; userId: string };

const APPLICATION_ROW =
  "id,user_id,full_name,phone,email,national_id_last4,competencies,status,reference_code,directory_handle,review_note,decided_at,created_at,updated_at";

// Kept in sync with private.is_intake_reviewer(): applicant PII (national id,
// phone, email) is limited to the minimum staff set that must review intake.
const REVIEWER_ROLES = ["super_admin", "student_affairs", "registrar"];

async function rolesOf(ctx: Ctx): Promise<string[]> {
  const { data } = await ctx.supabase.from("user_roles").select("role").eq("user_id", ctx.userId);
  return (data ?? []).map((r) => r.role as string);
}

export async function isIntakeReviewer(ctx: Ctx): Promise<boolean> {
  const roles = await rolesOf(ctx);
  return REVIEWER_ROLES.some((r) => roles.includes(r));
}

async function requireReviewer(ctx: Ctx): Promise<void> {
  if (!(await isIntakeReviewer(ctx))) throw new Error("forbidden");
}

/** Human-quotable tracking code, e.g. `INS-7QF3K2`. Unpredictable, not sequential. */
function referenceCode(prefix: string): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const body = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `${prefix}-${body}`;
}

/** Stable public handle for an approved instructor, derived from the code. */
function directoryHandle(fullName: string, code: string): string {
  const slug = fullName
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = code.split("-")[1] ?? code;
  return `${slug || "instructor"}-${suffix.toLowerCase()}`;
}

function assertManifest(files: InstructorApplicationValue["files"]): void {
  for (const category of INTAKE_FILE_CATEGORIES) {
    const issue = checkIntakeManifest(category, files[category] ?? []);
    if (issue) throw new Error(`file_${issue}:${category}`);
  }
}

/**
 * A storage reference is only trustworthy if it points at an object the
 * caller could have uploaded themselves: the private-docs bucket under their
 * own user-id prefix. Anything else (another bucket, another user's folder,
 * or a traversal attempt) is rejected so the review screen can never be
 * tricked into signing a URL for a file the applicant does not own.
 */
const INTAKE_BUCKET = "private-docs";

function assertOwnedStorageRef(storageRef: string, userId: string): void {
  const sep = storageRef.indexOf("::");
  const bucket = sep < 0 ? "" : storageRef.slice(0, sep);
  const path = sep < 0 ? storageRef : storageRef.slice(sep + 2);
  const owned =
    bucket === INTAKE_BUCKET &&
    path.startsWith(`${userId}/`) &&
    !path.includes("..") &&
    !path.includes("//");
  if (!owned) throw new Error("file_storage_ref_not_owned");
}

function assertOwnedManifest(files: InstructorApplicationValue["files"], userId: string): void {
  for (const category of INTAKE_FILE_CATEGORIES) {
    for (const f of files[category] ?? []) {
      assertOwnedStorageRef(f.storageRef, userId);
    }
  }
}

/**
 * Persists one instructor application plus its document manifest.
 * The National ID claim is taken first: if it is already spoken for, nothing
 * else is written.
 */
export async function submitInstructorApplication(ctx: Ctx, input: InstructorApplicationValue) {
  assertManifest(input.files);
  assertOwnedManifest(input.files, ctx.userId);

  const { data: existing } = await ctx.supabase
    .from("instructor_applications")
    .select("id,status,reference_code")
    .eq("user_id", ctx.userId)
    .in("status", ["pending", "approved"])
    .maybeSingle();
  if (existing) throw new Error("already_submitted");

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // The registry stores only a keyed fingerprint: uniqueness without holding the
  // identifier itself.
  const fingerprint = await hashNationalId(input.nationalId);

  const { error: claimError } = await supabaseAdmin.from("national_id_registry").insert({
    national_id_hash: fingerprint,
    owner_kind: "instructor_application",
    owner_id: ctx.userId,
  });
  if (claimError) {
    // Unique violation is the expected contention outcome for a taken ID.
    if (claimError.code === "23505") throw new Error("duplicate_national_id");
    fail(ErrorCode.INTERNAL, claimError);
  }

  const code = referenceCode("INS");
  const { data: application, error } = await ctx.supabase
    .from("instructor_applications")
    .insert({
      user_id: ctx.userId,
      full_name: input.fullName,
      phone: input.phone,
      email: input.email,
      competencies: input.competencies,
      reference_code: code,
    })
    .select(APPLICATION_ROW)
    .single();
  if (error || !application) {
    // Never leave an orphan claim behind: the applicant must be able to retry.
    await supabaseAdmin
      .from("national_id_registry")
      .delete()
      .eq("national_id_hash", fingerprint)
      .eq("owner_id", ctx.userId);
    if (error?.message?.includes("national_id")) throw new Error("duplicate_national_id");
    fail(ErrorCode.INTERNAL, error);
  }

  // Seal the identifier onto the row; the ciphertext is bound to this row id.
  const sealed = await sealNationalId(input.nationalId, application.id);
  await supabaseAdmin
    .from("instructor_applications")
    .update({
      national_id_enc: sealed.enc,
      national_id_hash: sealed.hash,
      national_id_last4: sealed.last4,
      national_id_keyver: sealed.keyver,
    } as never)
    .eq("id", application.id);

  const rows = INTAKE_FILE_CATEGORIES.flatMap((category) =>
    (input.files[category] ?? []).map((f) => ({
      application_id: application.id,
      category,
      original_filename: f.originalFilename,
      storage_ref: f.storageRef,
      mime_type: f.mimeType,
      size_bytes: f.sizeBytes,
    })),
  );
  if (rows.length > 0) {
    const { error: filesError } = await ctx.supabase
      .from("instructor_application_files")
      .insert(rows);
    if (filesError) fail(ErrorCode.INTERNAL, filesError);
  }

  return { application, referenceCode: code };
}

/** The signed-in applicant's own application, if any. */
export async function myInstructorApplication(ctx: Ctx) {
  const { data, error } = await ctx.supabase
    .from("instructor_applications")
    .select(APPLICATION_ROW)
    .eq("user_id", ctx.userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) fail(ErrorCode.INTERNAL, error);
  return data ?? null;
}

export async function listInstructorApplications(ctx: Ctx, input: ListIntakeValue) {
  await requireReviewer(ctx);
  const from = (input.page - 1) * input.pageSize;
  const { data, error, count } = await ctx.supabase
    .from("instructor_applications")
    .select(APPLICATION_ROW, { count: "exact" })
    .eq("status", input.status)
    .order("created_at", { ascending: false })
    .range(from, from + input.pageSize - 1);
  if (error) fail(ErrorCode.INTERNAL, error);
  return { rows: data ?? [], total: count ?? 0 };
}

/** One application with app-served links to its documents. */
export async function getInstructorApplication(ctx: Ctx, input: GetIntakeValue) {
  const own = await ctx.supabase
    .from("instructor_applications")
    .select(APPLICATION_ROW)
    .eq("id", input.applicationId)
    .maybeSingle();
  if (own.error) fail(ErrorCode.INTERNAL, own.error);
  if (!own.data) throw new Error("not_found");

  const { data: files, error: filesError } = await ctx.supabase
    .from("instructor_application_files")
    .select("id,category,original_filename,mime_type,size_bytes,storage_ref,created_at")
    .eq("application_id", input.applicationId)
    .order("created_at", { ascending: true });
  if (filesError) fail(ErrorCode.INTERNAL, filesError);

  // Documents open through `/api/intake-files/:id`, which re-checks access on
  // every request; no signed storage link is handed to the browser.
  const withLinks = (files ?? []).map((f) => ({
    id: f.id,
    category: f.category,
    originalFilename: f.original_filename,
    mimeType: f.mime_type,
    sizeBytes: f.size_bytes,
    url: `/api/intake-files/${f.id}`,
  }));

  return { application: own.data, files: withLinks };
}

/**
 * Approves or rejects an application. Approval is the only place a `teacher`
 * role is granted by intake: the default `student` role is removed in the same
 * decision so an approved instructor does not keep a student surface.
 */
export async function decideInstructorApplication(ctx: Ctx, input: DecideIntakeValue) {
  await requireReviewer(ctx);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: application, error } = await supabaseAdmin
    .from("instructor_applications")
    .select(APPLICATION_ROW)
    .eq("id", input.applicationId)
    .maybeSingle();
  if (error) fail(ErrorCode.INTERNAL, error);
  if (!application) throw new Error("not_found");
  if (application.status !== "pending") throw new Error("already_decided");

  const handle = input.approve
    ? directoryHandle(application.full_name, application.reference_code)
    : null;

  const { data: updated, error: updateError } = await supabaseAdmin
    .from("instructor_applications")
    .update({
      status: input.approve ? "approved" : "rejected",
      decided_by: ctx.userId,
      decided_at: new Date().toISOString(),
      review_note: input.note || null,
      directory_handle: handle,
    })
    .eq("id", application.id)
    .eq("status", "pending")
    .select(APPLICATION_ROW)
    .maybeSingle();
  if (updateError) fail(ErrorCode.INTERNAL, updateError);
  if (!updated) throw new Error("already_decided");

  if (input.approve) {
    await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: application.user_id, role: "teacher" }, { onConflict: "user_id,role" });
    await supabaseAdmin
      .from("user_roles")
      .delete()
      .eq("user_id", application.user_id)
      .eq("role", "student");
  } else {
    // A rejected claim must not block the identifier forever.
    await supabaseAdmin
      .from("national_id_registry")
      .delete()
      .eq("owner_kind", "instructor_application")
      .eq("owner_id", application.user_id);
  }

  await supabaseAdmin.from("audit_log").insert({
    actor_id: ctx.userId,
    action: input.approve ? "intake.instructor.approve" : "intake.instructor.reject",
    entity: "instructor_applications",
    entity_id: application.id,
    metadata: {
      user_id: application.user_id,
      reference_code: application.reference_code,
      note: input.note || null,
    } as never,
  });

  await supabaseAdmin.from("notifications").insert({
    user_id: application.user_id,
    source_system: "system",
    title: input.approve ? "Instructor application approved" : "Instructor application rejected",
    message: application.reference_code,
    link: "/apply",
  });

  return updated;
}

/**
 * Reviewer-only reveal of one applicant identifier, recorded in the
 * national-ID access log. The queue itself renders the masked form.
 */
export async function revealIntakeNationalId(ctx: Ctx, applicationId: string, purpose: string) {
  await requireReviewer(ctx);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("instructor_applications")
    .select("national_id_enc,national_id_last4")
    .eq("id", applicationId)
    .maybeSingle();
  const row = data as { national_id_enc: string | null; national_id_last4: string | null } | null;
  if (!row) fail(ErrorCode.NOT_FOUND, applicationId);
  const plain = await revealNationalId({
    actorId: ctx.userId,
    subjectKind: "instructor_application",
    subjectId: applicationId,
    purpose: purpose.slice(0, 120) || "intake_review",
    sealed: row.national_id_enc,
  });
  return { nationalId: plain, masked: maskNationalId(row.national_id_last4) };
}

/**
 * Streams one application document after re-checking, on this request, that
 * the caller may read the row (reviewer or the applicant, via row rules) and
 * that the object still belongs to the applicant who submitted it.
 */
export async function streamInstructorApplicationFile(ctx: Ctx, fileId: string, request: Request) {
  const { data: file, error } = await ctx.supabase
    .from("instructor_application_files")
    .select("id,application_id,original_filename,mime_type,storage_ref")
    .eq("id", fileId)
    .maybeSingle();
  if (error || !file) return new Response("Not found", { status: 404 });
  const { data: app } = await ctx.supabase
    .from("instructor_applications")
    .select("user_id")
    .eq("id", file.application_id)
    .maybeSingle();
  if (!app?.user_id) return new Response("Not found", { status: 404 });
  try {
    assertOwnedStorageRef(file.storage_ref, app.user_id);
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const sep = file.storage_ref.indexOf("::");
  const bucket = sep < 0 ? "private-docs" : file.storage_ref.slice(0, sep);
  const path = sep < 0 ? file.storage_ref : file.storage_ref.slice(sep + 2);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { streamStorageObject } = await import("@/lib/storage-stream.server");
  return streamStorageObject({
    signer: supabaseAdmin as never,
    bucket,
    path,
    request,
    fileName: file.original_filename,
    inline: true,
    contentType: file.mime_type,
  });
}
