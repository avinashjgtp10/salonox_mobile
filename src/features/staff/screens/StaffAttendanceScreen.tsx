import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { TouchableOpacity, View } from "react-native";
import { Text } from "@/components/ui/AppTypography";
import { DateField } from "@/components/ui/DateField";
import { StaffAttendanceCard } from "@/features/attendance/components/StaffAttendanceExperience";
import { useStaffSelfAttendance } from "@/features/attendance/components/StaffAttendanceGate";
import { AttendanceActivityDetails } from "@/features/attendance/components/AttendanceActivityDetails";
import { formatAttendanceTime, getTodayAttendanceDateKey } from "@/features/attendance/utils/attendanceStatus";
import { useSettingsStyles } from "@/features/settings/SettingsUI";
import { attendanceService } from "@/services/attendance.service";
import { getApiErrorMessage } from "@/services/api";
import type { AttendanceRecord } from "@/types/attendance";
import { formatAppDate } from "@/utils/dateTime";
import { StaffPage } from "../components/StaffScreen";

type HistoryResult = { revision: number; staffId: string; start: string; end: string; records?: AttendanceRecord[]; error?: string };

export function StaffAttendanceScreen() {
  const attendance = useStaffSelfAttendance();
  const ui = useSettingsStyles();
  const [selection, setSelection] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");
  const [page, setPage] = useState(0);
  const [revision, setRevision] = useState(0);
  const [history, setHistory] = useState<HistoryResult | null>(null);
  const state = attendance?.state;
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
  return (
    <StaffPage title="Attendance activity" refreshing={loading} onRefresh={() => setRevision(n => n + 1)}>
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
            <Text style={ui.title}>{formatAppDate(day)}</Text>
            <Text style={ui.body}>Check-in · {record?.checkInTime ? formatAttendanceTime(record.checkInTime) : "Not checked in"}</Text>
            <Text style={ui.body}>Check-out · {record?.checkOutTime ? formatAttendanceTime(record.checkOutTime) : "Not checked out"}</Text>
            {record?.activity && <AttendanceActivityDetails activity={record.activity} finalCheckout={record.checkOutTime} />}
          </View>;
        })}
      {offset > 0 && <TouchableOpacity accessibilityRole="button" onPress={() => setPage(page - 1)}><Text translate style={ui.title}>Newer days</Text></TouchableOpacity>}
      {offset + days.length < count && <TouchableOpacity accessibilityRole="button" onPress={() => setPage(page + 1)}><Text translate style={ui.title}>Older days</Text></TouchableOpacity>}
      {first <= today && today <= last && <StaffAttendanceCard />}
    </StaffPage>
  );
}