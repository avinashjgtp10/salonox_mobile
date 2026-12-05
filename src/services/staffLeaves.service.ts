import { api } from "@/services/api";
import { STAFF } from "@/services/api/endpoints";
import type { ApiResponse } from "@/types/auth";
import type {
  CreateLeaveRequest,
  CreateLeaveResponse,
  DeleteLeaveResponse,
  LeaveEntry,
  SalonLeaveQuery,
  SalonLeaveRequest,
  UpdateLeaveRequest,
  UpdateLeaveResponse,
} from "@/types/staffLeaves";
import { toLeaveStatus } from "@/types/staffLeaves";
import {
  asRecord,
  firstArray,
  firstValue,
  toSafeNumber,
  toSafeString,
  type UnknownRecord,
} from "@/utils/apiNormalize";

type LeaveListApiData =
  | UnknownRecord[]
  | {
      data?: UnknownRecord[] | null;
      items?: UnknownRecord[] | null;
      leaves?: UnknownRecord[] | null;
      rows?: UnknownRecord[] | null;
    };
type LeaveListApiResponse = ApiResponse<LeaveListApiData>;
type LeaveApiData =
  | UnknownRecord
  | {
      data?: UnknownRecord | null;
      leave?: UnknownRecord | null;
    };
type LeaveApiResponse = ApiResponse<LeaveApiData>;
type DeleteLeaveApiResponse = ApiResponse<unknown>;

const getLeaveArray = (payload: LeaveListApiData): UnknownRecord[] => {
  if (Array.isArray(payload)) {
    return payload.map(asRecord);
  }

  return firstArray(asRecord(payload), ["leaves", "items", "rows", "data"]);
};

const getLeaveFromEnvelope = (payload: LeaveApiData): UnknownRecord => {
  const record = asRecord(payload);
  const nested = firstValue(record, ["leave", "data"]);

  return nested !== undefined ? asRecord(nested) : record;
};

const normalizeLeave = (entry: UnknownRecord, staffId: string, index: number): LeaveEntry => ({
  createdAt: toSafeString(firstValue(entry, ["createdAt", "created_at"])) || null,
  endDate: toSafeString(firstValue(entry, ["endDate", "end_date"])) || null,
  id: toSafeString(firstValue(entry, ["id", "_id"]), `leave-${index}`),
  notes: toSafeString(firstValue(entry, ["notes"])) || null,
  reason: toSafeString(firstValue(entry, ["reason"])) || null,
  rejectionReason: toSafeString(firstValue(entry, ["rejection_reason", "rejectionReason", "reject_reason", "rejectReason"])) || null,
  staffId: toSafeString(firstValue(entry, ["staffId", "staff_id"]), staffId),
  startDate: toSafeString(firstValue(entry, ["startDate", "start_date"])) || null,
  status: toSafeString(firstValue(entry, ["status"]), "pending"),
  type: toSafeString(firstValue(entry, ["type", "leave_type", "leaveType"]), "General"),
});

/** Dates arrive as YYYY-MM-DD text; anything with a time part is trimmed to the day. */
const toDayString = (value: unknown): string | null => toSafeString(value).slice(0, 10) || null;

/**
 * A "dayoff" row is a Scheduled Shifts day off, synthesised by the report query
 * from staff_schedules — its id belongs to a schedule, not to a leave, so it
 * must never be sent to the leave update/delete endpoints.
 */
const normalizeSalonLeave = (entry: UnknownRecord, index: number): SalonLeaveRequest => {
  const leaveType = toSafeString(firstValue(entry, ["leave_type", "leaveType"]));

  return {
    appliedDate: toDayString(firstValue(entry, ["created_at", "createdAt"])),
    days: Math.max(0, Math.round(toSafeNumber(firstValue(entry, ["days"])))),
    endDate: toDayString(firstValue(entry, ["end_date", "endDate"])),
    id: toSafeString(firstValue(entry, ["id", "_id"]), `salon-leave-${index}`),
    isRequest: leaveType.trim().toLowerCase() !== "dayoff",
    leaveType: leaveType || "General",
    reason: toSafeString(firstValue(entry, ["reason"])) || null,
    rejectionReason: toSafeString(firstValue(entry, ["rejection_reason", "rejectionReason", "reject_reason", "rejectReason"])) || null,
    staffId: toSafeString(firstValue(entry, ["staff_id", "staffId"])),
    staffName: toSafeString(firstValue(entry, ["staff_name", "staffName"])),
    staffRole: toSafeString(firstValue(entry, ["staff_role", "staffRole"])) || null,
    startDate: toDayString(firstValue(entry, ["start_date", "startDate"])),
    status: toLeaveStatus(firstValue(entry, ["status"])),
  };
};

export const staffLeavesService = {
  /**
   * Every leave of the salon's staff, newest first. `start_date`/`end_date`
   * bound the window; the server returns a leave whenever it overlaps it, so a
   * leave that starts before the window still shows while it is running.
   */
  async getSalonLeaves(query: SalonLeaveQuery = {}): Promise<SalonLeaveRequest[]> {
    const params: Record<string, string> = {};
    if (query.startDate) params.start_date = query.startDate;
    if (query.endDate) params.end_date = query.endDate;

    const response = await api.get<LeaveListApiResponse>(STAFF.LEAVES_REPORT, { params });

    return getLeaveArray(response.data.data).map(normalizeSalonLeave);
  },

  async getLeaves(staffId: string): Promise<LeaveEntry[]> {
    const response = await api.get<LeaveListApiResponse>(STAFF.LEAVES(staffId));

    return getLeaveArray(response.data.data).map((entry, index) =>
      normalizeLeave(entry, staffId, index),
    );
  },

  async createLeave(staffId: string, payload: CreateLeaveRequest): Promise<CreateLeaveResponse> {
    const response = await api.post<LeaveApiResponse>(STAFF.LEAVES(staffId), payload);

    return {
      leave: normalizeLeave(getLeaveFromEnvelope(response.data.data), staffId, 0),
      message: response.data.message,
      staffId,
    };
  },

  async updateLeave(
    staffId: string,
    recordId: string,
    payload: UpdateLeaveRequest,
  ): Promise<UpdateLeaveResponse> {
    const response = await api.patch<LeaveApiResponse>(STAFF.LEAVE(staffId, recordId), payload);

    return {
      leave: normalizeLeave(getLeaveFromEnvelope(response.data.data), staffId, 0),
      message: response.data.message,
      recordId,
      staffId,
    };
  },

  async deleteLeave(staffId: string, recordId: string): Promise<DeleteLeaveResponse> {
    const response = await api.delete<DeleteLeaveApiResponse>(STAFF.LEAVE(staffId, recordId));

    return {
      message: response.data.message,
      recordId,
      staffId,
    };
  },
};
