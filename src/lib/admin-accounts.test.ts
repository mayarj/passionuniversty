import { describe, expect, it, vi } from "vitest";
import { createAdminAccount, type AdminCreateDeps } from "./admin-accounts.server";

const NOW = 1_800_000_000_000;
const input = {
  email: "new@x.com",
  fullName: "New Admin",
  role: "admin" as const,
  reason: "new hire",
};

function deps(over: Partial<AdminCreateDeps> = {}) {
  const d: AdminCreateDeps = {
    callerId: "founder",
    callerAuthTime: NOW / 1000 - 60,
    now: () => NOW,
    isFounder: async () => true,
    emailExists: async () => false,
    rateLimit: async () => true,
    createUser: vi.fn(async () => "u1"),
    grantRole: vi.fn(async () => undefined),
    audit: vi.fn(async () => undefined),
    generatePassword: () => "Piu-secretSecret7",
    ...over,
  };
  return d;
}

describe("createAdminAccount", () => {
  it("non-founders cannot create admin accounts", async () => {
    const d = deps({ isFounder: async () => false });
    expect(await createAdminAccount(d, input)).toEqual({ ok: false, reason: "forbidden_role" });
    expect(d.createUser).not.toHaveBeenCalled();
  });
  it("requires a sign-in within 12 hours", async () => {
    const d = deps({ callerAuthTime: NOW / 1000 - 13 * 3600 });
    expect(await createAdminAccount(d, input)).toEqual({ ok: false, reason: "reauth_required" });
  });
  it("refuses an email that already has an account", async () => {
    const d = deps({ emailExists: async () => true });
    expect(await createAdminAccount(d, input)).toEqual({ ok: false, reason: "email_exists" });
    expect(d.createUser).not.toHaveBeenCalled();
  });
  it("refuses when rate limited", async () => {
    const d = deps({ rateLimit: async () => false });
    expect((await createAdminAccount(d, input)).ok).toBe(false);
  });
  it("creates, grants the role and audits without the password", async () => {
    const d = deps();
    const r = await createAdminAccount(d, input);
    expect(r).toMatchObject({ ok: true, userId: "u1", password: "Piu-secretSecret7" });
    expect(d.grantRole).toHaveBeenCalledWith("u1", "admin");
    expect(JSON.stringify(vi.mocked(d.audit).mock.calls)).not.toContain("Piu-secretSecret7");
  });
});
