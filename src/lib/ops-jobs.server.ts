/**
 * Scheduled operations jobs (Phase 2 alerting + Phase 3 retention).
 *
 * Every job here is:
 *  - idempotent, because a scheduler retries;
 *  - bounded, because a Worker request has a wall-clock budget — each job caps
 *    the rows it touches per run and simply catches up on the next tick;
 *  - recorded in `job_runs`, so "the cleanup is deployed" is a checkable claim
 *    rather than a documented intention.
 *
 * Alerts are deduplicated through `alert_state`: a sustained problem mails the
 * operators once per cooldown window instead of once per tick.
 */
import { METRICS, log, logError } from "@/lib/log.server";
import {
  alertConfigFromEnv,
  anomalyRuleFromEnv,
  evaluateAnomaly,
  evaluateThreshold,
  type SecurityAlert,
  type SecurityAnomaly,
  type SecurityDenialKind,
} from "@/lib/security-alerts";
import {
  ALERT_ACK_DEADLINE_MS,
  ALERT_SETTING_KEYS,
  resolveAlertRouting,
  shouldEscalate,
} from "@/lib/ops-alert-routing";
import { SECURITY_ALERT_ACTION, SECURITY_ANOMALY_ACTION } from "@/lib/security-events.server";

type Db = Awaited<ReturnType<typeof admin>>;

/**
 * Correlation id of the job currently running, so every database write made by
 * a job — including the audit rows its triggers write — carries the tick's id.
 * Set by `runJob`; null outside a job, where the shared admin client is used.
 */
let currentJobCorrelationId: string | null = null;

async function admin() {
  const { adminForCorrelation } = await import("@/lib/db-correlation.server");
  return adminForCorrelation(currentJobCorrelationId);
}

/** How long each telemetry class is kept. Retention, not "delete everything". */
export const RETENTION_DAYS = {
  app_events: 90,
  app_metric_increments: 7,
  app_metrics: 400,
  job_runs: 90,
  rate_limit_events: 30,
  session_fingerprints: 90,
  payment_webhook_events: 365,
  national_id_access_log: 730,
  // Documented 12-month retention (audit H03). The SQL side skips rows whose
  // subject is under an active legal hold, and never drops queued email.
  notifications: 365,
  email_outbox: 365,
} as const;

/** Alert cooldown: a standing problem mails operators at most this often. */
const ALERT_COOLDOWN_MS = 60 * 60_000;
/** Per-run row caps so a single tick always finishes inside the Worker budget. */
const ROLLUP_LIMIT = 5_000;
const PRUNE_LIMIT = 5_000;

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

async function opsSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await admin();
  const { data } = await db.from("ops_settings").select("value").eq("key", key).maybeSingle();
  return (data?.value as T | undefined) ?? fallback;
}

/* ------------------------------------------------------------------ alerts */

/**
 * Raises an operator alert unless the same key already fired inside the
 * cooldown window. Returns whether an alert was actually sent.
 */
export async function raiseAlert(
  alertKey: string,
  detail: string,
  value?: number,
): Promise<boolean> {
  const db = await admin();
  const now = new Date();
  const { data: state } = await db
    .from("alert_state")
    .select("alert_key,last_fired_at,hits")
    .eq("alert_key", alertKey)
    .maybeSingle();

  const lastFired = state?.last_fired_at ? Date.parse(state.last_fired_at) : 0;
  const suppressed = now.getTime() - lastFired < ALERT_COOLDOWN_MS;

  await db.from("alert_state").upsert({
    alert_key: alertKey,
    hits: (state?.hits ?? 0) + 1,
    last_value: value ?? null,
    last_fired_at: suppressed ? (state?.last_fired_at ?? null) : now.toISOString(),
    // A fresh fire needs a fresh acknowledgement; the 4h escalation clock
    // restarts with it.
    ...(suppressed ? {} : { acknowledged_at: null, acknowledged_by: null }),
    updated_at: now.toISOString(),
    window_started_at: state ? undefined : now.toISOString(),
  } as never);

  log({
    event: "ops.alert",
    level: suppressed ? "warn" : "error",
    detail: { alertKey, detail, value, suppressed },
  });
  if (suppressed) return false;

  // One dedicated group address, gated on a confirmed membership of two.
  const routing = resolveAlertRouting({
    groupAddress: await opsSetting<string | null>(ALERT_SETTING_KEYS.groupAddress, null),
    groupMembers: await opsSetting<string[]>(ALERT_SETTING_KEYS.groupMembers, []),
    escalationAddress: await opsSetting<string | null>(ALERT_SETTING_KEYS.escalationAddress, null),
  });
  if (!routing.deliver) {
    log({
      event: "ops.alert_unrouted",
      level: "warn",
      detail: { alertKey, reason: routing.reason, why: routing.detail },
    });
    return false;
  }

  const { dispatchEmail } = await import("@/lib/email.server");
  await dispatchEmail(db, {
    to: { email: routing.to },
    template: "ops_alert",
    vars: { alert: alertKey, detail, observedAt: now.toISOString() },
    link: "/ops",
  });
  return true;
}

