import { createFileRoute } from "@tanstack/react-router";
import { authenticateBearer, MobileAuthError } from "@/lib/mobile-auth.server";

/**
 * GET /api/intake-files/:fileId — streams one teaching-application document.
 * Reviewer/owner access is re-checked on every request (row rules on
 * `instructor_application_files`), so no reusable link ever reaches a browser.
 */
export const Route = createFileRoute("/api/intake-files/$fileId")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        if (!/^[0-9a-f-]{36}$/i.test(params.fileId)) return new Response("Not found", { status: 404 });
        let ctx;
        try {
          ctx = await authenticateBearer(request);
        } catch (e) {
          if (e instanceof MobileAuthError) return new Response("Unauthorized", { status: 401 });
          throw e;
        }
        const { streamInstructorApplicationFile } = await import("@/lib/intake.server");
        return streamInstructorApplicationFile(
          { supabase: ctx.supabase, userId: ctx.userId },
          params.fileId,
          request,
        );
      },
    },
  },
});
