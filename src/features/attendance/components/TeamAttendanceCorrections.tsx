import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { TouchableOpacity, View } from "react-native";
import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import { usePearlPalette } from "@/components/auth/pearl/usePearlPalette";
import { DateField } from "@/components/ui/DateField";
import { StaffPage } from "@/features/staff/components/StaffScreen";
import { SettingsButton, useSettingsStyles } from "@/features/settings/SettingsUI";
import { attendanceService } from "@/services/attendance.service";
import { useAuth } from "@/context/AuthContext";
import { useAppSelector } from "@/store/hooks";
import { selectActiveBranchId } from "@/store/branch/branch.slice";
import { getApiErrorMessage } from "@/services/api";
import type { AttendanceRecord } from "@/types/attendance";
import { formatAttendanceTime, getTodayAttendanceDateKey, getWorkingHoursLabel } from "../utils/attendanceStatus";
import { formatAppDate } from "@/utils/dateTime";
import { EditAttendanceModal } from "./EditAttendanceModal";

export function TeamAttendanceCorrections({ onClose, initialDate }: { onClose: () => void; initialDate?: string }) {
  const ui = useSettingsStyles();
  const colors = usePearlPalette();
  const { user } = useAuth();
  const branchId = useAppSelector(selectActiveBranchId);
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
    const request = user?.role === "salon_owner" || user?.role === "admin"
      ? attendanceService.getToday(branchId, date).then(result => result.records.filter(record => !!record.id && !record.id.startsWith("staff:")))
      : attendanceService.getCorrectionRecords(date);
    request.then(result => { if (active) setRows(result); })
      .catch(reason => { if (active) setError(getApiErrorMessage(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [branchId, date, revision, user?.role]));
  return <StaffPage title="Edit staff attendance" refreshing={loading} onRefresh={() => setRevision(n => n + 1)}>
    <DateField pearlStyle label="Attendance date" value={date} onChange={value => { if (value && value !== date) { setLoading(true); setDate(value); } }} />
    <Text style={ui.muted}>{formatAppDate(date)} · {rows.length} attendance record{rows.length === 1 ? "" : "s"}</Text>
    {loading ? <Text translate style={ui.muted}>Loading attendance...</Text> : error ? <Text style={ui.error}>{error}</Text> :
      rows.length ? rows.map(record => <View key={record.id} style={[ui.formCard, { gap: 12 }]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={ui.title}>{record.staffName}</Text>
          <Text style={ui.muted}>{getWorkingHoursLabel(record)}</Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View><Text translate style={ui.muted}>Check-In</Text><Text style={ui.body}>{formatAttendanceTime(record.checkInTime)}</Text></View>
          <View><Text translate style={ui.muted}>Check-Out</Text><Text style={ui.body}>{formatAttendanceTime(record.checkOutTime)}</Text></View>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={"Edit attendance for " + record.staffName}
          onPress={() => setSelected(record)} style={{ alignItems: "center", backgroundColor: colors.accentWash, borderRadius: 12, flexDirection: "row", gap: 8, justifyContent: "center", minHeight: 44 }}>
          <Ionicons name="create-outline" size={18} color={colors.accentDeep} />
          <Text translate style={{ color: colors.accentDeep, fontWeight: "700" }}>Edit times</Text>
        </TouchableOpacity>
      </View>) : <Text translate style={ui.muted}>No attendance records for this date.</Text>}
    <SettingsButton label="Done" secondary onPress={onClose} />
    <EditAttendanceModal visible={!!selected} attendanceDate={date} record={selected} staffMember={selected ? { id: selected.staffId, name: selected.staffName } : null}
      onClose={() => setSelected(null)} onSaved={() => setRevision(n => n + 1)} />
  </StaffPage>;
}
