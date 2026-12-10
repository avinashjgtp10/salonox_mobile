import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { getApiErrorMessage } from "@/services/api";
import { staffLeavesService } from "@/services/staffLeaves.service";
import { updateLeaveThunk } from "@/middleware/staff/staffLeaves.thunk";
import { useAppDispatch } from "@/store/hooks";
import type { LeaveStatus, SalonLeaveRequest } from "@/types/staffLeaves";
import { getLeaveTypeLabel, isPaidLeaveType } from "@/features/leaves/constants/leaveTypes";
import { canDecideLeave } from "@/features/leaves/utils/leaveRules";
import { getDateRangePreset } from "@/utils/dateRangePresets";

export type LeaveFilters = {
  endDate: string;
  leaveTypes: string[];
  search: string;
  staffIds: string[];
  startDate: string;
  statuses: LeaveStatus[];
};

export type LeaveSummary = {
  approved: number;
  cancelled: number;
  paid: number;
  pending: number;
  rejected: number;
  total: number;
  unclassified: number;
  unpaid: number;
};

/**
 * The screen opens on this calendar month, with no status or staff filter, so
 * the list and the summary cards start on the month being worked in. The whole
 * history is fetched either way and the range is applied in memory, so widening
 * it to All time costs nothing.
 */
export const createDefaultLeaveFilters = (): LeaveFilters => {
  const month = getDateRangePreset("this_month");

  return {
    endDate: month.endDate,
    leaveTypes: [],
    search: "",
    staffIds: [],
    startDate: month.startDate,
    statuses: [],
  };
};

/** Whether anything has been narrowed past the opening state, so "Clear filters" is worth offering. */
export const isDefaultLeaveFilters = (filters: LeaveFilters) => {
  const month = getDateRangePreset("this_month");

  return filters.startDate === month.startDate
    && filters.endDate === month.endDate
    && filters.leaveTypes.length === 0
    && filters.staffIds.length === 0
    && filters.statuses.length === 0
    && filters.search.trim().length === 0;
};

/**
 * Salon-wide leave requests for Leave Management: one fetch of the whole
 * history, with date range / staff / type / status / search all applied in
 * memory, so changing a filter never re-hits the server and the summary cards
 * always count exactly the rows on screen.
 */
