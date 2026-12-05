import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { WEEK_DAYS } from "./timetable";
import { UpsertScheduleInput } from "./timetable.schemas";
import { throwScheduleWriteError } from "./timetable.server";

/**
 * Contract tests for the audit-remediation migrations (H03, H07, M01). The
 * behaviour itself was exercised against a real Postgres 16 when they were
 * written; these pin the parts the app relies on so a later edit cannot drop
 * them silently.
 */
const DIR = "supabase/migrations";
function migration(fragment: string): string {
  const name = readdirSync(DIR).find((f) => f.includes(fragment));
  if (!name) throw new Error(`migration ${fragment} missing`);
  return readFileSync(`${DIR}/${name}`, "utf8").toLowerCase();
}

describe("H03 retention migration", () => {
  const sql = migration("e6766d51-3ffc-46ac-8eff-d94156da7706");
  it("adds notifications and email_outbox to the prune allowlist", () => {
    expect(sql).toMatch(/'notifications', 'email_outbox'/);
  });
  it("respects active legal holds and never drops queued email", () => {
    expect(sql).toContain("h.released_at is null");
    expect(sql).toContain("e.status <> 'queued'");
  });
  it("stays service-role only", () => {
    expect(sql).toContain("from public, anon, authenticated");
    expect(sql).toMatch(/grant execute on function public\.ops_prune_table[^;]+to service_role/);
  });
});

describe("H07 session revocation migration", () => {
  const sql = migration("a59452b4-0b44-41b1-a7c5-a6bcb5bbafac");
  it("revokes session bindings together with auth sessions", () => {
    expect(sql).toContain("delete from auth.sessions where user_id = _user_id");
    expect(sql).toMatch(/update public\.session_fingerprints\s+set status = 'revoked'/);
  });
});

describe("M01 timetable guard migration", () => {
  const sql = migration("3b610778-d6eb-4cea-a987-a1d4552ecaf5");
  it("serialises writers with a transaction-scoped advisory lock", () => {
    expect(sql).toContain("pg_advisory_xact_lock");
  });
  it("raises exclusion_violation for room, instructor and section clashes", () => {
    for (const kind of ["room", "instructor", "offering"]) {
      expect(sql).toContain(`schedule_conflict:${kind}`);
    }
    expect(sql).toContain("errcode = '23p01'");
  });
  it("drops the old weekday check before remapping ISO Sunday", () => {
    expect(sql.indexOf("drop constraint if exists room_schedules_day_range")).toBeLessThan(
      sql.indexOf("set day_of_week = 0 where day_of_week = 7"),
    );
    expect(sql).toContain("check (day_of_week between 0 and 6)");
  });
});

describe("weekday convention matches the database", () => {
  it("app, schema and DB all use 0 = Sunday … 6 = Saturday", () => {
    expect([...WEEK_DAYS]).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const base = {
      offeringId: "00000000-0000-4000-8000-000000000001",
      startTime: "09:00",
      endTime: "10:00",
      weeksStart: 1,
      weeksEnd: 16,
      sessionType: "lecture",
    };
    expect(UpsertScheduleInput.safeParse({ ...base, dayOfWeek: 0 }).success).toBe(true);
    expect(UpsertScheduleInput.safeParse({ ...base, dayOfWeek: 7 }).success).toBe(false);
  });
});

describe("throwScheduleWriteError", () => {
  it("turns a trigger conflict into the app's schedule_conflict", () => {
    try {
      throwScheduleWriteError({ code: "23P01", message: "schedule_conflict:instructor" });
    } catch (error) {
      expect((error as Error).message).toBe("schedule_conflict");
      expect((error as Error & { conflicts: unknown }).conflicts).toEqual([{ kind: "instructor" }]);
      return;
    }
    throw new Error("expected a throw");
  });

  it("maps CHECK violations to invalid input and passes others through", () => {
    expect(() => throwScheduleWriteError({ code: "23514" })).toThrow("invalid_time_range");
    const other = { code: "42501", message: "rls" };
    expect(() => throwScheduleWriteError(other)).toThrow();
  });
});