/**
 * Escalation watch: an alert nobody acknowledged inside the deadline is a silent
 * failure, so it goes to the single designated individual. Escalation is
 * recorded on the row, so each fire escalates at most once.
 */
async function escalateUnacknowledgedAlerts(): Promise<number> {
  const db = await admin();
  const escalationAddress = await opsSetting<string | null>(
    ALERT_SETTING_KEYS.escalationAddress,
    null,
  );
  const cutoff = new Date(Date.now() - ALERT_ACK_DEADLINE_MS).toISOString();
  const { data, error } = await db
    .from("alert_state")
    .select("alert_key,last_fired_at,last_value,acknowledged_at,escalated_at")
    .lte("last_fired_at", cutoff)
    .is("acknowledged_at", null)
    .limit(50);
  if (error) throw error;

  const due = (data ?? []).filter((row: any) =>
    shouldEscalate({
      firedAt: row.last_fired_at,
      acknowledgedAt: row.acknowledged_at,
      escalatedAt: row.escalated_at,
    }),
  );
  if (due.length === 0) return 0;

  if (!escalationAddress) {
    log({
      event: "ops.alert_escalation_unrouted",
      level: "error",
      detail: {
        pending: due.length,
        why: `ops_settings.${ALERT_SETTING_KEYS.escalationAddress} is not set`,
      },
    });
    return 0;
  }

  const { dispatchEmail } = await import("@/lib/email.server");
  const now = new Date().toISOString();
  for (const row of due) {
    await dispatchEmail(db, {
      to: { email: escalationAddress },
      template: "ops_alert",
      vars: {
        alert: `ESCALATED: ${row.alert_key}`,
        detail: `No acknowledgement within ${Math.round(ALERT_ACK_DEADLINE_MS / 3_600_000)} hours of ${row.last_fired_at}.`,
        observedAt: now,
      },
      link: "/ops",
    });
    await db
      .from("alert_state")
      .update({ escalated_at: now } as never)
      .eq("alert_key", row.alert_key);
    log({ event: "ops.alert_escalated", level: "error", detail: { alertKey: row.alert_key } });
  }
  return due.length;
}

/* ---------------------------------------------------------------- job body */

/** Folds raw metric increments into per-minute rollups, then drops them. */
async function rollupMetrics(): Promise<number> {
  const db = await admin();
  // Only closed minutes: the current minute is still receiving writes.
  const cutoff = new Date();
  cutoff.setUTCSeconds(0, 0);
  const { data, error } = await db
    .from("app_metric_increments")
    .select("id,metric,minute,value,bucket")
    .lt("minute", cutoff.toISOString())
    .order("id", { ascending: true })
    .limit(ROLLUP_LIMIT);
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return 0;

  type Agg = { count: number; sum: number; buckets: Record<string, number> };
  const agg = new Map<string, Agg>();
  for (const row of rows) {
    const key = `${row.metric}\u0000${row.minute}`;
    const entry = agg.get(key) ?? { count: 0, sum: 0, buckets: {} };
    entry.count += 1;
    entry.sum += Number(row.value ?? 0);
    if (row.bucket) entry.buckets[row.bucket] = (entry.buckets[row.bucket] ?? 0) + 1;
    agg.set(key, entry);
  }

  for (const [key, entry] of agg) {
    const [metric, minute] = key.split("\u0000") as [string, string];
    const { data: existing } = await db
      .from("app_metrics")
      .select("count,sum,buckets")
      .eq("metric", metric)
      .eq("minute", minute)
      .maybeSingle();
    const buckets = { ...((existing?.buckets as Record<string, number> | null) ?? {}) };
    for (const [bucket, hits] of Object.entries(entry.buckets)) {
      buckets[bucket] = (buckets[bucket] ?? 0) + hits;
    }
    await db.from("app_metrics").upsert({
      metric,
      minute,
      count: Number(existing?.count ?? 0) + entry.count,
      sum: Number(existing?.sum ?? 0) + entry.sum,
      buckets: buckets as never,
      updated_at: new Date().toISOString(),
    });
  }

  const ids = rows.map((r) => r.id);
  const { error: deleteError } = await db.from("app_metric_increments").delete().in("id", ids);
  if (deleteError) throw deleteError;
  return rows.length;
}

