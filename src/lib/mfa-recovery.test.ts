import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCode } from "@/lib/server-errors";

/**
 * Audit H07: recovery codes are single-use, atomically, and rate-limited.
 *
 * The server-function builder is stubbed so the real handler body runs against
 * an in-memory `mfa_recovery_codes` table that applies UPDATE … WHERE the way
 * Postgres does: the `used_at is null` filter is re-checked per row at write
 * time, so only one of two concurrent burns can match.
 */
type Handler = (args: { data: unknown; context: unknown }) => unknown;
type Builder = {
  middleware: () => Builder;
  client: () => Builder;
  server: () => Builder;
  validate?: (input: unknown) => unknown;
  inputValidator: (v: (input: unknown) => unknown) => Builder;
  handler: (h: Handler) => (args: { data: unknown; context: unknown }) => unknown;
};

vi.mock("@tanstack/react-start", () => {
  const builder = (): Builder => {
    const fn: Builder = {
      middleware: () => fn,
      client: () => fn,
      server: () => fn,
      inputValidator: (v) => ((fn.validate = v), fn),
      handler: (h) => (args) =>
        h({ ...args, data: fn.validate ? fn.validate(args.data) : args.data }),
    };
    return fn;
  };
  return { createServerFn: builder, createMiddleware: builder };
});
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => new Request("http://x") }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const rateLimit = vi.fn(async () => undefined);
vi.mock("@/lib/rate-limit.server", () => ({
  RATE_RULES: { authMfa: { name: "authMfa" } },
  enforceRateLimit: (...args: unknown[]) => rateLimit(...(args as [])),
}));

type Row = { id: string; user_id: string; code_hash: string; used_at: string | null };
let rows: Row[] = [];
const audit: Array<Record<string, unknown>> = [];
const deletedFactors: string[] = [];

function table(name: string) {
  const filters: Array<(r: Row) => boolean> = [];
  let patch: Record<string, unknown> | null = null;
  const q: Record<string, unknown> = {
    update: (p: Record<string, unknown>) => ((patch = p), q),
    eq: (col: string, v: unknown) => (filters.push((r) => r[col as keyof Row] === v), q),
    is: (col: string, v: unknown) => (filters.push((r) => r[col as keyof Row] === v), q),
    select: () => q,
    insert: (row: Record<string, unknown>) => {
      if (name === "audit_log") audit.push(row);
      return Promise.resolve({ error: null });
    },
    then: (
      res: ((v: { data: { id: string }[]; error: null }) => unknown) | null | undefined,
      rej: ((e: unknown) => unknown) | null | undefined,
    ) =>
      Promise.resolve()
        .then(() => {
          if (name !== "mfa_recovery_codes" || !patch)
            return { data: [] as { id: string }[], error: null };
          // Row-at-a-time, like Postgres under row locks: re-check then write.
          const hit: Row[] = [];
          for (const r of rows) {
            if (filters.every((f) => f(r))) {
              Object.assign(r, patch);
              hit.push(r);
            }
          }
          return { data: hit.map((r) => ({ id: r.id })), error: null as null };
        })
        .then(res, rej),
  };
  return q;
}

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (name: string) => table(name),
    auth: {
      admin: {
        mfa: {
          listFactors: async () => ({ data: { factors: [{ id: "f1", status: "verified" }] } }),
          deleteFactor: async ({ id }: { id: string }) => (
            deletedFactors.push(id),
            { error: null }
          ),
        },
      },
    },
  },
}));

async function sha256(v: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return Array.from(new Uint8Array(d))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const ctx = { userId: "user-1", correlationId: "corr-1" };
type Redeem = (args: { data: { code: string }; context: typeof ctx }) => Promise<unknown>;
let redeem: Redeem;

describe("redeemRecoveryCode", () => {
  beforeEach(async () => {
    rows = [
      { id: "c1", user_id: "user-1", code_hash: await sha256("ABCDE-12345"), used_at: null },
      { id: "c2", user_id: "user-2", code_hash: await sha256("ZZZZZ-99999"), used_at: null },
    ];
    audit.length = 0;
    deletedFactors.length = 0;
    rateLimit.mockClear();
    const mod = await import("./mfa.functions");
    redeem = mod.redeemRecoveryCode as unknown as Redeem;
  });

  it("burns a valid code once and records it with the correlation id", async () => {
    await expect(redeem({ data: { code: "abcde-12345" }, context: ctx })).resolves.toEqual({
      ok: true,
    });
    expect(rows[0].used_at).not.toBeNull();
    expect(deletedFactors).toEqual(["f1"]);
    expect(audit.at(-1)).toMatchObject({
      action: "mfa.recovery_code_redeemed",
      correlation_id: "corr-1",
    });
    expect(rateLimit).toHaveBeenCalledWith({ name: "authMfa" }, "user:user-1", expect.anything());
  });

  it("refuses the second use of the same code", async () => {
    const call = () => redeem({ data: { code: "ABCDE-12345" }, context: ctx });
    await call();
    await expect(call()).rejects.toThrow(ErrorCode.FORBIDDEN);
  });

  it("lets only one of two concurrent redemptions succeed", async () => {
    const call = () => redeem({ data: { code: "ABCDE-12345" }, context: ctx });
    const results = await Promise.allSettled([call(), call()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  });

  it("cannot redeem another user's code", async () => {
    await expect(redeem({ data: { code: "ZZZZZ-99999" }, context: ctx })).rejects.toThrow(
      ErrorCode.FORBIDDEN,
    );
    expect(rows[1].used_at).toBeNull();
  });

  it("is rate-limited before any lookup happens", async () => {
    rateLimit.mockRejectedValueOnce(new Error(ErrorCode.RATE_LIMITED));
    await expect(redeem({ data: { code: "ABCDE-12345" }, context: ctx })).rejects.toThrow(
      ErrorCode.RATE_LIMITED,
    );
    expect(rows[0].used_at).toBeNull();
  });
});
