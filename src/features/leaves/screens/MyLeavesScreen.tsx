import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { AppStatusBar } from "@/components/ui/AppStatusBar";
import { Text } from "@/components/ui/AppTypography";
import { PearlBackground } from "@/components/auth/pearl/PearlBackground";
import { pearl } from "@/components/auth/pearl/themedPearl";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { ErrorState, InlineLoader } from "@/components/ui/StateViews";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { StaffHeader } from "@/features/staff/components/StaffPearl";
import { useAppToast } from "@/hooks/useAppToast";
import { appAlert as Alert } from "@/services/appAlert";
import { Radius } from "@/theme/metrics";
import { formatAppDate } from "@/utils/dateTime";
import { isValidStaffId } from "@/utils/staffIds";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { selectCurrentStaff } from "@/store/staff/staff.slice";
import { fetchLeavesThunk, updateLeaveThunk } from "@/middleware/staff/staffLeaves.thunk";
import {
  selectLeaveUpdating,
  selectLeaves,
  selectLeavesError,
  selectLeavesLoaded,
  selectLeavesLoading,
} from "@/store/staff/staffLeaves.slice";
import { toLeaveStatus, type LeaveEntry, type LeaveStatus } from "@/types/staffLeaves";
import { getLeaveTypeLabel, isPaidLeaveType } from "@/features/leaves/constants/leaveTypes";
import {
  canStaffCancelLeave,
  countLeaveDays,
  LEAVE_STATUS_LABELS,
} from "@/features/leaves/utils/leaveRules";
import { LeaveStatusPill } from "@/features/leaves/components/LeaveStatusPill";

type TabKey = "all" | LeaveStatus;

const TABS: { key: TabKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "cancelled", label: "Cancelled" },
];

