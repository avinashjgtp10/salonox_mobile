import { useCallback, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { AppStatusBar } from "@/components/ui/AppStatusBar";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { PearlBackground } from "@/components/auth/pearl/PearlBackground";
import { pearl } from "@/components/auth/pearl/themedPearl";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { DateRangePickerSheet } from "@/components/ui/DateRangePickerSheet";
import { FilterSheet, type FilterField, type FilterSelection } from "@/components/ui/FilterSheet";
import { EmptyState, ErrorState, InlineLoader } from "@/components/ui/StateViews";
import { StaffHeader } from "@/features/staff/components/StaffPearl";
import { useAppToast } from "@/hooks/useAppToast";
import { usePermissions } from "@/hooks/usePermissions";
import { appAlert as Alert } from "@/services/appAlert";
import { Radius } from "@/theme/metrics";
import { dateRangeLabel } from "@/utils/dateRangePresets";
import { LEAVE_STATUSES, type LeaveStatus, type SalonLeaveRequest } from "@/types/staffLeaves";
import { LEAVE_STATUS_LABELS } from "@/features/leaves/utils/leaveRules";
import { LeaveRequestCard } from "@/features/leaves/components/LeaveRequestCard";
import {
  createDefaultLeaveFilters,
  isDefaultLeaveFilters,
  useSalonLeaveRequests,
  type LeaveSummary,
} from "@/features/leaves/hooks/useSalonLeaveRequests";

const REJECT_REASON_MAX_LENGTH = 255;

const SUMMARY_CARDS: { key: keyof LeaveSummary; label: string }[] = [
  { key: "total", label: "Total" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "cancelled", label: "Cancelled" },
];

/**
 * Leave Management — every staff leave request of the salon, for an owner or a
 * manager to approve or reject.
 *
 * It reads the same salon-wide endpoint as the web's Staff Leave Report, and
 * writes a decision back through the per-staff leave endpoint, so a decision
 * taken here shows on the web, in the Staff Leave Report, and on the staff
 * member's own Leaves screen without any further sync.
 *
 * A decision needs the `add_time_off` permission, which is what the server
 * enforces on the write; without it the screen stays readable and the Approve
 * and Reject buttons are not offered.
 */
export function LeaveManagementScreen() {
  "use no memo";
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const toast = useAppToast();
  const { can } = usePermissions();
  const canDecide = can("add_time_off");
  // A rejection has to say why, so it is a sheet with a required note rather
  // than the yes/no alert an approval uses.
  const [rejecting, setRejecting] = useState<SalonLeaveRequest | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectSubmitted, setRejectSubmitted] = useState(false);

  const {
    decide,
    decidingId,
    error,
    filters,
    leaveTypeOptions,
    loaded,
    loading,
    pendingCount,
    refresh,
    setFilters,
    staffOptions,
    summary,
    visibleRequests,
  } = useSalonLeaveRequests();

  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [rangeSheetVisible, setRangeSheetVisible] = useState(false);

  const filterFields = useMemo<FilterField[]>(() => [
    { key: "staffIds", label: "Staff", options: staffOptions, searchable: true },
    { key: "leaveTypes", label: "Leave type", options: leaveTypeOptions },
    {
      key: "statuses",
      label: "Status",
      options: LEAVE_STATUSES.map((status) => ({ id: status, label: LEAVE_STATUS_LABELS[status] })),
    },
  ], [leaveTypeOptions, staffOptions]);

  const filterSelection = useMemo<FilterSelection>(() => ({
    leaveTypes: filters.leaveTypes,
    staffIds: filters.staffIds,
    statuses: filters.statuses,
  }), [filters.leaveTypes, filters.staffIds, filters.statuses]);

  const activeFilterCount =
    filters.staffIds.length + filters.leaveTypes.length + filters.statuses.length;
  // Measured against the opening state (this month), so a changed date range
  // counts as narrowing and "Clear filters" is offered when a preset like Today
  // leaves the list empty — but not on arrival, when nothing has been picked yet.
  const isNarrowed = !isDefaultLeaveFilters(filters);

  const applyFilters = (selection: FilterSelection) => {
    setFilters((current) => ({
      ...current,
      leaveTypes: selection.leaveTypes ?? [],
      staffIds: selection.staffIds ?? [],
      statuses: (selection.statuses ?? []).filter(
        (status): status is LeaveStatus => (LEAVE_STATUSES as readonly string[]).includes(status),
      ),
    }));
    setFilterSheetVisible(false);
  };

  // A cleared range means "every record", which the endpoint gives when it is
  // sent no dates — so the empty string is kept rather than falling back to the
  // opening window.
  const applyRange = (startDate: string | null, endDate: string | null) => {
    setFilters((current) => ({ ...current, endDate: endDate ?? "", startDate: startDate ?? "" }));
    setRangeSheetVisible(false);
  };

  const resetFilters = () => setFilters(createDefaultLeaveFilters());

  const runDecision = useCallback(
    async (request: SalonLeaveRequest, status: Extract<LeaveStatus, "approved" | "rejected">, rejectionReason?: string) => {
      const result = await decide(request, status, rejectionReason);

      if (!result.ok) {
        Alert.alert(status === "approved" ? "Unable to approve leave" : "Unable to reject leave", result.message ?? "");
        return;
      }

      toast.showSuccess(
        status === "approved"
          ? `Leave approved for ${request.staffName || "this staff member"}.`
          : `Leave rejected for ${request.staffName || "this staff member"}.`,
      );
    },
    [decide, toast],
  );

  const confirmApprove = (request: SalonLeaveRequest) => {
    Alert.alert(
      "Approve leave",
      `Approve ${request.days === 1 ? "1 day" : `${request.days} days`} of leave for ${request.staffName || "this staff member"}? The days will show as leave on their attendance and calendar.`,
      [
        { style: "cancel", text: "Cancel" },
        { onPress: () => void runDecision(request, "approved"), text: "Approve" },
      ],
    );
  };

  const confirmReject = (request: SalonLeaveRequest) => {
    setRejecting(request);
    setRejectReason("");
    setRejectSubmitted(false);
  };

  const closeReject = () => {
    setRejecting(null);
    setRejectReason("");
    setRejectSubmitted(false);
  };

  const submitReject = async () => {
    setRejectSubmitted(true);
    const request = rejecting;
    const reason = rejectReason.trim();
    if (!request || !reason) return;

    closeReject();
    await runDecision(request, "rejected", reason);
  };

  const openHistory = (request: SalonLeaveRequest) => {
    if (!request.staffId) return;
    router.push(`/team/${request.staffId}/leaves` as Href);
  };

  const listEmpty = () => {
    if (loading && !loaded) return <InlineLoader label="Loading leave requests" />;
    if (error) return <ErrorState message={error} onRetry={() => void refresh()} />;
    if (isNarrowed) {
      return (
        <EmptyState
          accent="blue"
          description="No leave request matches the date range and filters you picked. Clear them to see every request."
          icon="funnel-outline"
          title="Nothing to show"
        />
      );
    }

    // The list opens on this month, so say so rather than implying the salon has
    // never had a leave request.
    return (
      <EmptyState
        accent="green"
        description="Nothing so far this month. Change the date range to see earlier requests, or wait for your staff to apply."
        icon="calendar-outline"
        title="No leave requests this month"
      />
    );
  };

  return (
    <PearlBackground>
      <SafeAreaView edges={["top"]} style={styles.safeArea}>
        <AppStatusBar />
        <FlatList
          contentContainerStyle={styles.content}
          data={visibleRequests}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={listEmpty}
          refreshControl={
            <RefreshControl
              colors={[pearl.accent]}
              onRefresh={() => void refresh()}
              refreshing={loading && loaded}
              tintColor={Colors.primary}
            />
          }
          renderItem={({ item }) => (
            <LeaveRequestCard
              busy={decidingId === item.id}
              canDecide={canDecide}
              onApprove={confirmApprove}
              onOpenHistory={openHistory}
              onReject={confirmReject}
              request={item}
            />
          )}
          ListHeaderComponent={
            <View style={styles.header}>
              <StaffHeader
                onBack={() => router.back()}
                subtitle="Approve, reject and track staff leave"
                title="Leave Management"
              />

              {pendingCount > 0 ? (
                <View style={styles.banner}>
                  <View style={styles.bannerIcon}>
                    <Ionicons name="notifications-outline" size={16} color={Colors.warning} />
                  </View>
                  <Text style={styles.bannerText}>
                    {pendingCount === 1
                      ? "1 leave request is waiting for your decision."
                      : `${pendingCount} leave requests are waiting for your decision.`}
                  </Text>
                </View>
              ) : null}

              <View style={styles.summaryRow}>
                {SUMMARY_CARDS.map((card) => (
                  <View key={card.key} style={styles.summaryCard}>
                    <Text style={styles.summaryValue}>{summary[card.key]}</Text>
                    <Text translate style={styles.summaryLabel}>{card.label}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.paidRow}>
                <Text translate style={styles.paidLabel}>Paid</Text>
                <Text style={styles.paidValue}>{summary.paid}</Text>
                <View style={styles.paidDivider} />
                <Text translate style={styles.paidLabel}>Unpaid</Text>
                <Text style={styles.paidValue}>{summary.unpaid}</Text>
                {summary.unclassified > 0 ? (
                  <>
                    <View style={styles.paidDivider} />
                    <Text translate style={styles.paidLabel}>Not set</Text>
                    <Text style={styles.paidValue}>{summary.unclassified}</Text>
                  </>
                ) : null}
              </View>

              <View style={styles.searchRow}>
                <Ionicons name="search" size={16} color={Colors.text2} />
                <TextInput
                  onChangeText={(value) => setFilters((current) => ({ ...current, search: value }))}
                  placeholder="Staff, role or reason"
                  placeholderTextColor={Colors.placeholder}
                  style={styles.searchInput}
                  value={filters.search}
                />
                {filters.search ? (
                  <TouchableOpacity
                    accessibilityLabel="Clear search"
                    accessibilityRole="button"
                    onPress={() => setFilters((current) => ({ ...current, search: "" }))}
                  >
                    <Ionicons name="close-circle" size={16} color={Colors.text2} />
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.controlRow}>
                <TouchableOpacity
                  accessibilityLabel="Leave date range"
                  accessibilityRole="button"
                  onPress={() => setRangeSheetVisible(true)}
                  style={[styles.control, styles.controlGrow]}
                >
                  <Ionicons name="calendar-outline" size={15} color={Colors.primaryText} />
                  <Text numberOfLines={1} style={styles.controlText}>
                    {dateRangeLabel(filters.startDate || null, filters.endDate || null)}
                  </Text>
                  <Ionicons name="chevron-down" size={14} color={Colors.primaryText} />
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => setFilterSheetVisible(true)}
                  style={[styles.control, activeFilterCount > 0 && styles.controlActive]}
                >
                  <Ionicons name="filter" size={15} color={Colors.primaryText} />
                  <Text translate style={styles.controlText}>Filters</Text>
                  {activeFilterCount > 0 ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{activeFilterCount}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              </View>

              {isNarrowed ? (
                <TouchableOpacity accessibilityRole="button" onPress={resetFilters} style={styles.reset}>
                  <Text translate style={styles.resetText}>Clear filters</Text>
                </TouchableOpacity>
              ) : null}

              {!canDecide && loaded ? (
                <Text translate style={styles.readOnly}>
                  You can view leave requests. Approving or rejecting needs the Add Time Off permission.
                </Text>
              ) : null}
            </View>
          }
        />

        <FilterSheet
          pearlStyle
          centered={false}
          fields={filterFields}
          onApply={applyFilters}
          onClose={() => setFilterSheetVisible(false)}
          selected={filterSelection}
          visible={filterSheetVisible}
        />
        <BottomSheet
          avoidKeyboard
          centered={false}
          pearlStyle
          onClose={closeReject}
          subtitle={rejecting ? `${rejecting.staffName || "This staff member"} will see this reason on their request.` : undefined}
          title="Reject leave"
          visible={Boolean(rejecting)}
          // The sheet's own footer is already the row, with its own gap; an
          // extra View in between left both buttons sizing against an auto
          // width and collapsing away, so these are direct children like
          // every other sheet footer in the app.
          footer={
            <>
              <TouchableOpacity accessibilityRole="button" activeOpacity={0.84} onPress={closeReject} style={styles.rejectCancel}>
                <Text translate style={styles.rejectCancelText}>Cancel</Text>
              </TouchableOpacity>
              {/* Always solid: greying it out until a reason is typed left the
                  label washed out at the moment the sheet opens, which read as
                  a missing button. Pressing it empty shows the error below. */}
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.84}
                onPress={() => void submitReject()}
                style={styles.rejectConfirm}
              >
                <Text translate style={styles.rejectConfirmText}>Reject</Text>
              </TouchableOpacity>
            </>
          }
        >
          <Text translate style={styles.rejectLabel}>Reason for rejection</Text>
          <TextInput
            autoFocus
            maxLength={REJECT_REASON_MAX_LENGTH}
            multiline
            onChangeText={setRejectReason}
            placeholder="Tell them why this request cannot be approved"
            placeholderTextColor={Colors.placeholder}
            style={styles.rejectInput}
            value={rejectReason}
          />
          <Text style={styles.rejectCounter}>{`${rejectReason.length}/${REJECT_REASON_MAX_LENGTH}`}</Text>
          {rejectSubmitted && !rejectReason.trim() ? (
            <Text translate style={styles.rejectError}>Enter a reason so the staff member knows why.</Text>
          ) : null}
        </BottomSheet>

        <DateRangePickerSheet
          allowAllTime
          pearlStyle
          centered={false}
          endDate={filters.endDate || null}
          mode="range"
          onApply={applyRange}
          onClose={() => setRangeSheetVisible(false)}
          startDate={filters.startDate || null}
          title="Leave date range"
          visible={rangeSheetVisible}
        />
      </SafeAreaView>
    </PearlBackground>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  rejectLabel: { color: Colors.heading, fontSize: 12, fontWeight: "800", marginBottom: 8 },
  rejectInput: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    color: Colors.text,
    fontSize: 13,
    minHeight: 96,
    padding: 12,
    textAlignVertical: "top",
  },
  rejectCounter: { color: Colors.text2, fontSize: 10, marginTop: 6, textAlign: "right" },
  rejectError: { color: Colors.error, fontSize: 12, fontWeight: "700", marginTop: 6 },
  rejectCancel: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  rejectCancelText: { color: Colors.heading, fontSize: 13, fontWeight: "800" },
  rejectConfirm: {
    alignItems: "center",
    backgroundColor: Colors.error,
    borderRadius: Radius.md,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  rejectConfirmText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  safeArea: { flex: 1 },
  content: { gap: 12, padding: 16, paddingBottom: 36 },
  header: { gap: 12 },
  banner: {
    alignItems: "center",
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.md,
    flexDirection: "row",
    gap: 9,
    padding: 11,
  },
  bannerIcon: { alignItems: "center", justifyContent: "center" },
  bannerText: { color: Colors.heading, flex: 1, fontSize: 12, fontWeight: "700", lineHeight: 17 },
  // Five across left no room for "Cancelled", so they wrap instead of shrinking.
  summaryRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  summaryCard: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexBasis: "30%",
    flexGrow: 1,
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  summaryValue: { color: Colors.heading, fontSize: 18, fontWeight: "800" },
  summaryLabel: { color: Colors.text2, fontSize: 11, fontWeight: "700", textAlign: "center" },
  paidRow: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: Radius.md,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  paidLabel: { color: Colors.text2, fontSize: 11, fontWeight: "700" },
  paidValue: { color: Colors.heading, fontSize: 12, fontWeight: "800" },
  paidDivider: { backgroundColor: Colors.border, height: 14, marginHorizontal: 4, width: 1 },
  searchRow: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
  },
  searchInput: { color: Colors.text, flex: 1, fontSize: 13, paddingVertical: 0 },
  controlRow: { flexDirection: "row", gap: 8 },
  control: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    minHeight: 42,
    paddingHorizontal: 13,
  },
  controlGrow: { flex: 1 },
  controlActive: { borderColor: Colors.primary },
  controlText: { color: Colors.primaryText, flexShrink: 1, fontSize: 12, fontWeight: "700" },
  badge: {
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    justifyContent: "center",
    minWidth: 18,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  badgeText: { color: Colors.onPrimary, fontSize: 10, fontWeight: "800" },
  reset: { alignSelf: "flex-start" },
  resetText: { color: Colors.primaryText, fontSize: 12, fontWeight: "800" },
  readOnly: { color: Colors.text2, fontSize: 11, lineHeight: 16 },
});
