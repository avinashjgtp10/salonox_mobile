import { useEffect, useState } from "react";
import { router, type Href } from "expo-router";
import { StaffTimeField } from "@/features/staff/components/StaffTimeField";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { usePearlPalette } from "@/components/auth/pearl/usePearlPalette";
import { Text } from "@/components/ui/AppTypography";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { SettingsButton, useSettingsStyles } from "@/features/settings/SettingsUI";
import { useAuth } from "@/context/AuthContext";
import { useAppSelector } from "@/store/hooks";
import { selectCurrentStaff } from "@/store/staff/staff.slice";
import { getUserFullName } from "@/utils/userProfile";
import { isManagerAccount } from "@/utils/staffExperience";
import { staffAttendanceErrorMessage } from "../utils/attendanceErrors";
import type { StaffSelfAttendance } from "@/services/staffSelfAttendance.service";
import { formatAttendanceTime, parseAttendanceDateTime } from "../utils/attendanceStatus";
import { hasUnfinishedStaffShift } from "../utils/staffAttendanceGate";
import { useOwnApprovedLeave } from "../hooks/useOwnApprovedLeave";
import { formatAttendanceDuration } from "./AttendanceActivityDetails";
import { EditAttendanceModal } from "./EditAttendanceModal";
import { AttendanceBreakModal } from "./AttendanceBreakModal";
import { useStaffSelfAttendance } from "./StaffSelfAttendanceContext";
import { AttendancePunchLocations } from "./AttendancePunchLocations";

/** Shown above the frozen Check in button on an approved leave day. */
const LEAVE_CHECK_IN_BLOCKED = "You’re on approved leave today, so you can’t check in.";

function punchClock(value: Date) {
  return [value.getHours(), value.getMinutes()].map(n => String(n).padStart(2, "0")).join(":");
}

