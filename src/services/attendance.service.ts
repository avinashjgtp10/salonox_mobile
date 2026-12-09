import { scopeAttendanceToStaff } from "@/features/attendance/utils/attendanceMatching";
import { api } from "@/services/api";
import { attendanceDateKey, evaluateAttendanceCheckIn } from "@/features/attendance/utils/attendanceRules";
import { parseAttendanceDateTime } from "@/features/attendance/utils/attendanceStatus";
import { NO_STAFF_PRESENCE, type StaffPresence, type StaffPresenceState } from "@/features/attendance/utils/staffPresence";
import { ATTENDANCE, MOBILE_STAFF, STAFF } from "@/services/api/endpoints";
import type {
  AttendanceRecord,
  AttendanceRecordList,
  AttendanceSettings,
  AttendanceStatusKey,
  AttendanceSummary,
  AttendanceToday,
  CheckInRequest,
  CheckInResponse,
  CheckOutRequest,
  CheckOutResponse,
  ManualAttendanceStatus,
  MarkAttendanceRequest,
  MarkAttendanceResponse,
  UpdateAttendanceRequest,
  UpdateAttendanceResponse,
  UpdateAttendanceSettingsRequest,
  UpdateAttendanceSettingsResponse,
} from "@/types/attendance";
import type { ApiResponse } from "@/types/auth";
import {
  asRecord,
  firstArray,
  firstValue,
  toSafeNumber,
  toSafeString,
  type UnknownRecord,
} from "@/utils/apiNormalize";

const DEFAULT_DAILY_JOB_CAPACITY = 8;

/**
 * A punch's distance from the salon, in metres.
 *
 * Kept separate from toSafeNumber because that one falls back to 0, and a
 * distance of 0 is a real reading - standing in the doorway. Anything the
 * server could not measure has to stay null so the screen can say nothing
 * rather than claim the staff member was exactly on the spot. Negative values
 * are impossible and treated as absent.
 */
const toDistanceM = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : null;
};

const AVATAR_PALETTE = [
  { background: "#F2EFE9", color: "#726A63" },
  { background: "#F2EFE9", color: "#726A63" },
  { background: "#F2EFE9", color: "#726A63" },
  { background: "#F2EFE9", color: "#726A63" },
  { background: "#F2EFE9", color: "#726A63" },
] as const;

const getAvatarTone = (id: string) => {
  const hash = id.split("").reduce((total, character) => total + character.charCodeAt(0), 0);

  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
};

const getInitials = (name: string) => {
  const parts = name
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "ST"
  );
};

const toAttendanceStatusKey = (rawStatus: string): AttendanceStatusKey => {
  const normalized = rawStatus.toLowerCase().replace(/[\s-]+/g, "_");

  switch (normalized) {
    case "present":
      return "present";
    case "late":
      return "late";
    case "half_day":
    case "halfday":
      return "halfDay";
    case "absent":
      return "absent";
    case "on_leave":
      return "onLeave";
    case "not_marked":
    case "notmarked":
      return "notMarked";
    default:
      return "notMarked";
  }
};

const MANUAL_STATUS_TO_WIRE_VALUE: Record<ManualAttendanceStatus, string> = {
  absent: "absent",
  halfDay: "half_day",
  late: "late",
  onLeave: "on_leave",
  present: "present",
};

const toManualStatusWireValue = (status: ManualAttendanceStatus) => MANUAL_STATUS_TO_WIRE_VALUE[status];

type AttendanceRecordApiItem = UnknownRecord;

type AttendanceTodayApiData =
  | AttendanceRecordApiItem[]
  | {
      attendance?: AttendanceRecordApiItem[] | null;
      data?: AttendanceRecordApiItem[] | null;
      date?: string | null;
      summary?: UnknownRecord | null;
      items?: AttendanceRecordApiItem[] | null;
      records?: AttendanceRecordApiItem[] | null;
      rows?: AttendanceRecordApiItem[] | null;
      staff?: AttendanceRecordApiItem[] | null;
    };

