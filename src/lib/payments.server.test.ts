import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeClient, type Rows } from "@/lib/testing/fake-supabase";

let db: Rows = {};
let rpcSpy = vi.fn(async () => ({ data: { ok: true }, error: null }));
const fetchStatus = vi.fn();

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "rpc") return rpcSpy;
        const fake = fakeClient(db);
        return (fake as Record<string | symbol, unknown>)[prop];
      },
    },
  ),
}));

vi.mock("@/lib/payment-gateways/registry.server", () => ({
  gatewayFor: () => ({
    code: "shamcash",
    checkoutTtlMinutes: 10,
    supportsCurrency: () => true,
    isConfigured: () => true,
    createCheckout: vi.fn(),
    fetchStatus,
    parseWebhook: vi.fn(),
  }),
}));

vi.mock("@/lib/log.server", () => ({
  logError: vi.fn(),
  logInfo: vi.fn(),
  metric: vi.fn(),
  METRICS: {},
}));

import { verifyAndSettle } from "@/lib/payments.server";

describe("payments.server verifyAndSettle", () => {
  beforeEach(() => {
    db = {
      payment_attempts: [
        {
          id: "att-1",
          provider_code: "shamcash",
          provider_ref: "SC-REF1",
          amount: 100,
          currency: "USD",
          status: "pending",
          needs_review: false,
          failure_reason: null,
        },
      ],
    };
    rpcSpy = vi.fn(async () => ({ data: { ok: true }, error: null }));
    fetchStatus.mockReset();
  });

  it("flags refunded bills (status 2/5) for finance review and never settles as succeeded", async () => {
    fetchStatus.mockResolvedValueOnce({
      reference: "SC-REF1",
      status: null,
      amount: 100,
      currency: "USD",
      refunded: true,
      transactionId: "tx-1",
      raw: { statusId: 2 },
    });

    const res = await verifyAndSettle("shamcash", "SC-REF1", "webhook");
    expect(res).toMatchObject({ ok: false, reason: "gateway_refunded" });
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(db["payment_attempts"][0].needs_review).toBe(true);
    expect(db["payment_attempts"][0].failure_reason).toBe("gateway_refunded");
  });

  it("flags currency mismatches for review instead of settling", async () => {
    fetchStatus.mockResolvedValueOnce({
      reference: "SC-REF1",
      status: "succeeded",
      amount: 100,
      currency: "SYP",
      refunded: false,
      transactionId: "tx-2",
      raw: { statusId: 4, currencyId: 2 },
    });

    const res = await verifyAndSettle("shamcash", "SC-REF1", "webhook");
    expect(res).toMatchObject({ ok: false, reason: "currency_mismatch" });
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(db["payment_attempts"][0].needs_review).toBe(true);
    expect(db["payment_attempts"][0].failure_reason).toBe("currency_mismatch");
  });

  it("flags amount mismatches for review instead of settling", async () => {
    fetchStatus.mockResolvedValueOnce({
      reference: "SC-REF1",
      status: "succeeded",
      amount: 50,
      currency: "USD",
      refunded: false,
      transactionId: "tx-3",
      raw: { statusId: 4, currencyId: 1 },
    });

    const res = await verifyAndSettle("shamcash", "SC-REF1", "refresh");
    expect(res).toMatchObject({ ok: false, reason: "amount_mismatch" });
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(db["payment_attempts"][0].needs_review).toBe(true);
    expect(db["payment_attempts"][0].failure_reason).toBe("amount_mismatch");
  });

  it("settles matching paid bills through settle_payment_attempt RPC", async () => {
    fetchStatus.mockResolvedValueOnce({
      reference: "SC-REF1",
      status: "succeeded",
      amount: 100,
      currency: "USD",
      refunded: false,
      transactionId: "tx-4",
      raw: { statusId: 4, currencyId: 1 },
    });

    const res = await verifyAndSettle("shamcash", "SC-REF1", "webhook");
    expect(res.ok).toBe(true);
    expect(rpcSpy).toHaveBeenCalledWith(
      "settle_payment_attempt",
      expect.objectContaining({
        _provider_code: "shamcash",
        _provider_ref: "SC-REF1",
        _status: "succeeded",
      }),
    );
  });
});
