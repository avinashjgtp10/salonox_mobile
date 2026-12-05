import { useMemo } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { Text } from "@/components/ui/AppTypography";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { Radius } from "@/theme/metrics";
import { formatAppDate } from "@/utils/dateTime";
import type { SalonLeaveRequest } from "@/types/staffLeaves";
import { getLeaveTypeLabel, isPaidLeaveType } from "@/features/leaves/constants/leaveTypes";
import { canDecideLeave } from "@/features/leaves/utils/leaveRules";
import { LeaveStatusPill } from "@/features/leaves/components/LeaveStatusPill";

type LeaveRequestCardProps = {
  busy?: boolean;
  canDecide: boolean;
  onApprove: (request: SalonLeaveRequest) => void;
  onOpenHistory: (request: SalonLeaveRequest) => void;
  onReject: (request: SalonLeaveRequest) => void;
  request: SalonLeaveRequest;
};

const initialsOf = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "?";

/**
 * One staff leave request, as Leave Management lists it: who, what type, the
 * dates, how many days, why, and when it was applied for. Every date is shown
 * through `formatAppDate`, so it reads DD-MM-YYYY whatever the device locale is.
 */
export function LeaveRequestCard({
  busy = false,
  canDecide,
  onApprove,
  onOpenHistory,
  onReject,
  request,
}: LeaveRequestCardProps) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const decidable = canDecide && canDecideLeave(request);
  const paid = isPaidLeaveType(request.leaveType);
  const dayLabel = request.days === 1 ? "1 day" : `${request.days} days`;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initialsOf(request.staffName)}</Text>
        </View>
        <View style={styles.headText}>
          <Text numberOfLines={1} style={styles.name}>{request.staffName || "Unnamed staff"}</Text>
          {request.staffRole ? (
            <Text numberOfLines={1} style={styles.role}>{request.staffRole}</Text>
          ) : null}
        </View>
        <LeaveStatusPill status={request.status} />
      </View>

      <View style={styles.metaGrid}>
        <View style={styles.metaCell}>
          <Text translate style={styles.metaLabel}>Leave type</Text>
          <Text style={styles.metaValue}>{getLeaveTypeLabel(request.leaveType)}</Text>
        </View>
        <View style={styles.metaCell}>
          <Text translate style={styles.metaLabel}>Total days</Text>
          <Text style={styles.metaValue}>{dayLabel}</Text>
        </View>
        <View style={styles.metaCell}>
          <Text translate style={styles.metaLabel}>From</Text>
          <Text style={styles.metaValue}>{formatAppDate(request.startDate, "—")}</Text>
        </View>
        <View style={styles.metaCell}>
          <Text translate style={styles.metaLabel}>To</Text>
          <Text style={styles.metaValue}>{formatAppDate(request.endDate, "—")}</Text>
        </View>
      </View>

      {request.reason ? (
        <View style={styles.reason}>
          <Text translate style={styles.metaLabel}>Reason</Text>
          <Text style={styles.reasonText}>{request.reason}</Text>
        </View>
      ) : null}

      {/* Shown next to the Rejected pill, so the decision and the reason for
          it are never read apart. */}
      {request.status === "rejected" && request.rejectionReason ? (
        <View style={styles.rejection}>
          <Text translate style={styles.rejectionLabel}>Rejection reason</Text>
          <Text style={styles.rejectionText}>{request.rejectionReason}</Text>
        </View>
      ) : null}

      <View style={styles.footNote}>
        <Ionicons name="time-outline" size={13} color={Colors.text2} />
        <Text style={styles.foot}>Applied {formatAppDate(request.appliedDate, "—")}</Text>
        {paid === null ? null : (
          <Text translate style={styles.foot}>{paid ? "· Paid leave" : "· Unpaid leave"}</Text>
        )}
      </View>

      {!request.isRequest ? (
        <Text translate style={styles.note}>
          Set from Scheduled Shifts, so there is nothing to approve.
        </Text>
      ) : null}

      <View style={styles.actions}>
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.84}
          onPress={() => onOpenHistory(request)}
          style={styles.ghostButton}
        >
          <Ionicons name="list-outline" size={14} color={Colors.primaryText} />
          <Text translate style={styles.ghostButtonText}>History</Text>
        </TouchableOpacity>

        {decidable ? (
          <>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.84}
              disabled={busy}
              onPress={() => onReject(request)}
              style={[styles.rejectButton, busy && styles.buttonDisabled]}
            >
              <Text translate style={styles.rejectButtonText}>Reject</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              activeOpacity={0.84}
              disabled={busy}
              onPress={() => onApprove(request)}
              style={[styles.approveButton, busy && styles.buttonDisabled]}
            >
              {busy ? (
                <ActivityIndicator color={Colors.onPrimary} size="small" />
              ) : (
                <Text translate style={styles.approveButtonText}>Approve</Text>
              )}
            </TouchableOpacity>
          </>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    gap: 12,
    padding: 14,
  },
  head: { alignItems: "center", flexDirection: "row", gap: 10 },
  avatar: {
    alignItems: "center",
    backgroundColor: Colors.backgroundSelected,
    borderRadius: Radius.md,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  avatarText: { color: Colors.primaryText, fontSize: 13, fontWeight: "800" },
  headText: { flex: 1, minWidth: 0 },
  name: { color: Colors.heading, fontSize: 14, fontWeight: "800" },
  role: { color: Colors.text2, fontSize: 11, marginTop: 2 },
  metaGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 10 },
  metaCell: { minWidth: "50%", paddingRight: 8 },
  metaLabel: {
    color: Colors.text2,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  metaValue: { color: Colors.heading, fontSize: 13, fontWeight: "700", marginTop: 3 },
  reason: {
    backgroundColor: Colors.bg2,
    borderRadius: Radius.md,
    padding: 10,
  },
  reasonText: { color: Colors.text, fontSize: 12, lineHeight: 18, marginTop: 3 },
  rejection: {
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.md,
    marginTop: 8,
    padding: 10,
  },
  rejectionLabel: { color: Colors.error, fontSize: 10, fontWeight: "800", letterSpacing: 0.3, textTransform: "uppercase" },
  rejectionText: { color: Colors.text, fontSize: 12, lineHeight: 18, marginTop: 3 },
  footNote: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: 5 },
  foot: { color: Colors.text2, fontSize: 11 },
  note: { color: Colors.text2, fontSize: 11, fontStyle: "italic", lineHeight: 16 },
  actions: { flexDirection: "row", gap: 8, justifyContent: "flex-end" },
  buttonDisabled: { opacity: 0.55 },
  ghostButton: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    flexDirection: "row",
    gap: 5,
    justifyContent: "center",
    minHeight: 38,
    marginRight: "auto",
    paddingHorizontal: 12,
  },
  ghostButtonText: { color: Colors.primaryText, fontSize: 12, fontWeight: "800" },
  rejectButton: {
    alignItems: "center",
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.full,
    justifyContent: "center",
    minHeight: 38,
    minWidth: 86,
  },
  rejectButtonText: { color: Colors.error, fontSize: 12, fontWeight: "800" },
  approveButton: {
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    justifyContent: "center",
    minHeight: 38,
    minWidth: 92,
  },
  approveButtonText: { color: Colors.onPrimary, fontSize: 12, fontWeight: "800" },
});
