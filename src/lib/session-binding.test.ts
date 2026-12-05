import { describe, expect, it } from "vitest";
import {
  clientIpFrom,
  driftDecision,
  ipPrefixOf,
  tierForRoles,
  userAgentFrom,
} from "@/lib/session-binding";

const stored = { ua_hash: "ua", ip_prefix: "10.1.2.0/24", status: "active" };

describe("ipPrefixOf", () => {
  it("collapses IPv4 to its /24 block", () => {
    expect(ipPrefixOf("10.1.2.44")).toBe("10.1.2.0/24");
    expect(ipPrefixOf("10.1.2.99")).toBe("10.1.2.0/24");
  });

  it("collapses IPv6 to its /48 block", () => {
    expect(ipPrefixOf("2a02:0db8:1234:5678::1")).toBe("2a02:0db8:1234::/48");
  });

  it("takes the first hop of a forwarded chain", () => {
    expect(ipPrefixOf("10.1.2.44, 172.16.0.1")).toBe("10.1.2.0/24");
  });

  it("falls back to a self-matching unknown value", () => {
    expect(ipPrefixOf("")).toBe("unknown");
    expect(ipPrefixOf(null)).toBe("unknown");
    expect(ipPrefixOf("garbage")).toBe("unknown");
  });
});

describe("header extraction", () => {
  it("prefers the Cloudflare client address", () => {
    const headers = new Headers({
      "cf-connecting-ip": "10.1.2.3",
      "x-forwarded-for": "203.0.113.9",
    });
    expect(clientIpFrom(headers)).toBe("10.1.2.3");
  });

  it("falls back to x-forwarded-for", () => {
    expect(clientIpFrom(new Headers({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("never returns an empty user agent", () => {
    expect(userAgentFrom(new Headers())).toBe("unknown");
  });
});

describe("tierForRoles", () => {
  it("treats students as standard", () => {
    expect(tierForRoles(["student"])).toBe("standard");
  });

  it("treats any administrative role as privileged", () => {
    expect(tierForRoles(["student", "finance_staff"])).toBe("privileged");
    expect(tierForRoles(["teacher"])).toBe("privileged");
    expect(tierForRoles(["super_admin"])).toBe("privileged");
  });

  // Audit H07: every role that can change money, grades or records — `admin`
  // included — must step up on network drift.
  it.each([
    "super_admin",
    "admin",
    "staff",
    "registrar",
    "finance_staff",
    "teacher",
    "trainer",
    "student_affairs",
    "exam_board",
    "department_head",
    "dean",
  ])("treats a standalone %s session as privileged and steps it up on IP drift", (role) => {
    const tier = tierForRoles([role]);
    expect(tier).toBe("privileged");
    expect(
      driftDecision(
        { ua_hash: "ua", ip_prefix: "10.0.0.0/24", status: "active" },
        { uaHash: "ua", ipPrefix: "10.9.9.0/24" },
        tier,
      ),
    ).toEqual({ outcome: "step_up", reason: "ip_drift" });
  });

  it("keeps the reserved company role on the standard tier", () => {
    expect(tierForRoles(["company"])).toBe("standard");
  });
});

describe("driftDecision", () => {
  it("passes a matching fingerprint through", () => {
    expect(driftDecision(stored, { uaHash: "ua", ipPrefix: "10.1.2.0/24" }, "privileged")).toEqual({
      outcome: "ok",
      refreshIp: false,
    });
  });

  it("revokes on user-agent drift for every tier", () => {
    for (const tier of ["standard", "privileged"] as const) {
      expect(driftDecision(stored, { uaHash: "other", ipPrefix: "10.1.2.0/24" }, tier)).toEqual({
        outcome: "revoke",
        reason: "user_agent_drift",
      });
    }
  });

  it("tolerates network drift for students and re-binds the block", () => {
    expect(driftDecision(stored, { uaHash: "ua", ipPrefix: "10.9.9.0/24" }, "standard")).toEqual({
      outcome: "ok",
      refreshIp: true,
    });
  });

  it("demands a step-up for privileged network drift instead of killing the session", () => {
    expect(driftDecision(stored, { uaHash: "ua", ipPrefix: "10.9.9.0/24" }, "privileged")).toEqual({
      outcome: "step_up",
      reason: "ip_drift",
    });
  });

  it("keeps demanding the step-up until it is satisfied", () => {
    const pending = { ...stored, status: "step_up_required" };
    expect(driftDecision(pending, { uaHash: "ua", ipPrefix: "10.1.2.0/24" }, "privileged")).toEqual(
      {
        outcome: "step_up",
        reason: "ip_drift",
      },
    );
  });

  it("refuses a revoked session", () => {
    const revoked = { ...stored, status: "revoked" };
    expect(driftDecision(revoked, { uaHash: "ua", ipPrefix: "10.1.2.0/24" }, "standard")).toEqual({
      outcome: "revoke",
      reason: "revoked",
    });
  });
});