function selectedTime(value: string) {
  if (!value) return undefined;
  const date = new Date();
  const [hour, minute] = value.split(":").map(Number);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

/**
 * Check-in prompt shown over the staff dashboard until the staff member punches in.
 * It replaces the former full-page StaffCheckInScreen: the dashboard stays visible
 * behind it, but the backdrop still swallows touches, so the app remains locked
 * until check-in exactly as before.
 */
export function StaffCheckInOverlay({ state, busy, refreshing, error, onCheckIn, onRetry, onSignOut }: {
  state: StaffSelfAttendance | null; busy: boolean; refreshing: boolean; error: string | null;
  onCheckIn: (time?: string) => void; onRetry: () => void; onSignOut: () => void;
}) {
  const p = usePearlPalette(), ui = useSettingsStyles();
  const { user } = useAuth();
  const { bottom } = useSafeAreaInsets();
  const staff = useAppSelector(selectCurrentStaff);
  const name = (staff?.name || getUserFullName(user)).split(" ")[0];
  const leaveToday = useOwnApprovedLeave(state?.today_date ?? state?.date);
  const [time, setTime] = useState("");
  const hour = new Date().getHours();
  return (
    <View style={overlayStyles.root}>
      {/* Catches every touch aimed at the dashboard underneath. */}
      <View style={overlayStyles.backdrop} />
      <View style={[overlayStyles.sheet, { backgroundColor: p.dialog, paddingBottom: 16 + bottom }]}>
        <ScrollView bounces={false} contentContainerStyle={{ gap: 14 }} style={{ maxHeight: 460 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 16, backgroundColor: p.accentWash, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="location-outline" size={22} color={p.accentDeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[ui.heading, { fontSize: 19, lineHeight: 25 }]}>
                {hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"}, {name}
              </Text>
              <Text translate style={ui.muted}>Check in to unlock today’s bookings and sales.</Text>
            </View>
          </View>
          <View style={[ui.formCard, { gap: 14 }]}>
            <StaffTimeField label="Check-in time" value={time || punchClock(new Date())} onChange={setTime} disabled={busy || refreshing} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 14 }}><Text translate style={ui.muted}>Location</Text><Text style={[ui.title, { flex: 1, textAlign: "right" }]}>{user?.businessName || "Your salon"}</Text></View>
          </View>
          <Text translate style={ui.muted}>Your location is recorded only at check-in and check-out, to confirm you’re at the salon.</Text>
          {!!state?.blocked_reason && <Text style={ui.body}>{state.blocked_reason}</Text>}
          {!!error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
        </ScrollView>
        <View style={{ gap: 10, paddingTop: 14 }}>
          {/* Sits outside the ScrollView, directly above the button, so the
              reason is on screen whenever the frozen button is. */}
          {!!leaveToday && <Text style={ui.body}>{LEAVE_CHECK_IN_BLOCKED}</Text>}
          <SettingsButton label={state ? "Check in" : "Retry connection"} loading={busy || refreshing} disabled={!!state && (!state.can_check_in || !!leaveToday)}
            onPress={state ? () => onCheckIn(selectedTime(time)) : onRetry} />
          {!!error && !!state && <SettingsButton label="Retry connection" secondary onPress={onRetry} disabled={busy || refreshing} />}
          <TouchableOpacity onPress={onSignOut} disabled={busy} style={{ padding: 10, alignItems: "center" }}>
            <Text style={ui.muted}>Not {name}? <Text translate style={{ color: p.accentDeep }}>Sign out</Text></Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const overlayStyles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end" },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(17, 17, 24, 0.45)" },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
});

/** One attendance surface and action flow shared by staff home and the business dashboard. */
export function StaffAttendanceCard({ compact = false }: { compact?: boolean }) {
  const attendance = useStaffSelfAttendance();
  const { user } = useAuth();
  const leaveToday = useOwnApprovedLeave(attendance?.state?.today_date ?? attendance?.state?.date);
  const p = usePearlPalette(), ui = useSettingsStyles();
  const [sheet, setSheet] = useState<"edit" | "checkin" | "checkout" | "activity" | "break" | "pending" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Success confirmation after a checkout, shown on the card the sheet closes back to.
  const [time, setTime] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(timer); }, []);
  if (!attendance) return null;
  const state = attendance.state;
  // Use the full list when available; fall back to the single-item shape for older server versions.
  const pendingList = state?.pending_checkouts?.length
    ? state.pending_checkouts
    : state?.pending_checkout ? [state.pending_checkout] : [];
  const hasPending = pendingList.length > 0;
  const pending = pendingList[0] ?? null; // oldest — still used for single-checkout path
  const onBreak = state?.current_status === "ON_BREAK";
  const working = hasUnfinishedStaffShift(state) && !onBreak;
  const shiftEnd = parseAttendanceDateTime(state?.shift_end)?.getTime();
  const serverNow = parseAttendanceDateTime(state?.server_time)?.getTime();
  const overdue = working && shiftEnd !== undefined && serverNow !== undefined && serverNow > shiftEnd;
  const finished = state?.current_status === "CHECKED_OUT" || !!state?.record?.check_out;
  const received = state?.received_at ?? now;
  const seconds = (state?.total_worked_seconds ?? 0) + (working ? Math.max(0, Math.floor((now - received) / 1000)) : 0);
  const shiftSeconds = ((parseAttendanceDateTime(state?.shift_end)?.getTime() ?? 0) - (parseAttendanceDateTime(state?.shift_start)?.getTime() ?? 0)) / 1000;
  const progress = shiftSeconds > 0 ? Math.min(1, seconds / shiftSeconds) : 0;
  // An active break always wins over pending — staff must be able to return from
  // a break even when old unchecked days exist.
  const status = onBreak ? "On break" : working ? "Working" : hasPending || overdue ? "Checkout pending" : finished ? "Checked out" : "Not checked in";
  // Only a fresh check-in is blocked. Someone already on the clock, on a break,
  // or holding an unchecked previous day must still be able to return and check
  // out, or an approved leave would trap an open shift.
  const leaveBlocksCheckIn = Boolean(leaveToday) && !working && !onBreak && !hasPending && !finished;

  const punch = async (kind: "checkIn" | "checkOut") => {
    setError(null);
    setNotice(null);
    try {
      if (kind === "checkOut") await attendance.checkOut(pending?.attendance_id, pending ? undefined : selectedTime(time));
      else await attendance.checkIn(onBreak ? undefined : selectedTime(time));
      setSheet(null);
    } catch (failure) { setError(staffAttendanceErrorMessage(failure)); }
  };

  // A day with no assigned schedule has no end time to check out at, so the
  // backend rejects it with SCHEDULE_REQUIRED. Its loop is not transactional
  // and only swallows ALREADY_CHECKED_OUT, so one such day aborted the whole
  // batch — and "Check out all" sent every day, blocked ones included, which
  // is why it never worked while any day was missing a schedule.
  const checkableList = pendingList.filter(item => !(!!item.blocked_reason && !item.scheduled_end));
  const blockedCount = pendingList.length - checkableList.length;
  const doBulkCheckOut = async () => {
    setError(null);
    setNotice(null);
    const ids = selectedIds.size > 0 ? [...selectedIds] : checkableList.map(r => r.attendance_id);
    if (!ids.length) {
      setError("These days have no assigned schedule, so they can't be checked out. Ask your manager to correct the schedule.");
      return;
    }
    try {
      await attendance.bulkCheckOut(ids);
      setSheet(null);
      setSelectedIds(new Set());
      setNotice(
        blockedCount > 0 && selectedIds.size === 0
          ? `Checked out ${ids.length} day${ids.length > 1 ? "s" : ""}. ${blockedCount} still need${blockedCount > 1 ? "" : "s"} a schedule from your manager.`
          : `Checked out ${ids.length} day${ids.length > 1 ? "s" : ""}.`,
      );
    } catch (failure) { setError(staffAttendanceErrorMessage(failure)); }
  };

  const toggleSelect = (id: string) => setSelectedIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const action = () => {
    if (!state) { void attendance.refresh(); return; }
    // Active break always wins — staff must be able to return even with pending days.
    if (onBreak) { void punch("checkIn"); return; }
    if (hasPending) { pendingList.length === 1 ? void punch("checkOut") : setSheet("pending"); return; }
    setTime("");
    if (working) setSheet("checkout");
    else if (state.can_check_in && !leaveBlocksCheckIn) setSheet("checkin");
  };
  const buttonLabel = !state ? "Refresh attendance"
    : onBreak ? "Check in — return from break"
    : hasPending ? (pendingList.length > 1 ? `Check out ${pendingList.length} pending days` : "Check out")
    : overdue ? "Check out" : working ? (compact ? "Check out or break" : "Check out or take a break") : finished && !state.can_check_in ? "Checked out" : "Check in";
  return <>
    <View style={[ui.formCard, { gap: compact ? 10 : 12, padding: compact ? 14 : 16, borderRadius:24 }]}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <View style={{ borderRadius: 20, backgroundColor: working ? p.successBg : p.warningBg, paddingHorizontal: 10, paddingVertical: 6 }}><Text translate style={{ color: working ? p.successText : p.warningText, fontSize: 12, fontWeight: "700" }}>{status}</Text></View>
        {compact ? <Text style={ui.muted}>{working ? `since ${formatAttendanceTime(state?.record?.check_in)}` : state?.shift_start ? `Shift starts ${formatAttendanceTime(state.shift_start)}` : ""}</Text>
          : <><Text style={[ui.muted,{flex:1}]}>{working ? `since ${formatAttendanceTime(state?.record?.check_in)}` : ""}</Text><TouchableOpacity onPress={() => setSheet("activity")} style={{ padding: 8 }}><Text translate style={{ color: p.accentDeep, fontSize: 13, fontWeight: "700" }}>Activity</Text></TouchableOpacity></>}
      </View>
      {hasPending && !onBreak ? (
        <View style={{gap:8}}>
          <Text translate style={ui.title}>{pendingList.length > 1 ? `${pendingList.length} shifts need checkout` : "Complete previous checkout"}</Text>
          {pendingList.length === 1 ? (
            <><Text style={ui.body}>Your shift from {pending!.date} is still open. Check out to start today.</Text>
            <Text style={ui.muted}>{pending!.scheduled_end ? `Checkout will be saved at schedule end: ${formatAttendanceTime(pending!.scheduled_end)}.` : pending!.blocked_reason || "No schedule found. Ask your manager to correct it, then refresh."}</Text></>
          ) : (
            <Text style={ui.body}>You have unchecked shifts. Tap the button below to review and check out all pending days.</Text>
          )}
        </View>
      ) : compact ? <Text style={ui.body}>{working ? `You’re on the clock${user?.businessName ? ` · ${user.businessName}` : ""}` : isManagerAccount(user) ? "Check in to start your shift. You can still approve your team’s check-ins." : "Check in to start your shift."}</Text> : <>
        <View style={{ alignItems: "center", paddingVertical: 6 }}>
          <View style={{ width: 140, height: 140, justifyContent: "center", alignItems: "center" }}>
            <Svg width={140} height={140} style={{ position: "absolute" }}><Circle cx={70} cy={70} r={64} stroke={p.accentWash} strokeWidth={12} fill={p.fieldFocus} /><Circle cx={70} cy={70} r={64} stroke={p.accent} strokeWidth={12} fill="none" strokeDasharray={`${402.124 * progress} 402.124`} strokeLinecap="round" rotation={-90} origin="70,70" /></Svg>
            <Text style={[ui.heading, { fontSize: 24 }]}>{formatAttendanceDuration(seconds)}</Text><Text translate style={ui.muted}>worked today</Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
          {[["Checked in", formatAttendanceTime(state?.record?.check_in)], ["Breaks", formatAttendanceDuration(state?.total_break_seconds ?? 0)], ["Shift ends", formatAttendanceTime(state?.shift_end)]].map(([label, value]) => <View key={label} style={{ alignItems: "center", gap: 4 }}><Text translate style={ui.muted}>{label}</Text><Text style={ui.title}>{value}</Text></View>)}
        </View>
        {!!user?.businessName && <Text style={[ui.muted, { textAlign: "center" }]}>{user.businessName}</Text>}
      </>}
      <AttendancePunchLocations record={attendance.record} />
      {overdue && !hasPending && <Text style={ui.muted}>Your shift from {state?.date} is still open. Check out before starting a new shift.</Text>}
      {leaveBlocksCheckIn && <Text style={ui.body}>{LEAVE_CHECK_IN_BLOCKED}</Text>}
      <SettingsButton label={buttonLabel} secondary={working && !hasPending} loading={attendance.busy} disabled={leaveBlocksCheckIn || (!onBreak && hasPending && !!pending?.blocked_reason && pendingList.length === 1) || (finished && !state?.can_check_in && !hasPending)} onPress={action} />
      {attendance.record?.id && !attendance.record.id.startsWith("staff:") && <SettingsButton label="Edit attendance times" secondary disabled={attendance.busy} onPress={() => setSheet("edit")} />}
      {/* Applying for leave belongs with check-in / break / check-out: it is the
          same decision about today's shift, so it sits in this group rather than
          in Settings. The screen itself shows the member's own requests too. */}
      <SettingsButton label="Apply for leave" secondary onPress={() => router.push("/my-leaves" as Href)} />
      {hasPending && !onBreak && <SettingsButton label="Refresh attendance" secondary disabled={attendance.busy || attendance.refreshing} onPress={() => void attendance.refresh()} />}
      {!!notice && !error && <Text accessibilityRole="alert" style={ui.muted}>{notice}</Text>}
      {!!(error || attendance.error) && <Text accessibilityRole="alert" style={ui.error}>{error || attendance.error}</Text>}
    </View>

    {sheet === "edit" && state && <EditAttendanceModal selfEdit visible attendanceDate={state.date}
      record={attendance.record} staffMember={{ id: state.staff_id, name: user?.fullName || "You" }}
      onClose={() => setSheet(null)} onSaved={() => void attendance.refresh()} />}
    <BottomSheet pearlStyle centered={false} visible={sheet === "checkin"} title="Check in" onClose={() => { if (!attendance.busy) setSheet(null); }}>
      <StaffTimeField label="Check-in time" value={time || punchClock(new Date())} onChange={setTime} disabled={attendance.busy} />
      {!!error && <Text style={ui.error}>{error}</Text>}
      <SettingsButton label="Check in" loading={attendance.busy} onPress={() => void punch("checkIn")} />
    </BottomSheet>
    {/* Multi-day pending checkout sheet */}
    <BottomSheet pearlStyle centered={false} visible={sheet === "pending"} title="Pending checkouts" onClose={() => { if (!attendance.busy) { setSheet(null); setSelectedIds(new Set()); } }}>
      <View style={{ gap: 12 }}>
        <Text translate style={ui.muted}>Select the days to check out. Each will be saved at the assigned schedule end.</Text>
        {pendingList.map(item => {
          const sel = selectedIds.has(item.attendance_id);
          const blocked = !!item.blocked_reason && !item.scheduled_end;
          return (
            <TouchableOpacity key={item.attendance_id} disabled={blocked || attendance.busy} onPress={() => toggleSelect(item.attendance_id)}
              style={[ui.formCard, { flexDirection: "row", alignItems: "center", gap: 12, opacity: blocked ? 0.5 : 1 }]}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: sel ? p.accent : p.fieldBorder, backgroundColor: sel ? p.accentWash : "transparent", alignItems: "center", justifyContent: "center" }}>
                {sel && <Ionicons name="checkmark" size={14} color={p.accentDeep} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={ui.title}>{item.date}</Text>
                <Text style={ui.muted}>{item.scheduled_end ? `Checkout at ${formatAttendanceTime(item.scheduled_end)}` : item.blocked_reason || "No schedule — contact manager"}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
        {!!error && <Text style={ui.error}>{error}</Text>}
        {blockedCount > 0 && checkableList.length > 0 && selectedIds.size === 0 ? (
          <Text translate style={ui.muted}>
            Days without an assigned schedule are skipped — ask your manager to correct them.
          </Text>
        ) : null}
        <SettingsButton
          disabled={attendance.busy || (selectedIds.size === 0 && checkableList.length === 0)}
          label={
            selectedIds.size > 0
              ? `Check out ${selectedIds.size} day${selectedIds.size > 1 ? "s" : ""}`
              : checkableList.length === 0
                ? "Nothing to check out"
                : blockedCount > 0
                  ? `Check out ${checkableList.length} day${checkableList.length > 1 ? "s" : ""}`
                  : "Check out all"
          }
          loading={attendance.busy}
          onPress={() => void doBulkCheckOut()}
        />
        <TouchableOpacity disabled={attendance.busy} onPress={() => { setSheet(null); setSelectedIds(new Set()); }} style={{ alignItems: "center", padding: 12 }}>
          <Text translate style={{ color: p.accentDeep, fontWeight: "700" }}>Cancel</Text>
        </TouchableOpacity>
      </View>
    </BottomSheet>

    <BottomSheet pearlStyle centered={false} visible={sheet === "checkout"} title="Leaving the floor?" onClose={() => { if (!attendance.busy) setSheet(null); }}>
      <View style={{ gap: 12 }}>
        {!overdue && <TouchableOpacity disabled={attendance.busy} onPress={() => setSheet("break")} style={[ui.formCard, { flexDirection: "row", alignItems: "center" }]}><Ionicons name="cafe-outline" size={24} color={p.accentDeep} /><View style={{ flex: 1, gap: 4 }}><Text translate style={ui.title}>Take a break</Text><Text translate style={ui.muted}>Pause your time and come back</Text></View><Ionicons name="chevron-forward" size={18} color={p.muted} /></TouchableOpacity>}
        <StaffTimeField label="Check-out time" value={time || punchClock(new Date())} onChange={setTime} disabled={attendance.busy} />
        <TouchableOpacity disabled={attendance.busy} onPress={() => void punch("checkOut")} style={[ui.formCard, { flexDirection: "row", alignItems: "center" }]}><Ionicons name="log-out-outline" size={24} color={p.accentDeep} /><View style={{ flex: 1, gap: 4 }}><Text translate style={ui.title}>Done for the day</Text><Text style={ui.muted}>Final check-out · {formatAttendanceDuration(seconds)} worked</Text></View><Ionicons name="chevron-forward" size={18} color={p.muted} /></TouchableOpacity>
        {!!error && <Text style={ui.error}>{error}</Text>}
        <TouchableOpacity disabled={attendance.busy} onPress={() => setSheet(null)} style={{ alignItems: "center", padding: 12 }}><Text translate style={{ color: p.accentDeep, fontWeight: "700" }}>Cancel</Text></TouchableOpacity>
      </View>
    </BottomSheet>
    <BottomSheet pearlStyle centered={false} visible={sheet === "activity"} title="Today’s activity" onClose={() => setSheet(null)}>
      <View style={{ gap: 18, paddingBottom: 12 }}>
        {(state?.sessions ?? []).map((session, index) => <View key={`${session.start_time}:${index}`} style={{ flexDirection: "row", gap: 12 }}><Ionicons name={session.type === "BREAK" ? "cafe-outline" : "checkmark-circle-outline"} size={22} color={p.accent} /><View style={{ gap: 4 }}><Text style={ui.title}>{session.type === "BREAK" ? "Break started" : index === 0 ? "Checked in" : "Returned from break"} · {formatAttendanceTime(session.start_time)}</Text>{!!session.end_time && <Text style={ui.muted}>Until {formatAttendanceTime(session.end_time)}</Text>}</View></View>)}
        {!state?.sessions?.length && <Text translate style={ui.muted}>No attendance activity yet.</Text>}
        {!!state?.shift_end && <View style={{ flexDirection: "row", gap: 12 }}><Ionicons name="time-outline" size={22} color={p.muted} /><View><Text style={ui.title}>Shift ends · {formatAttendanceTime(state.shift_end)}</Text><Text translate style={ui.muted}>Scheduled</Text></View></View>}
      </View>
    </BottomSheet>
    <AttendanceBreakModal fullPage visible={sheet === "break"} state={state} busy={attendance.busy} onClose={() => setSheet(null)} onSubmit={attendance.startBreak} />
  </>;
}
