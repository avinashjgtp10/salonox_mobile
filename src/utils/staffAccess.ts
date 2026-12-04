import type { AuthUser } from "@/types/auth";
import { isStaffExperienceUser } from "@/utils/routeResolver";
import { isManagerAccount } from "@/utils/staffExperience";
import type { NotificationItem } from "@/types/notification";
import { hasCustomPermission } from "@/utils/permissions";

export const canReceiveStaffNotification = (user: AuthUser | null | undefined, notification: Pick<NotificationItem, "type" | "recipientUserIds">) =>
  Boolean(user && (!isStaffExperienceUser(user) || (["appointment", "attendance"].includes(notification.type.toLowerCase()) && notification.recipientUserIds?.includes(user.id))));

export const canReceivePush = (user: AuthUser | null | undefined, data: unknown) => {
  if (!user) return false;
  if (!isStaffExperienceUser(user)) return true;
  if (!data || typeof data !== "object") return false;
  const payload = data as { type?: string; recipient_user_ids?: unknown };
  // Staff see only their own appointment/attendance pushes: the backend lists
  // the assigned staff's user ids in recipient_user_ids. Appointment pushes
  // were previously dropped here, so staff missed their own bookings while
  // the app was open.
  return (payload.type === "appointment" || payload.type === "attendance") &&
    Array.isArray(payload.recipient_user_ids) && payload.recipient_user_ids.includes(user.id);
};

// Calendar Quick Sale follows the backend-resolved web permission map.
export const canUseStaffQuickSale = (user: AuthUser | null | undefined) =>
  Boolean(user && isStaffExperienceUser(user) && hasCustomPermission(user, "view_calendar") && hasCustomPermission(user, "create_sales"));

/**
 * Receipts — viewing, printing, sharing, sending to WhatsApp — are owner/admin
 * work. A manager reaches them with `view_sales`. A staff member who bills
 * through Quick Sale does not: they finish on the sale-complete screen, which
 * already withholds the receipt actions from them.
 */
export const canAccessReceipts = (user: AuthUser | null | undefined) =>
  Boolean(user && (!isStaffExperienceUser(user) || (isManagerAccount(user) && hasCustomPermission(user, "view_sales"))));

/**
 * Changing or removing a paid invoice. Owner/admin always; a manager needs
 * `create_sales`, the key the backend itself enforces on PATCH and DELETE
 * /sales/:id. Note that key is also what Quick Sale needs, so the server alone
 * cannot tell a billing staff member from a manager here — see canAccessReceipts.
 */
export const canManageInvoices = (user: AuthUser | null | undefined) =>
  Boolean(user && (!isStaffExperienceUser(user) || (isManagerAccount(user) && hasCustomPermission(user, "create_sales"))));

// There is deliberately no client-side write ban for staff accounts here any
// more. What a staff member may change is decided by their permission toggles,
// which the backend enforces with requirePermission() on each endpoint; the app
// only hides or disables affordances a permission does not cover (usePermissions).
//
// The removed guard was a path allow-list: every staff write to /staff, /clients,
// /settings and a dozen other prefixes was rejected on the device with "Staff
// accounts have read-only access." unless it matched a hand-written carve-out
// for check-in/out, Quick Sale or Product Audit. Any newly granted permission
// therefore did nothing until its endpoint was added to that list by hand.
