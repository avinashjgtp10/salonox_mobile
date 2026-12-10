import type { Href } from "expo-router";

import { appointmentService } from "@/services/appointment.service";
import { salesService } from "@/services/sales.service";
import type { NotificationItem } from "@/types/notification";

type NotificationRouteScope = "owner" | "staff";

const OWNER_ROUTE_BUILDERS: Record<string, (referenceId: string | null) => Href> = {
  appointment: (id) => (id ? (`/appointments/${id}` as Href) : ("/bookings" as Href)),
  attendance: () => "/team/attendance" as Href,
  client: (id) => (id ? (`/clients/${id}` as Href) : ("/clients" as Href)),
  payment: (id) => (id ? (`/sales/${id}` as Href) : ("/sales" as Href)),
  // The server writes all three for a completed payment; only `payment` was
  // listed here, so the other two fell through to the notifications list even
  // though resolveNotificationCardRoute below has always handled them.
  payment_complete: (id) => (id ? (`/sales/${id}` as Href) : ("/sales" as Href)),
  payment_completed: (id) => (id ? (`/sales/${id}` as Href) : ("/sales" as Href)),
  sale: (id) => (id ? (`/sales/${id}` as Href) : ("/sales" as Href)),
  staff: (id) => (id ? (`/team/${id}` as Href) : ("/team" as Href)),
  campaign: () => "/reports/wa-marketing-campaign" as Href,
  whatsapp: (id) => (id ? (`/inbox/${encodeURIComponent(id)}` as Href) : ("/inbox" as Href)),
  // Lunox AI is a sheet over the dashboard, not a route — land on the dashboard
  // and usePushNotifications opens the sheet via lunoxLauncher.
  lunox: () => "/dashboard" as Href,
};

const STAFF_ROUTE_BUILDERS: Record<string, (referenceId: string | null) => Href> = {
  appointment: (id) =>
    id ? (`/(staff)/appointment-details/${id}` as Href) : ("/(staff)/appointments" as Href),
  attendance: () => "/(staff)/home" as Href,
  general: () => "/(staff)/notifications" as Href,
  payment: () => "/(staff)/appointments" as Href,
  payment_complete: () => "/(staff)/appointments" as Href,
  payment_completed: () => "/(staff)/appointments" as Href,
  reminder: () => "/(staff)/calendar" as Href,
  sale: () => "/(staff)/appointments" as Href,
  staff: () => "/(staff)/profile" as Href,
};

/**
 * The notification types that stand for a completed payment. They all lead to
 * one sale, which takes resolving - see resolveNotificationCardRoute.
 */
const SALE_NOTIFICATION_TYPES = ["payment", "sale", "payment_complete", "payment_completed"];

export const isSaleNotificationType = (type: string) =>
  SALE_NOTIFICATION_TYPES.includes(type.trim().toLowerCase());

const FALLBACK_ROUTE = "/notifications" as Href;
const STAFF_FALLBACK_ROUTE = "/(staff)/notifications" as Href;

export const resolveNotificationRoute = (
  notification: Pick<NotificationItem, "type" | "referenceId">,
  scope: NotificationRouteScope = "owner",
): Href => {
  const type = notification.type.trim().toLowerCase();
  const builders = scope === "staff" ? STAFF_ROUTE_BUILDERS : OWNER_ROUTE_BUILDERS;
  const builder = builders[type];

  return builder ? builder(notification.referenceId) : scope === "staff" ? STAFF_FALLBACK_ROUTE : FALLBACK_ROUTE;
};

export async function resolveNotificationCardRoute(item: NotificationItem, scope: NotificationRouteScope = "owner"): Promise<Href> {
  if (scope !== "owner" || !isSaleNotificationType(item.type)) {
    return resolveNotificationRoute(item, scope);
  }
  let saleId = item.saleId || item.referenceId;
  if (!saleId && item.appointmentId) {
    const { appointment } = await appointmentService.getAppointment(item.appointmentId);
    saleId = appointment?.saleId || (appointment ? await salesService.findSaleIdForAppointment(appointment) : null);
  }
  if (!saleId && item.body) {
    const amount = item.body.match(/([\d,]+(?:\.\d{1,2})?)\s*$/)?.[1];
    const client = item.body.split(/[—–-]/)[0].trim().toLowerCase();
    if (amount && client && item.createdAt) {
      const day = item.createdAt.slice(0, 10);
      const result = await salesService.getSales({
        startDate: day, endDate: day, limit: 100, offset: 0,
        search: "", sort_by: "created_at", sort_order: "desc",
      });
      const matches = result.sales.filter((sale) =>
        sale.clientName.trim().toLowerCase() === client &&
        Math.abs(sale.total - Number(amount.replace(/,/g, ""))) < 0.01,
      );
      if (matches.length === 1) saleId = matches[0].id;
    }
  }
  if (!saleId) return "/sales" as Href;
  return `/sales/${encodeURIComponent(saleId)}` as Href;
}

export const resolveRouteFromPushData = (
  data: unknown,
  scope: NotificationRouteScope = "owner",
): Href => {
  if (!data || typeof data !== "object") {
    return scope === "staff" ? STAFF_FALLBACK_ROUTE : FALLBACK_ROUTE;
  }

  const record = data as Record<string, unknown>;
  const type = typeof record.type === "string" ? record.type : "";
  const referenceId =
    typeof record.referenceId === "string"
      ? record.referenceId
      : typeof record.reference_id === "string"
        ? record.reference_id
        : typeof record.reference === "string"
          ? record.reference
          : null;

  if (!type) {
    return scope === "staff" ? STAFF_FALLBACK_ROUTE : FALLBACK_ROUTE;
  }

  return resolveNotificationRoute({ type, referenceId }, scope);
};
