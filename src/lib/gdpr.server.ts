/**
 * GDPR server logic: personal-data export and staff-approved erasure.
 *
 * Export reads run as the caller (RLS applies); erasure writes run with the
 * service role after role + workflow checks, and every step is audited.
 */
import { ErrorCode, fail } from "@/lib/server-errors";
import {
  ERASURE_EXECUTOR_ROLES,
  ERASURE_KIND,
  ERASURE_REQUEST_TYPE,
  EXPORT_SECTIONS,
  anonymizedProfile,
  assertErasureExecutable,
  erasedApplicationColumns,
  erasureStorageTargets,
  isPendingErasure,
  type ErasureRequestLike,
} from "@/lib/gdpr";
import {
  DPO_EMAIL,
  RETENTION_MATRIX,
  TRANSCRIPT_REFUSAL,
  classifySubject,
  decideIdentifierErasure,
  refusalMessage,
  type ActiveHold,
  type ErasureDecision,
} from "@/lib/gdpr-retention";
import { createRequest, rolesOf } from "@/lib/requests-workflow.server";
import { logError } from "@/lib/log.server";

type Ctx = { supabase: any; userId: string; correlationId?: string | null };

async function audit(
  admin: any,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  metadata: Record<string, unknown>,
  correlationId?: string | null,
) {
  await admin.from("audit_log").insert({
    actor_id: actorId,
    action,
    entity,
    entity_id: entityId,
    metadata: { ...metadata, ...(correlationId ? { correlation_id: correlationId } : {}) } as never,
  });
}

/* -------------------------------- export -------------------------------- */

/** Builds the caller's personal-data bundle. Reads run as the caller (RLS). */
export async function exportOwnData(ctx: Ctx) {
  const { enforceRateLimit, RATE_RULES } = await import("@/lib/rate-limit.server");
  await enforceRateLimit(RATE_RULES.gdprExport, ctx.userId, { userId: ctx.userId });

  const { data: student } = await ctx.supabase
    .from("students")
    .select("id")
    .eq("user_id", ctx.userId)
    .maybeSingle();

  const sections: Record<string, any[]> = {};
  for (const section of EXPORT_SECTIONS) {
    const owner = section.scope === "student" ? student?.id : ctx.userId;
    if (!owner) {
      sections[section.key] = [];
      continue;
    }
    const { data, error } = await ctx.supabase
      .from(section.table)
      .select("*")
      .eq(section.ownerColumn, owner);
    if (error) fail(ErrorCode.INTERNAL, error);
    sections[section.key] = data ?? [];
  }

  // The subject is entitled to their own identifier (plan §1.5 owner rule) but
  // never to our key material. Reveal it through the audited path — the reveal
  // is logged like any other, with the owner rule instead of officer permission.
  const studentRows = sections["student_record"] ?? [];
  if (studentRows.length) {
    const { revealNationalId } = await import("@/lib/national-id.server");
    const { withOwnIdentifier } = await import("@/lib/gdpr");
    sections["student_record"] = await Promise.all(
      studentRows.map(async (row: any) => {
        const plain = await revealNationalId({
          actorId: ctx.userId,
          subjectKind: "student",
          subjectId: row.id,
          purpose: "gdpr.export",
          correlationId: ctx.correlationId ?? null,
          sealed: row.national_id_enc ?? null,
          ownerUserId: ctx.userId,
        });
        return withOwnIdentifier(row, plain);
      }),
    );
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  await audit(
    supabaseAdmin,
    ctx.userId,
    "gdpr.export",
    "profiles",
    ctx.userId,
    { sections: Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.length])) },
    ctx.correlationId,
  );

  return {
    generated_at: new Date().toISOString(),
    user_id: ctx.userId,
    sections,
  };
}

/* -------------------------------- erasure ------------------------------- */

/**
 * Files an account-erasure request into the normal request workflow. One open
 * erasure per user; staff approve it like any other request.
 */
export async function requestErasure(ctx: Ctx, note?: string) {
  const { enforceRateLimit, RATE_RULES } = await import("@/lib/rate-limit.server");
  await enforceRateLimit(RATE_RULES.gdprErasure, ctx.userId, { userId: ctx.userId });

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: existing, error } = await supabaseAdmin
    .from("requests")
    .select("id,requester_id,status,metadata")
    .eq("requester_id", ctx.userId)
    .eq("metadata->>kind", ERASURE_KIND)
    .in("status", ["open", "in_review", "approved"]);
  if (error) fail(ErrorCode.INTERNAL, error);
  const pending = (existing ?? []).some((r) =>
    isPendingErasure(r as unknown as ErasureRequestLike),
  );
  if (pending) {
    fail(ErrorCode.INVALID_INPUT, "erasure_already_pending");
  }

  const created = await createRequest(
    ctx,
    {
      type: ERASURE_REQUEST_TYPE,
      title: "Account erasure request",
      description: note,
      metadata: { kind: ERASURE_KIND },
    },
    { allowSystemMetadata: true },
  );

  await audit(
    supabaseAdmin,
    ctx.userId,
    "gdpr.erasure.requested",
    "requests",
    created!.id,
    {},
    ctx.correlationId,
  );
  return created;
}

