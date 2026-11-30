import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { Text } from "@/components/ui/AppTypography";
import { appAlert as Alert } from "@/services/appAlert";
import { Ionicons } from "@expo/vector-icons";
import { useMemo } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";

import {
  DashboardRadius as Radius,
  DashboardSpacing as Spacing,
} from "@/constants/theme";
import { StaffBottomSheet } from "@/features/staff/components/StaffBottomSheet";
import { StaffSectionCard } from "@/features/staff/components/StaffSectionCard";
import { StaffStateView } from "@/features/staff/components/StaffStateView";
import { StaffTextField } from "@/features/staff/components/StaffTextField";
import { useStaffAddresses } from "@/features/staff/hooks/useStaffAddresses";
import { useAppToast } from "@/hooks/useAppToast";
import { selectStaffAddressDeleting } from "@/store/staff/staff.slice";
import { useAppSelector } from "@/store/hooks";
import { selectCurrentUser } from "@/store/user/user.slice";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import type { StaffAddressListItem } from "@/types/staff";
import { canManageStaffLifecycle } from "@/utils/userProfile";

type StaffAddressSectionProps = {
  readOnly?: boolean;
  staffId?: string | null;
};

type AddressRowProps = {
  address: StaffAddressListItem;
  canDelete: boolean;
  onDelete: (address: StaffAddressListItem) => void;
  onEdit: (address: StaffAddressListItem) => void;
  staffId?: string | null;
};

function AddressRow({ address, canDelete, onDelete, onEdit, staffId }: AddressRowProps) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const deleting = useAppSelector((state) => selectStaffAddressDeleting(state, staffId, address.id));

  return (
    <View style={styles.row}>
      <View style={styles.rowInfo}>
        <View style={styles.rowHeader}>
          <Text style={styles.addressType}>{address.type}</Text>
          {address.isPrimary ? (
            <View style={styles.primaryPill}>
              <Text translate style={styles.primaryPillText}>Primary</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.addressLine}>{address.addressLine}</Text>

      </View>
      {canDelete ? (
      <View style={styles.rowActions}>
        <TouchableOpacity
          activeOpacity={0.84}
          disabled={!canDelete || deleting}
          onPress={() => onEdit(address)}
          style={[styles.editButton, (!canDelete || deleting) && styles.deleteButtonDisabled]}
        >
          <Text translate style={styles.editButtonText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.84}
          disabled={!canDelete || deleting}
          onPress={() => onDelete(address)}
          style={[styles.deleteButton, (!canDelete || deleting) && styles.deleteButtonDisabled]}
        >
          {deleting ? (
            <ActivityIndicator color={Colors.error} size="small" />
          ) : (
            <Text translate style={styles.deleteButtonText}>Delete</Text>
          )}
        </TouchableOpacity>
      </View>
      ) : null}
    </View>
  );
}

export function StaffAddressSection({ readOnly = false, staffId }: StaffAddressSectionProps) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const controller = useStaffAddresses(staffId);
  const toast = useAppToast();
  const currentUser = useAppSelector(selectCurrentUser);
  const canManageAddresses = canManageStaffLifecycle(currentUser?.role);

  const handleDelete = (address: StaffAddressListItem) => {
    if (!canManageAddresses) {
      Alert.alert("Permission required", "You don't have permission to delete a staff address.");
      return;
    }

    Alert.alert(
      "Delete Address",
      `Are you sure you want to delete this ${address.type.toLowerCase()} address? This action cannot be undone.`,
      [
        { style: "cancel", text: "Cancel" },
        {
          onPress: () => void handleConfirmDelete(address),
          style: "destructive",
          text: "Delete",
        },
      ],
    );
  };

  const handleConfirmDelete = async (address: StaffAddressListItem) => {
    const result = await controller.deleteAddress(address.id);

    if (!result.success) {
      Alert.alert("Unable to delete address", result.message ?? "Something went wrong. Please try again.");
      return;
    }

    toast.showSuccess("Address deleted successfully.");
  };

  return (
    <StaffSectionCard
      action={
        readOnly ? null :
        <TouchableOpacity
          activeOpacity={0.84}
          onPress={controller.openCreateForm}
          style={styles.addButton}
        >
          <Ionicons name="add" size={16} color="#FFFFFF" />
          <Text translate style={styles.addButtonText}>Add</Text>
        </TouchableOpacity>
      }
      title="Staff Address"
    >
      {controller.listError ? (
        <StaffStateView
          actionLabel="Retry"
          description={controller.listError}
          onAction={controller.refresh}
          title="Unable to load addresses"
          variant="error"
        />
      ) : null}
      {!controller.listError && controller.loading ? (
        <StaffStateView description="Fetching saved staff addresses." loading title="Loading addresses" />
      ) : null}
      {!controller.listError && !controller.loading && controller.addresses.length === 0 ? (
        <StaffStateView
          description="Add a staff address for records and correspondence."
          title="No address added"
        />
      ) : null}
      {!controller.listError && !controller.loading && controller.addresses.length > 0 ? (
        <View style={styles.list}>
          {controller.addresses.map((address) => (
            <AddressRow
              key={address.id}
              address={address}
              canDelete={!readOnly && canManageAddresses}
              onDelete={handleDelete}
              onEdit={readOnly ? () => undefined : controller.openEditForm}
              staffId={staffId}
            />
          ))}
        </View>
      ) : null}

      <StaffBottomSheet
        onClose={controller.closeForm}
        subtitle="Address name and full address are required."
        title={controller.editingAddress ? "Edit Address" : "Add Address"}
        visible={controller.isFormOpen}
      >
        <StaffTextField
          autoCapitalize="words"
          error={controller.formErrors.address_name}
          label="Address Name"
          onChangeText={(value) => controller.updateField("addressName", value)}
          placeholder="Home, Work, Billing"
          value={controller.form.addressName}
        />
        <StaffTextField
          error={controller.formErrors.address}
          label="Full Address"
          multiline
          onChangeText={(value) => controller.updateField("addressLine", value)}
          placeholder="House / street / area, city, state, postal code, country"
          value={controller.form.addressLine}
        />

        {controller.error ? <Text style={styles.errorText}>{controller.error}</Text> : null}
        {!controller.isFormValid ? (
          <Text translate style={styles.hintText}>Enter an address name and full address to continue.</Text>
        ) : null}

        <View style={styles.footer}>
          <TouchableOpacity
            activeOpacity={0.84}
            disabled={controller.saving}
            onPress={controller.closeForm}
            style={styles.cancelButton}
          >
            <Text translate style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.84}
            disabled={!controller.isFormValid || controller.saving}
            onPress={controller.save}
            style={[
              styles.saveButton,
              (!controller.isFormValid || controller.saving) && styles.saveButtonDisabled,
            ]}
          >
            {controller.saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text translate style={styles.saveButtonText}>
                {controller.editingAddress ? "Update" : "Save"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </StaffBottomSheet>
    </StaffSectionCard>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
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
    gap: 8,
  },
  addressType: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "800",
  },
  primaryPill: {
    backgroundColor: Colors.successBg,
    borderRadius: Radius.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  primaryPillText: {
    color: Colors.success,
    fontSize: 10,
    fontWeight: "800",
  },
  addressLine: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
    marginTop: Spacing.sm,
  },
  addressMeta: {
    color: Colors.text2,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 2,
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
  deleteButtonDisabled: {
    opacity: 0.5,
  },
  deleteButtonText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: "800",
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