type AttendanceSummaryApiData =
  | UnknownRecord
  | {
      data?: UnknownRecord | null;
      summary?: UnknownRecord | null;
    };

type AttendanceRecordEnvelope =
  | AttendanceRecordApiItem
  | {
      attendance?: AttendanceRecordApiItem | null;
      data?: AttendanceRecordApiItem | null;
      record?: AttendanceRecordApiItem | null;
    };

type AttendanceSettingsEnvelope =
  | UnknownRecord
  | {
      data?: UnknownRecord | null;
      settings?: UnknownRecord | null;
    };

type AttendanceTodayApiResponse = ApiResponse<AttendanceTodayApiData>;
type AttendanceSummaryApiResponse = ApiResponse<AttendanceSummaryApiData>;
type AttendanceRecordApiResponse = ApiResponse<AttendanceRecordEnvelope>;
type AttendanceSettingsApiResponse = ApiResponse<AttendanceSettingsEnvelope>;
type AttendanceListApiData =
  | AttendanceRecordApiItem[]
  | {
      attendance?: AttendanceRecordApiItem[] | null;
      data?: AttendanceRecordApiItem[] | null;
      items?: AttendanceRecordApiItem[] | null;
      pagination?: UnknownRecord | null;
      records?: AttendanceRecordApiItem[] | null;
      rows?: AttendanceRecordApiItem[] | null;
      staff?: AttendanceRecordApiItem[] | null;
      total?: number | string | null;
      total_count?: number | string | null;
    };
type AttendanceListApiResponse = ApiResponse<AttendanceListApiData>;

const getTodayArray = (payload: AttendanceTodayApiData) => {
  if (Array.isArray(payload)) {
    return payload.map(asRecord);
  }

  return firstArray(asRecord(payload), ["staff", "records", "attendance", "items", "rows", "data"]);
};

const getAttendanceListArray = (payload: AttendanceListApiData) => {
  if (Array.isArray(payload)) {
    return payload.map(asRecord);
  }

  return firstArray(asRecord(payload), ["items", "records", "attendance", "rows", "staff", "data"]);
};

const getAttendanceListTotal = (payload: AttendanceListApiData, fallback: number) => {
  if (Array.isArray(payload)) {
    return fallback;
  }

  const record = asRecord(payload);
  const pagination = asRecord(payload.pagination);

  return (
    toSafeNumber(firstValue(record, ["total", "total_count", "totalCount"])) ||
    toSafeNumber(firstValue(pagination, ["total", "total_count", "totalCount"])) ||
    fallback
  );
};

const getTodayDate = (payload: AttendanceTodayApiData) =>
  Array.isArray(payload) ? null : toSafeString(payload.date) || toSafeString(asRecord(payload.summary).date) || null;

const getSummaryRecord = (payload: AttendanceSummaryApiData): UnknownRecord => {
  const record = asRecord(payload);
  const nested = firstValue(record, ["summary", "data"]);

  return nested !== undefined ? asRecord(nested) : record;
};

const getRecordFromEnvelope = (payload: AttendanceRecordEnvelope): UnknownRecord => {
  const record = asRecord(payload);
  const nested = firstValue(record, ["record", "attendance", "data"]);

  return nested !== undefined ? asRecord(nested) : record;
};

