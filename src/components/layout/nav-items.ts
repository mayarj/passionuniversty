/**
 * Sidebar navigation model and its visibility rule, kept free of React so
 * role visibility can be unit-tested. Visibility is cosmetic: route guards
 * and Postgres RLS remain the real access control.
 */
import {
  Activity,
  Bot,
  CalendarDays,
  Library,
  LayoutDashboard,
  GraduationCap,
  Users,
  UserCog,
  BookOpen,
  FolderTree,
  Landmark,
  BookMarked,
  ClipboardList,
  FileCheck2,
  Inbox,
  FileText,
  FileUp,
  Bell,
  MessageSquare,
  FileCog,
  BarChart3,
  PieChart,
  Shield,
  Settings,
  Wallet,
  UserCheck,
  CalendarClock,
  ShieldAlert,
  LifeBuoy,
  ListOrdered,
  IdCard,
  Megaphone,
  ShieldCheck,
} from "lucide-react";
import type { AppRole } from "@/contexts/AuthContext";
import { departmentOwns, type StaffDepartment } from "@/lib/roles";

export type NavItem = {
  to: string;
  labelKey: string;
  icon: typeof LayoutDashboard;
  roles?: AppRole[];
  /**
   * Functional area. A generic `staff` account only sees areas its department
   * owns; specific sub-roles (registrar, exam_board, …) and admins are
   * unaffected. The database still enforces the real access rules.
   */
  area?: string;
  /** Only shown when the signed-in account has its own application record. */
  requiresOwnApplication?: boolean;
};

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "overview",
    items: [
      { to: "/dashboard", labelKey: "nav.dashboard", icon: LayoutDashboard },
      { to: "/calendar", labelKey: "nav.calendar", icon: CalendarDays },
    ],
  },
  {
    section: "academic",
    items: [
      {
        to: "/admissions",
        area: "admissions",
        labelKey: "nav.admissions",
        icon: FileCheck2,
        // Mirrors the /admissions page guard: the desks may open it without
        // the umbrella `staff` role (audit H05).
        roles: ["staff", "super_admin", "admin", "registrar", "student_affairs"],
      },
      {
        // Students reach the same route, which renders their own applicant
        // view. Hidden when the account has no application record so the
        // entry is never a dead link.
        to: "/admissions",
        area: "admissions",
        labelKey: "nav.myApplication",
        icon: FileCheck2,
        roles: ["student"],
        requiresOwnApplication: true,
      },
      {
        to: "/admissions-audit",
        area: "admissions",
        labelKey: "nav.admissionsAudit",
        icon: ShieldAlert,
        // Mirrors AUDIT_ROLES in admissions-audit.functions.ts.
        roles: ["staff", "super_admin", "registrar", "dean", "student_affairs"],
      },
      {
        to: "/students",
        area: "students",
        labelKey: "nav.students",
        icon: Users,
        roles: ["staff", "super_admin", "teacher", "trainer"],
      },
      {
        to: "/teachers",
        area: "students",
        labelKey: "nav.teachers",
        icon: UserCog,
        roles: ["staff", "super_admin"],
      },
      {
        to: "/admin/programs",
        area: "curriculum",
        labelKey: "nav.programs",
        icon: FolderTree,
        // QA v1.2 item 14: catalog administration is staff tooling — students
        // browse the public catalog instead.
        roles: ["staff", "super_admin", "teacher", "trainer"],
      },
      {
        to: "/admin/faculties",
        area: "curriculum",
        labelKey: "nav.faculties",
        icon: Landmark,
        roles: ["staff", "super_admin", "teacher", "trainer"],
      },
      { to: "/courses", labelKey: "nav.courses", icon: BookOpen },
      { to: "/enrollments", labelKey: "nav.enrollments", icon: ClipboardList },
      { to: "/course-selection", labelKey: "nav.courseSelection", icon: ListOrdered },
      {
        to: "/curriculum",
        area: "curriculum",
        labelKey: "nav.curriculum",
        icon: FolderTree,
        roles: ["staff", "super_admin", "teacher", "trainer"],
      },
    ],
  },
  {
    section: "learning",
    items: [
      { to: "/learning", labelKey: "nav.learning", icon: BookMarked },
      { to: "/assignments", labelKey: "nav.assignments", icon: ClipboardList },
      { to: "/exams", labelKey: "nav.exams", icon: GraduationCap },
      {
        to: "/grading",
        area: "grades",
        labelKey: "nav.grading",
        icon: ClipboardList,
        roles: ["teacher", "trainer", "staff", "super_admin"],
      },
      {
        to: "/gradebook",
        area: "grades",
        labelKey: "nav.gradebook",
        icon: BookMarked,
        roles: ["teacher", "trainer", "staff", "super_admin"],
      },
      { to: "/attendance", labelKey: "nav.attendance", icon: UserCheck },
      { to: "/timetable", labelKey: "nav.timetable", icon: CalendarClock },
      {
        to: "/proctoring",
        area: "integrity",
        labelKey: "nav.proctoring",
        icon: ShieldAlert,
        roles: ["teacher", "trainer", "staff", "super_admin"],
      },
      {
        to: "/teaching",
        labelKey: "nav.teaching",
        icon: GraduationCap,
        roles: ["teacher", "trainer", "department_head", "dean", "super_admin"],
      },
    ],
  },
  {
    section: "services",
    items: [
      { to: "/requests", labelKey: "nav.requests", icon: Inbox },
      { to: "/support", labelKey: "nav.support", icon: LifeBuoy },
      { to: "/id-card", labelKey: "nav.idCard", icon: IdCard, roles: ["student"] },
      {
        to: "/id-cards",
        area: "documents",
        labelKey: "nav.idCards",
        icon: IdCard,
        roles: ["staff", "student_affairs", "registrar", "super_admin"],
      },
      { to: "/fees", labelKey: "nav.fees", icon: Wallet },
      { to: "/library", labelKey: "nav.library", icon: BookOpen },
      {
        to: "/alumni",
        labelKey: "nav.alumni",
        icon: GraduationCap,
        roles: ["super_admin", "admin", "registrar", "student_affairs"],
      },
      { to: "/surveys", labelKey: "nav.surveys", icon: ClipboardList },
      { to: "/documents", labelKey: "nav.documents", icon: FileText },
      { to: "/data-protection", labelKey: "nav.dataProtection", icon: ShieldCheck },
      { to: "/notifications", labelKey: "nav.notifications", icon: Bell },
      { to: "/portal", labelKey: "nav.portal", icon: GraduationCap, roles: ["student"] },
      { to: "/announcements", labelKey: "nav.announcements", icon: Megaphone },
      { to: "/office-hours", labelKey: "nav.officeHours", icon: CalendarClock },
      { to: "/messaging", labelKey: "nav.messaging", icon: MessageSquare },
      { to: "/assistant", labelKey: "nav.assistant", icon: Bot },
    ],
  },
  {
    section: "admin",
    items: [
      {
        to: "/cms",
        labelKey: "nav.cms",
        icon: FileCog,
        roles: ["staff", "super_admin"],
      },
      { to: "/reports", labelKey: "nav.reports", icon: BarChart3, roles: ["staff", "super_admin"] },
      {
        to: "/bulk",
        area: "enrolment",
        labelKey: "nav.bulk",
        icon: FileUp,
        roles: [
          "staff",
          "registrar",
          "super_admin",
          "dean",
          "department_head",
          "teacher",
          "trainer",
        ],
      },
      {
        to: "/analytics",
        labelKey: "nav.analytics",
        icon: PieChart,
        roles: ["staff", "super_admin"],
      },
      {
        to: "/administration",
        labelKey: "nav.administration",
        icon: Shield,
        roles: [
          "super_admin",
          "admin",
          "staff",
          "student_affairs",
          "registrar",
          "department_head",
          "dean",
        ],
      },
      {
        to: "/security-audit",
        labelKey: "nav.securityAudit",
        icon: ShieldAlert,
        roles: ["staff", "super_admin"],
      },
      {
        to: "/ops",
        labelKey: "nav.ops",
        icon: Activity,
        roles: ["super_admin", "admin"],
      },
      {
        to: "/knowledge-base",
        labelKey: "nav.knowledgeBase",
        icon: Library,
        roles: ["staff", "super_admin", "teacher", "trainer"],
      },
      { to: "/settings", labelKey: "nav.settings", icon: Settings },
    ],
  },
];

export type NavViewer = {
  hasAnyRole: (roles: AppRole[]) => boolean;
  hasRole: (role: AppRole) => boolean;
  department: StaffDepartment | null | undefined;
  hasOwnApplication?: boolean;
};

export function canSeeNavItem(item: NavItem, viewer: NavViewer): boolean {
  const { hasAnyRole, hasRole, department, hasOwnApplication } = viewer;
  if (item.roles && !hasAnyRole(item.roles)) return false;
  if (item.requiresOwnApplication && !hasOwnApplication) return false;
  if (!item.area || !department) return true;
  if (hasRole("super_admin") || hasRole("admin")) return true;
  // A specific operational sub-role outranks the department filter.
  const specific = (item.roles ?? []).some(
    (r) => r !== "staff" && r !== "student" && r !== "teacher" && hasRole(r),
  );
  if (specific) return true;
  if (!hasRole("staff")) return true;
  return departmentOwns(department, item.area);
}
