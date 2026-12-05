import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { PageTransition } from "@/components/common/PageTransition";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";
import { authGateState, authRedirectSearch } from "@/lib/auth-redirect";

export const Route = createFileRoute("/_authenticated")({
  // Every signed-in page inherits this: the portal is never indexed (audit M06).
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user, loading, accountStatus, mfaChallengeRequired } = useAuth();
  const navigate = useNavigate();
  const href = useRouterState({ select: (s) => s.location.href });
  const gate = authGateState(loading, user);

  useEffect(() => {
    // Carry the intended destination so sign-in can return the user here.
    // Guard on the current path: while the router transitions to /auth the
    // layout is still mounted and this effect re-fires with the /auth href —
    // without the guard that second run would navigate again with an empty
    // search (authRedirectSearch rejects /auth loops) and wipe the param.
    if (
      (gate === "unauthenticated" || (gate === "authenticated" && mfaChallengeRequired)) &&
      !href.startsWith("/auth")
    ) {
      navigate({ to: "/auth", search: authRedirectSearch(href), replace: true });
    }
  }, [gate, mfaChallengeRequired, href, navigate]);

  // Accounts awaiting (or refused) approval hold no role, so every gated page
  // would render empty shells. Park them on the status screen instead.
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

  if (gate !== "authenticated") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
        …
      </div>
    );
  }

  if (mfaChallengeRequired) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-sm text-muted-foreground">
        …
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-dvh w-full">
        <AppSidebar />
        <SidebarInset>
          <AppHeader />
          <main className="min-w-0 flex-1 overflow-x-hidden p-4 md:p-6">
            <PageTransition className="space-y-6">
              <Outlet />
            </PageTransition>
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}
