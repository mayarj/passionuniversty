import { describe, expect, it, vi } from "vitest";

const recordAudit = vi.fn(async (_: unknown) => undefined);
vi.mock("@/lib/admin.functions", () => ({ recordAudit: (a: unknown) => recordAudit(a) }));

describe("audit metadata redaction (audit M03)", () => {
  it("strips sensitive keys at any depth", async () => {
    const { redactAuditMetadata } = await import("./audited-mutation");
    const out = redactAuditMetadata({
      password: "hunter2",
      Authorization: "Bearer abc",
      nested: { access_token: "t", client_secret: "s", national_id: "01234567890", ok: "keep" },
      list: [{ token: "x" }],
      note: "id 123456789012 on file",
    });
    expect(out).toEqual({
      password: "[redacted]",
      Authorization: "[redacted]",
      nested: {
        access_token: "[redacted]",
        client_secret: "[redacted]",
        national_id: "[redacted]",
        ok: "keep",
      },
      list: [{ token: "[redacted]" }],
      note: "id [redacted] on file",
    });
    expect(redactAuditMetadata(null)).toBeNull();
    expect(redactAuditMetadata(undefined)).toBeNull();
  });

  it("auditedMutation never sends sensitive metadata to recordAudit", async () => {
    const { auditedMutation } = await import("./audited-mutation");
    await auditedMutation(
      {
        entity: "students",
        op: "update",
        entityId: "s1",
        metadata: { national_id: "1", field: "x" },
      },
      async () => ({ data: {}, error: null }),
    );
    expect(recordAudit).toHaveBeenCalledWith({
      data: {
        action: "students.update",
        entity: "students",
        entityId: "s1",
        metadata: { national_id: "[redacted]", field: "x" },
      },
    });
  });

  it("matches the keys the Postgres trigger redacts", async () => {
    const { REDACT_KEYS } = await import("./redact");
    for (const k of ["password", "token", "secret", "national_id", "authorization"]) {
      expect(REDACT_KEYS).toContain(k);
    }
  });
});
