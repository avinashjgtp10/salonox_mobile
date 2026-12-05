import type { AuthUser } from "@/types/auth";
import { hasCustomPermission } from "./permissions";

export const isStaffAccount = (user?: AuthUser | null) =>
  ["staff", "employee", "stylist", "team_member", "team-member", "manager"].includes((user?.role ?? "").toLowerCase());
export const isManagerAccount = (user?: AuthUser | null) =>
  isStaffAccount(user) && (user?.roleName ?? user?.role ?? "").trim().toLowerCase() === "manager";
export const hasBusinessDashboard = (user?: AuthUser | null) =>
  Boolean(user && (!isStaffAccount(user) || hasCustomPermission(user, "view_dashboard")));
// Fails closed on an unknown role: the Lunox tab is the one tab a staff member
// must not see, so it waits until the role says they may rather than assuming
// owner and having to take the tab away again a moment later.
//
// The grant is `use_ai_assistant` and nothing else, which is what the web checks
// (can("use_ai_assistant")) and what the backend enforces on every AI route
// (requirePermission("use_ai_assistant")). This also required the Manager role
// until 2026-12-05, so granting Lunox to an ordinary staff member did nothing on
// the device while working on the web - the same defect as Quick Sale's.
export const canAccessLunox = (user?: AuthUser | null) => Boolean(user && (user.role ?? "").trim() &&
  (!isStaffAccount(user) || hasCustomPermission(user, "use_ai_assistant")));
export const canAccessBusinessModule = (user: AuthUser | null | undefined, ...permissions: string[]) =>
  Boolean(user && (!isStaffAccount(user) || permissions.some(key => hasCustomPermission(user, key))));
