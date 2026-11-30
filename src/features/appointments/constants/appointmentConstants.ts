import type {
  AppointmentStatus,
} from "@/types/appointment";

export const STATUS_FILTERS: ("All" | AppointmentStatus)[] = [
  "All",
  "Upcoming",
  "Completed",
  "Cancelled",
];

export const CALENDAR_STATUS_FILTERS: {
  color: string;
  label: string;
  status: "All" | AppointmentStatus;
}[] = [
  { color: "#B9689B", label: "All", status: "All" },
  { color: "#D97706", label: "Booked", status: "Upcoming" },
  { color: "#16A34A", label: "Paid", status: "Completed" },
  { color: "#7C3AED", label: "Partial", status: "Partial" },
  { color: "#DC2626", label: "Cancelled", status: "Cancelled" },
  { color: "#2563EB", label: "No Show", status: "No Show" },
  { color: "#6B7280", label: "Deleted", status: "Deleted" },
];

export const STAFF_AVAILABILITY_REALTIME_ENTITIES = new Set([
  "appointments",
  "staff",
  "staffAvailability",
]);

export const CLIENT_SEARCH_MIN_LETTERS = 1;
export const CLIENT_SEARCH_RESULT_LIMIT = 8;
export const AUTOCOMPLETE_DROPDOWN_GAP = 14;
export const CLIENT_SEARCH_DEBOUNCE_MS = 240;
