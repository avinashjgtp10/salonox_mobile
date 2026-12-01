import { TeamAttendanceCorrections } from "@/features/attendance/components/TeamAttendanceCorrections";
import { isManagerAccount } from "@/utils/staffExperience";
import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { TouchableOpacity, View } from "react-native";
import { Text } from "@/components/ui/AppTypography";
import { DateField } from "@/components/ui/DateField";
import { StaffAttendanceCard } from "@/features/attendance/components/StaffAttendanceExperience";
import { useStaffSelfAttendance } from "@/features/attendance/components/StaffAttendanceGate";
import { AttendanceActivityDetails } from "@/features/attendance/components/AttendanceActivityDetails";
import { EditAttendanceModal } from "@/features/attendance/components/EditAttendanceModal";
import { formatAttendanceTime, getTodayAttendanceDateKey } from "@/features/attendance/utils/attendanceStatus";
import { useSettingsStyles } from "@/features/settings/SettingsUI";
import { attendanceService } from "@/services/attendance.service";
import { getApiErrorMessage } from "@/services/api";
import { useAppSelector } from "@/store/hooks";
import { selectCurrentUser } from "@/store/user/user.slice";
import { usePearlPalette } from "@/components/auth/pearl/usePearlPalette";
import type { AttendanceRecord } from "@/types/attendance";
import { formatAppDate } from "@/utils/dateTime";
import { StaffPage } from "../components/StaffScreen";

type HistoryResult = { revision: number; staffId: string; start: string; end: string; records?: AttendanceRecord[]; error?: string };

export function StaffAttendanceScreen() {
  const attendance = useStaffSelfAttendance();
  const ui = useSettingsStyles();
  const pearl = usePearlPalette();
  const [selection, setSelection] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [history, setHistory] = useState<HistoryResult | null>(null);
  const [editing, setEditing] = useState<{ date: string; record: AttendanceRecord } | null>(null);
  const currentUser = useAppSelector(selectCurrentUser);
  const state = attendance?.state;
  const [correcting, setCorrecting] = useState(false);
  const today = state?.today_date || state?.date || getTodayAttendanceDateKey();
  const date = selection || today;
  const staffId = state?.staff_id;
  const end = rangeEnd > date ? rangeEnd : date;
  const dayMs = 86400000;
  const count = Math.round((Date.parse(end) - Date.parse(date)) / dayMs) + 1;
  const offset = Math.min(page, Math.floor((count - 1) / 31)) * 31;
  const days = Array.from({ length: Math.min(31, count - offset) }, (_, index) =>
    new Date(Date.parse(end) - (offset + index) * dayMs).toISOString().slice(0, 10));
  const first = days[days.length - 1];
  const last = days[0];
  const live = first === last && first === state?.date;
  const refresh = attendance?.refresh;

  useFocusEffect(useCallback(() => {
    let active = true;
    if (live || !staffId) {
      void refresh?.();
    } else {
      setHistory(null);
      attendanceService.getSelfHistory(first, last, staffId).then(records => {
        if (active) setHistory({ revision, start: first, end: last, staffId, records });
      }).catch(error => {
        if (active) setHistory({ revision, start: first, end: last, staffId, error: getApiErrorMessage(error) });
      });
    }
    return () => { active = false; };
  }, [first, last, live, refresh, revision, staffId]));

  const result = history?.revision === revision && history.start === first && history.end === last && history.staffId === staffId ? history : null;
  const error = live || !staffId ? attendance?.error : result?.error;
  const loading = live ? !!attendance?.refreshing : !result && !error;
  const canCorrectTeam = isManagerAccount(currentUser) && currentUser?.effective_permissions?.edit_attendance === true;
  if (correcting && canCorrectTeam) return <TeamAttendanceCorrections onClose={() => { setCorrecting(false); setRevision(n => n + 1); }} />;
  return (
    <StaffPage title="Attendance activity" refreshing={loading} onRefresh={() => setRevision(n => n + 1)}>
      {canCorrectTeam && <TouchableOpacity accessibilityRole="button" onPress={() => setCorrecting(true)}><Text translate style={ui.title}>Edit staff attendance</Text></TouchableOpacity>}
      <DateField pearlStyle label="From date" value={date} onChange={value => {
        setSelection(value);
        if (!value || value > end) setRangeEnd("");
        setPage(0);
      }} />
      <DateField pearlStyle label="To date" value={end} minimumDate={new Date(date + "T00:00:00")} onChange={value => {
        setRangeEnd(value);
        setPage(0);
      }} />
      {error ? <Text style={ui.body}>{error}</Text> : loading && !(live && attendance?.record) ?
        <Text translate style={ui.body}>Loading attendance…</Text> : days.map(day => {
          const record = live ? attendance?.record : result?.records?.find(row => row.date === day);
          return <View key={day} style={ui.formCard}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Text style={[ui.title, { flex: 1 }]}>{formatAppDate(day)}</Text>
              {/* normalizeAttendanceRecord invents a `staff:<id>` id for days with no
                  attendance row, so a real check-in is what makes a day editable —
                  there is no punch to correct otherwise, and PATCH needs a real id. */}
              {record?.checkInTime && !record.id.startsWith("staff:") ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Edit attendance times for ${formatAppDate(day)}`}
                  onPress={() => setEditing({ date: day, record })}
                >
                  <Text translate style={[ui.title, { color: pearl.accentDeep }]}>Edit</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <Text style={ui.body}>Check-in · {record?.checkInTime ? formatAttendanceTime(record.checkInTime) : "Not checked in"}</Text>
            <Text style={ui.body}>Check-out · {record?.checkOutTime ? formatAttendanceTime(record.checkOutTime) : "Not checked out"}</Text>
            {record?.activity && <AttendanceActivityDetails activity={record.activity} finalCheckout={record.checkOutTime} />}
          </View>;
        })}
      {offset > 0 && <TouchableOpacity accessibilityRole="button" onPress={() => setPage(page - 1)}><Text translate style={ui.title}>Newer days</Text></TouchableOpacity>}
      {offset + days.length < count && <TouchableOpacity accessibilityRole="button" onPress={() => setPage(page + 1)}><Text translate style={ui.title}>Older days</Text></TouchableOpacity>}
      {first <= today && today <= last && <StaffAttendanceCard />}
      <EditAttendanceModal
        selfEdit
        visible={!!editing}
        attendanceDate={editing?.date ?? date}
        record={editing?.record ?? null}
        staffMember={staffId ? { id: staffId, name: currentUser?.fullName || "You" } : null}
        onClose={() => setEditing(null)}
        // The live day comes from the attendance gate and history days from the
        // range fetch, so refresh both rather than guessing which one is showing.
        onSaved={() => {
          setRevision(n => n + 1);
          void attendance?.refresh?.();
        }}
      />
    </StaffPage>
  );
}