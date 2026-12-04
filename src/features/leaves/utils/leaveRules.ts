import type { LeaveEntry, LeaveStatus, SalonLeaveRequest } from "@/types/staffLeaves";
import { toLeaveStatus } from "@/types/staffLeaves";
import type { ScheduleDayEntry } from "@/types/staffSchedule";

/** Day keys in the order `Date#getDay()` returns them. */
const WEEK_DAY_BY_INDEX = [
  "sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday",
] as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const isIsoDate = (value: string | null | undefined): value is string =>
  typeof value === "string" && ISO_DATE.test(value.trim());

/** Midday, so a timezone an hour either side can never shift the calendar day. */
const toLocalDate = (isoDate: string) => {
  const [year, month, day] = isoDate.split("-").map(Number);

  return new Date(year, month - 1, day, 12, 0, 0, 0);
};

export const todayIsoDate = () => {
  const now = new Date();

  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
};

export const addDaysToIsoDate = (isoDate: string, days: number) => {
  const date = toLocalDate(isoDate);
  date.setDate(date.getDate() + days);

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

/** Every date from start to end inclusive. Empty when either date is unusable or reversed. */
export const listDatesInRange = (startDate: string, endDate: string): string[] => {
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) return [];

  const dates: string[] = [];
  for (let date = startDate; date <= endDate; date = addDaysToIsoDate(date, 1)) {
    dates.push(date);
    if (dates.length > 366) break;
  }

  return dates;
};

/**
 * Calendar days the leave covers, inclusive of both ends — the same count the
 * server computes for the report (`end_date - start_date + 1`) and the one the
 * web shows, so the figure on the app never contradicts either.
 */
export const countLeaveDays = (startDate: string | null, endDate: string | null) => {
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) return 0;

  return Math.round(
    (toLocalDate(endDate).getTime() - toLocalDate(startDate).getTime()) / 86_400_000,
  ) + 1;
};

/**
 * How the requested dates fall against the staff member's weekly shift.
 *
 * `workingDays` is advice shown while applying, not a stored figure: the server
 * stores and reports calendar days, so the app reports `totalDays` everywhere a
 * leave is listed and only breaks the dates down on the apply screen, where it
 * helps the staff member pick a tighter range.
 */
export type LeaveDayBreakdown = {
  totalDays: number;
  weeklyOffDays: number;
  workingDays: number;
};

export const describeLeaveDays = (
  startDate: string | null,
  endDate: string | null,
  schedule: ScheduleDayEntry[] | null | undefined,
): LeaveDayBreakdown => {
  const dates = isIsoDate(startDate) && isIsoDate(endDate) ? listDatesInRange(startDate, endDate) : [];
  const totalDays = dates.length;

  if (!schedule?.length) {
    return { totalDays, weeklyOffDays: 0, workingDays: totalDays };
  }

  const offByDay = new Map(schedule.map((day) => [String(day.day).toLowerCase(), day.isOff]));
  const weeklyOffDays = dates.filter((date) => {
    const dayKey = WEEK_DAY_BY_INDEX[toLocalDate(date).getDay()];

    return offByDay.get(dayKey) === true;
  }).length;

  return { totalDays, weeklyOffDays, workingDays: totalDays - weeklyOffDays };
};

/** A request still competing for the same dates. Rejected and cancelled ones do not. */
const BLOCKING_STATUSES: LeaveStatus[] = ["pending", "approved"];

export const isBlockingLeave = (status: string | LeaveStatus) =>
  BLOCKING_STATUSES.includes(toLeaveStatus(status));

/**
 * The pending or approved leave that already covers part of [startDate, endDate],
 * so a staff member is told before submitting instead of ending up with two
 * requests for one day. The server does not reject an overlap itself, so this is
 * a guard on the way in, not a guarantee — a leave added elsewhere in the same
 * moment still gets through.
 */
export const findOverlappingLeave = (
  leaves: LeaveEntry[],
  startDate: string,
  endDate: string,
  ignoreLeaveId?: string | null,
): LeaveEntry | undefined => {
  if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) return undefined;

  return leaves.find((leave) => {
    if (leave.id === ignoreLeaveId || !isBlockingLeave(leave.status)) return false;
    const leaveStart = (leave.startDate ?? "").slice(0, 10);
    const leaveEnd = (leave.endDate ?? "").slice(0, 10);
    if (!isIsoDate(leaveStart) || !isIsoDate(leaveEnd)) return false;

    return leaveStart <= endDate && startDate <= leaveEnd;
  });
};

/** A pending request is the staff member's own to withdraw; the rest are settled. */
export const canStaffCancelLeave = (leave: LeaveEntry) => toLeaveStatus(leave.status) === "pending";

/** Owner/manager decisions only apply to a pending request from the leaves table. */
export const canDecideLeave = (request: SalonLeaveRequest) =>
  request.isRequest && request.status === "pending" && Boolean(request.staffId);

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  approved: "Approved",
  cancelled: "Cancelled",
  pending: "Pending",
  rejected: "Rejected",
};
