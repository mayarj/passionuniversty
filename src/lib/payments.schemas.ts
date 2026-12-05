/** Validation schemas for the online payment server functions. */
import { z } from "zod";

export const ProviderCode = z.enum(["shamcash"]);

export const StartCheckoutInput = z.object({
  invoiceId: z.string().uuid(),
  /** Ignored: the server always charges the invoice's outstanding balance. */
  amount: z.coerce.number().positive().max(1_000_000_000).optional(),
  /** Client-generated UUID v4 that makes a repeated "Pay" click a no-op. */
  idempotencyKey: z.string().uuid(),
  provider: ProviderCode.optional(),
});

export const AttemptIdInput = z.object({ attemptId: z.string().uuid() });

export const InvoiceAttemptsInput = z.object({ invoiceId: z.string().uuid() });

export const ReferenceInput = z.object({ reference: z.string().trim().min(4).max(100) });

export type StartCheckoutInputValue = z.infer<typeof StartCheckoutInput>;
