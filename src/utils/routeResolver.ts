import type { Href } from "expo-router";

import type { AuthUser, LoginResponseData } from "@/types/auth";
import { canManageStaffLifecycle } from "@/utils/userProfile";
import { canViewProductAudit } from "@/utils/permissions";
import { hasBusinessDashboard, isStaffAccount, canAccessBusinessModule } from "./staffExperience";

export const OWNER_HOME_ROUTE = "/dashboard" as Href;
export const STAFF_HOME_ROUTE = "/(staff)/home" as Href;
export const OWNER_CALENDAR_ROUTE = "/(tabs)/calendar" as Href;
export const STAFF_CALENDAR_ROUTE = "/(staff)/calendar" as Href;
export const SUBSCRIPTION_ROUTE = "/subscription" as Href;
export const STAFF_ROUTE_GROUP = "(staff)";
// Screens that belong to the person rather than to a shell, so they sit at the
// root and open the same way from the staff app and from the business tabs a
// staff member with a dashboard uses. Pushing them into "(staff)" instead would
// swap the whole navigator — and with it the tab bar — under anyone on (tabs).
const STAFF_SHARED_ROUTES = new Set([
  "change-password", "privacy-policy", "notification-settings", "appearance",
  "my-leaves", "apply-leave",
]);
// Reachable with the Quick Sale grant (create_sales), from the tab bar or the
// Calendar. This is the route allow-list the root layout checks before it lets
// a staff member stay on a route, so it must agree with canUseStaffQuickSale:
// while it also demanded view_calendar, the Quick Sale tab opened and the guard
// replaced it with the staff home again, so tapping it appeared to do nothing.
const STAFF_QUICK_SALE_ROUTE = "quick-sale";
export const isStaffBusinessTabAllowed = (tab: string | undefined, user?: AuthUser | null) => {
  if (!hasBusinessDashboard(user)) return false;
  if (!tab || ["dashboard", "more"].includes(tab)) return true;
  if (tab === "quick-sale-action") return canAccessBusinessModule(user, "create_sales");
  const permissions: Record<string, string[]> = {
    calendar: ["view_calendar"],
    whatsapp: ["view_inbox"], team: ["view_team"],
  };
  return permissions[tab]?.some(key => canAccessBusinessModule(user, key)) ?? false;
};
export const isStaffAllowedRoute = (segment?: string | null, user?: AuthUser | null) =>
  segment === STAFF_ROUTE_GROUP ||
  STAFF_SHARED_ROUTES.has(segment ?? "") ||
  (segment === "payment-methods" && canAccessBusinessModule(user, "manage_payment_methods", "view_settings_payment_methods")) ||
  (segment === "(tabs)" && hasBusinessDashboard(user)) ||
  (hasBusinessDashboard(user) && Boolean(BUSINESS_ROUTE_PERMISSIONS[segment ?? ""]?.some(key => canAccessBusinessModule(user, key)))) ||
  (segment === "product-audits" && canViewProductAudit(user)) ||
  (segment === STAFF_QUICK_SALE_ROUTE && canAccessBusinessModule(user, "create_sales"));

const BUSINESS_ROUTE_PERMISSIONS: Record<string, string[]> = {
  expenses: ["view_cash_management"],
  clients: ["view_clients"], bookings: ["view_calendar", "view_appointment"], appointments: ["view_appointment"],
  // The salon-wide invoice list shows every staff member's billing, so it needs
  // view_sales. create_sales used to open it too, but that is the key Quick Sale
  // itself needs, so anyone who could bill could also browse the whole salon's
  // payments. Billing staff exit Quick Sale to their calendar, not here.
  sales: ["view_sales"], reports: ["view_reports"], catalog: ["view_services", "view_products", "view_memberships", "view_packages"],
  services: ["view_services"], stock: ["view_products", "view_inventory"], memberships: ["view_memberships"],
  team: ["view_team", "view_attendance_list", "view_commissions", "view_tips"], marketing: ["view_marketing_dashboard", "view_marketing_analytics"],
  inbox: ["view_inbox"], "today-revenue": ["view_dashboard_card_today_revenue"], "monthly-revenue": ["view_dashboard_card_total_revenue"],
  "month-overview": ["view_dashboard_card_revenue_overview"],
  // Screens that exist in the app but had no entry here, so the staff guard in
  // app/_layout.tsx bounced every staff member away from them no matter which
  // permission the owner granted (permission audit, 2026-11-23).
  consumables: ["view_consumable_inventory", "view_inventory"],
  // Warehouse → Suppliers. The bills under a supplier are gated separately, on
  // the server and in the screen, by view_product_inventory.
  suppliers: ["view_suppliers"],
  packages: ["view_packages"],
  users: ["view_team"],
  "salon-settings": ["view_settings_business", "access_settings"],
};

export const isStaffExperienceUser = (user?: AuthUser | null) =>
  isStaffAccount(user) || !canManageStaffLifecycle(user?.role);

export const resolveAuthenticatedRoute = (user?: AuthUser | null): Href =>
  isStaffExperienceUser(user) && !hasBusinessDashboard(user) ? STAFF_HOME_ROUTE : OWNER_HOME_ROUTE;

export const resolveLoginRoute = (authData: LoginResponseData): Href =>
  resolveAuthenticatedRoute(authData.user);

export const isStaffRouteGroup = (segment?: string | null) => segment === STAFF_ROUTE_GROUP;
