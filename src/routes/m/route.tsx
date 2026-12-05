/**
 * `/m` — the student mobile surface.
 *
 * This layout owns the phone chrome and the access gate. It creates NO second
 * credential path: an unauthenticated visitor is redirected to the existing
 * `/auth` route with a return path, and a pending or rejected account is sent
 * to the existing `/pending` screen, exactly like the web portal does.
 */
import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/AuthContext";
import { PageTransition } from "@/components/common/PageTransition";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { authGateState, authRedirectSearch } from "@/lib/auth-redirect";
import { MobileTabBar } from "./-lib/shell";
import { useMobileNotifications } from "./-lib/queries";

export const Route = createFileRoute("/m")({
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  head: () => ({
    links: [{ rel: "manifest", href: "/manifest.webmanifest" }],
    meta: [
      { title: "تطبيق الطالب | جامعة الشغف الدولية" },
      {
        name: "description",
        content:
          "تطبيق الطالب: معلوماتك الجامعية، المواد والمحاضرات، العلامات والنتائج، حالة القبول والإشعارات.",
      },
      { name: "robots", content: "noindex" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "theme-color", content: "#053069" },
    ],
  }),
  component: MobileLayout,
});

function MobileLayout() {
  const { t } = useTranslation();
  const { user, loading, accountStatus, mfaChallengeRequired } = useAuth();
  const navigate = useNavigate();
  const href = useRouterState({ select: (s) => s.location.href });
  const gate = authGateState(loading, user);
  const notifications = useMobileNotifications();
  const unread = (notifications.data ?? []).filter((n) => !n.readAt).length;

  useEffect(() => {
    if (
      (gate === "unauthenticated" || (gate === "authenticated" && mfaChallengeRequired)) &&
      !href.startsWith("/auth")
    ) {
      navigate({ to: "/auth", search: authRedirectSearch(href), replace: true });
    }
  }, [gate, mfaChallengeRequired, href, navigate]);

  useEffect(() => {
    if (
      gate === "authenticated" &&
      !mfaChallengeRequired &&
      accountStatus &&
      accountStatus !== "approved"
    ) {
      navigate({ to: "/pending", replace: true });
    }
  }, [gate, mfaChallengeRequired, accountStatus, navigate]);

  if (
    gate !== "authenticated" ||
    mfaChallengeRequired ||
    (accountStatus && accountStatus !== "approved")
  ) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
        …
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background">
      <header
        className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <div className="mx-auto flex h-14 max-w-md items-center justify-between px-4">
          <span className="text-sm font-bold text-primary">{t("m.appName")}</span>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto max-w-md px-4 pb-28 pt-4">
        <PageTransition className="space-y-4">
          <Outlet />
        </PageTransition>
      </main>

      <MobileTabBar unread={unread} />
    </div>
  );
}
