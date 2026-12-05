/**
 * The four states a leave request moves through. `leave_type` and `status` are
 * free-text columns on the server, so every status read off the wire goes
 * through `toLeaveStatus` and anything unrecognised is treated as pending.
 */
export const LEAVE_STATUSES = ["pending", "approved", "rejected", "cancelled"] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const toLeaveStatus = (value: unknown): LeaveStatus => {
  const status = String(value ?? "").trim().toLowerCase();
  if (status === "approve" || status === "approved") return "approved";
  if (status === "reject" || status === "rejected") return "rejected";
  if (status === "cancel" || status === "cancelled" || status === "canceled") return "cancelled";
  return "pending";
};

export type LeaveEntry = {
  createdAt: string | null;
  endDate: string | null;
  id: string;
  notes: string | null;
  /** Why a manager rejected it. Only ever set on a rejected request. */
  rejectionReason: string | null;
  reason: string | null;
  staffId: string;
  startDate: string | null;
  status: string;
  type: string;
};

export type CreateLeaveRequest = {
  end_date: string;
  // Optional part-day times, "HH:MM". Omitted for a whole-day leave.
  end_time?: string;
  reason?: string;
  start_date: string;
  start_time?: string;
  leave_type: string;
};

// The times are deliberately not updatable: the server builds its UPDATE's SET
// clause from whatever keys the body carries, and staff_leaves has no time
// column, so sending one would fail the whole update rather than be ignored.
export type UpdateLeaveRequest = Partial<Omit<CreateLeaveRequest, "end_time" | "start_time">> & {
  // Sent with status: "rejected". The server drops the whole update if it has
  // no such column yet, so the caller retries without it - see decide().
  rejection_reason?: string;
  status?: string;
};

export type CreateLeaveResponse = {
  leave: LeaveEntry;
  message?: string;
  staffId: string;
};

export type UpdateLeaveResponse = CreateLeaveResponse & {
  recordId: string;
};

export type DeleteLeaveResponse = {
  message?: string;
  recordId: string;
  staffId: string;
};

/**
 * One row of the salon-wide leave list (`GET /staff/leaves/report`) — the same
 * source the web's Staff Leave Report reads, so Leave Management on the app and
 * the report on the web always agree.
 *
 * The endpoint unions two sources: the leaves table, and the days off set on
 * Scheduled Shifts. Rows from the second carry a schedule id, not a leave id,
 * so they can never be approved, rejected or cancelled — `isRequest` is false
 * for those and the UI shows them as records only.
 */
export type SalonLeaveRequest = {
  appliedDate: string | null;
  days: number;
  endDate: string | null;
  id: string;
  isRequest: boolean;
  leaveType: string;
  reason: string | null;
  rejectionReason: string | null;
  staffId: string;
  staffName: string;
  staffRole: string | null;
  startDate: string | null;
  status: LeaveStatus;
};

export type SalonLeaveQuery = {
  endDate?: string;
  startDate?: string;
};