export const normalizeAttendanceRecord = (entry: UnknownRecord): AttendanceRecord | null => {
  const recordId = toSafeString(firstValue(entry, ["id", "_id", "attendanceId", "attendance_id"]));

  const nestedStaff = asRecord(firstValue(entry, ["staff", "employee", "staffMember", "staff_member"]));
  const staffRefId = toSafeString(firstValue(nestedStaff, ["id", "_id", "staffId", "staff_id", "uuid"])) || null;
  const userId = toSafeString(firstValue(entry, ["userId", "user_id"])) || null;
  const employeeId = toSafeString(firstValue(entry, ["employeeId", "employee_id", "employeeCode", "employee_code"])) || null;

  const explicitStaffId = toSafeString(firstValue(entry, ["staffId", "staff_id"]));
  const staffId = explicitStaffId || staffRefId || userId || employeeId || recordId;

  if (!staffId) {
    return null;
  }

  // /attendance/today returns a row for EVERY active staff member, with
  // `attendance_id: null` for anyone who has no attendance row yet — someone who
  // simply has not checked in, or who is off today. Dropping those entries lost
  // the `is_off_day` and "not marked" information they carry, so the dashboard
  // showed "Not Marked" for a staff member the owner had marked off. A staff id
  // is enough to identify the row; the id is only synthetic until they punch in,
  // and the edit action is unreachable without a real check-in time.
  const id = recordId || `staff:${staffId}`;

  const staffName = toSafeString(
    firstValue(entry, ["staffName", "staff_name", "name", "fullName", "full_name"]),
    "Staff Member",
  );
  const rawStatus = toSafeString(firstValue(entry, ["status", "attendanceStatus", "attendance_status"]));
  const checkInTime =
    toSafeString(
      firstValue(entry, ["checkInTime", "check_in_time", "check_in", "checkedInAt", "checked_in_at"]),
    ) || null;
  const checkOutTime =
    toSafeString(
      firstValue(entry, ["checkOutTime", "check_out_time", "check_out", "checkedOutAt", "checked_out_at"]),
    ) || null;
  const hoursWorkedRaw = firstValue(entry, ["hoursWorked", "hours_worked"]);
  const start = parseAttendanceDateTime(checkInTime), end = parseAttendanceDateTime(checkOutTime);
  const activity = typeof entry.current_status === "string" && Array.isArray(entry.sessions)
    ? entry as unknown as import("@/types/attendance").AttendanceActivity : undefined;
  const hoursWorked = activity ? activity.total_worked_seconds / 3600
    : hoursWorkedRaw != null ? toSafeNumber(hoursWorkedRaw)
    : start && end && end.getTime() >= start.getTime() ? Number(((end.getTime() - start.getTime()) / 3600000).toFixed(2)) : null;
  const scheduledHoursRaw = firstValue(entry, ["scheduledHours", "scheduled_hours"]);
  const scheduledHours = scheduledHoursRaw !== undefined ? toSafeNumber(scheduledHoursRaw) : null;
  const jobsToday = toSafeNumber(
    firstValue(entry, ["jobsToday", "jobs_today", "todayAppointments", "today_appointments", "appointmentsCount", "appointments_count"]),
  );
  const totalSlots =
    toSafeNumber(
      firstValue(entry, ["totalSlots", "total_slots", "dailyCapacity", "daily_capacity", "slotsTotal", "slots_total"]),
    ) || DEFAULT_DAILY_JOB_CAPACITY;
  const slotsRemaining =
    toSafeNumber(firstValue(entry, ["slotsRemaining", "slots_remaining", "remainingSlots", "remaining_slots"])) ||
    Math.max(0, totalSlots - jobsToday);
  const avatarTone = getAvatarTone(staffId);

  // Earlier days this person checked in on and never checked out of. The owner's
  // "Check out all previous days" action closes them; the web reads the same
  // `previous_incomplete` array off this endpoint.
  const previousIncompleteRaw = firstValue(entry, ["previousIncomplete", "previous_incomplete"]);
  const previousIncomplete = Array.isArray(previousIncompleteRaw)
    ? previousIncompleteRaw
        .map((item) => {
          const session = asRecord(item);
          const attendanceId = toSafeString(firstValue(session, ["attendanceId", "attendance_id"]));
          const checkIn = toSafeString(firstValue(session, ["checkIn", "check_in"]));
          const date = toSafeString(firstValue(session, ["date"]));
          if (!attendanceId || !checkIn || !date) return null;
          const breakRecord = asRecord(firstValue(session, ["openBreak", "open_break"]));
          const breakId = toSafeString(firstValue(breakRecord, ["id"]));
          const breakStart = toSafeString(firstValue(breakRecord, ["actualStart", "actual_start"]));
          return {
            attendanceId,
            checkIn,
            date,
            openBreak: breakId && breakStart ? { actualStart: breakStart, id: breakId } : null,
          };
        })
        .filter((session): session is NonNullable<typeof session> => session !== null)
    : [];

  return {
    previousIncomplete,
    activity,
    avatarBg: avatarTone.background,
    avatarColor: avatarTone.color,
    checkInTime,
    checkOutTime,
    checkInLocation: toSafeString(firstValue(entry, ["checkInLocation", "check_in_location"])) || null,
    checkOutLocation: toSafeString(firstValue(entry, ["checkOutLocation", "check_out_location"])) || null,
    checkInDistanceM: toDistanceM(firstValue(entry, ["checkInDistanceM", "check_in_distance_m"])),
    checkOutDistanceM: toDistanceM(firstValue(entry, ["checkOutDistanceM", "check_out_distance_m"])),
    date: attendanceDateKey(
      toSafeString(
        firstValue(entry, ["date", "attendanceDate", "attendance_date", "markedDate", "marked_date"]),
      )),
    employeeId,
    hoursWorked,
    id,
    initials: getInitials(staffName),
    isOffDay: firstValue(entry, ["isOffDay", "is_off_day"]) === true,
    jobsToday,
    rawStatus,
    scheduledHours,
    slotsRemaining,
    staffId,
    staffName,
    staffRefId,
    statusKey: toAttendanceStatusKey(rawStatus),
    totalSlots,
    updatedAt: toSafeString(firstValue(entry, ["updatedAt", "updated_at"])) || null,
    userId,
  };
};

