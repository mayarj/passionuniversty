/* eslint-disable @typescript-eslint/no-explicit-any -- untyped gateway/DB payloads, validated at the boundary */
/**
 * ShamCash adapter (E-Payment spec v1.0.0). Credentials are server secrets:
 * SHAMCASH_AGENT_KEY, SHAMCASH_SECRET_KEY (base64, 32 bytes), SHAMCASH_BASE_URL.
 */
import {
  isSafeCheckoutUrl,
  isShamCashRefundStatusId,
  mapShamCashStatusId,
  shamCashCurrencyCode,
  shamCashCurrencyId,
} from "@/lib/payments";
import { decryptPayload, encryptPayload } from "./shamcash-jwe";
import { GatewayError, type PaymentGateway } from "./types";

const SUCCESS = 2500;
const TIMEOUT_MS = 15_000;

/** Tests and verification scripts use the SHAMCASH_TEST_* (staging) set; the app uses the live set. */
function isTestRun() {
  return (
    process.env["SHAMCASH_MODE"] === "test" ||
    process.env["NODE_ENV"] === "test" ||
    !!process.env["VITEST"]
  );
}

function config() {
  const p = isTestRun() ? "SHAMCASH_TEST_" : "SHAMCASH_";
  const agentKey = process.env[`${p}AGENT_KEY`];
  const secretKey = process.env[`${p}SECRET_KEY`];
  const baseUrl = process.env[`${p}BASE_URL`]?.replace(/\/+$/, "");
  if (!agentKey || !secretKey || !baseUrl) throw new GatewayError("not_configured");
  return { agentKey, secretKey, baseUrl };
}

type Envelope = { result?: number; succeeded?: boolean; data?: any; message?: string };

async function call(path: string, claims: Record<string, unknown>): Promise<any> {
  const { agentKey, secretKey, baseUrl } = config();
  const encData = await encryptPayload(secretKey, claims);
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/api/ElectronicPayment/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ agentKey, encData }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new GatewayError("gateway_unreachable");
  }
  if (!res.ok) throw new GatewayError("gateway_unavailable", `HTTP ${res.status}`);
  let body: Envelope;
  try {
    body = (await res.json()) as Envelope;
  } catch {
    throw new GatewayError("gateway_bad_response");
  }
  // HTTP 200 is transport only; the business outcome is `result` (spec §7.2).
  if (body.result !== SUCCESS || !body.succeeded) {
    throw new GatewayError(`shamcash_${body.result ?? "unknown"}`, body.message ?? "rejected");
  }
  return body.data ?? {};
}

export const shamcashGateway: PaymentGateway = {
  code: "shamcash",
  checkoutTtlMinutes: 10,
  supportsCurrency: (c) => shamCashCurrencyId(c) !== null,
  isConfigured: () => {
    try {
      config();
      return true;
    } catch {
      return false;
    }
  },

  async createCheckout(input) {
    const currencyId = shamCashCurrencyId(input.currency);
    if (!currencyId) throw new GatewayError("unsupported_currency");
    const { baseUrl } = config();
    const allowedHost = new URL(baseUrl).hostname;
    const data = await call("createBill", {
      billNo: input.reference,
      amount: Number(input.amount.toFixed(2)),
      currencyId,
      callbackUrl: input.callbackUrl,
      redirectUrl: input.redirectUrl,
      note: input.note.slice(0, 200),
    });
    const url = String(data.paymentUrl ?? "");
    if (!isSafeCheckoutUrl(url, allowedHost)) throw new GatewayError("gateway_bad_response");
    return { checkoutUrl: url, raw: { ...data, paymentUrl: undefined } };
  },

  async fetchStatus(reference) {
    const data = await call("getBillInfo", { billNo: reference });
    return {
      reference: String(data.billNo ?? reference),
      status: mapShamCashStatusId(data.statusId),
      amount: data.amount == null ? null : Number(data.amount),
      currency: shamCashCurrencyCode(data.currencyId),
      refunded: isShamCashRefundStatusId(data.statusId),
      transactionId: data.tranId == null ? null : String(data.tranId),
      raw: {
        statusId: data.statusId,
        statusName: data.statusName,
        amount: data.amount,
        currencyId: data.currencyId,
        tranId: data.tranId ?? null,
      },
    };
  },

  async parseWebhook(rawBody) {
    const { secretKey } = config();
    let body: { encData?: unknown };
    try {
      body = JSON.parse(rawBody);
    } catch {
      throw new GatewayError("invalid_body");
    }
    if (typeof body.encData !== "string" || body.encData.length > 20_000) {
      throw new GatewayError("invalid_body");
    }
    let claims: Record<string, unknown>;
    try {
      claims = await decryptPayload(secretKey, body.encData);
    } catch (e) {
      throw new GatewayError("invalid_signature", (e as Error).message);
    }
    const billNo = typeof claims.billNo === "string" ? claims.billNo : "";
    if (!billNo || billNo.length > 100) throw new GatewayError("invalid_body");
    const statusId = Number(claims.statusId);
    return {
      reference: billNo,
      eventId: `${billNo}:${statusId}:${claims.tranId ?? "none"}`,
      status: mapShamCashStatusId(statusId),
      raw: { billNo, statusId, tranId: claims.tranId ?? null, iat: claims.iat, exp: claims.exp },
    };
  },
};
