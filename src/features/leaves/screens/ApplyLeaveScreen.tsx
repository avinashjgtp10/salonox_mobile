import { useEffect, useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { AppStatusBar } from "@/components/ui/AppStatusBar";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { PearlBackground } from "@/components/auth/pearl/PearlBackground";
import { PrimaryButton, GlassButton } from "@/components/auth/pearl/Buttons";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { DateField } from "@/components/ui/DateField";
import { TimeField } from "@/components/ui/TimeField";
import { StickyFooterLayout } from "@/components/ui/StickyFooterLayout";
import { StaffHeader } from "@/features/staff/components/StaffPearl";
import { useAppToast } from "@/hooks/useAppToast";
import { usePermissions } from "@/hooks/usePermissions";
import { Radius } from "@/theme/metrics";
import { formatAppDate } from "@/utils/dateTime";
import { isValidStaffId } from "@/utils/staffIds";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectCurrentStaff } from "@/store/staff/staff.slice";
import { createLeaveThunk, fetchLeavesThunk } from "@/middleware/staff/staffLeaves.thunk";
import {
  selectLeaveCreateError,
  selectLeaveCreating,
  selectLeaves,
  selectLeavesLoaded,
  selectLeavesLoading,
} from "@/store/staff/staffLeaves.slice";
import { fetchStaffScheduleThunk } from "@/middleware/staff/staffSchedule.thunk";
import {
  selectStaffSchedule,
  selectStaffScheduleLoaded,
  selectStaffScheduleLoading,
} from "@/store/staff/staffSchedule.slice";
import { LEAVE_TYPE_OPTIONS } from "@/features/leaves/constants/leaveTypes";
import {
  describeLeaveDays,
  findOverlappingLeave,
  isIsoDate,
} from "@/features/leaves/utils/leaveRules";

const REASON_MAX_LENGTH = 255;

/**
 * Apply Leave — the signed-in staff member's own request.
 *
 * It posts to the same leave endpoint the web writes to, so the request lands in
 * Leave Management on the app, in the Staff Leave Report, and on the web as a
 * pending record straight away. The server sets the status, which is `pending`
 * when none is sent, so this never sends one.
 */
