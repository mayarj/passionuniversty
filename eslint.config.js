import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      "mobile",
      "src/integrations/supabase/**",
      "src/routeTree.gen.ts",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
      local: {
        rules: {
          "audited-supabase-writes": {
            meta: { type: "problem" },
            create(context) {
              return {
                "CallExpression > MemberExpression[property.name=/^(insert|upsert|update|delete)$/] > CallExpression > MemberExpression[property.name='from'][object.name='supabase']"(
                  node,
                ) {
                  context.report({
                    node,
                    message:
                      "Route Supabase writes through auditedMutation/useAuditedMutation (src/lib/audited-mutation.ts) so they are recorded in audit_log.",
                  });
                },
              };
            },
          },
        },
      },
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // New code must use the generated database row types. The legacy files
      // listed in the override block below are still allowed `any` while that
      // debt is paid down; everywhere else this is a hard error so it cannot
      // regress into freshly written screens.
      "@typescript-eslint/no-explicit-any": "error",

      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "local/audited-supabase-writes": "warn",

      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    // Legacy `any` debt, tracked deliberately rather than silenced globally.
    files: [
      "src/lib/dashboard.server.ts",
      "src/lib/student-record.server.ts",
      "src/lib/courses.server.ts",
      "src/lib/calendar.server.ts",
      "src/lib/seed-demo.server.ts",
      "src/lib/requests-workflow.server.ts",
      "src/lib/admissions-workflow.server.ts",
      "src/lib/attendance.server.ts",
      "src/lib/curriculum.server.ts",
      "src/lib/fees.server.ts",
      "src/lib/timetable.server.ts",
      "src/lib/proctoring.server.ts",
      "src/lib/timetable.functions.ts",
      "src/lib/grading.functions.ts",
      "src/components/dashboard/widgets.tsx",
      "src/components/admissions/ApplicantInterviews.tsx",
      "src/routes/_authenticated/fees.tsx",
      "src/routes/_authenticated/curriculum.tsx",
      "src/routes/_authenticated/students.$studentId.tsx",
      "src/routes/_authenticated/courses.$courseId.tsx",
      "src/routes/_authenticated/attendance.tsx",
      "src/routes/_authenticated/timetable.tsx",
      "src/routes/_authenticated/calendar.tsx",
      "src/lib/curriculum.functions.ts",
      "src/lib/admissions-workflow.functions.ts",
      "src/lib/attendance.functions.ts",
      "src/components/admissions/InterviewAdmin.tsx",
      "src/lib/fees.functions.ts",
      "src/lib/admin.functions.ts",
      "src/lib/requests-workflow.functions.ts",
      "src/lib/search.server.ts",
      "src/routes/_authenticated/requests.tsx",
      "src/lib/exams.functions.ts",
      "src/components/requests/StageTimeline.tsx",
      "src/lib/calendar.functions.ts",
      "src/lib/courses.functions.ts",
      "src/lib/curriculum.test.ts",
      "src/lib/student-record.functions.ts",
      "src/lib/proctoring.functions.ts",
      "src/lib/pdf-docs.server.ts",
      "src/lib/pdf-docs.functions.ts",
      "src/lib/email.server.ts",
      "src/lib/grade-release.server.ts",
      "src/lib/payments.functions.ts",
      "src/lib/payments.server.ts",
      "src/components/fees/OnlinePayment.tsx",
      "src/components/admin/ScholarshipsAdmin.tsx",
      "src/components/fees/FeeDocumentActions.tsx",
      "src/components/fees/FeeFilterPresets.tsx",
      "src/components/fees/MyScholarships.tsx",
      "src/components/fees/OnsitePayments.tsx",
      "src/components/requests/LeaveScheduleTasks.tsx",
      "src/lib/accounts.server.ts",
      "src/lib/admissions-audit.functions.ts",
      "src/lib/admissions-workflow.e2e.test.ts",
      "src/lib/alumni.functions.ts",
      "src/lib/alumni.server.ts",
      "src/lib/bulk.functions.ts",
      "src/lib/bulk.server.ts",
      "src/lib/competencies.functions.ts",
      "src/lib/competencies.server.ts",
      "src/lib/email-templates/registry.ts",
      "src/lib/email-templates/send-email.ts",
      "src/lib/fee-docs.server.ts",
      "src/lib/fees-exports.functions.ts",
      "src/lib/gdpr.functions.ts",
      "src/lib/gdpr.server.ts",
      "src/lib/gdpr.test.ts",
      "src/lib/leave-schedule.server.ts",
      "src/lib/library.functions.ts",
      "src/lib/library.server.ts",
      "src/lib/mobile-domain.server.ts",
      "src/lib/mobile-me.server.ts",
      "src/lib/onsite-payments.functions.ts",
      "src/lib/onsite-payments.server.ts",
      "src/lib/onsite-payments.test.ts",
      "src/lib/ops-jobs.server.ts",
      "src/lib/realtime-guards.edge.test.ts",
      "src/lib/scholarships.functions.ts",
      "src/lib/scholarships.server.ts",
      "src/lib/security-audit.functions.ts",
      "src/lib/surveys.functions.ts",
      "src/lib/surveys.server.ts",
      "src/lib/teaching.server.ts",
      "src/lib/testing/fake-supabase.ts",
      "src/routes/_authenticated/admissions-audit.tsx",
      "src/routes/_authenticated/alumni.tsx",
      "src/routes/_authenticated/fees-exports.tsx",
      "src/routes/_authenticated/library.tsx",
      "src/routes/_authenticated/messaging.tsx",
      "src/routes/_authenticated/security-audit.tsx",
      "src/routes/_authenticated/surveys.tsx",
      "src/routes/_authenticated/teaching.tsx",
      "src/routes/api/mobile/v1/support.tickets.ts",
      "src/routes/lovable/email/auth/preview.ts",
      "src/routes/m/-lib/queries.ts",
    ],
    rules: { "@typescript-eslint/no-explicit-any": "warn" },
  },
  {
    // RTL safety: physical direction utilities do not mirror, so Arabic layouts
    // break silently. Application code must use logical properties
    // (ms-/me-/ps-/pe-/start-/end-/text-start/text-end). shadcn primitives in
    // src/components/ui are vendored upstream and exempt.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "JSXAttribute[name.name='className'] Literal[value=/(^|[\\s:\\[])(ml|mr|pl|pr)-[a-z0-9.[]|(^|[\\s:\\[])(left|right)-[a-z0-9.[]|(^|[\\s:])text-(left|right)(\\s|$)/]",
          message:
            "Use logical Tailwind properties (ms-/me-/ps-/pe-/start-/end-/text-start/text-end) so the layout mirrors in RTL.",
        },
        {
          selector:
            "JSXAttribute[name.name='className'] TemplateElement[value.raw=/(^|[\\s:\\[])(ml|mr|pl|pr)-[a-z0-9.[]|(^|[\\s:\\[])(left|right)-[a-z0-9.[]|(^|[\\s:])text-(left|right)(\\s|$)/]",
          message:
            "Use logical Tailwind properties (ms-/me-/ps-/pe-/start-/end-/text-start/text-end) so the layout mirrors in RTL.",
        },
      ],
    },
  },
  {
    // Brand integrity: public and shared React surfaces consume semantic
    // tokens and logical directions. Raw hex values and physical directions
    // would bypass theming and break RTL. Chart colors live only in CSS vars.
    files: [
      "src/components/public/**/*.{ts,tsx}",
      "src/components/common/**/*.{ts,tsx}",
      "src/routes/index.tsx",
    ],
    ignores: ["src/components/ui/chart.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Literal[value=/#[0-9a-fA-F]{3,8}/]",
          message: "Use a semantic design token instead of a raw hex color.",
        },
        {
          selector: "TemplateElement[value.raw=/#[0-9a-fA-F]{3,8}/]",
          message: "Use a semantic design token instead of a raw hex color.",
        },
        {
          selector: "Property[key.name=/^(left|right)$/]",
          message: "Use logical inline positioning so the layout mirrors in RTL.",
        },
        {
          selector:
            "JSXAttribute[name.name='className'] Literal[value=/(^|[\\s:\\[])(ml|mr|pl|pr)-[a-z0-9.[]|(^|[\\s:\\[])(left|right)-[a-z0-9.[]|(^|[\\s:])text-(left|right)(\\s|$)/]",
          message:
            "Use logical Tailwind properties (ms-/me-/ps-/pe-/start-/end-/text-start/text-end) so the layout mirrors in RTL.",
        },
        {
          selector:
            "JSXAttribute[name.name='className'] TemplateElement[value.raw=/(^|[\\s:\\[])(ml|mr|pl|pr)-[a-z0-9.[]|(^|[\\s:\\[])(left|right)-[a-z0-9.[]|(^|[\\s:])text-(left|right)(\\s|$)/]",
          message:
            "Use logical Tailwind properties (ms-/me-/ps-/pe-/start-/end-/text-start/text-end) so the layout mirrors in RTL.",
        },
      ],
    },
  },
  eslintPluginPrettier,
);
