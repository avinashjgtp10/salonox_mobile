import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useIsFocused } from "@react-navigation/native";

import { getApprovedLeaveForDate } from "@/features/staff/utils/staffLeaveStatus";
import { useAppForeground } from "@/hooks/useAppForeground";
import { staffLeavesService } from "@/services/staffLeaves.service";
import { useAppSelector } from "@/store/hooks";
import { selectActiveBranchId } from "@/store/branch/branch.slice";
import type { LeaveEntry, SalonLeaveRequest } from "@/types/staffLeaves";

/**
 * A report row as a leave entry. Every field is carried over from the row, so
 * nothing about the leave is invented: this only reshapes it for the helpers the
 * Attendance screen already uses.
 */
const toLeaveEntry = (row: SalonLeaveRequest): LeaveEntry => ({
  createdAt: row.appliedDate,
  endDate: row.endDate,
  id: row.id,
  notes: null,
  reason: row.reason,
  rejectionReason: row.rejectionReason,
  staffId: row.staffId,
  startDate: row.startDate,
  status: row.status,
  type: row.leaveType,
});

/**
 * Which staff members are on approved leave on `date`, keyed by staff id.
 *
 * One salon-wide request (`/staff/leaves/report`) for the whole team, unlike
 * useStaffLeaveStatus, which asks per staff member and re-asks every minute:
 * that is fine on the Attendance screen but would put a call per staff member
 * on the dashboard. Scheduled Shifts "dayoff" rows are left out - those are Off
 * day, which the dashboard shows separately, not approved leave.
 */
export function useSalonApprovedLeave(date: string): Record<string, LeaveEntry | undefined> {
  const branch = useAppSelector(selectActiveBranchId);
  const focused = useIsFocused();
  const [rows, setRows] = useState<{ scope: string; entries: LeaveEntry[] }>({ scope: "", entries: [] });
  const generation = useRef(0);
  const scope = `${branch}|${date}`;

  const refresh = useCallback(async () => {
    if (!date) return;
    const request = ++generation.current;
    try {
      // The server returns a leave whenever it overlaps the window, so a leave
      // that began earlier and is still running is included.
      const report = await staffLeavesService.getSalonLeaves({ endDate: date, startDate: date });
      if (request !== generation.current) return;
      setRows({ scope, entries: report.filter(row => row.isRequest).map(toLeaveEntry) });
    } catch {
      // Leave is an overlay on attendance: if it cannot be read the row keeps
      // the status the attendance record gives it, exactly as before.
    }
  }, [date, scope]);

  useFocusEffect(useCallback(() => {
    void refresh();
    return () => { generation.current += 1; };
  }, [refresh]));
  useAppForeground(() => { if (focused) void refresh(); });
  useEffect(() => { void refresh(); }, [refresh]);

  return useMemo(() => {
    if (rows.scope !== scope) return {};
    const byStaff: Record<string, LeaveEntry[]> = {};
    for (const entry of rows.entries) (byStaff[entry.staffId] ??= []).push(entry);
    const approved: Record<string, LeaveEntry | undefined> = {};
    for (const [staffId, entries] of Object.entries(byStaff)) {
      approved[staffId] = getApprovedLeaveForDate(entries, date);
    }
    return approved;
  }, [date, rows, scope]);
}
