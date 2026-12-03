/**
 * The leave types a staff member can pick when applying, and whether each one
 * is paid. `leave_type` is a free-text column on the server with no catalogue
 * endpoint behind it, so this list is the app's own and is sent as the lower-case
 * `id`. The web's Staff Leave Report title-cases whatever it receives, so "sick"
 * reads as "Sick" there — the two stay in step without a shared table.
 *
 * "timeoff" and "dayoff" are not offered here: they are what the web writes from
 * Scheduled Shifts (Add Time Off / Manage Day Off), not something a staff member
 * applies for, but they are labelled so Leave Management can display them.
 */
export type LeaveTypeOption = {
  description: string;
  id: string;
  label: string;
  paid: boolean;
};

export const LEAVE_TYPE_OPTIONS: LeaveTypeOption[] = [
  { id: "casual", label: "Casual Leave", description: "Planned time away", paid: true },
  { id: "sick", label: "Sick Leave", description: "Illness or medical reason", paid: true },
  { id: "paid", label: "Paid Leave", description: "Counts as a paid day", paid: true },
  { id: "unpaid", label: "Unpaid Leave", description: "Not counted as a paid day", paid: false },
  { id: "emergency", label: "Emergency Leave", description: "Urgent, unplanned reason", paid: false },
];

/** Labels for types the app does not offer but may read back from the server. */
const EXTRA_LEAVE_TYPE_LABELS: Record<string, string> = {
  dayoff: "Day Off",
  timeoff: "Time Off",
  general: "General",
};

const titleCase = (value: string) =>
  value.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()).trim();

/** Display label for any leave type, known or not. */
export const getLeaveTypeLabel = (leaveType: string | null | undefined) => {
  const key = String(leaveType ?? "").trim().toLowerCase();
  if (!key) return "—";

  return (
    LEAVE_TYPE_OPTIONS.find((option) => option.id === key)?.label
    ?? EXTRA_LEAVE_TYPE_LABELS[key]
    ?? titleCase(key)
  );
};

/**
 * Whether a leave type is paid. Unknown types — including anything the web
 * writes — have no paid/unpaid setting anywhere, so they report `null` rather
 * than being guessed at, and the paid/unpaid summary counts them separately.
 */
export const isPaidLeaveType = (leaveType: string | null | undefined): boolean | null => {
  const key = String(leaveType ?? "").trim().toLowerCase();
  const option = LEAVE_TYPE_OPTIONS.find((item) => item.id === key);

  return option ? option.paid : null;
};
