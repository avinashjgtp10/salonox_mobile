import { useEffect } from "react";

import { getApprovedLeaveForDate } from "@/features/staff/utils/staffLeaveStatus";
import { fetchLeavesThunk } from "@/middleware/staff/staffLeaves.thunk";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectCurrentStaff } from "@/store/staff/staff.slice";
import { selectLeaves } from "@/store/staff/staffLeaves.slice";
import type { LeaveEntry } from "@/types/staffLeaves";
import { isValidStaffId } from "@/utils/staffIds";
import { attendanceDateKey } from "../utils/attendanceRules";

/**
 * The signed-in staff member's own approved leave covering `date`, or undefined.
 * Read by the check-in surfaces: an approved leave day has no shift to punch,
 * so the Check in button is frozen and says why instead of writing a present
 * row the owner's Attendance screen then relabels "On Leave".
 *
 * Pass the server's day (today_date/date) so the salon's day boundary decides,
 * not the device clock. With no linked staff record there is nothing to read and
 * this returns undefined, leaving check-in exactly as it was.
 */
export function useOwnApprovedLeave(date?: string | null): LeaveEntry | undefined {
  const dispatch = useAppDispatch();
  const staffId = useAppSelector(selectCurrentStaff)?.id ?? null;
  const leaves = useAppSelector(state => selectLeaves(state, staffId));

  useEffect(() => {
    if (!staffId || !isValidStaffId(staffId)) return;
    void dispatch(fetchLeavesThunk(staffId));
  }, [dispatch, staffId]);

  const day = attendanceDateKey(date) ?? attendanceDateKey(new Date().toISOString());

  return day ? getApprovedLeaveForDate(leaves, day) : undefined;
}
