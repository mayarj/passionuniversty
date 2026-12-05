import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LanguageToggle } from "@/components/layout/LanguageToggle";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { RouteError, RouteNotFound } from "@/components/common/RouteError";

export const Route = createFileRoute("/reset-password")({
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
  component: ResetPasswordPage,
  head: () => ({
    meta: [
      { title: "Reset password | PIU Syria" },
      // Token-bearing utility page: never indexed (audit M06).
      { name: "robots", content: "noindex, nofollow" },
      {
        name: "description",
        content: "Choose a new password for your Passion International University portal account.",
      },
      { property: "og:title", content: "Reset password | PIU Syria" },
      {
        property: "og:description",
        content: "Choose a new password for your PIU Syria portal account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
});

/**
 * Public route (must not sit behind the auth gate): Supabase signs the user in
 * with a short-lived recovery session when they follow the emailed link, and
 * this page is where they actually set a new password.
 */
function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const hash = typeof window !== "undefined" ? window.location.hash : "";
    const isRecovery = hash.includes("type=recovery");
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (isRecovery && session)) setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) setReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      toast.error(t("auth.passwordMismatch"));
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      toast.success(t("auth.passwordUpdated"));
      navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      toast.error((err as Error).message || t("auth.error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-4">
      <div className="absolute top-4 end-4 flex gap-2">
        <LanguageToggle />
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm rounded-lg border border-border bg-card p-6 shadow-sm">
        <h1 className="mb-1 text-center text-xl font-semibold">{t("auth.resetTitle")}</h1>
        <p className="mb-6 text-center text-xs text-muted-foreground">
          {ready ? t("auth.resetHint") : t("auth.resetLinkNeeded")}
        </p>
        {ready ? (
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="new-password">{t("auth.newPassword")}</Label>
              <Input
                id="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="confirm-password">{t("auth.confirmPassword")}</Label>
              <Input
                id="confirm-password"
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? t("common.loading") : t("auth.savePassword")}
            </Button>
          </form>
        ) : (
          <Link to="/auth" className="block text-center text-xs text-primary hover:underline">
            {t("auth.backToSignIn")}
          </Link>
        )}
      </div>
    </div>
  );
}