const normalizeAttendanceSummary = (entry: UnknownRecord): AttendanceSummary => ({
  absent: toSafeNumber(firstValue(entry, ["absent"])),
  date: toSafeString(firstValue(entry, ["date"])) || null,
  halfDay: toSafeNumber(firstValue(entry, ["halfDay", "half_day"])),
  late: toSafeNumber(firstValue(entry, ["late"])),
  onLeave: toSafeNumber(firstValue(entry, ["onLeave", "on_leave"])),
  present: toSafeNumber(firstValue(entry, ["present"])),
  total: toSafeNumber(firstValue(entry, ["total", "totalStaff", "total_staff"])),
});

const getSettingsFromEnvelope = (payload: AttendanceSettingsEnvelope): UnknownRecord => {
  const record = asRecord(payload);
  const nested = firstValue(record, ["settings", "data"]);

  return nested !== undefined ? asRecord(nested) : record;
};

const normalizeAttendanceSettings = (entry: UnknownRecord): AttendanceSettings => ({
  requireCheckinForVisibility: entry.require_checkin_for_visibility === true,
  active: entry.active === true,
  thresholdHours: toSafeNumber(entry.threshold_hours ?? 2),
  minFullDayHours: toSafeNumber(entry.min_full_day_hours ?? 7),
  halfDayDeductionAmount: toSafeNumber(entry.half_day_deduction_amount),
  attendanceBonus: toSafeNumber(entry.attendance_bonus),
  commissionThresholdDays: toSafeNumber(entry.commission_threshold_days),
  staffScope: entry.staff_scope === "selected" ? "selected" : "all",
  selectedStaffIds: Array.isArray(entry.selected_staff_ids) ? entry.selected_staff_ids.map(String) : [],
  gracePeriodMinutes: toSafeNumber(firstValue(entry, ["grace_minutes", "gracePeriodMinutes", "grace_period_minutes", "grace_period"])),
  halfDayThresholdMinutes: entry.min_half_day_hours !== undefined ? toSafeNumber(entry.min_half_day_hours) * 60 : toSafeNumber(
    firstValue(entry, [
      "halfDayThresholdMinutes",
      "half_day_threshold_minutes",
      "half_day_threshold",
    ]),
  ),
  lateThresholdMinutes: toSafeNumber(
    firstValue(entry, ["grace_minutes", "lateThresholdMinutes", "late_threshold_minutes", "late_threshold"]),
  ),
  updatedAt: toSafeString(firstValue(entry, ["updatedAt", "updated_at"])) || null,
  workEndTime: toSafeString(firstValue(entry, ["shift_end", "workEndTime", "work_end_time"])) || null,
  workStartTime: toSafeString(firstValue(entry, ["shift_start", "workStartTime", "work_start_time"])) || null,
});

