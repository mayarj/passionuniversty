import { createFileRoute } from "@tanstack/react-router";
import { MobileError, readJson, withMobileRoute } from "@/lib/mobile-response.server";
import { domainCtx } from "@/lib/mobile-domain.server";
import { OnsiteDeclareInput } from "@/lib/fees.schemas";

export const Route = createFileRoute("/api/mobile/v1/payments/onsite")({
  server: {
    handlers: {
      // Attestation only: the student declares a cash/transfer payment that
      // finance still has to confirm.
      POST: withMobileRoute(async ({ ctx, request }) => {
        const body = await readJson(request, OnsiteDeclareInput);
        const mod = await import("@/lib/onsite-payments.server");
        const result = (await mod.declareOnsitePayment(domainCtx(ctx) as never, body as never)) as {
          ok?: boolean;
          reason?: string;
        };
        if (result && result.ok === false) {
          throw new MobileError("invalid_input", result.reason ?? "onsite_payment_failed");
        }
        return result;
      }),
    },
  },
});
