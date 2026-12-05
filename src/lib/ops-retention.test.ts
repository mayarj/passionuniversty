import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Audit H03: the daily tick runs retention pruning, and only while holding the
 * job lease. The database is replaced with a recorder of RPCs and writes.
 */
type Args = Record<string, unknown>;
type OnOk<R> = ((value: R) => unknown) | null | undefined;
type OnErr = ((reason: unknown) => unknown) | null | undefined;
const calls: Array<{ kind: string; name: string; args?: Args }> = [];
let leaseGranted = true;

function query(table: string) {
  const q: Record<string, unknown> = {
    insert: (row: Args) => (calls.push({ kind: "insert", name: table, args: row }), q),
    update: (row: Args) => (calls.push({ kind: "update", name: table, args: row }), q),
    upsert: () => q,
    select: () => q,
    eq: () => q,
    in: () => q,
    gte: () => q,
    lt: () => q,
    order: () => q,
    limit: () => q,
    single: () => Promise.resolve({ data: { id: "run-1" }, error: null }),
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (res: OnOk<{ data: unknown[]; error: null }>, rej: OnErr) =>
      Promise.resolve({ data: [], error: null }).then(res, rej),
  };
  return q;
}

const db = {
  from: (t: string) => query(t),
  rpc: async (name: string, args: Args) => {
    calls.push({ kind: "rpc", name, args });
    if (name === "ops_claim_job_lease") return { data: leaseGranted, error: null };
    if (name === "ops_prune_table") return { data: 3, error: null };
    return { data: null, error: null };
  },
};

vi.mock("@/lib/db-correlation.server", () => ({
  adminForCorrelation: async () => db,
}));
vi.mock("@/lib/log.server", () => ({
  METRICS: {},
  log: () => undefined,
  logError: () => undefined,
}));

describe("retention pruning (audit H03)", () => {
  beforeEach(() => {
    calls.length = 0;
    leaseGranted = true;
  });

  it("is scheduled on the daily tick", async () => {
    const { DAILY_JOBS, FREQUENT_JOBS } = await import("./ops-jobs.server");
    expect(DAILY_JOBS).toContain("retention_prune");
    expect(FREQUENT_JOBS).not.toContain("retention_prune");
  });

  it("keeps the documented retention windows", async () => {
    const { RETENTION_DAYS } = await import("./ops-jobs.server");
    expect(RETENTION_DAYS).toMatchObject({
      rate_limit_events: 30,
      session_fingerprints: 90,
      notifications: 365,
      email_outbox: 365,
    });
  });

  it("prunes every retained table between claiming and releasing the lease", async () => {
    const { runJob } = await import("./ops-jobs.server");
    const out = await runJob("retention_prune", "corr-daily");
    expect(out.status).toBe("ok");

    const rpcs = calls.filter((c) => c.kind === "rpc");
    expect(rpcs[0]).toMatchObject({
      name: "ops_claim_job_lease",
      args: { _job: "retention_prune" },
    });
    expect(rpcs.at(-1)).toMatchObject({ name: "ops_release_job_lease" });

    const pruned = rpcs.filter((c) => c.name === "ops_prune_table").map((c) => c.args?._table);
    for (const t of [
      "rate_limit_events",
      "session_fingerprints",
      "notifications",
      "email_outbox",
    ]) {
      expect(pruned).toContain(t);
    }
    expect(pruned).not.toContain("app_metrics"); // pruned on `minute` by metrics_prune

    const notif = rpcs.find((c) => c.args?._table === "notifications")?.args ?? {};
    const cutoffDays = (Date.now() - Date.parse(String(notif._cutoff))) / 86_400_000;
    expect(Math.round(cutoffDays)).toBe(365);
    expect(Number(notif._limit)).toBeGreaterThan(0);

    const run = calls.find((c) => c.kind === "insert" && c.name === "job_runs");
    expect(run?.args).toMatchObject({ job_name: "retention_prune", correlation_id: "corr-daily" });
  });

  it("does nothing when another worker holds the lease", async () => {
    leaseGranted = false;
    const { runJob } = await import("./ops-jobs.server");
    const out = await runJob("retention_prune", "corr-2");
    expect(out.status).toBe("skipped");
    expect(calls.some((c) => c.name === "ops_prune_table")).toBe(false);
  });
});

describe("correlation id sanitising", () => {
  it("keeps plain ids and replaces anything else", async () => {
    const { sanitizeCorrelationId } = await import("./correlation");
    expect(sanitizeCorrelationId("cron-daily-abc_1.2:3")).toBe("cron-daily-abc_1.2:3");
    expect(sanitizeCorrelationId("x".repeat(200), "fallback")).toBe("fallback");
    expect(sanitizeCorrelationId("a b<script>", "fallback")).toBe("fallback");
    expect(sanitizeCorrelationId(null, "fallback")).toBe("fallback");
    expect(sanitizeCorrelationId("")).toMatch(/^[A-Za-z0-9-]+$/);
  });
});
