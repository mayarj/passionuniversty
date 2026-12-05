import { createFileRoute } from "@tanstack/react-router";
import { withMobileRoute } from "@/lib/mobile-response.server";
import { courseMaterialDownload, courseMaterialStream } from "@/lib/mobile-domain.server";

/**
 * GET /api/mobile/v1/courses/:courseId/materials/:contentId/download
 *
 * Without `?stream=1`: describes the file and the URL to fetch it from.
 * With `?stream=1`: streams the bytes (HTTP Range supported) after
 * re-checking course access on this request. Both need the bearer token.
 */
export const Route = createFileRoute(
  "/api/mobile/v1/courses/$courseId/materials/$contentId/download",
)({
  server: {
    handlers: {
      GET: withMobileRoute<{ courseId: string; contentId: string }>(async ({ ctx, params, request }) =>
        new URL(request.url).searchParams.get("stream") === "1"
          ? courseMaterialStream(ctx, params.courseId, params.contentId, request)
          : courseMaterialDownload(ctx, params.courseId, params.contentId, request.url),
      ),
    },
  },
});
