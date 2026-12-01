import { api, CHECKOUT_REQUEST_TIMEOUT_MS } from "@/services/api";
import { MOBILE_STAFF } from "@/services/api/endpoints";
import { getAttendanceLocation, toAttendanceLocationBody } from "@/services/attendanceLocation";
import type { ApiResponse } from "@/types/auth";
import type { AttendanceActivity, StartBreakRequest } from "@/types/attendance";

export type StaffSelfAttendance = Partial<AttendanceActivity> & {
  received_at?: number;
  staff_id: string; date: string; server_time: string;
  today_date?: string;
  pending_checkout?: { attendance_id: string; date: string; check_in: string | null; scheduled_end: string | null; blocked_reason: string | null } | null;
  pending_checkouts?: { attendance_id: string; date: string; check_in: string | null; scheduled_end: string | null; blocked_reason: string | null }[];
  shift_start: string | null; shift_end: string | null; reminder_at: string | null;
  can_check_in: boolean; blocked_reason: string | null; checked_in: boolean;
  record: Partial<AttendanceActivity> & {
    id?: string;
    check_in: string | null; check_out: string | null; status: string;
    check_in_location?: string | null; check_out_location?: string | null;
  } | null;
};
type SelfAttendanceResponse = ApiResponse<{ self_attendance?: StaffSelfAttendance }>;

function readState(payload: SelfAttendanceResponse | undefined): StaffSelfAttendance {
  const state = payload?.data?.self_attendance;
  if (!state || typeof state.checked_in !== "boolean" || typeof state.can_check_in !== "boolean" || !state.staff_id) {
    throw new Error("The server did not return your check-in status. Please refresh attendance or contact your manager.");
  }
  return { ...state, received_at: Date.now() };
}
async function getState(): Promise<StaffSelfAttendance> {
  const response = await api.get<SelfAttendanceResponse>(MOBILE_STAFF.ATTENDANCE);
  return readState(response.data);
}
// A punch runs a serialized transaction on the server and often takes longer than
// the default 15s, so it gets the same long timeout as POS checkout.
const PUNCH_CONFIG = { timeout: CHECKOUT_REQUEST_TIMEOUT_MS };
// Check-in/out return the updated attendance state, so no follow-up fetch is needed.
export const staffSelfAttendanceService = {
  get: getState,
  async startBreak(body: StartBreakRequest) {
    const response = await api.post<SelfAttendanceResponse>(MOBILE_STAFF.START_BREAK, body, PUNCH_CONFIG);
    return readState(response.data);
  },
  async checkIn(time?: string) {
    const response = await api.post<SelfAttendanceResponse>(MOBILE_STAFF.CHECK_IN, { ...toAttendanceLocationBody(await getAttendanceLocation()), punch_time: time }, PUNCH_CONFIG);
    return readState(response.data);
  },
  async checkOut(pendingAttendanceId?: string, time?: string) {
    const body = pendingAttendanceId ? { pending_attendance_id: pendingAttendanceId } : { ...toAttendanceLocationBody(await getAttendanceLocation()), punch_time: time };
    const response = await api.post<SelfAttendanceResponse>(MOBILE_STAFF.CHECK_OUT, body, PUNCH_CONFIG);
    return readState(response.data);
  },
  async bulkCheckOut(attendanceIds: string[]) {
    const response = await api.post<SelfAttendanceResponse>(MOBILE_STAFF.BULK_CHECK_OUT, { attendance_ids: attendanceIds }, PUNCH_CONFIG);
    return readState(response.data);
  },
};