export function ApplyLeaveScreen() {
  "use no memo";
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const dispatch = useAppDispatch();
  const toast = useAppToast();
  const { can } = usePermissions();
  const canApply = can("add_time_off");

  const staff = useAppSelector(selectCurrentStaff);
  const staffId = staff?.id ?? null;
  const leaves = useAppSelector((state) => selectLeaves(state, staffId));
  const leavesLoaded = useAppSelector((state) => selectLeavesLoaded(state, staffId));
  const leavesLoading = useAppSelector((state) => selectLeavesLoading(state, staffId));
  const creating = useAppSelector((state) => selectLeaveCreating(state, staffId));
  const createError = useAppSelector((state) => selectLeaveCreateError(state, staffId));
  const schedule = useAppSelector((state) => selectStaffSchedule(state, staffId));
  const scheduleLoaded = useAppSelector((state) => selectStaffScheduleLoaded(state, staffId));
  const scheduleLoading = useAppSelector((state) => selectStaffScheduleLoading(state, staffId));

  const [leaveType, setLeaveType] = useState<string>("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  // Optional: a leave can be a part of a day. Left empty it is a whole-day
  // leave, which is why neither time takes part in isValid below.
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [reason, setReason] = useState("");
  const [submitted, setSubmitted] = useState(false);

  // The member's own leaves are needed to warn about an overlap, and their shift
  // to say how many of the chosen days they were due to work.
  useEffect(() => {
    if (!staffId || !isValidStaffId(staffId)) return;
    if (!leavesLoaded && !leavesLoading) void dispatch(fetchLeavesThunk(staffId));
    if (!scheduleLoaded && !scheduleLoading) void dispatch(fetchStaffScheduleThunk(staffId));
  }, [dispatch, leavesLoaded, leavesLoading, scheduleLoaded, scheduleLoading, staffId]);

  const breakdown = useMemo(
    () => describeLeaveDays(startDate, endDate, schedule?.days),
    [endDate, schedule?.days, startDate],
  );

  const overlap = useMemo(
    () => (isIsoDate(startDate) && isIsoDate(endDate) ? findOverlappingLeave(leaves, startDate, endDate) : undefined),
    [endDate, leaves, startDate],
  );

  const sameDay = Boolean(startDate) && startDate === endDate;
  const errors = {
    time:
      sameDay && startTime && endTime && endTime <= startTime
        ? "The end time must be after the start time."
        : "",
    endDate: !isIsoDate(endDate)
      ? "Choose the last day of your leave."
      : endDate < startDate
        ? "The end date cannot be before the start date."
        : "",
    leaveType: leaveType ? "" : "Choose a leave type.",
    reason: reason.length > REASON_MAX_LENGTH ? `Keep the reason under ${REASON_MAX_LENGTH} characters.` : "",
    startDate: isIsoDate(startDate) ? "" : "Choose the first day of your leave.",
  };
  const isValid = !Object.values(errors).some(Boolean) && !overlap;
  const showErrors = submitted;

  const submit = async () => {
    setSubmitted(true);
    if (!staffId || !isValid || creating) return;

    const action = await dispatch(
      createLeaveThunk({
        payload: {
          end_date: endDate,
          // Sent only when chosen, so a whole-day leave carries no time at all.
          end_time: endTime || undefined,
          leave_type: leaveType,
          reason: reason.trim() || undefined,
          start_date: startDate,
          start_time: startTime || undefined,
        },
        staffId,
      }),
    );

    if (createLeaveThunk.rejected.match(action)) return;

    toast.showSuccess("Leave request sent for approval.");
    router.back();
  };

  if (!staffId) {
    return (
      <PearlBackground>
        <SafeAreaView edges={["top"]} style={styles.safeArea}>
          <AppStatusBar />
          <View style={styles.centered}>
            <StaffHeader onBack={() => router.back()} title="Apply Leave" />
            <Text translate style={styles.stateText}>
              We couldn&apos;t find your staff profile. Pull down on Home to refresh, or contact your manager.
            </Text>
          </View>
        </SafeAreaView>
      </PearlBackground>
    );
  }

  return (
    <PearlBackground>
      <SafeAreaView edges={["top"]} style={styles.safeArea}>
        <AppStatusBar />
        <StickyFooterLayout
          contentContainerStyle={styles.content}
          header={
            <StaffHeader
              onBack={() => router.back()}
              subtitle="Your manager reviews every request"
              title="Apply Leave"
            />
          }
          headerStyle={styles.headerWrap}
          footer={
            <>
              <GlassButton onPress={() => router.back()} style={styles.footerButton} title="Cancel" />
              <PrimaryButton
                disabled={creating}
                loading={creating}
                loadingTitle="Sending…"
                onPress={() => void submit()}
                style={styles.footerButton}
                title="Submit request"
              />
            </>
          }
        >
          <View style={styles.field}>
            <Text translate style={styles.label}>Leave type</Text>
            {/* Full-width rows, not chips: five labels of different lengths side
                by side came out as cramped little boxes. */}
            <View style={styles.typeList}>
              {LEAVE_TYPE_OPTIONS.map((option) => {
                const active = option.id === leaveType;

                return (
                  <TouchableOpacity
                    key={option.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    activeOpacity={0.84}
                    onPress={() => setLeaveType(option.id)}
                    style={[styles.typeRow, active && styles.typeRowActive]}
                  >
                    <View style={[styles.radio, active && styles.radioActive]}>
                      {active ? <Ionicons name="checkmark" size={13} color={Colors.onPrimary} /> : null}
                    </View>
                    <View style={styles.typeRowText}>
                      <Text translate style={styles.typeRowTitle}>{option.label}</Text>
                      <Text translate style={styles.typeRowHint}>{option.description}</Text>
                    </View>
                    <View style={[styles.payTag, !option.paid && styles.payTagUnpaid]}>
                      <Text translate style={[styles.payTagText, !option.paid && styles.payTagTextUnpaid]}>
                        {option.paid ? "Paid" : "Unpaid"}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            {showErrors && errors.leaveType ? (
              <Text translate style={styles.error}>{errors.leaveType}</Text>
            ) : null}
          </View>

          <DateField
            pearlStyle
            error={showErrors ? errors.startDate : undefined}
            label="Leave start date"
            onChange={(value) => {
              setStartDate(value);
              // Keeps the range valid as the start moves past the end.
              setEndDate((current) => (current && current < value ? value : current));
            }}
            placeholder="Select a date"
            value={startDate}
          />

          <DateField
            pearlStyle
            error={showErrors ? errors.endDate : undefined}
            label="Leave end date"
            minimumDate={isIsoDate(startDate) ? new Date(`${startDate}T12:00:00`) : undefined}
            onChange={setEndDate}
            placeholder="Select a date"
            value={endDate}
          />

          {/* Optional on purpose: most leave is for whole days, so these stay
              empty unless someone is away for part of one. Each clears back to
              empty with the x on the field. */}
          <View style={styles.timeRow}>
            <TimeField
              pearlStyle
              containerStyle={styles.timeField}
              label="Start time (optional)"
              onChange={setStartTime}
              placeholder="All day"
              value={startTime}
            />
            <TimeField
              pearlStyle
              containerStyle={styles.timeField}
              error={showErrors ? errors.time : undefined}
              label="End time (optional)"
              onChange={setEndTime}
              placeholder="All day"
              value={endTime}
            />
          </View>

          {breakdown.totalDays > 0 ? (
            <View style={styles.summary}>
              <View style={styles.summaryHead}>
                <Ionicons name="calendar-outline" size={15} color={Colors.primaryText} />
                <Text style={styles.summaryTitle}>
                  {formatAppDate(startDate, "—")} to {formatAppDate(endDate, "—")}
                </Text>
              </View>
              <Text style={styles.summaryValue}>
                {breakdown.totalDays === 1 ? "1 day of leave" : `${breakdown.totalDays} days of leave`}
              </Text>
              {breakdown.weeklyOffDays > 0 ? (
                <Text style={styles.summaryHint}>
                  {breakdown.weeklyOffDays === 1
                    ? "1 of these days is already your weekly off."
                    : `${breakdown.weeklyOffDays} of these days are already your weekly off.`}
                  {" "}
                  {breakdown.workingDays === 1
                    ? "You were due to work 1 of them."
                    : `You were due to work ${breakdown.workingDays} of them.`}
                </Text>
              ) : null}
            </View>
          ) : null}

          {overlap ? (
            <View style={styles.warning}>
              <Ionicons name="alert-circle-outline" size={15} color={Colors.error} />
              <Text style={styles.warningText}>
                You already have a {String(overlap.status).toLowerCase()} leave request from{" "}
                {formatAppDate(overlap.startDate, "—")} to {formatAppDate(overlap.endDate, "—")}. Change these dates
                or cancel that request first.
              </Text>
            </View>
          ) : null}

          <View style={styles.field}>
            <Text translate style={styles.label}>Reason</Text>
            <TextInput
              maxLength={REASON_MAX_LENGTH}
              multiline
              onChangeText={setReason}
              placeholder="Tell your manager why you need this leave"
              placeholderTextColor={Colors.placeholder}
              style={styles.textArea}
              value={reason}
            />
            <Text style={styles.counter}>{`${reason.length}/${REASON_MAX_LENGTH}`}</Text>
          </View>

          {/* The server gates the write on `add_time_off`, so a member without it
              would only find out from a failed submit. Saying so up front points
              them at their manager instead. */}
          {!canApply ? (
            <Text translate style={styles.permissionNote}>
              Applying for leave needs the Add Time Off permission. Ask your manager to enable it for your role.
            </Text>
          ) : null}

          {createError ? <Text style={styles.error}>{createError}</Text> : null}
        </StickyFooterLayout>
      </SafeAreaView>
    </PearlBackground>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  safeArea: { flex: 1 },
  headerWrap: { paddingHorizontal: 16, paddingTop: 4 },
  content: { gap: 14, padding: 16, paddingBottom: 24 },
  centered: { gap: 16, padding: 16 },
  stateText: { color: Colors.text2, fontSize: 13, lineHeight: 19 },
  field: { gap: 7 },
  timeRow: { flexDirection: "row", gap: 10 },
  timeField: { flex: 1, marginBottom: 0 },
  label: { color: Colors.heading, fontSize: 12, fontWeight: "800" },
  typeList: { gap: 8 },
  typeRow: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: "row",
    gap: 11,
    minHeight: 58,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  typeRowActive: { backgroundColor: Colors.backgroundSelected, borderColor: Colors.primary },
  radio: {
    alignItems: "center",
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1.5,
    height: 22,
    justifyContent: "center",
    width: 22,
  },
  radioActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  typeRowText: { flex: 1, minWidth: 0 },
  typeRowTitle: { color: Colors.heading, fontSize: 13, fontWeight: "800" },
  typeRowHint: { color: Colors.text2, fontSize: 11, lineHeight: 16, marginTop: 2 },
  payTag: {
    backgroundColor: Colors.successBg,
    borderRadius: Radius.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  payTagUnpaid: { backgroundColor: Colors.bg2 },
  payTagText: { color: Colors.success, fontSize: 10, fontWeight: "800" },
  payTagTextUnpaid: { color: Colors.text2 },
  summary: {
    backgroundColor: Colors.bg2,
    borderRadius: Radius.md,
    gap: 4,
    padding: 12,
  },
  summaryHead: { alignItems: "center", flexDirection: "row", gap: 6 },
  summaryTitle: { color: Colors.heading, fontSize: 12, fontWeight: "800" },
  summaryValue: { color: Colors.heading, fontSize: 14, fontWeight: "800" },
  summaryHint: { color: Colors.text2, fontSize: 11, lineHeight: 17 },
  warning: {
    alignItems: "flex-start",
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.md,
    flexDirection: "row",
    gap: 8,
    padding: 12,
  },
  warningText: { color: Colors.heading, flex: 1, fontSize: 12, lineHeight: 18 },
  textArea: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    color: Colors.text,
    fontSize: 13,
    minHeight: 96,
    padding: 12,
    textAlignVertical: "top",
  },
  counter: { color: Colors.text2, fontSize: 10, textAlign: "right" },
  error: { color: Colors.error, fontSize: 12, fontWeight: "700", lineHeight: 18 },
  permissionNote: { color: Colors.text2, fontSize: 11, lineHeight: 17 },
  footerButton: { flex: 1 },
});
