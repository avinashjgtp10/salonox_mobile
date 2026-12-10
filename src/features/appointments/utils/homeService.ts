import type { AppointmentApiItem, AppointmentListItem } from "@/types/appointment";

/**
 * Home Service details as the web's booking window shows them
 * (HomeServiceSection / HomeDestination): the address the client saved during
 * Online Booking, the pin they confirmed on the map, and the fields that pin
 * was read back as.
 *
 * Nothing here decides who may see an address. The API strips it server-side
 * for anyone who is neither a manager nor assigned to the visit, and sets
 * home_service_address_hidden instead, so the app only reflects that answer.
 */

/** The confirmed pin, with the address fields it was confirmed with. */
export type HomeServiceLocation = {
  latitude: number;
  longitude: number;
  details: Record<string, string>;
};

export type HomeServiceDetails = {
  address: string;
  /** The server withheld the address from this user. */
  addressHidden: boolean;
  location: HomeServiceLocation | null;
  /** Staff leave this many minutes before the start time; null when billed on the spot. */
  travelMinutes: number | null;
};

/**
 * Pin detail keys in the order the web lists them, so a staff member reading
 * the app sees the address built up the same way as on the web.
 */
export const HOME_SERVICE_FIELDS: { key: string; label: string }[] = [
  { key: "apartment_number", label: "Apartment / Flat / Villa number" },
  { key: "building_name", label: "Building name" },
  { key: "street", label: "Street" },
  { key: "area", label: "Area / Locality" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "postal_code", label: "Postal code" },
  { key: "country", label: "Country" },
  { key: "landmark", label: "Landmark" },
  { key: "additional_instructions", label: "Additional instructions" },
];

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

const finiteNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** camelCase is accepted alongside snake_case: both spellings reach the app. */
const field = (raw: AppointmentApiItem, snake: string, camel: string): unknown =>
  raw[snake] ?? raw[camel];

export const isHomeServiceAppointment = (appointment?: AppointmentListItem | null): boolean =>
  Boolean(appointment && (appointment.raw.is_home_service ?? appointment.raw.isHomeService));

function readLocation(raw: AppointmentApiItem): HomeServiceLocation | null {
  // Only a pin the client actually confirmed is a destination. Without the
  // confirmation stamp the coordinates are a leftover, and sending staff to
  // one would be worse than showing none.
  if (!field(raw, "home_service_location_confirmed_at", "homeServiceLocationConfirmedAt")) return null;
  const latitude = finiteNumber(field(raw, "home_service_latitude", "homeServiceLatitude"));
  const longitude = finiteNumber(field(raw, "home_service_longitude", "homeServiceLongitude"));
  if (latitude === null || longitude === null) return null;
  const rawDetails = field(raw, "home_service_location", "homeServiceLocation");
  const details: Record<string, string> = {};
  if (rawDetails && typeof rawDetails === "object" && !Array.isArray(rawDetails)) {
    for (const [key, value] of Object.entries(rawDetails as Record<string, unknown>)) {
      const trimmed = text(value);
      if (trimmed) details[key] = trimmed;
    }
  }
  return { latitude, longitude, details };
}

export function getHomeServiceDetails(appointment?: AppointmentListItem | null): HomeServiceDetails | null {
  if (!appointment || !isHomeServiceAppointment(appointment)) return null;
  const raw = appointment.raw;
  const addressHidden = Boolean(field(raw, "home_service_address_hidden", "homeServiceAddressHidden"));
  return {
    address: addressHidden ? "" : text(field(raw, "home_service_address", "homeServiceAddress")),
    addressHidden,
    location: addressHidden ? null : readLocation(raw),
    travelMinutes: finiteNumber(field(raw, "home_service_travel_minutes", "homeServiceTravelMinutes")),
  };
}

/** Turn-by-turn directions to an exact pin, as the web's Navigate button opens. */
export const navigationUrl = (latitude: number, longitude: number): string =>
  `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;

/**
 * Directions when there is no pin — only a typed address. Google resolves the
 * text itself, so staff still get a route instead of nothing.
 */
export const addressNavigationUrl = (address: string): string =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
