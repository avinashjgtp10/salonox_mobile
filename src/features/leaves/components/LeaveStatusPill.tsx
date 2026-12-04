import { useMemo } from "react";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/ui/AppTypography";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { Radius } from "@/theme/metrics";
import type { LeaveStatus } from "@/types/staffLeaves";
import { LEAVE_STATUS_LABELS } from "@/features/leaves/utils/leaveRules";

const getPalette = (status: LeaveStatus, Colors: ThemeColors) => {
  switch (status) {
    case "approved":
      return { backgroundColor: Colors.successBg, color: Colors.success };
    case "rejected":
      return { backgroundColor: Colors.errorBg, color: Colors.error };
    case "cancelled":
      return { backgroundColor: Colors.bg2, color: Colors.text2 };
    case "pending":
    default:
      return { backgroundColor: Colors.warningBg, color: Colors.warning };
  }
};

/** The one place a leave status is given a colour, so every screen reads alike. */
export function LeaveStatusPill({ status }: { status: LeaveStatus }) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(), []);
  const palette = getPalette(status, Colors);

  return (
    <View style={[styles.pill, { backgroundColor: palette.backgroundColor }]}>
      <Text translate style={[styles.label, { color: palette.color }]}>
        {LEAVE_STATUS_LABELS[status]}
      </Text>
    </View>
  );
}

const createStyles = () => StyleSheet.create({
  pill: {
    borderRadius: Radius.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  label: {
    fontSize: 10,
    fontWeight: "800",
  },
});
