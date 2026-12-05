/**
 * Provider-neutral gateway contract. Every online payment method (ShamCash
 * today; Syriatel Cash, cards, ... later) implements this interface and is
 * registered in `registry.server.ts`. Checkout, settlement, reconciliation and
 * the attempts ledger are written once against this contract.
 */
import type { SettleStatus } from "@/lib/payments";

export type GatewayCheckoutInput = {
  /** Our reference, unique per attempt; the gateway echoes it back. */
  reference: string;
  amount: number;
  currency: string;
  note: string;
  callbackUrl: string;
  redirectUrl: string;
};

export type GatewayCheckout = { checkoutUrl: string; raw: Record<string, unknown> };

/** Gateway view of one bill. `status: null` means still pending. */
export type GatewayBillStatus = {
  reference: string;
  status: SettleStatus | null;
  amount: number | null;
  currency?: string | null;
  refunded?: boolean;
  transactionId: string | null;
  raw: Record<string, unknown>;
};

export class GatewayError extends Error {
  constructor(
    public readonly code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

export interface PaymentGateway {
  code: string;
  /** Minutes a checkout stays payable at the gateway. */
  checkoutTtlMinutes: number;
  supportsCurrency(currency: string): boolean;
  isConfigured(): boolean;
  createCheckout(input: GatewayCheckoutInput): Promise<GatewayCheckout>;
  fetchStatus(reference: string): Promise<GatewayBillStatus>;
  /** Authenticates an inbound callback body; throws on anything unverifiable. */
  parseWebhook(rawBody: string): Promise<{
    reference: string;
    eventId: string;
    status: SettleStatus | null;
    raw: Record<string, unknown>;
  }>;
}