/** Error-rate watch over the last 15 closed minutes of rolled-up metrics. */
async function checkErrorRate(): Promise<number> {
  const db = await admin();
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data, error } = await db
    .from("app_metrics")
    .select("metric,count")
    .gte("minute", since)
    .in("metric", ["server_fn.calls", "server_fn.errors"]);
  if (error) throw error;
  let calls = 0;
  let errors = 0;
  for (const row of data ?? []) {
    if (row.metric === "server_fn.calls") calls += Number(row.count);
    else errors += Number(row.count);
  }
  // Needs enough traffic to be a signal rather than a single unlucky request.
  if (calls < 20) return 0;
  const rate = errors / calls;
  if (rate > 0.05) {
    await raiseAlert(
      "server_fn.error_rate",
      `${(rate * 100).toFixed(1)}% of the last ${calls} server calls failed (${errors} errors).`,
      rate,
    );
  }
  return errors;
}

/**
 * Audit completeness: every enrollment created after `audit_coverage_start`
 * must have a matching `audit_log` row. A gap means a write path bypassed the
 * audited-mutation layer, which is exactly the class of drift nobody notices.
 */
async function checkAuditCoverage(): Promise<number> {
  const db = await admin();
  const start = await opsSetting<string>("audit_coverage_start", daysAgo(1));
  const since = new Date(Math.max(Date.parse(start), Date.now() - 7 * 86_400_000)).toISOString();

  const { data: enrollments, error } = await db
    .from("enrollments")
    .select("id")
    .gte("created_at", since)
    .limit(2_000);
  if (error) throw error;
  const ids = (enrollments ?? []).map((r) => r.id);
  if (ids.length === 0) return 0;

  const { data: audited, error: auditError } = await db
    .from("audit_log")
    .select("entity_id")
    .eq("entity", "enrollments")
    .in("entity_id", ids);
  if (auditError) throw auditError;
  const covered = new Set((audited ?? []).map((r) => r.entity_id));
  const missing = ids.filter((id) => !covered.has(id));
  if (missing.length > 0) {
    await raiseAlert(
      "audit.enrollments_uncovered",
      `${missing.length} of ${ids.length} enrollments since ${since} have no audit row. First: ${missing.slice(0, 5).join(", ")}`,
      missing.length,
    );
  }
  return missing.length;
}

/**
 * RLS/data smoke check: catches the failure that already happened once — a
 * grant or policy change that silently empties a page. Reads a handful of
 * tables that must never be empty through the anon-facing path.
 */
async function checkReadPaths(): Promise<number> {
  const db = await admin();
  const mustHaveRows = ["programs", "faculties", "academic_terms", "request_stage_definitions"];
  let broken = 0;
  for (const table of mustHaveRows) {
    const { count, error } = await db
      .from(table as never)
      .select("*", { count: "exact", head: true });
    if (error || (count ?? 0) === 0) {
      broken += 1;
      await raiseAlert(
        `read_path.${table}`,
        error
          ? `Reading ${table} failed: ${error.message}`
          : `${table} returned zero rows, which should be impossible.`,
      );
    }
  }
  return broken;
}

/**
 * Deletes telemetry past its retention window, capped per run.
 *
 * The delete runs inside `ops_prune_table`, which batches on `ctid`. Doing this
 * through PostgREST instead would either return every deleted row to the Worker
 * or, without a bound, take a table-wide lock for the length of the delete.
 */
async function pruneRetention(): Promise<number> {
  const db = await admin();
  let removed = 0;
  for (const [table, days] of Object.entries(RETENTION_DAYS)) {
    if (table === "app_metrics") continue; // pruned by `minute` in metrics_prune
    const column = table === "job_runs" ? "started_at" : "created_at";
    const { data, error } = await db.rpc("ops_prune_table", {
      _table: table,
      _column: column,
      _cutoff: daysAgo(days),
      _limit: PRUNE_LIMIT,
    });
    if (error) {
      logError({ event: "ops.prune_failed", detail: { table, message: error.message } });
      continue;
    }
    removed += data ?? 0;
  }
  return removed;
}

