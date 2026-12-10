import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { Text } from "@/components/ui/AppTypography";
import { appAlert as Alert } from "@/services/appAlert";
import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

import { Radius, Spacing } from "@/theme/metrics";
import { StaffBottomSheet } from "@/features/staff/components/StaffBottomSheet";
import { StaffSectionCard } from "@/features/staff/components/StaffSectionCard";
import { StaffStateView } from "@/features/staff/components/StaffStateView";
import { StaffTextField } from "@/features/staff/components/StaffTextField";
import { DateField } from "@/components/ui/DateField";
import { getLeaveTypeLabel, LEAVE_TYPE_OPTIONS } from "@/features/leaves/constants/leaveTypes";
import { usePearlPalette } from "@/components/auth/pearl/usePearlPalette";
import { useAppToast } from "@/hooks/useAppToast";
import {
  createLeaveThunk,
  deleteLeaveThunk,
  fetchLeavesThunk,
  updateLeaveThunk,
} from "@/middleware/staff/staffLeaves.thunk";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { formatAppDate } from "@/utils/dateTime";
import {
  selectLeaveCreateError,
  selectLeaveCreating,
  selectLeaveDeleting,
  selectLeaveUpdateError,
  selectLeaveUpdating,
  selectLeaves,
  selectLeavesError,
  selectLeavesLoaded,
  selectLeavesLoading,
} from "@/store/staff/staffLeaves.slice";
import { selectCurrentUser } from "@/store/user/user.slice";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import type { LeaveEntry } from "@/types/staffLeaves";
import { isValidStaffId } from "@/utils/staffIds";
import { canManageStaffLifecycle } from "@/utils/userProfile";

type StaffLeaveSectionProps = {
  staffId?: string | null;
};

const STATUS_OPTIONS = ["pending", "approved", "rejected"] as const;

const EMPTY_FORM = {
  endDate: "",
  notes: "",
  reason: "",
  startDate: "",
  type: "",
};

function getStatusPalette(status: string, Colors: ThemeColors) {
  switch (status.toLowerCase()) {
    case "approved":
      return { backgroundColor: Colors.successBg, color: Colors.success };
    case "rejected":
      return { backgroundColor: Colors.errorBg, color: Colors.error };
    case "pending":
    default:
      return { backgroundColor: Colors.warningBg, color: Colors.warning };
  }
}

type LeaveRowProps = {
  canManage: boolean;
  leave: LeaveEntry;
  onDelete: (leave: LeaveEntry) => void;
  onEdit: (leave: LeaveEntry) => void;
  staffId?: string | null;
};

