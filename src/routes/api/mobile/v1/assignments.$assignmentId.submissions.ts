import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { MobileError, readJson, withMobileRoute } from "@/lib/mobile-response.server";
import { myStudentId } from "@/lib/mobile-domain.server";

const SubmitBody = z.object({
  content: z.string().trim().max(20000).optional(),
  fileUrl: z
    .string()
    .trim()
    .url()
    .max(2000)
    .refine(
      (u) => {
        try {
          return new URL(u).protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "fileUrl must use https" },
    )
    .optional(),
});

export const Route = createFileRoute("/api/mobile/v1/assignments/$assignmentId/submissions")({
  server: {
    handlers: {
      // Same shape as the web submit form: a caller-scoped insert that the
      // assignment-submission policies govern. No new grading rules here.
      GET: withMobileRoute<{ assignmentId: string }>(async ({ ctx, params }) => {
        const studentId = await myStudentId(ctx);
        const { data, error } = await ctx.supabase
          .from("assignment_submissions")
          .select("id,assignment_id,content,file_url,score,feedback,submitted_at,graded_at")
          .eq("assignment_id", params.assignmentId)
          .eq("student_id", studentId)
          .maybeSingle();
        if (error) throw error;
        return { submission: data ?? null };
      }),
      POST: withMobileRoute<{ assignmentId: string }>(async ({ ctx, request, params }) => {
        const body = await readJson(request, SubmitBody);
        if (!body.content && !body.fileUrl) {
          throw new MobileError("invalid_input", "content or fileUrl is required");
        }
        const studentId = await myStudentId(ctx);
        const { data, error } = await ctx.supabase
          .from("assignment_submissions")
          .insert({
            assignment_id: params.assignmentId,
            student_id: studentId,
            content: body.content ?? null,
            file_url: body.fileUrl ?? null,
          })
          .select("id,assignment_id,submitted_at")
          .single();
        if (error) throw error;
        return data;
      }),
    },
  },
});
