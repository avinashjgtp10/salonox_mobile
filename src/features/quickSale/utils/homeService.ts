import type { ServiceListItem } from "@/types/service";

/**
 * Home Service in Quick Sale, mirroring the web's AppointmentModal:
 * a toggle, the client's address, and the travel time staff need.
 *
 * The rules here are the web's, not new ones — a home visit is priced
 * differently from the same service in the salon, so the two can never share
 * a bill.
 */

/** The web's fallback when neither the service nor the user sets a trip length. */
export const DEFAULT_TRAVEL_MINUTES = 30;

/**
 * Only services the salon actually travels for, repriced to their home price.
 * A service without a home price is left out rather than sold at its salon
 * price: that would undercharge for the visit.
 */
export const toHomeServiceCatalog = (services: ServiceListItem[]): ServiceListItem[] =>
  services
    .filter((service) => service.homeServiceEnabled && Number(service.homeServicePrice) > 0)
    .map((service) => ({ ...service, price: Number(service.homeServicePrice) }));

/** "HH:mm" the staff member has to leave. Wraps past midnight for early visits. */
export function departureTime(startTime: string, travelMinutes: number): string {
  const [hours, minutes] = startTime.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return startTime;
  const total = (((hours * 60 + minutes - travelMinutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** True while the leave-by moment ("YYYY-MM-DD" + "HH:mm", local) is still ahead. */
export function isDepartureAhead(date: string, startTime: string, travelMinutes: number, now = Date.now()): boolean {
  const start = new Date(`${date}T${startTime}:00`).getTime();
  return Number.isFinite(start) && start - travelMinutes * 60_000 > now;
}

// The address pieces the client's profile stores, in the order the web joins them.
const ADDRESS_PARTS = ["address_line1", "address_line2", "apt_suite", "district", "city", "region", "postcode"] as const;

/** The client's saved address as one line: the newest "home" one, else the newest of any type. */
export function pickClientAddress(addresses: Record<string, unknown>[] | undefined): string {
  if (!addresses?.length) return "";
  const homes = addresses.filter((address) => String(address.type ?? "").toLowerCase() === "home");
  const list = homes.length ? homes : addresses;
  const chosen = list[list.length - 1];
  return ADDRESS_PARTS.map((key) => String(chosen[key] ?? "").trim()).filter(Boolean).join(", ");
}