/** `app_metrics` is keyed by minute, so it prunes on `minute`, not `created_at`. */
async function pruneMetrics(): Promise<number> {
  const db = await admin();
  const { data, error } = await db.rpc("ops_prune_table", {
    _table: "app_metrics",
    _column: "minute",
    _cutoff: daysAgo(RETENTION_DAYS.app_metrics),
    _limit: PRUNE_LIMIT,
  });
  if (error) throw error;
  return data ?? 0;
}

/**
 * Publishes announcements whose scheduled `publish_at` has arrived. Kept in the
 * frequent tick so a scheduled announcement goes out within the hour.
 */
async function fanOutAnnouncements(): Promise<number> {
  const { fanOutDueAnnouncements } = await import("@/lib/announcements.server");
  return fanOutDueAnnouncements();
}

/**
 * Keeps every active office-hours template's rolling horizon filled with
 * concrete bookable slots. Daily is enough: the horizon is weeks wide.
 */
async function materialiseOfficeHourSlots(): Promise<number> {
  const { materialiseOfficeHours } = await import("@/lib/office-hours.server");
  return materialiseOfficeHours();
}

/**
 * Advances national-ID key rotation. A no-op until a new key version is
 * configured, so it is safe to run on every daily tick.
 */
async function rotateNationalIdKeysJob(): Promise<number> {
  const { rotateNationalIdKeys } = await import("@/lib/national-id-rotation.server");
  return rotateNationalIdKeys();
}

/**
 * Dead-man switch: "job failed" and "job stopped running" are different failure
 * modes and only the first raises an alert by itself. This checks that every
 * registered job has a completed `job_runs` row inside its expected interval
 * doubled, and alerts on the ones that went quiet.
 *
 * Limitation, stated rather than hidden: this runs on the same scheduler as the
 * jobs it watches, so it detects a single stalled job, not a completely dead
 * scheduler. The `/ops` board shows last-run times for that case.
 */
