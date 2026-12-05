import { useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ChevronDown, ChevronUp, Home } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/contexts/AuthContext";
import { NAV, canSeeNavItem, type NavItem } from "@/components/layout/nav-items";
import { Logo } from "@/components/common/Logo";

export function AppSidebar() {
  const { t } = useTranslation();
  const { hasAnyRole, hasRole, department, user } = useAuth();
  const { data: hasOwnApplication } = useQuery({
    queryKey: ["my-student-exists", user?.id],
    enabled: !!user && hasRole("student"),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("id")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { isMobile, setOpenMobile } = useSidebar();
  // On mobile the full nav is overwhelming: show Overview plus the section
  // containing the current page, with the rest behind a toggle.
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const canSee = (item: NavItem) =>
    canSeeNavItem(item, { hasAnyRole, hasRole, department, hasOwnApplication });
  const isActiveItem = (item: NavItem) =>
    pathname === item.to || pathname.startsWith(item.to + "/");
  const activeSection = NAV.find((g) => g.items.some(isActiveItem))?.section;
  const groupVisible = (section: string) =>
    !isMobile || mobileExpanded || section === "overview" || section === activeSection;
  // On mobile the sidebar is a sheet overlay: keep it from covering the page
  // the user just navigated to.
  const closeOnMobile = () => {
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-3">
          <Logo size="sm" />
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold text-sidebar-foreground">
              {t("app.shortName")}
            </span>
            <span className="text-[10px] text-sidebar-foreground/70">{t("app.tagline")}</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        {NAV.map((group) => {
          const visible = group.items.filter(canSee);
          if (!visible.length || !groupVisible(group.section)) return null;
          return (
            <SidebarGroup key={group.section}>
              <SidebarGroupLabel>{t(`sidebar.${group.section}`)}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visible.map((item) => {
                    const active = isActiveItem(item);
                    return (
                      <SidebarMenuItem key={item.labelKey}>
                        <SidebarMenuButton asChild isActive={active}>
                          <Link to={item.to} onClick={closeOnMobile}>
                            <item.icon />
                            <span className="truncate">{t(item.labelKey)}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
        {isMobile ? (
          <div className="px-2 pb-2">
            <button
              type="button"
              onClick={() => setMobileExpanded((v) => !v)}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              {mobileExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
              {t(mobileExpanded ? "sidebar.showLess" : "sidebar.showMore")}
            </button>
          </div>
        ) : null}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild>
              <Link to="/" onClick={closeOnMobile}>
                <Home />
                <span className="truncate">{t("sidebar.publicSite")}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