export function useSalonLeaveRequests() {
  const dispatch = useAppDispatch();
  const [filters, setFilters] = useState<LeaveFilters>(createDefaultLeaveFilters);
  const [requests, setRequests] = useState<SalonLeaveRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  // Guards a slow response from an earlier window overwriting a newer one.
  const requestSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => () => { mounted.current = false; }, []);

  /**
   * One fetch of the salon's whole leave history; the date range is applied in
   * memory afterwards, against the very `startDate`/`endDate` strings the rows
   * display. Letting the server filter by date instead made a preset like Today
   * disagree with the dates on screen, because the endpoint compares its own
   * `start_date::date`/`end_date::date` casts, and a request shown as today's
   * could still fall outside a start_date=end_date=today window. Filtering here
   * keeps the range, the list and the summary cards reading the same values.
   */
  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);

    try {
      const rows = await staffLeavesService.getSalonLeaves();
      if (!mounted.current || seq !== requestSeq.current) return;
      setRequests(rows);
      setLoaded(true);
    } catch (err) {
      if (!mounted.current || seq !== requestSeq.current) return;
      setError(getApiErrorMessage(err));
    } finally {
      if (mounted.current && seq === requestSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  /**
   * Writes a decision on one request. The leave endpoints are per staff member,
   * so the row's own staffId is used; a Scheduled Shifts day off carries a
   * schedule id instead of a leave id and is refused before any call is made.
   */
  const decide = useCallback(
    async (
      request: SalonLeaveRequest,
      status: Extract<LeaveStatus, "approved" | "rejected" | "cancelled">,
      rejectionReason?: string,
    ) => {
      if (!request.isRequest || !request.staffId) {
        return { message: "This record comes from Scheduled Shifts, so it cannot be approved or rejected here.", ok: false };
      }

      const staffId = request.staffId;
      const reason = status === "rejected" ? rejectionReason?.trim() : undefined;
      setDecidingId(request.id);
      try {
        let action = await dispatch(
          updateLeaveThunk({
            recordId: request.id,
            staffId,
            updates: reason ? { rejection_reason: reason, status } : { status },
          }),
        );

        // Before the rejection_reason column exists the server builds its UPDATE
        // from whatever keys it is sent, so the unknown one fails the whole
        // decision with a 5xx. Retrying without it keeps rejecting working on an
        // older server; once the column is there this is never reached and can go.
        //
        // Only on a 5xx: a 4xx means the server understood and refused on purpose
        // - including "a reason is required" - and stripping the reason to retry
        // would turn a storage problem into that exact complaint, about a reason
        // the manager did in fact give.
        let reasonStored = Boolean(reason);
        const firstFailure = updateLeaveThunk.rejected.match(action) ? action.payload : null;
        if (reason && firstFailure && (firstFailure.status ?? 0) >= 500) {
          reasonStored = false;
          action = await dispatch(updateLeaveThunk({ recordId: request.id, staffId, updates: { status } }));
        }

        if (updateLeaveThunk.rejected.match(action)) {
          // The first failure is the real one; a retry can only fail for a
          // reason that follows from having dropped the field.
          const message = firstFailure?.message ?? action.payload?.message;
          return { message: message ?? "Something went wrong. Please try again.", ok: false };
        }

        if (mounted.current) {
          setRequests((current) =>
            current.map((row) =>
              // Only shown once the server actually kept it: a reason the
              // fallback dropped would otherwise read as saved until a refresh.
              row.id === request.id
                ? { ...row, rejectionReason: reasonStored ? reason ?? null : row.rejectionReason, status }
                : row,
            ),
          );
        }

        return { ok: true };
      } finally {
        if (mounted.current) setDecidingId(null);
      }
    },
    [dispatch],
  );

  const staffOptions = useMemo(
    () => [...new Map(
      requests
        .filter((row) => row.staffId)
        .map((row) => [row.staffId, { id: row.staffId, label: row.staffName || "Unnamed" }]),
    ).values()].sort((left, right) => left.label.localeCompare(right.label)),
    [requests],
  );

  const leaveTypeOptions = useMemo(
    () => [...new Map(
      requests.map((row) => [
        row.leaveType.toLowerCase(),
        { id: row.leaveType.toLowerCase(), label: getLeaveTypeLabel(row.leaveType) },
      ]),
    ).values()].sort((left, right) => left.label.localeCompare(right.label)),
    [requests],
  );

  const visibleRequests = useMemo(() => {
    const search = filters.search.trim().toLowerCase();

    return requests.filter((row) => {
      // A leave is in range when it overlaps it at all, so one that started
      // before the range and is still running counts as today's leave.
      if (filters.startDate && row.endDate && row.endDate < filters.startDate) return false;
      if (filters.endDate && row.startDate && row.startDate > filters.endDate) return false;
      if (filters.staffIds.length && !filters.staffIds.includes(row.staffId)) return false;
      if (filters.leaveTypes.length && !filters.leaveTypes.includes(row.leaveType.toLowerCase())) return false;
      if (filters.statuses.length && !filters.statuses.includes(row.status)) return false;
      if (!search) return true;

      return [row.staffName, row.staffRole, row.reason, getLeaveTypeLabel(row.leaveType)]
        .some((value) => String(value ?? "").toLowerCase().includes(search));
    });
  }, [filters.endDate, filters.leaveTypes, filters.search, filters.staffIds, filters.startDate, filters.statuses, requests]);

  const summary = useMemo<LeaveSummary>(() => {
    const counted = (status: LeaveStatus) => visibleRequests.filter((row) => row.status === status).length;
    const paidness = visibleRequests.map((row) => isPaidLeaveType(row.leaveType));

    return {
      approved: counted("approved"),
      cancelled: counted("cancelled"),
      paid: paidness.filter((value) => value === true).length,
      pending: counted("pending"),
      rejected: counted("rejected"),
      total: visibleRequests.length,
      unclassified: paidness.filter((value) => value === null).length,
      unpaid: paidness.filter((value) => value === false).length,
    };
  }, [visibleRequests]);

  const pendingCount = useMemo(
    () => requests.filter((row) => canDecideLeave(row)).length,
    [requests],
  );

  return {
    decide,
    decidingId,
    error,
    filters,
    leaveTypeOptions,
    loaded,
    loading,
    pendingCount,
    refresh: load,
    requests,
    setFilters,
    staffOptions,
    summary,
    visibleRequests,
  };
}
