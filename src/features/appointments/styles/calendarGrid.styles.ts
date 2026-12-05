import { AppLayout } from "@/constants/layout";
import type { ThemeColors } from "@/theme/colors";
import { Spacing } from "@/theme/metrics";
import { StyleSheet } from 'react-native';

export const createCalendarGridStyles = (Colors: ThemeColors) => StyleSheet.create({
  dinggAddButton: {
    alignItems: "center",
    backgroundColor: Colors.appointmentAccent,
    borderRadius: 18,
    height: 36,
    justifyContent: "center",
    width: 36,
  },
  dinggWeekStrip: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  dinggWeekDay: {
    alignItems: "center",
    flex: 1,
    gap: 4,
  },
  dinggWeekLabel: {
    color: Colors.appointmentMuted,
    fontSize: 9,
  },
  dinggWeekNumberWrap: {
    alignItems: "center",
    borderRadius: 17,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  dinggWeekNumberActive: {
    backgroundColor: Colors.appointmentAccent,
  },
  dinggWeekNumber: {
    color: Colors.appointmentText,
    fontSize: 13,
    fontWeight: "700",
  },
  dinggWeekNumberTextActive: {
    color: Colors.onPrimary,
  },
  dinggSelectedDateRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    justifyContent: "center",
    minHeight: 34,
  },
  dinggSelectedDate: {
    color: Colors.primaryText,
    fontSize: 11,
    fontWeight: "700",
  },
  dinggCalendar: {
    backgroundColor: Colors.appointmentSurface,
    flex: 1,
    marginHorizontal: -AppLayout.contentHorizontalPadding,
    borderTopWidth: 1,
    borderTopColor: Colors.appointmentDivider,
  },
  calendarActionRow: {
    borderTopColor: Colors.appointmentDivider,
    borderTopWidth: 1,
    justifyContent: "center",
    minHeight: 68,
    paddingHorizontal: 20,
  },
  calendarMenuBackdrop: {
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
    flex: 1,
    justifyContent: "center",
    padding: 28,
  },
  calendarMenuCard: {
    backgroundColor: Colors.appointmentSurface,
    borderRadius: 7,
    padding: 10,
    width: "82%",
  },
  calendarMenuOption: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 10,
  },
  calendarMenuOptionActive: {
    backgroundColor: Colors.appointmentAccentSoft,
  },
  calendarMenuText: {
    color: Colors.appointmentText,
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  calendarEmpty: {
    color: Colors.text2,
    fontSize: 13,
    fontWeight: "600",
    paddingVertical: Spacing.lg,
    textAlign: "center",
  },
  calendarEmptyOverlay: {
    position: "absolute",
    top: "38%",
    left: 64,
    right: 12,
    alignItems: "center",
    padding: 16,
    backgroundColor: "transparent",
  },
  calendarEmptyIcon: {
    width: 56, height: 56, borderRadius: 18,
    alignItems: "center", justifyContent: "center",
    backgroundColor: "transparent",
    marginBottom: 14,
  },
  calendarEmptyTitle: { color: Colors.appointmentText, fontSize: 16, fontWeight: "700", textAlign: "center" },
  calendarEmptyHint: { color: Colors.appointmentMuted, fontSize: 12, marginTop: 8, textAlign: "center" },
  dinggStatusCompleted: {
    backgroundColor: "#35B64A",
  },
  dinggStatusConfirmed: {
    backgroundColor: "#F08A24",
  },
  dinggCalendarHeader: {
    backgroundColor: Colors.appointmentSurfaceMuted,
    borderBottomColor: Colors.appointmentBorder,
    borderBottomWidth: 1,
    flexDirection: "row",
    minHeight: 64,
  },
  // Opaque so staff headers scroll underneath the pinned time-column header.
  dinggCalendarHeaderPinned: {
    backgroundColor: Colors.appointmentSurfaceMuted,
  },
  dinggHorizontalScroller: {
    flex: 1,
  },
  dinggVerticalScroller: {
    flex: 1,
  },
  dinggTimeHeader: {
    alignItems: "center",
    borderRightColor: Colors.appointmentDivider,
    borderRightWidth: StyleSheet.hairlineWidth,
    justifyContent: "center",
    width: 54,
  },
  dinggDayHeader: {
    alignItems: "center",
    borderRightColor: Colors.appointmentDivider,
    borderRightWidth: StyleSheet.hairlineWidth,
    color: Colors.appointmentTextSecondary,
    flexDirection: "row",
    gap: 8,
    justifyContent: "flex-start",
    paddingHorizontal: 10,
  },
  dinggDayHeaderText: {
    color: Colors.appointmentTextSecondary,
    flexShrink: 1,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "left",
  },
  calendarStaffAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  calendarStaffInitials: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  dinggGridBody: {
    flexDirection: "row",
  },
  dinggTimeColumn: {
    backgroundColor: Colors.appointmentSurfaceMuted,
    borderRightColor: Colors.appointmentDivider,
    borderRightWidth: StyleSheet.hairlineWidth,
    width: 54,
  },
  dinggTimeCell: {
    borderBottomColor: Colors.appointmentDivider,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingRight: 5,
    justifyContent: "flex-start",
    paddingTop: 6,
  },
  dinggTimeText: {
    color: Colors.appointmentMuted,
    fontSize: 10,
    textAlign: "right",
  },
  dinggHourText: {
    color: Colors.appointmentText,
    fontSize: 11,
    fontWeight: "600",
  },
  dinggDayColumn: {
    borderRightColor: Colors.appointmentDivider,
    borderRightWidth: StyleSheet.hairlineWidth,
    position: "relative",
  },
  dinggQuickSaleLayer: {
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
    zIndex: 1,
  },
  // Owner-blocked slot (web DayView's striped overlay) — not bookable, sits above the
  // quick-sale tap layer but below appointment chips.
  dinggBlockedOverlay: {
    backgroundColor: "rgba(148,163,184,0.22)",
    borderColor: "rgba(148,163,184,0.45)",
    borderRadius: 4,
    borderWidth: 1,
    justifyContent: "flex-start",
    left: 2,
    overflow: "hidden",
    paddingHorizontal: 6,
    paddingTop: 3,
    position: "absolute",
    right: 2,
    zIndex: 2,
  },
  dinggDayHeaderLeave: {
    color: Colors.error,
    fontSize: 10,
    fontWeight: "700",
    textAlign: "left",
    width: "100%",
  },
  dinggBlockedLabel: {
    color: Colors.error,
    fontSize: 11,
    fontWeight: "700",
  },
  dinggGridLines: {
    bottom: 0,
    position: "absolute",
    top: 0,
  },
  dinggColumnAvailable: {
    backgroundColor: Colors.appointmentSurface,
  },
  dinggColumnUnavailable: {
    backgroundColor: Colors.appointmentSurface,
  },
  dinggHourCell: {
    borderBottomColor: Colors.appointmentBorder,
    borderBottomWidth: StyleSheet.hairlineWidth,
    position: "relative",
  },
  dinggQuarterLine: {
    backgroundColor: Colors.appointmentDivider,
    height: StyleSheet.hairlineWidth,
    left: 0,
    opacity: 0.55,
    position: "absolute",
    right: 0,
  },
  dinggPaidText: {
    alignSelf: "flex-end",
    backgroundColor: "#25A83A",
    borderRadius: 3,
    color: "#FFFFFF",
    fontSize: 7,
    fontWeight: "800",
    marginTop: 2,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
});