/* ------------------------------ retention ------------------------------- */

/**
 * Reads the subject's retention position: which state they are in, the
 * reference "last activity" date, open holds, and the resulting decision.
 *
 * One implementation, two callers: the Data Protection Office screen shows it
 * to the data subject before they file anything, and `executeErasure` acts on
 * it. Keeping it single-sourced is what stops the screen promising an erasure
 * the executor then refuses (or the reverse).
 */
export async function retentionSnapshot(admin: any, target: string) {
  const { data: student } = await admin
    .from("students")
    .select("id,admission_status,academic_stage,created_at,updated_at")
    .eq("user_id", target)
    .maybeSingle();

  // Holds outrank the clock: an open legal hold, audit, complaint, litigation,
  // regulatory investigation, or an accreditation / statutory reporting need
  // refuses erasure on its own.
  const { data: holdRows } = await admin
    .from("legal_holds")
    .select("kind,reason")
    .eq("subject_user_id", target)
    .is("released_at", null);
  const holds = (holdRows ?? []) as ActiveHold[];

  if (!student?.id) {
    const decision: ErasureDecision =
      holds.length > 0
        ? decideIdentifierErasure({
            state: "no_record",
            referenceDate: new Date().toISOString(),
            holds,
          })
        : {
            state: "no_record",
            identifier: "erase",
            basis: RETENTION_MATRIX.no_record.basis,
          };
    return { student: null as null | { id: string }, holds, decision, referenceDate: null };
  }

  const { count: enrollmentCount } = await admin
    .from("enrollments")
    .select("id", { count: "exact", head: true })
    .eq("student_id", student.id);
  const stage = String((student as Record<string, unknown>)["academic_stage"] ?? "").toLowerCase();
  const state = classifySubject({
    hasStudentRecord: true,
    admissionStatus: student.admission_status as string | null,
    graduated: stage === "graduated",
    dismissed: stage === "dismissed",
    hasEnrollments: (enrollmentCount ?? 0) > 0,
  });
  // Reference date = "last activity", read from the columns named in
  // LAST_ACTIVITY_COLUMNS: the newest enrolment activity, else the student row.
  const { data: lastEnrollment } = await admin
    .from("enrollments")
    .select("computed_at,created_at")
    .eq("student_id", student.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const referenceDate =
    (lastEnrollment?.computed_at as string | null) ??
    (lastEnrollment?.created_at as string | null) ??
    (student.updated_at as string) ??
    (student.created_at as string);

  return {
    student: student as { id: string },
    holds,
    referenceDate,
    decision: decideIdentifierErasure({ state, referenceDate, holds }),
  };
}

/**
 * What the data subject is told on the Data Protection Office screen, before
 * they file a deletion request: the outcome, the verbatim refusal wording when
 * the record is retained, and whether a request is already open.
 */
export async function ownRetentionOutcome(ctx: Ctx) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const snapshot = await retentionSnapshot(supabaseAdmin, ctx.userId);
  const decision = snapshot.decision;

  const { data: openRequests } = await supabaseAdmin
    .from("requests")
    .select("id,status,created_at,metadata")
    .eq("requester_id", ctx.userId)
    .eq("metadata->>kind", ERASURE_KIND)
    .order("created_at", { ascending: false })
    .limit(5);
  const requests = (openRequests ?? []) as unknown as (ErasureRequestLike & {
    id: string;
    status: string;
    created_at: string;
  })[];

  return {
    state: decision.state,
    identifier: decision.identifier,
    basis: decision.basis,
    retainedUntil: decision.retainedUntil ?? null,
    hold: decision.hold ?? null,
    // Verbatim wording from the retention policy. Never paraphrase in the UI.
    message: decision.message ?? null,
    transcriptNotice: decision.transcriptPermanent ? TRANSCRIPT_REFUSAL : null,
    dpoEmail: DPO_EMAIL,
    pending: requests.some((r) => isPendingErasure(r)),
    history: requests.map((r) => ({
      id: r.id,
      status: r.status,
      createdAt: r.created_at,
    })),
  };
}

/**
 * Executes an approved erasure: anonymises the identity, removes behavioural
 * and credential data, and deletes user-owned storage objects. Academic and
 * financial records are retained per the retention schedule (docs ch. 80).
 */