function LeaveHistoryRow({
  busy,
  leave,
  onCancel,
}: {
  busy: boolean;
  leave: LeaveEntry;
  onCancel: (leave: LeaveEntry) => void;
}) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const status = toLeaveStatus(leave.status);
  const days = countLeaveDays((leave.startDate ?? "").slice(0, 10), (leave.endDate ?? "").slice(0, 10));
  const paid = isPaidLeaveType(leave.type);

  return (
    <View style={styles.row}>
      <View style={styles.rowHead}>
        <Text style={styles.rowTitle}>{getLeaveTypeLabel(leave.type)}</Text>
        <LeaveStatusPill status={status} />
      </View>

      <Text style={styles.rowDates}>
        {formatAppDate(leave.startDate, "—")} to {formatAppDate(leave.endDate, "—")}
      </Text>
      <Text style={styles.rowMeta}>
        {days === 1 ? "1 day" : `${days} days`}
        {paid === null ? "" : paid ? " · Paid" : " · Unpaid"}
        {leave.createdAt ? ` · Applied ${formatAppDate(leave.createdAt, "—")}` : ""}
      </Text>

      {leave.reason ? <Text style={styles.rowReason}>{leave.reason}</Text> : null}

      {/* The reason your manager gave, where the request itself is read. Older
          rejections carry none, so the request still explains itself. */}
      {status === "rejected" ? (
        leave.rejectionReason ? (
          <View style={styles.rejection}>
            <Text translate style={styles.rejectionLabel}>Rejection reason</Text>
            <Text style={styles.rejectionText}>{leave.rejectionReason}</Text>
          </View>
        ) : (
          <Text translate style={styles.rowNote}>
            Your manager rejected this request. Ask them for the reason.
          </Text>
        )
      ) : null}

      {canStaffCancelLeave(leave) ? (
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.84}
          disabled={busy}
          onPress={() => onCancel(leave)}
          style={[styles.cancelButton, busy && styles.buttonDisabled]}
        >
          {busy ? (
            <ActivityIndicator color={Colors.error} size="small" />
          ) : (
            <Text translate style={styles.cancelButtonText}>Cancel request</Text>
          )}
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/**
 * My Leaves — the signed-in staff member's own leave history and the way in to
 * Apply Leave. A pending request is theirs to withdraw, which moves it to
 * Cancelled rather than deleting it, so the record stays on the owner's Leave
 * Management screen and in the Staff Leave Report.
 */
export function MyLeavesScreen() {
  "use no memo";
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const dispatch = useAppDispatch();
  const toast = useAppToast();

  const staff = useAppSelector(selectCurrentStaff);
  const staffId = staff?.id ?? null;
  const leaves = useAppSelector((state) => selectLeaves(state, staffId));
  const loaded = useAppSelector((state) => selectLeavesLoaded(state, staffId));
  const loading = useAppSelector((state) => selectLeavesLoading(state, staffId));
  const error = useAppSelector((state) => selectLeavesError(state, staffId));

  const [tab, setTab] = useState<TabKey>("all");
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const cancelling = useAppSelector((state) => selectLeaveUpdating(state, staffId, cancellingId));

  const load = useCallback(() => {
    if (!staffId || !isValidStaffId(staffId)) return;
    void dispatch(fetchLeavesThunk(staffId));
  }, [dispatch, staffId]);

  useEffect(() => { load(); }, [load]);

  const sorted = useMemo(
    () => [...leaves].sort((left, right) => (right.startDate ?? "").localeCompare(left.startDate ?? "")),
    [leaves],
  );

  const counts = useMemo(() => {
    const byStatus = { all: sorted.length, approved: 0, cancelled: 0, pending: 0, rejected: 0 };
    for (const leave of sorted) byStatus[toLeaveStatus(leave.status)] += 1;

    return byStatus;
  }, [sorted]);

  const visible = useMemo(
    () => (tab === "all" ? sorted : sorted.filter((leave) => toLeaveStatus(leave.status) === tab)),
    [sorted, tab],
  );

  const confirmCancel = (leave: LeaveEntry) => {
    Alert.alert(
      "Cancel leave request",
      `Withdraw your ${getLeaveTypeLabel(leave.type)} request for ${formatAppDate(leave.startDate, "—")} to ${formatAppDate(leave.endDate, "—")}?`,
      [
        { style: "cancel", text: "Keep it" },
        { onPress: () => void cancelLeave(leave), style: "destructive", text: "Cancel request" },
      ],
    );
  };

  const cancelLeave = async (leave: LeaveEntry) => {
    if (!staffId) return;
    setCancellingId(leave.id);

    try {
      const action = await dispatch(
        updateLeaveThunk({ recordId: leave.id, staffId, updates: { status: "cancelled" } }),
      );

      if (updateLeaveThunk.rejected.match(action)) {
        Alert.alert(
          "Unable to cancel request",
          action.payload?.message ?? "Something went wrong. Please try again.",
        );
        return;
      }

      toast.showSuccess("Leave request cancelled.");
    } finally {
      setCancellingId(null);
    }
  };

  const listEmpty = () => {
    if (loading && !loaded) return <InlineLoader label="Loading your leave requests" />;
    if (error) return <ErrorState message={error} onRetry={load} />;
    // Plain text, not a card: the Apply card and the counters directly above
    // already fill the screen, and an empty panel under them read as a blank box.
    return (
      <Text style={styles.emptyText}>
        {tab === "all"
          ? "No leave requests yet. Apply above and your request will appear here with its status."
          : `No ${LEAVE_STATUS_LABELS[tab].toLowerCase()} leave requests.`}
      </Text>
    );
  };

  return (
    <PearlBackground>
      <SafeAreaView edges={["top"]} style={styles.safeArea}>
        <AppStatusBar />
        <FlatList
          contentContainerStyle={styles.content}
          data={visible}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={listEmpty}
          refreshControl={
            <RefreshControl
              colors={[pearl.accent]}
              onRefresh={load}
              refreshing={loading && loaded}
              tintColor={Colors.primary}
            />
          }
          renderItem={({ item }) => (
            <LeaveHistoryRow
              busy={cancellingId === item.id && cancelling}
              leave={item}
              onCancel={confirmCancel}
            />
          )}
          ListHeaderComponent={
            <View style={styles.header}>
              <StaffHeader
                onBack={() => router.back()}
                subtitle="Your requests and their status"
                title="My Leaves"
              />

              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.88}
                onPress={() => router.push("/apply-leave" as Href)}
                style={styles.applyCard}
              >
                <View style={styles.applyIcon}>
                  <Ionicons name="add" size={18} color={Colors.onPrimary} />
                </View>
                <View style={styles.applyText}>
                  <Text translate style={styles.applyTitle}>Apply for leave</Text>
                  <Text translate style={styles.applyHint}>
                    Pick a type and dates, and send it to your manager
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.text2} />
              </TouchableOpacity>

              {/* Two per row. Four across squeezed "Cancelled" into a column too
                  narrow for it on a normal phone. */}
              <View style={styles.statRow}>
                {([
                  ["Pending", counts.pending],
                  ["Approved", counts.approved],
                  ["Rejected", counts.rejected],
                  ["Cancelled", counts.cancelled],
                ] as const).map(([label, value]) => (
                  <View key={label} style={styles.statCard}>
                    <Text style={styles.statValue}>{value}</Text>
                    <Text translate style={styles.statLabel}>{label}</Text>
                  </View>
                ))}
              </View>

              <SegmentedTabs activeKey={tab} onChange={setTab} segments={TABS} />
            </View>
          }
        />
      </SafeAreaView>
    </PearlBackground>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  safeArea: { flex: 1 },
  // A root route, so there is no floating tab bar to clear.
  content: { gap: 10, padding: 16, paddingBottom: 36 },
  header: { gap: 12 },
  applyCard: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    gap: 11,
    padding: 13,
  },
  applyIcon: {
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: Radius.md,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  applyText: { flex: 1, minWidth: 0 },
  applyTitle: { color: Colors.heading, fontSize: 13, fontWeight: "800" },
  applyHint: { color: Colors.text2, fontSize: 11, lineHeight: 16, marginTop: 2 },
  statRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statCard: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexBasis: "47%",
    flexGrow: 1,
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 12,
  },
  statValue: { color: Colors.heading, fontSize: 18, fontWeight: "800" },
  statLabel: { color: Colors.text2, fontSize: 11, fontWeight: "700" },
  emptyText: { color: Colors.text2, fontSize: 12, lineHeight: 19, paddingHorizontal: 2, paddingTop: 6 },
  row: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    gap: 6,
    padding: 14,
  },
  rowHead: { alignItems: "center", flexDirection: "row", gap: 8, justifyContent: "space-between" },
  rowTitle: { color: Colors.heading, flex: 1, fontSize: 13, fontWeight: "800" },
  rowDates: { color: Colors.heading, fontSize: 12, fontWeight: "700" },
  rowMeta: { color: Colors.text2, fontSize: 11 },
  rowReason: { color: Colors.text, fontSize: 12, lineHeight: 18, marginTop: 2 },
  rejection: {
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.md,
    marginTop: 8,
    padding: 10,
  },
  rejectionLabel: { color: Colors.error, fontSize: 10, fontWeight: "800", letterSpacing: 0.3, textTransform: "uppercase" },
  rejectionText: { color: Colors.text, fontSize: 12, lineHeight: 18, marginTop: 3 },
  rowNote: { color: Colors.text2, fontSize: 11, fontStyle: "italic", lineHeight: 16 },
  buttonDisabled: { opacity: 0.55 },
  cancelButton: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.full,
    justifyContent: "center",
    marginTop: 6,
    minHeight: 36,
    paddingHorizontal: 14,
  },
  cancelButtonText: { color: Colors.error, fontSize: 12, fontWeight: "800" },
});