const appendCoordinates = (
  requestBody: Record<string, number | string>,
  payload: unknown,
) => {
  const coordinates = asRecord(payload);
  const latitude = coordinates.latitude;
  const longitude = coordinates.longitude;

  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return;
  }

  requestBody.latitude = latitude;
  requestBody.longitude = longitude;
  requestBody.lat = latitude;
  requestBody.lng = longitude;
};

export type AttendanceTimeEdit = {
  id: string; editor: string; edited_at: string;
  old_in: string | null; new_in: string | null; old_out: string | null; new_out: string | null;
};

export const attendanceService = {
  async getCorrectionRecords(date: string) {
    const { data } = await api.get<ApiResponse<UnknownRecord[]>>("/attendance/corrections", { params: { date } });
    return data.data.map(normalizeAttendanceRecord).filter((row): row is AttendanceRecord => row !== null);
  },
  async getEditHistory(id: string) {
    const { data } = await api.get<ApiResponse<AttendanceTimeEdit[]>>(ATTENDANCE.RECORD(id) + "/edit-history");
    return data.data;
  },
  /**
   * Today's check-in state per staff, for hiding not-checked-in staff on the
   * Calendar (web: useStaffPresence). Never throws — on any failure presence is
   * "disabled" so nobody is wrongly hidden.
   */
  async getStaffPresence(): Promise<StaffPresence> {
    try {
      const response = await api.get<ApiResponse<UnknownRecord>>(ATTENDANCE.STAFF_PRESENCE);
      const body = asRecord(response.data.data);
      const byStaffId: StaffPresence["byStaffId"] = {};
      firstArray(body, ["staff"]).forEach((row) => {
        const staffId = toSafeString(row.staff_id);
        if (staffId) byStaffId[staffId] = toSafeString(row.state, "not_checked_in") as StaffPresenceState;
      });
      const breaks: StaffPresence["breaks"] = {};
      firstArray(body, ["breaks"]).forEach((row) => {
        const staffId = toSafeString(row.staff_id);
        const since = toSafeString(row.since);
        const until = toSafeString(row.until);
        if (staffId && since && until) breaks[staffId] = { since, until };
      });

      return { breaks, byStaffId, enabled: body.enabled === true };
    } catch {
      return NO_STAFF_PRESENCE;
    }
  },
  async getSettings(): Promise<AttendanceSettings> {
    const response = await api.get<AttendanceSettingsApiResponse>(ATTENDANCE.SETTINGS);
    return normalizeAttendanceSettings(getSettingsFromEnvelope(response.data.data));
  },
  /**
   * Closes one earlier day that has a check-in and no check-out, at the given
   * time on that day's own date. Same endpoint and same server-side checks the
   * web's Attendance page uses, so an unfinished break or a time before the
   * check-in is rejected here too rather than forced through.
   */
  async completeCheckout(attendanceId: string, checkOutIso: string): Promise<void> {
    await api.post(ATTENDANCE.COMPLETE_CHECKOUT(attendanceId), { check_out: checkOutIso });
  },
  async exportCSV(year: number, month: number): Promise<string> {
    const response = await api.get<string>(ATTENDANCE.EXPORT, { params: { year, month }, responseType: "text" });
    return response.data;
  },
  async checkIn(payload: CheckInRequest): Promise<CheckInResponse> {
    const timestamp = payload.checkInTime ?? new Date().toISOString();
    const [settings, schedule] = await Promise.all([
      attendanceService.getSettings(), api.get<ApiResponse<UnknownRecord[]>>(STAFF.SCHEDULED(payload.staffId)),
    ]);
    const shifts = schedule.data.data.map(item => ({
      date: toSafeString(item.date) || null, dayOfWeek: toSafeNumber(item.day_of_week),
      isAvailable: item.is_available === true, startTime: toSafeString(item.start_time) || null,
    }));
    const requestBody: Record<string, number | string> = {
      staff_id: payload.staffId,
      check_in: timestamp,
      status: toManualStatusWireValue(evaluateAttendanceCheckIn(settings, shifts, payload.staffId, timestamp)),
    };

    if (payload.checkInTime !== undefined) {
      requestBody.check_in = payload.checkInTime;
    }

    if (payload.notes !== undefined) {
      requestBody.note = payload.notes;
    }

    appendCoordinates(requestBody, payload);

    if (payload.location?.trim()) {
      requestBody.location = payload.location.trim();
    }

    const response = await api.post<AttendanceRecordApiResponse>(ATTENDANCE.CHECK_IN, requestBody);
    const record = normalizeAttendanceRecord(getRecordFromEnvelope(response.data.data));

    return {
      message: response.data.message,
      record,
    };
  },

  async checkOut(payload: CheckOutRequest): Promise<CheckOutResponse> {
    const requestBody: Record<string, number | string> = {
      staff_id: payload.staffId,
      staffId: payload.staffId,
    };

    if (payload.checkOutTime !== undefined) {
      requestBody.check_out = payload.checkOutTime;
    }

    if (payload.notes !== undefined) {
      requestBody.note = payload.notes;
    }

    appendCoordinates(requestBody, payload);

    if (payload.location?.trim()) {
      requestBody.location = payload.location.trim();
    }

    const response = await api.post<AttendanceRecordApiResponse>(ATTENDANCE.CHECK_OUT, requestBody);
    const record = normalizeAttendanceRecord(getRecordFromEnvelope(response.data.data));

    return {
      message: response.data.message,
      record,
    };
  },

  async getSummary(salonId?: string | null, date?: string): Promise<AttendanceSummary> {
    const response = await api.get<AttendanceSummaryApiResponse>(ATTENDANCE.SUMMARY, {
      params: {
        ...(salonId ? { salon_id: salonId } : {}),
        ...(date ? { date } : {}),
      },
    });

    return normalizeAttendanceSummary(getSummaryRecord(response.data.data));
  },

  // `self: true` (staff app) reads the staff member's own attendance from the
  // mobile staff API and reshapes it like /attendance/today's staff response.
  async getToday(salonId?: string | null, date?: string, options: { self?: boolean } = {}): Promise<AttendanceToday> {
    let payload: AttendanceTodayApiData;
    let selfId: string | undefined;
    if (options.self) {
      const response = await api.get<ApiResponse<UnknownRecord>>(MOBILE_STAFF.ATTENDANCE, {
        params: date ? { start_date: date, end_date: date } : undefined,
      });
      const data = asRecord(response.data.data);
      const self = asRecord(data.self_attendance);
      const recordDate = toSafeString(self.date);
      const selectedDate = date || toSafeString(self.today_date) || recordDate;
      const staffId = toSafeString(self.staff_id);
      if (!staffId) throw new Error("Unable to load your attendance.");
      selfId = staffId;
      let rows = self.record && selectedDate === recordDate ? [asRecord(self.record)] : [];
      if (date && !rows.length) {
        const history = asRecord(data.history);
        if (!Array.isArray(history.items)) throw new Error("Attendance history is unavailable.");
        rows = history.items.map(asRecord).filter(row => toSafeString(row.staff_id) === staffId);
      }
      payload = { date: selectedDate, records: rows.map(row => ({ ...row, date: selectedDate, staff_id: staffId })) };
    } else {
      const response = await api.get<AttendanceTodayApiResponse>(ATTENDANCE.TODAY, {
        params: {
          ...(salonId ? { salon_id: salonId } : {}),
          ...(date ? { date } : {}),
        },
      });
      payload = response.data.data;
    }
    const apiRecords = getTodayArray(payload);
    const records = apiRecords
      .map(normalizeAttendanceRecord)
      .filter((record): record is AttendanceRecord => record !== null);

    const today = {
      date: getTodayDate(payload),
      records,
      summary: Array.isArray(payload)
        ? null
        : normalizeAttendanceSummary(getSummaryRecord(asRecord(payload))),
    };
    return selfId ? scopeAttendanceToStaff(today, { id: selfId, name: "" }) : today;
  },

  async getSelfHistory(startDate: string, endDate: string, staffId: string) {
    const records: AttendanceRecord[] = [];
    let page = 1;
    let pages = 1;
    do {
      const response = await api.get<ApiResponse<UnknownRecord>>(MOBILE_STAFF.ATTENDANCE, {
        params: { start_date: startDate, end_date: endDate, page, limit: 100 },
      });
      const data = asRecord(response.data.data);
      const history = asRecord(data.history);
      if (asRecord(data.self_attendance).staff_id !== staffId || !Array.isArray(history.items)) {
        throw new Error("Attendance history is unavailable.");
      }
      for (const item of history.items) {
        const record = normalizeAttendanceRecord(asRecord(item));
        if (record?.staffId === staffId && record.date && record.date >= startDate && record.date <= endDate) {
          records.push(record);
        }
      }
      pages = toSafeNumber(asRecord(history.pagination).total_pages) || 1;
      page++;
    } while (page <= pages);
    return records;
  },
  async getMonthly(year: number, month: number, salonId?: string | null): Promise<AttendanceRecordList> {
    const response = await api.get<AttendanceListApiResponse>(ATTENDANCE.MONTHLY, {
      params: {
        month,
        ...(salonId ? { salon_id: salonId } : {}),
        year,
      },
    });
    const apiRecords = getAttendanceListArray(response.data.data);
    const records = apiRecords
      .map(normalizeAttendanceRecord)
      .filter((record): record is AttendanceRecord => record !== null);

    return {
      records,
      total: getAttendanceListTotal(response.data.data, records.length),
    };
  },

  async getRange(
    startDate: string,
    endDate: string,
    salonId?: string | null,
  ): Promise<AttendanceRecordList> {
    const response = await api.get<AttendanceListApiResponse>(ATTENDANCE.RANGE, {
      params: {
        end_date: endDate,
        ...(salonId ? { salon_id: salonId } : {}),
        start_date: startDate,
      },
    });
    const apiRecords = getAttendanceListArray(response.data.data);
    const records = apiRecords
      .map(normalizeAttendanceRecord)
      .filter((record): record is AttendanceRecord => record !== null);

    return {
      records,
      total: getAttendanceListTotal(response.data.data, records.length),
    };
  },

  async getForStaff(
    staffId: string,
    options: {
      endDate?: string;
      limit?: number;
      page?: number;
      salonId?: string | null;
      startDate?: string;
    } = {},
  ): Promise<AttendanceRecordList> {
    const response = await api.get<AttendanceListApiResponse>(ATTENDANCE.STAFF(staffId), {
      params: {
        ...(options.endDate ? { end_date: options.endDate } : {}),
        ...(options.limit ? { limit: options.limit } : {}),
        ...(options.page ? { page: options.page } : {}),
        ...(options.salonId ? { salon_id: options.salonId } : {}),
        ...(options.startDate ? { start_date: options.startDate } : {}),
      },
    });
    const apiRecords = getAttendanceListArray(response.data.data);
    const records = apiRecords
      .map(normalizeAttendanceRecord)
      .filter((record): record is AttendanceRecord => record !== null);

    return {
      records,
      total: getAttendanceListTotal(response.data.data, records.length),
    };
  },

  async markAttendance(payload: MarkAttendanceRequest): Promise<MarkAttendanceResponse> {

    const requestBody: Record<string, string> = {
      staff_id: payload.staffId,
      status: toManualStatusWireValue(payload.status),
    };

    if (payload.date !== undefined) {
      requestBody.date = payload.date;
    }

    if (payload.notes !== undefined) {
      requestBody.note = payload.notes;
    }

    const response = await api.post<AttendanceRecordApiResponse>(ATTENDANCE.MARK, requestBody);
    const record = normalizeAttendanceRecord(getRecordFromEnvelope(response.data.data));

    return {
      message: response.data.message,
      record,
    };
  },

  async updateAttendance(
    attendanceId: string,
    updates: UpdateAttendanceRequest,
  ): Promise<UpdateAttendanceResponse> {
    const requestBody: Record<string, string> = {};

    if (updates.status !== undefined) {
      requestBody.status = toManualStatusWireValue(updates.status);
    }

    if (updates.checkInTime !== undefined) {
      requestBody.check_in = updates.checkInTime;
    }

    if (updates.checkOutTime !== undefined) {
      requestBody.check_out = updates.checkOutTime;
    }

    if (updates.notes !== undefined) {
      requestBody.note = updates.notes;
    }

    const url = ATTENDANCE.RECORD(attendanceId);

    const response = await api.patch<AttendanceRecordApiResponse>(url, requestBody);
    const record = normalizeAttendanceRecord(getRecordFromEnvelope(response.data.data));

    return {
      message: response.data.message,
      record,
    };
  },

  async updateSettings(
    updates: UpdateAttendanceSettingsRequest,
  ): Promise<UpdateAttendanceSettingsResponse> {
    const requestBody: Record<string, number | string | boolean | string[]> = {};
    if (updates.requireCheckinForVisibility !== undefined) {
      requestBody.require_checkin_for_visibility = updates.requireCheckinForVisibility;
    }

    if (updates.workStartTime !== undefined) {
      requestBody.shift_start = updates.workStartTime;
    }

    if (updates.workEndTime !== undefined) {
      requestBody.shift_end = updates.workEndTime;
    }

    if (updates.gracePeriodMinutes !== undefined) {
      requestBody.grace_minutes = updates.gracePeriodMinutes;
    }

    if (updates.halfDayThresholdMinutes !== undefined) {
      requestBody.min_half_day_hours = updates.halfDayThresholdMinutes / 60;
    }

    if (updates.lateThresholdMinutes !== undefined) {
      if (updates.gracePeriodMinutes === undefined) requestBody.grace_minutes = updates.lateThresholdMinutes;
    }

    const fields = { active: "active", thresholdHours: "threshold_hours", minFullDayHours: "min_full_day_hours", halfDayDeductionAmount: "half_day_deduction_amount", attendanceBonus: "attendance_bonus", commissionThresholdDays: "commission_threshold_days", staffScope: "staff_scope", selectedStaffIds: "selected_staff_ids" } as const;
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      if (updates[key] !== undefined) requestBody[fields[key]] = updates[key]!;
    }
    const response = await api.put<AttendanceSettingsApiResponse>(ATTENDANCE.SETTINGS, requestBody);

    return {
      message: response.data.message,
      settings: normalizeAttendanceSettings(getSettingsFromEnvelope(response.data.data)),
    };
  },
};