export async function executeErasure(ctx: Ctx, requestId: string) {
  const roles = await rolesOf(ctx);
  if (!roles.some((r) => (ERASURE_EXECUTOR_ROLES as readonly string[]).includes(r))) {
    fail(ErrorCode.FORBIDDEN, "not an erasure executor");
  }

  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const { data: request, error } = await admin
    .from("requests")
    .select("id,requester_id,status,metadata")
    .eq("id", requestId)
    .maybeSingle();
  if (error) fail(ErrorCode.INTERNAL, error);
  assertErasureExecutable(request as unknown as ErasureRequestLike | null);

  const target = request!.requester_id as string;
  const done: string[] = [];
  const failedSteps: string[] = [];
  /** Steps deliberately not performed because retention outranks erasure. */
  const refused: string[] = [];
  const step = async (name: string, fn: () => PromiseLike<any>) => {
    try {
      const result = await fn();
      if (result?.error) throw result.error;
      done.push(name);
    } catch (e) {
      failedSteps.push(name);
      logError({
        event: "gdpr.erasure_step_failed",
        detail: { step: name, error: e instanceof Error ? e.message : String(e) },
      });
    }
  };

  // Identity scrub (service role bypasses the immutability triggers).
  await step("profile", () =>
    admin.from("profiles").update(anonymizedProfile(target)).eq("id", target),
  );

  const snapshot = await retentionSnapshot(admin, target);
  const student = snapshot.student;
  const identifierDecision: ErasureDecision = snapshot.decision;

  if (student?.id) {
    if (identifierDecision.identifier === "erase") {
      // The academic record itself is retained; the government ID is not.
      await step("student_national_id", () =>
        admin
          .from("students")
          .update({
            national_id_enc: null,
            national_id_hash: null,
            national_id_last4: null,
          })
          .eq("id", student.id),
      );
      await step("national_id_registry", () =>
        admin
          .from("national_id_registry")
          .delete()
          .eq("owner_kind", "student")
          .eq("owner_id", student.id),
      );
    } else {
      refused.push("student_national_id");
    }
  }

  // Application-side identity data with no retention basis: travel document
  // number and the guardian contact recorded for an under-age applicant.
  await step("application_identity", () =>
    admin.from("admissions").update(erasedApplicationColumns()).eq("provisioned_user_id", target),
  );

  // Behavioural and credential data: no retention justification.
  await step("session_fingerprints", () =>
    admin.from("session_fingerprints").delete().eq("user_id", target),
  );
  await step("mfa_recovery_codes", () =>
    admin.from("mfa_recovery_codes").delete().eq("user_id", target),
  );
  await step("notifications", () => admin.from("notifications").delete().eq("user_id", target));

  const { data: conversations } = await admin
    .from("ai_conversations")
    .select("id")
    .eq("user_id", target);
  const conversationIds = (conversations ?? []).map((c: any) => c.id);
  if (conversationIds.length > 0) {
    await step("ai_messages", () =>
      admin.from("ai_messages").delete().in("conversation_id", conversationIds),
    );
  }
  await step("ai_conversations", () =>
    admin.from("ai_conversations").delete().eq("user_id", target),
  );

  // User-owned storage objects (best effort; fake clients have no storage).
  if (admin.storage?.from) {
    for (const { bucket, prefix } of erasureStorageTargets(target)) {
      await step(`storage:${bucket}`, async () => {
        const { data: files, error: listError } = await admin.storage.from(bucket).list(prefix);
        if (listError) throw listError;
        const paths = (files ?? [])
          .filter((f: any) => f.name)
          .map((f: any) => `${prefix}/${f.name}`);
        if (paths.length === 0) return {};
        return admin.storage.from(bucket).remove(paths);
      });
    }
  }

  // Only stamp executed_at when every erasure step succeeded, so partial failures remain retryable.
  if (failedSteps.length === 0) {
    await step("request_mark_executed", () =>
      admin
        .from("requests")
        .update({
          metadata: {
            ...((request!.metadata ?? {}) as Record<string, unknown>),
            executed_at: new Date().toISOString(),
            executed_by: ctx.userId,
            retention: identifierDecision,
            refused,
          } as never,
        })
        .eq("id", requestId),
    );
  }

  await audit(
    admin,
    ctx.userId,
    "gdpr.erasure.executed",
    "requests",
    requestId,
    { target_user_id: target, done, failed: failedSteps, refused, retention: identifierDecision },
    ctx.correlationId,
  );

  // The refusal is quoted verbatim, so the subject is told the date or event and
  // where to write. Transcripts carry their own permanent-retention sentence.
  const retentionNote =
    identifierDecision.identifier === "retain"
      ? ` ${identifierDecision.message ?? refusalMessage(identifierDecision.retainedUntil ?? "the end of the retention period")}`
      : "";
  const transcriptNote = identifierDecision.transcriptPermanent ? ` ${TRANSCRIPT_REFUSAL}` : "";
  await admin.from("notifications").insert({
    user_id: target,
    source_system: "system",
    title: "Account erased",
    message: `Your personal data was erased following the approved request.${retentionNote}${transcriptNote}`,
    link: "/settings",
  });

  return {
    ok: failedSteps.length === 0,
    done,
    failed: failedSteps,
    refused,
    retention: identifierDecision,
  };
}
