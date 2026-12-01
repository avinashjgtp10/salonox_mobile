import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

import { attendanceService, type AttendanceTimeEdit } from "@/services/attendance.service";
import { formatAppDateTime } from "@/utils/dateTime";
import { formatAttendanceTime } from "../utils/attendanceStatus";
import { Radius, Spacing } from "@/theme/metrics";
import type { StaffMember } from "@/data/teamData";
import { StaffBottomSheet } from "@/features/staff/components/StaffBottomSheet";
import { StaffTextField } from "@/features/staff/components/StaffTextField";
import { useAttendanceActions } from "@/features/attendance/hooks/useAttendanceActions";
import {
  formatHourMinuteAmPm,
  getAttendanceErrorMessage,
  MANUAL_STATUS_OPTIONS,
  parseAttendanceDateTime,
  statusKeyToManualStatus,
} from "@/features/attendance/utils/attendanceStatus";
import type { AttendanceRejectValue } from "@/middleware/attendance/attendance.thunk";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { attendanceTimeToIso } from "@/features/attendance/utils/attendanceRules";
import type { AttendanceRecord, ManualAttendanceStatus } from "@/types/attendance";

type EditAttendanceModalProps = {
  attendanceDate: string;
  onClose: () => void;
  record: AttendanceRecord | null;
  // Only the id and name are read, so the staff app can pass its own identity
  // without building a full StaffMember.
  staffMember: Pick<StaffMember, "id" | "name"> | null;
  visible: boolean;
  /** A staff member correcting their own punches: times only, no status picker.
   *  Leaving `status` out of the request is deliberate — the API recalculates it
   *  from the saved times, so staff can't mark themselves Present. */
  selfEdit?: boolean;
  onSaved?: () => void;
};

type TimeValue = { hour: string; minute: string; period: "AM" | "PM" };

const EMPTY_TIME: TimeValue = { hour: "", minute: "", period: "AM" };

const toTimeValue = (value: string | null | undefined): TimeValue | null => {
  const date = parseAttendanceDateTime(value);

  if (!date) {
    return null;
  }

  const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(formatHourMinuteAmPm(date));

  if (!match) {
    return null;
  }

  return { hour: match[1], minute: match[2], period: match[3] as "AM" | "PM" };
};

function sameClock(value: TimeValue, stored: string | null) {
  const previous = toTimeValue(stored);
  return previous && Number(previous.hour) === Number(value.hour) &&
    Number(previous.minute) === Number(value.minute) && previous.period === value.period;
}

const isTimeValueComplete = (value: TimeValue) => value.hour.trim() !== "" && value.minute.trim() !== "";

const isTimeValuePartial = (value: TimeValue) =>
  (value.hour.trim() !== "") !== (value.minute.trim() !== "");

const MAX_SHIFT_DURATION_MS = 16 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const resolveCheckOutDate = (checkInDate: Date | null, checkOutDate: Date | null): Date | null => {
  if (!checkInDate || !checkOutDate) {
    return checkOutDate;
  }

  if (checkOutDate.getTime() > checkInDate.getTime()) {
    return checkOutDate;
  }

  const rolledOverCheckOutDate = new Date(checkOutDate.getTime() + ONE_DAY_MS);

  if (rolledOverCheckOutDate.getTime() - checkInDate.getTime() <= MAX_SHIFT_DURATION_MS) {
    return rolledOverCheckOutDate;
  }

  return null;
};