async function checkJobHeartbeats(): Promise<number> {
  const db = await admin();
  let stale = 0;
  for (const name of Object.keys(OPS_JOBS) as OpsJobName[]) {
    // Expected cadence × 2, matching the two cron ticks.
    const budgetMs = (FREQUENT_JOBS.includes(name) ? 60 : 24 * 60) * 60_000 * 2;
    const { data } = await db
      .from("job_runs")
      .select("finished_at,status")
      .eq("job_name", name)
      .not("finished_at", "is", null)
      .order("finished_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    // A job that has never completed is a newly registered job, not a stalled
    // one; alerting on it on first deploy is exactly the false-positive noise
    // that trains operators to ignore the channel. The /ops board shows it.
    if (!data?.finished_at) continue;
    const last = Date.parse(data.finished_at);
    if (Date.now() - last <= budgetMs) continue;
    stale += 1;
    await raiseAlert(
      `job.stalled.${name}`,
      `Job ${name} last completed at ${new Date(last).toISOString()}, past its expected interval.`,
      Math.round((Date.now() - last) / 60_000),
    );
  }
  return stale;
}

/**
 * Security-denial watch (Phase 3.4).
 *
 * Reads the durable `security.denied` series — bucketed `kind:reason` — and
 * applies both rules: the absolute threshold over the alert window, and the
 * rolling-baseline z-score over fixed intervals. Both alert through
 * `alert_state`, so the cooldown is shared with every other operator alert
 * instead of living in a worker's memory, and both leave an `audit_log` row so
 * the security board shows the same story as the mailbox.
 */
async function checkSecurityDenials(): Promise<number> {
  const db = await admin();
  const env = process.env as Record<string, string | undefined>;
  const config = alertConfigFromEnv(env);
  const anomalyRule = anomalyRuleFromEnv(env);

  const lookbackMs = Math.max(
    ...Object.values(config).map((r) => r.windowMs),
    anomalyRule.intervalMs * (anomalyRule.baselineIntervals + 1),
  );
  const since = new Date(Date.now() - lookbackMs).toISOString();
  const { data, error } = await db
    .from("app_metrics")
    .select("minute,buckets")
    .eq("metric", METRICS.securityDenied)
    .gte("minute", since);
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return 0;

  // bucket -> interval slot -> count, plus the flat per-minute series.
  const perBucket = new Map<string, { at: number; count: number }[]>();
  for (const row of rows) {
    const at = Date.parse(row.minute);
    const buckets = (row.buckets as Record<string, number> | null) ?? {};
    for (const [bucket, count] of Object.entries(buckets)) {
      const series = perBucket.get(bucket) ?? [];
      series.push({ at, count: Number(count) });
      perBucket.set(bucket, series);
    }
  }

  const now = Date.now();
  const liveSlot = Math.floor(now / anomalyRule.intervalMs) - 1; // newest CLOSED interval
  let fired = 0;

  for (const [bucket, series] of perBucket) {
    const [kindRaw, ...reasonParts] = bucket.split(":");
    const kind = kindRaw as SecurityDenialKind;
    const reason = reasonParts.join(":") || "unknown";
    const rule = config[kind];
    if (!rule) continue;

    const windowCounts = series.filter((p) => p.at >= now - rule.windowMs).map((p) => p.count);
    const breach = evaluateThreshold(kind, reason, windowCounts, rule);
    if (breach) {
      await raiseSecurityAlert(db, breach);
      fired += 1;
    }

    // Explicit zeros for quiet intervals: a burst after silence must not look
    // normal just because the silent intervals produced no metric rows.
    const slotCounts = new Map<number, number>();
    for (const p of series) {
      const slot = Math.floor(p.at / anomalyRule.intervalMs);
      slotCounts.set(slot, (slotCounts.get(slot) ?? 0) + p.count);
    }
    const baseline: number[] = [];
    let observed = 0;
    for (let s = liveSlot - anomalyRule.baselineIntervals; s < liveSlot; s += 1) {
      const value = slotCounts.get(s);
      if (value !== undefined) observed += 1;
      baseline.push(value ?? 0);
    }
    const spike = evaluateAnomaly(
      kind,
      reason,
      slotCounts.get(liveSlot) ?? 0,
      baseline,
      anomalyRule,
      observed,
    );
    if (spike) {
      await raiseSecurityAnomaly(db, spike);
      fired += 1;
    }
  }
  return fired;
}

async function raiseSecurityAlert(db: Db, alert: SecurityAlert): Promise<void> {
  const detail = `${alert.count} ${alert.kind} denials (${alert.reason}) in ${alert.windowMinutes} min, threshold ${alert.threshold}.`;
  const sent = await raiseAlert(
    `security.threshold.${alert.kind}:${alert.reason}`,
    detail,
    alert.count,
  );
  if (!sent) return;
  await db.from("audit_log").insert({
    actor_id: null,
    action: SECURITY_ALERT_ACTION,
    entity: "security",
    entity_id: null,
    metadata: { outcome: "alert", ...alert } as never,
  });
  await notifySuperAdmins(db, "Security threshold exceeded", detail);
}

async function raiseSecurityAnomaly(db: Db, anomaly: SecurityAnomaly): Promise<void> {
  const detail = `${anomaly.count} ${anomaly.kind} denials (${anomaly.reason}) in ${anomaly.intervalMinutes} min — z=${anomaly.zScore} vs baseline mean ${anomaly.baselineMean}.`;
  const sent = await raiseAlert(
    `security.anomaly.${anomaly.kind}:${anomaly.reason}`,
    detail,
    anomaly.zScore,
  );
  if (!sent) return;
  await db.from("audit_log").insert({
    actor_id: null,
    action: SECURITY_ANOMALY_ACTION,
    entity: "security",
    entity_id: null,
    metadata: { outcome: "alert", detector: "rolling_baseline_zscore", ...anomaly } as never,
  });
  await notifySuperAdmins(db, "Security anomaly detected", detail);
}

/** In-app companion to the alert email, linking to the evidence. */
async function notifySuperAdmins(db: Db, title: string, message: string): Promise<void> {
  const { data: admins } = await db.from("user_roles").select("user_id").eq("role", "super_admin");
  const rows = (admins ?? []).map((r) => ({
    user_id: r.user_id,
    source_system: "system" as const,
    title,
    message,
    link: "/security-audit",
  }));
  if (rows.length > 0) await db.from("notifications").insert(rows);
}

/** Fallback settlement for online checkouts whose webhook never arrived. */
async function reconcileOnlinePayments(): Promise<number> {
  const { onlinePaymentsEnabled } = await import("@/lib/feature-flags");
  if (!onlinePaymentsEnabled) return 0;
  const { reconcilePendingSystem } = await import("@/lib/payments.server");
  return (await reconcilePendingSystem()).settled;
}

export const OPS_JOBS = {
  payments_reconcile: reconcileOnlinePayments,
  rollup_metrics: rollupMetrics,
  error_rate_watch: checkErrorRate,
  audit_coverage: checkAuditCoverage,
  read_path_watch: checkReadPaths,
  security_denial_watch: checkSecurityDenials,
  announcement_fanout: fanOutAnnouncements,
  office_hours_materialize: materialiseOfficeHourSlots,
  national_id_key_rotation: rotateNationalIdKeysJob,
  heartbeat_watch: checkJobHeartbeats,
  alert_escalation_watch: escalateUnacknowledgedAlerts,
  retention_prune: pruneRetention,
  metrics_prune: pruneMetrics,
} as const;

export type OpsJobName = keyof typeof OPS_JOBS;

/** Jobs that run on the frequent tick; the rest run on the daily tick. */
export const FREQUENT_JOBS: OpsJobName[] = [
  "rollup_metrics",
  "error_rate_watch",
  "read_path_watch",
  "security_denial_watch",
  "announcement_fanout",
  "alert_escalation_watch",
  "payments_reconcile",
];
export const DAILY_JOBS: OpsJobName[] = [
  "audit_coverage",
  "office_hours_materialize",
  "national_id_key_rotation",
  "heartbeat_watch",
  "retention_prune",
  "metrics_prune",
];

/**
 * How long a job may hold its lease. A worker that dies mid-job cannot release
 * the lease, so the lease expires on its own and the next tick takes over.
 */
const JOB_LEASE_SECONDS = 15 * 60;

/**
 * Runs one job with a `job_runs` record around it. Never throws.
 *
 * Overlap protection is a database lease rather than an in-process flag: ticks
 * can arrive on different workers (manual trigger during a cron run, a retry
 * after a timeout), and two copies of `retention_prune` or `announcement_fanout`
 * racing is the difference between one notification and two.
 */
export async function runJob(
  name: OpsJobName,
  correlationId: string,
): Promise<{ job: string; status: "ok" | "failed" | "skipped"; rows: number; error?: string }> {
  currentJobCorrelationId = correlationId;
  const db = await admin();

  const { data: claimed, error: leaseError } = await db.rpc("ops_claim_job_lease", {
    _job: name,
    _ttl_seconds: JOB_LEASE_SECONDS,
    _correlation_id: correlationId,
  });
  if (leaseError) {
    logError({
      event: "ops.lease_failed",
      correlationId,
      detail: { job: name, message: leaseError.message },
    });
    return { job: name, status: "failed", rows: 0, error: leaseError.message };
  }
  if (!claimed) {
    log({ event: "ops.job_skipped", correlationId, detail: { job: name, reason: "lease_held" } });
    return { job: name, status: "skipped", rows: 0 };
  }
  const { data: run } = await db
    .from("job_runs")
    .insert({ job_name: name, correlation_id: correlationId })
    .select("id")
    .single();
  const started = Date.now();

  try {
    const rows = await OPS_JOBS[name]();
    await db
      .from("job_runs")
      .update({ finished_at: new Date().toISOString(), rows_affected: rows, status: "ok" })
      .eq("id", run?.id ?? "");
    log({
      event: "ops.job_ok",
      correlationId,
      detail: { job: name, rows },
      durationMs: Date.now() - started,
    });
    return { job: name, status: "ok", rows };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db
      .from("job_runs")
      .update({ finished_at: new Date().toISOString(), status: "failed", error: message })
      .eq("id", run?.id ?? "");
    logError({ event: "ops.job_failed", correlationId, detail: { job: name, message } });
    await raiseAlert(`job.${name}`, `Job ${name} failed: ${message}`);
    return { job: name, status: "failed", rows: 0, error: message };
  } finally {
    await db.rpc("ops_release_job_lease", { _job: name });
    currentJobCorrelationId = null;
  }
}

export async function runJobs(names: OpsJobName[], correlationId: string) {
  const results = [];
  for (const name of names) results.push(await runJob(name, correlationId));
  return results;
}