function LeaveRow({ canManage, leave, onDelete, onEdit, staffId }: LeaveRowProps) {
  const Colors = usePearlColors();
  // Named apart from the status palette below, which this row also uses.
  const fieldPalette = usePearlPalette();
  const styles = useMemo(() => createStyles(Colors, fieldPalette), [Colors, fieldPalette]);
  const deleting = useAppSelector((state) => selectLeaveDeleting(state, staffId, leave.id));
  const palette = getStatusPalette(leave.status, Colors);

  return (
    <View style={styles.row}>
      <View style={styles.rowInfo}>
        <View style={styles.rowHeader}>
          <Text style={styles.leaveType}>{leave.type}</Text>
          <View style={[styles.statusPill, { backgroundColor: palette.backgroundColor }]}>
            <Text style={[styles.statusPillText, { color: palette.color }]}>{leave.status}</Text>
          </View>
        </View>
        <Text style={styles.dateRange}>
          {formatAppDate(leave.startDate, "-")} — {formatAppDate(leave.endDate, "-")}
        </Text>
        {leave.reason ? <Text style={styles.meta}>{leave.reason}</Text> : null}
      </View>
      <View style={styles.rowActions}>
        <TouchableOpacity
          activeOpacity={0.84}
          disabled={deleting}
          onPress={() => onEdit(leave)}
          style={styles.editButton}
        >
          <Text translate style={styles.editButtonText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.84}
          disabled={!canManage || deleting}
          onPress={() => onDelete(leave)}
          style={[styles.deleteButton, (!canManage || deleting) && styles.buttonDisabled]}
        >
          {deleting ? (
            <ActivityIndicator color={Colors.error} size="small" />
          ) : (
            <Text translate style={styles.deleteButtonText}>Delete</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function StaffLeaveSection({ staffId }: StaffLeaveSectionProps) {
  const Colors = usePearlColors();
  const palette = usePearlPalette();
  const styles = useMemo(() => createStyles(Colors, palette), [Colors, palette]);
  const dispatch = useAppDispatch();
  const toast = useAppToast();
  const currentUser = useAppSelector(selectCurrentUser);
  const canManage = canManageStaffLifecycle(currentUser?.role);
  const leaves = useAppSelector((state) => selectLeaves(state, staffId));
  const loaded = useAppSelector((state) => selectLeavesLoaded(state, staffId));
  const loading = useAppSelector((state) => selectLeavesLoading(state, staffId));
  const listError = useAppSelector((state) => selectLeavesError(state, staffId));
  const creating = useAppSelector((state) => selectLeaveCreating(state, staffId));
  const createError = useAppSelector((state) => selectLeaveCreateError(state, staffId));

  const [editingLeave, setEditingLeave] = useState<LeaveEntry | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [status, setStatus] = useState<string>("pending");
  const [form, setForm] = useState(EMPTY_FORM);

  const updating = useAppSelector((state) =>
    selectLeaveUpdating(state, staffId, editingLeave?.id),
  );
  const updateError = useAppSelector((state) =>
    selectLeaveUpdateError(state, staffId, editingLeave?.id),
  );
  const saving = creating || updating;
  const error = editingLeave ? updateError : createError;
  // A type the app does not offer (written by the web) still needs a chip, or
  // editing that leave would show no selection and saving would change its type.
  const typeOptions = useMemo(() => {
    const current = form.type.trim().toLowerCase();
    if (!current || LEAVE_TYPE_OPTIONS.some((option) => option.id === current)) return LEAVE_TYPE_OPTIONS;
    return [...LEAVE_TYPE_OPTIONS, { id: current, label: getLeaveTypeLabel(current) }];
  }, [form.type]);
  const isValid = /^\d{4}-\d{2}-\d{2}$/.test(form.startDate.trim()) && /^\d{4}-\d{2}-\d{2}$/.test(form.endDate.trim()) && form.endDate >= form.startDate && form.type.trim().length > 0 && form.reason.length <= 255;

  useEffect(() => {
    if (staffId && isValidStaffId(staffId) && !loaded && !loading) {
      void dispatch(fetchLeavesThunk(staffId));
    }
  }, [dispatch, loaded, loading, staffId]);

  const refresh = () => {
    if (staffId) {
      void dispatch(fetchLeavesThunk(staffId));
    }
  };

  const openCreateForm = () => {
    setEditingLeave(null);
    setForm(EMPTY_FORM);
    setStatus("pending");
    setIsFormOpen(true);
  };

  const openEditForm = (leave: LeaveEntry) => {
    setEditingLeave(leave);
    setForm({
      endDate: leave.endDate ?? "",
      notes: leave.notes ?? "",
      reason: leave.reason ?? "",
      startDate: leave.startDate ?? "",
      type: leave.type ?? "",
    });
    setStatus(leave.status || "pending");
    setIsFormOpen(true);
  };

  const closeForm = () => {
    if (saving) {
      return;
    }

    setEditingLeave(null);
    setForm(EMPTY_FORM);
    setIsFormOpen(false);
  };

  const handleSave = async () => {
    if (!staffId || !isValid) {
      return;
    }

    const action = editingLeave
      ? await dispatch(
          updateLeaveThunk({
            recordId: editingLeave.id,
            staffId,
            updates: {
              end_date: form.endDate.trim(),
              reason: form.reason.trim() || undefined,
              start_date: form.startDate.trim(),
              status,
              leave_type: form.type.trim(),
            },
          }),
        )
      : await dispatch(
          createLeaveThunk({
            payload: {
              end_date: form.endDate.trim(),
              reason: form.reason.trim() || undefined,
              start_date: form.startDate.trim(),
              leave_type: form.type.trim(),
            },
            staffId,
          }),
        );

    const succeeded = createLeaveThunk.fulfilled.match(action) || updateLeaveThunk.fulfilled.match(action);

    if (succeeded) {
      toast.showSuccess(editingLeave ? "Leave request updated successfully." : "Leave request created successfully.");
      closeForm();
    }
  };

  const handleDelete = (leave: LeaveEntry) => {
    if (!canManage) {
      Alert.alert("Permission required", "You don't have permission to delete a leave request.");
      return;
    }

    Alert.alert(
      "Delete Leave",
      "Are you sure you want to delete this leave request? This action cannot be undone.",
      [
        { style: "cancel", text: "Cancel" },
        { onPress: () => void handleConfirmDelete(leave), style: "destructive", text: "Delete" },
      ],
    );
  };

  const handleConfirmDelete = async (leave: LeaveEntry) => {
    if (!staffId) {
      return;
    }

    const resultAction = await dispatch(deleteLeaveThunk({ recordId: leave.id, staffId }));

    if (deleteLeaveThunk.rejected.match(resultAction)) {
      Alert.alert(
        "Unable to delete leave",
        resultAction.payload?.message ?? "Something went wrong. Please try again.",
      );
      return;
    }

    toast.showSuccess("Leave request deleted successfully.");
  };

  const sortedLeaves = useMemo(
    () => [...leaves].sort((a, b) => (b.startDate ?? "").localeCompare(a.startDate ?? "")),
    [leaves],
  );

  return (
    <StaffSectionCard
      action={
        <TouchableOpacity activeOpacity={0.84} onPress={openCreateForm} style={styles.addButton}>
          <Ionicons name="add" size={16} color="#FFFFFF" />
          <Text translate style={styles.addButtonText}>Add</Text>
        </TouchableOpacity>
      }
      title="Leaves"
    >
      {listError ? (
        <StaffStateView
          actionLabel="Retry"
          description={listError}
          onAction={refresh}
          title="Unable to load leaves"
          variant="error"
        />
      ) : null}
      {!listError && loading && !loaded ? (
        <StaffStateView description="Fetching leave requests." loading title="Loading leaves" />
      ) : null}
      {!listError && loaded && sortedLeaves.length === 0 ? (
        <StaffStateView description="No leave requests recorded yet." title="No leaves" />
      ) : null}
      {!listError && sortedLeaves.length > 0 ? (
        <View style={styles.list}>
          {sortedLeaves.map((leave) => (
            <LeaveRow
              key={leave.id}
              canManage={canManage}
              leave={leave}
              onDelete={handleDelete}
              onEdit={openEditForm}
              staffId={staffId}
            />
          ))}
        </View>
      ) : null}

      <StaffBottomSheet
        onClose={closeForm}
        subtitle="Start date and end date are required."
        title={editingLeave ? "Edit Leave" : "Request Leave"}
        visible={isFormOpen}
      >
        <View style={styles.sheetField}>
          <Text translate style={styles.sheetLabel}>Type</Text>
          {/* The same catalogue the staff member picks from when they apply, so
              a leave added here reads identically everywhere it is shown. A type
              written by the web (Day Off, Time Off) is not in that list, so it is
              kept as an extra chip rather than silently replaced on edit. */}
          <View style={styles.typeGrid}>
            {typeOptions.map((option) => {
              const isActive = option.id === form.type;

              return (
                <TouchableOpacity
                  key={option.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isActive }}
                  activeOpacity={0.84}
                  onPress={() => setForm((current) => ({ ...current, type: option.id }))}
                  style={[styles.statusChip, isActive && styles.statusChipActive]}
                >
                  <Text style={[styles.statusChipText, isActive && styles.statusChipTextActive]}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <DateField
          pearlStyle
          containerStyle={styles.sheetField}
          inputStyle={styles.sheetDateInput}
          label="Start Date"
          onChange={(value) =>
            setForm((current) => ({
              ...current,
              startDate: value,
              // Keeps the range valid as the start moves past the end.
              endDate: current.endDate && current.endDate < value ? value : current.endDate,
            }))
          }
          placeholder="Select a date"
          value={form.startDate}
        />
        <DateField
          pearlStyle
          containerStyle={styles.sheetField}
          inputStyle={styles.sheetDateInput}
          label="End Date"
          minimumDate={form.startDate ? new Date(form.startDate + "T12:00:00") : undefined}
          onChange={(value) => setForm((current) => ({ ...current, endDate: value }))}
          placeholder="Select a date"
          value={form.endDate}
        />
        <StaffTextField
          maxLength={255}
          label="Reason"
          multiline
          onChangeText={(value) => setForm((current) => ({ ...current, reason: value }))}
          placeholder="Optional reason"
          value={form.reason}
        />

        {editingLeave ? (
          <View style={styles.statusGrid}>
            {STATUS_OPTIONS.map((option) => {
              const isActive = option === status;

              return (
                <TouchableOpacity
                  key={option}
                  activeOpacity={0.84}
                  onPress={() => setStatus(option)}
                  style={[styles.statusChip, isActive && styles.statusChipActive]}
                >
                  <Text style={[styles.statusChipText, isActive && styles.statusChipTextActive]}>
                    {option}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {error ? <Text translate style={styles.errorText}>{error}</Text> : null}
        {!isValid ? (
          <Text translate style={styles.hintText}>Enter a leave type and valid dates, with end on or after start.</Text>
        ) : null}

        <View style={styles.footer}>
          <TouchableOpacity
            activeOpacity={0.84}
            disabled={saving}
            onPress={closeForm}
            style={styles.cancelButton}
          >
            <Text translate style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.84}
            disabled={!isValid || saving}
            onPress={() => void handleSave()}
            style={[styles.saveButton, (!isValid || saving) && styles.saveButtonDisabled]}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text translate style={styles.saveButtonText}>{editingLeave ? "Update" : "Save"}</Text>
            )}
          </TouchableOpacity>
        </View>
      </StaffBottomSheet>
    </StaffSectionCard>
  );
}

const createStyles = (Colors: ThemeColors, palette: ReturnType<typeof usePearlPalette>) => StyleSheet.create({
  // The sheet spaces its rows with a gap, so each field clears its own margin.
  sheetField: { marginBottom: 0 },
  sheetLabel: { color: Colors.heading, fontSize: 12, fontWeight: "600", marginBottom: 8 },
  sheetDateInput: { backgroundColor: palette.field, borderColor: palette.fieldBorder },
  typeGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  addButton: {
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    flexDirection: "row",
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 12,
  },
  addButtonText: {
    color: Colors.onPrimary,
    fontSize: 12,
    fontWeight: "800",
  },
  list: {
    gap: 10,
  },
  row: {
    alignItems: "flex-start",
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  rowInfo: {
    flex: 1,
  },
  rowActions: {
    gap: 8,
  },
  rowHeader: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  leaveType: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "800",
  },
  statusPill: {
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  dateRange: {
    color: Colors.heading,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 5,
  },
  meta: {
    color: Colors.text2,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
  },
  editButton: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 12,
  },
  editButtonText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "800",
  },
  deleteButton: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 12,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  deleteButtonText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: "800",
  },
  statusGrid: {
    flexDirection: "row",
    gap: 8,
    marginBottom: Spacing.md,
  },
  statusChip: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusChipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  statusChipText: {
    color: Colors.text2,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  statusChipTextActive: {
    color: Colors.onPrimary,
  },
  errorText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
    marginBottom: Spacing.sm,
  },
  hintText: {
    color: Colors.text2,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: Spacing.sm,
  },
  footer: {
    flexDirection: "row",
    gap: 10,
  },
  cancelButton: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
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
  saveButtonDisabled: {
    opacity: 0.55,
  },
  saveButtonText: {
    color: Colors.onPrimary,
    fontSize: 13,
    fontWeight: "800",
  },
});
