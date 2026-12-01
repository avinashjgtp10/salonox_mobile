import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { TouchableOpacity, View } from "react-native";
import { Text } from "@/components/ui/AppTypography";
import { DateField } from "@/components/ui/DateField";
import { StaffPage } from "@/features/staff/components/StaffScreen";
import { SettingsButton, useSettingsStyles } from "@/features/settings/SettingsUI";
import { attendanceService } from "@/services/attendance.service";
import { getApiErrorMessage } from "@/services/api";
import type { AttendanceRecord } from "@/types/attendance";
import { formatAttendanceTime, getTodayAttendanceDateKey, getWorkingHoursLabel } from "../utils/attendanceStatus";
import { EditAttendanceModal } from "./EditAttendanceModal";

export function TeamAttendanceCorrections({ onClose, initialDate }: { onClose: () => void; initialDate?: string }) {
  const ui = useSettingsStyles();
  const [date, setDate] = useState(initialDate || getTodayAttendanceDateKey());
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<AttendanceRecord | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError("");
    attendanceService.getCorrectionRecords(date).then(result => { if (active) setRows(result); })
      .catch(reason => { if (active) setError(getApiErrorMessage(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date, revision]));
  return <StaffPage title="Edit staff attendance" refreshing={loading} onRefresh={() => setRevision(n => n + 1)}>
    <DateField pearlStyle label="Attendance date" value={date} onChange={value => { if (value && value !== date) { setLoading(true); setDate(value); } }} />
    {loading ? <Text translate style={ui.muted}>Loading attendance...</Text> : error ? <Text style={ui.error}>{error}</Text> :
      rows.length ? rows.map(record => <TouchableOpacity key={record.id} accessibilityRole="button" accessibilityLabel={"Edit attendance for " + record.staffName} style={ui.formCard} onPress={() => setSelected(record)}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={ui.title}>{record.staffName}</Text><Text translate style={ui.title}>Edit</Text>
        </View>
        <Text style={ui.body}>{formatAttendanceTime(record.checkInTime)} | {formatAttendanceTime(record.checkOutTime)} | {getWorkingHoursLabel(record)}</Text>
      </TouchableOpacity>) : <Text translate style={ui.muted}>No attendance records for this date.</Text>}
    <SettingsButton label="Done" secondary onPress={onClose} />
    <EditAttendanceModal visible={!!selected} attendanceDate={date} record={selected} staffMember={selected ? { id: selected.staffId, name: selected.staffName } : null}
      onClose={() => setSelected(null)} onSaved={() => setRevision(n => n + 1)} />
  </StaffPage>;
}