const timeValueToDate = (value: TimeValue, referenceDate: Date): Date | null => {
  if (!isTimeValueComplete(value)) {
    return null;
  }

  const hourNum = Number(value.hour);
  const minuteNum = Number(value.minute);

  if (!Number.isInteger(hourNum) || hourNum < 1 || hourNum > 12) {
    return null;
  }

  if (!Number.isInteger(minuteNum) || minuteNum < 0 || minuteNum > 59) {
    return null;
  }

  const hour24 = value.period === "PM" ? (hourNum % 12) + 12 : hourNum % 12;
  const dateKey = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, "0")}-${String(referenceDate.getDate()).padStart(2, "0")}`;
  const iso = attendanceTimeToIso(dateKey, hour24, minuteNum);
  return iso ? new Date(iso) : null;
};

function TimeField({
  label,
  onChange,
  value,
}: {
  label: string;
  onChange: (value: TimeValue) => void;
  value: TimeValue;
}) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  return (
    <View style={styles.timeFieldGroup}>
      <Text translate style={styles.label}>{label}</Text>
      <View style={styles.timeRow}>
        <TextInput
          keyboardType="number-pad"
          maxLength={2}
          onChangeText={(text) => onChange({ ...value, hour: text.replace(/[^0-9]/g, "") })}
          placeholder="HH"
          placeholderTextColor={Colors.placeholder}
          style={styles.timeInput}
          value={value.hour}
        />
        <Text translate style={styles.timeSeparator}>:</Text>
        <TextInput
          keyboardType="number-pad"
          maxLength={2}
          onChangeText={(text) => onChange({ ...value, minute: text.replace(/[^0-9]/g, "") })}
          placeholder="MM"
          placeholderTextColor={Colors.placeholder}
          style={styles.timeInput}
          value={value.minute}
        />
        <View style={styles.periodGroup}>
          {(["AM", "PM"] as const).map((period) => (
            <TouchableOpacity
              key={period}
              activeOpacity={0.84}
              onPress={() => onChange({ ...value, period })}
              style={[styles.periodChip, value.period === period && styles.periodChipActive]}
            >
              <Text
                style={[styles.periodChipText, value.period === period && styles.periodChipTextActive]}
              >
                {period}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        {isTimeValueComplete(value) ? (
          <TouchableOpacity
            accessibilityLabel={`Clear ${label}`}
            activeOpacity={0.84}
            onPress={() => onChange(EMPTY_TIME)}
            style={styles.clearButton}
          >
            <Text translate style={styles.clearButtonText}>Clear</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

export function EditAttendanceModal({
  attendanceDate,
  onClose,
  record,
  staffMember,
  visible,
  selfEdit = false,
  onSaved,
}: EditAttendanceModalProps) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const { markAttendance, markingStaffIds, updateAttendance, updatingAttendanceIds } =
    useAttendanceActions();
  // Marking a day from scratch stays an owner/admin action, so a staff member
  // editing their own attendance always has a record to edit.
  const isMarkMode = !record && !selfEdit;
  const isSaving = isMarkMode
    ? markingStaffIds.includes(staffMember?.id ?? "")
    : updatingAttendanceIds.includes(record?.id ?? "");

  const [status, setStatus] = useState<ManualAttendanceStatus>("present");
  const [checkInTime, setCheckInTime] = useState<TimeValue>(EMPTY_TIME);
  const [checkOutTime, setCheckOutTime] = useState<TimeValue>(EMPTY_TIME);
  const [history, setHistory] = useState<AttendanceTimeEdit[] | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  useEffect(() => {
    if (!visible || selfEdit || !record?.id) return;
    let active = true;
    setHistory(null);
    setHistoryFailed(false);
    attendanceService.getEditHistory(record.id).then(rows => { if (active) setHistory(rows); })
      .catch(() => { if (active) setHistoryFailed(true); });
    return () => { active = false; };
  }, [visible, selfEdit, record?.id]);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      return;
    }

    setStatus(record ? statusKeyToManualStatus(record.statusKey) : "present");
    setCheckInTime(toTimeValue(record?.checkInTime) ?? EMPTY_TIME);
    setCheckOutTime(toTimeValue(record?.checkOutTime) ?? EMPTY_TIME);
    setNote("");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, record?.id, staffMember?.id]);

  if (!staffMember || (selfEdit && !record)) {
    return null;
  }

  const handleSave = async () => {
    setError(null);

    try {
      if (isMarkMode) {
        await markAttendance(staffMember.id, status, note.trim() || undefined, attendanceDate);
        onSaved?.();
        onClose();
        return;
      }

      if (!record) {
        return;
      }

      if (isTimeValuePartial(checkInTime)) {
        setError("Enter both hour and minute for check-in time, or leave both blank.");
        return;
      }

      if (isTimeValuePartial(checkOutTime)) {
        setError("Enter both hour and minute for check-out time, or leave both blank.");
        return;
      }

      const referenceDate = new Date(`${record?.date?.slice(0, 10) || attendanceDate}T00:00:00`);
      const checkInDate = timeValueToDate(checkInTime, referenceDate);
      const rawCheckOutDate = timeValueToDate(checkOutTime, referenceDate);

      if (isTimeValueComplete(checkInTime) && !checkInDate) {
        setError("Enter a valid check-in time.");
        return;
      }

      if (isTimeValueComplete(checkOutTime) && !rawCheckOutDate) {
        setError("Enter a valid check-out time.");
        return;
      }

      const checkOutDate = resolveCheckOutDate(checkInDate, rawCheckOutDate);

      if (rawCheckOutDate && !checkOutDate) {
        setError("Check-out time cannot be earlier than check-in time.");
        return;
      }

      await updateAttendance(record.id, {
        // Omitted on a self-edit so the API recalculates the status from the
        // corrected punches instead of taking it from the staff member.
        ...(!selfEdit && status !== statusKeyToManualStatus(record.statusKey) ? { status } : {}),
        ...(checkInDate && !sameClock(checkInTime, record.checkInTime) ? { checkInTime: checkInDate.toISOString() } : {}),
        ...(checkOutDate && !sameClock(checkOutTime, record.checkOutTime) ? { checkOutTime: checkOutDate.toISOString() } : {}),
        notes: note.trim() || undefined,
      }, attendanceDate);
      onSaved?.();
      onClose();
    } catch (thunkError) {
      const rejectValue = thunkError as Partial<AttendanceRejectValue> | undefined;

      setError(getAttendanceErrorMessage(rejectValue?.kind, rejectValue?.message));
    }
  };

  return (
    <StaffBottomSheet
      footer={
        <>
          <TouchableOpacity
            activeOpacity={0.84}
            disabled={isSaving}
            onPress={onClose}
            style={[styles.cancelButton, isSaving && styles.buttonDisabled]}
          >
            <Text translate style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.84}
            disabled={isSaving}
            onPress={() => void handleSave()}
            style={[styles.saveButton, isSaving && styles.buttonDisabled]}
          >
            {isSaving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text translate style={styles.saveButtonText}>Save</Text>
            )}
          </TouchableOpacity>
        </>
      }
      onClose={onClose}
      subtitle={staffMember.name + " | " + attendanceDate}
      title={isMarkMode ? "Mark Attendance" : "Edit Attendance"}
      visible={visible}
    >
      {!selfEdit ? (
        <>
          <Text translate style={styles.label}>Status</Text>
          <View style={styles.statusGrid}>
            {MANUAL_STATUS_OPTIONS.map((option) => (
              <TouchableOpacity
                key={option.value}
                activeOpacity={0.84}
                onPress={() => setStatus(option.value)}
                style={[styles.statusChip, status === option.value && styles.statusChipActive]}
              >
                <Text translate
                  style={[styles.statusChipText, status === option.value && styles.statusChipTextActive]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      {!isMarkMode ? (
        <>
          <TimeField label="Check In Time" onChange={setCheckInTime} value={checkInTime} />
          <TimeField label="Check Out Time" onChange={setCheckOutTime} value={checkOutTime} />
        </>
      ) : null}

      {!selfEdit && record && <View style={{ gap: 6 }}>
        <Text translate style={styles.label}>Edit history</Text>
        {historyFailed ? <Text translate>Could not load edit history.</Text> : !history ? <Text translate>Loading...</Text> :
          history.length ? history.map(entry => <View key={entry.id}>
            <Text>{entry.editor} | {formatAppDateTime(entry.edited_at)}</Text>
            {entry.old_in !== entry.new_in && <Text>Check-in: {formatAttendanceTime(entry.old_in)} to {formatAttendanceTime(entry.new_in)}</Text>}
            {entry.old_out !== entry.new_out && <Text>Check-out: {formatAttendanceTime(entry.old_out)} to {formatAttendanceTime(entry.new_out)}</Text>}
          </View>) : <Text translate>No time edits recorded.</Text>}
      </View>}
      <StaffTextField
        label="Note (optional)"
        multiline
        onChangeText={setNote}
        placeholder="Add a note..."
        value={note}
      />

      {error ? <Text translate style={styles.errorText}>{error}</Text> : null}
    </StaffBottomSheet>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  label: {
    color: Colors.heading,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 8,
  },
  statusGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.md,
  },
  statusChip: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  statusChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  statusChipText: {
    color: Colors.text2,
    fontSize: 12,
    fontWeight: "700",
  },
  statusChipTextActive: {
    color: Colors.onPrimary,
  },
  timeFieldGroup: {
    marginBottom: Spacing.md,
  },
  timeRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
  },
  timeInput: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    color: Colors.heading,
    fontSize: 14,
    fontWeight: "700",
    height: 44,
    textAlign: "center",
    width: 52,
  },
  timeSeparator: {
    color: Colors.text2,
    fontSize: 16,
    fontWeight: "800",
  },
  periodGroup: {
    flexDirection: "row",
    gap: 4,
  },
  periodChip: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 12,
  },
  periodChipActive: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.primaryDark,
  },
  periodChipText: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "800",
  },
  periodChipTextActive: {
    color: Colors.onPrimary,
  },
  clearButton: {
    marginLeft: 4,
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  clearButtonText: {
    color: Colors.error,
    fontSize: 11,
    fontWeight: "700",
  },
  errorText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
    marginTop: 4,
  },
  cancelButton: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: Radius.full,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
  },
  cancelButtonText: {
    color: Colors.primaryText,
    fontSize: 13,
    fontWeight: "800",
  },
  saveButton: {
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
  },
  saveButtonText: {
    color: Colors.onPrimary,
    fontSize: 13,
    fontWeight: "800",
  },
  buttonDisabled: {
    opacity: 0.55,
  },
});
