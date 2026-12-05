import { useFooterClearance } from "@/hooks/useFooterClearance";
import { pearlType } from "@/components/auth/pearl/tokens";
import { pearl } from "@/components/auth/pearl/themedPearl";
import { Text } from "@/components/ui/AppTypography";
import { TourButton, TourView, withScreenTour } from "@/features/userGuide/DashboardTour";
import { screenTours } from "@/features/userGuide/screenTours";
import { CalendarPreview } from "@/features/appointments/components/calendar/CalendarPreview";
import { CalendarStaffGate } from "@/features/appointments/components/calendar/CalendarStaffGate";
import { CalendarStatusFilter } from "@/features/appointments/components/calendar/CalendarStatusFilter";
import { ScreenShell } from "@/features/appointments/components/shared/ScreenShell";
import { useAllStaffMembers } from "@/features/appointments/hooks/useAllStaffMembers";
import { useAppointmentListFilters, useFetchAppointments } from "@/features/appointments/hooks/useAppointmentList";
import { createStyles } from "@/features/appointments/styles/appointmentStyles";
import { getDateKey } from "@/features/appointments/utils/appointmentDateTime";
import { ANY_STAFF_COLUMN_ID, getAppointmentItemSegments, isAnyStaffAppointment } from "@/features/appointments/utils/appointmentCalendar";
import { buildCalendarStaffOptions, buildCanonicalStaffIdByAlias, buildFallbackStaffIdByName, resolveAppointmentStaffId, SYNTHETIC_STAFF_ID_PREFIX } from "@/features/appointments/utils/calendarStaff";
import { matchesCalendarStatuses } from "@/features/appointments/utils/calendarStatusFilters";
import { useStaffPresence } from "@/features/attendance/hooks/useStaffPresence";
import { calendarColumnStaff, localTodayKey, staffIdsWithBookingsOn } from "@/features/attendance/utils/staffPresence";
import { selectAppointments, selectAppointmentsRefreshing, selectAppointmentsIsLoading, selectAppointmentsError } from "@/store/appointment/appointment.slice";
import { useAppSelector } from "@/store/hooks";
import { selectCurrentStaff, selectCurrentStaffError, selectStaffMembers } from "@/store/staff/staff.slice";
import { isAssignedToStaff } from "@/features/appointments/utils/staffAssignment";
import { StateCard } from "@/features/appointments/components/shared/StateCard";
import { usePearlColors } from "@/components/auth/pearl/usePearlColors";
import type { AppointmentListItem, AppointmentStatus } from "@/types/appointment";
import { formatAppDate } from "@/utils/dateTime";
import { Ionicons } from "@expo/vector-icons";
import { AppDatePickerModal } from "@/components/ui/AppDatePickerModal";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, TouchableOpacity, View } from "react-native";

// The day shown on the Calendar, kept for the app session.
let lastViewedCalendarDate: string | null = null;

function AppointmentCalendarScreenContent() {
  return <CalendarStaffGate><AppointmentCalendarContent /></CalendarStaffGate>;
}

export function AppointmentCalendarContent({ staffMode = false, staffQuickSale = false, staffSalonWide = false }: {
  staffMode?: boolean;
  // Staff only: owner's Quick Sale grant (create_sales) — lets an empty slot open Quick Sale.
  staffQuickSale?: boolean;
  // Staff only: owner's Calendar grant on top of it (view_calendar) — widens the
  // calendar from this staff member's own column to the whole salon. Separate
  // from staffQuickSale: billing access alone must not reveal other staff's
  // bookings, and calendar access alone must not enable billing.
  staffSalonWide?: boolean;
}) {
  const Colors = usePearlColors();
  const footerClearance = useFooterClearance();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const allAppointments = useAppSelector(selectAppointments);
  const allStaffMembers = useAppSelector(selectStaffMembers);
  const currentStaff = useAppSelector(selectCurrentStaff);
  const currentStaffError = useAppSelector(selectCurrentStaffError);
  // Staff without the owner's Calendar grant see only their own column; with it
  // they see the whole salon, like the owner.
  const ownOnly = staffMode && !staffSalonWide;
  const appointments = useMemo(() => ownOnly
    ? allAppointments.filter(item => Boolean(currentStaff && isAssignedToStaff(item, currentStaff)))
    : allAppointments, [allAppointments, currentStaff, ownOnly]);
  const staffMembers = useMemo(() => ownOnly ? (currentStaff ? [currentStaff] : []) : allStaffMembers,
    [allStaffMembers, currentStaff, ownOnly]);
  const refreshing = useAppSelector(selectAppointmentsRefreshing);
  const loading = useAppSelector(selectAppointmentsIsLoading);
  const error = useAppSelector(selectAppointmentsError);
  const { date: initialDate } = useAppointmentListFilters();
  // Reopen on the day last viewed: leaving for a bill or receipt can remount
  // this screen, and the shared list query may since point at today.
  const [date, setDateState] = useState(() => lastViewedCalendarDate ?? initialDate);
  const isAwayFromToday = date !== localTodayKey();
  const setDate = useCallback((value: string) => {
    lastViewedCalendarDate = value;
    setDateState(value);
  }, []);
  const [selectedStatuses, setSelectedStatuses] = useState<AppointmentStatus[]>([]);
  const status = "All" as const;
  const { fetchAppointments } = useFetchAppointments();
  useAllStaffMembers(!ownOnly);
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  useEffect(() => { if (staffMode && currentStaff?.id) setSelectedStaffIds([currentStaff.id]); }, [staffMode, currentStaff?.id]);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [viewMode, setViewMode] = useState<"week" | "day" | "list">("day");
  const [viewMenuVisible, setViewMenuVisible] = useState(false);
  const [staffFilterVisible, setStaffFilterVisible] = useState(false);
  const canonicalStaffIdByAlias = useMemo(
    () => buildCanonicalStaffIdByAlias(staffMembers, appointments),
    [appointments, staffMembers],
  );
  const staffOptions = useMemo(
    () => buildCalendarStaffOptions(staffMembers),
    [staffMembers],
  );
  const fallbackStaffIdByName = useMemo(
    () => buildFallbackStaffIdByName(staffOptions),
    [staffOptions],
  );
  const resolveStaffId = useCallback(
    (appointment: AppointmentListItem) => resolveAppointmentStaffId(
      appointment,
      fallbackStaffIdByName,
      canonicalStaffIdByAlias,
    ),
    [canonicalStaffIdByAlias, fallbackStaffIdByName],
  );
  const canonicalStaffId = useCallback(
    (staffId: string) => canonicalStaffIdByAlias.get(staffId) || staffId,
    [canonicalStaffIdByAlias],
  );
  // Attendance "show only checked-in staff" (as on the web): today, staff who
  // haven't checked in drop out of the columns and the Staff filter, unless
  // they have a booking that day. A staff member's own calendar is never filtered.
  const { presence: staffPresence, refresh: refreshStaffPresence } = useStaffPresence(!ownOnly);
  const presentStaffOptions = useMemo(
    () => calendarColumnStaff(
      staffOptions,
      staffPresence,
      date,
      staffIdsWithBookingsOn(appointments, date, resolveStaffId, canonicalStaffIdByAlias),
    ),
    [appointments, canonicalStaffIdByAlias, date, resolveStaffId, staffOptions, staffPresence],
  );
  const visibleAppointments = useMemo(
    () => appointments.filter((item) => {
      // A booking shows for every staff member with an item on it, as on the web.
      // "Any available" bookings live in their own column, whatever staff is filtered.
      const matchesStaff = selectedStaffIds.length === 0 || isAnyStaffAppointment(item) || selectedStaffIds.includes(resolveStaffId(item))
        || getAppointmentItemSegments(item).some((segment) => selectedStaffIds.includes(canonicalStaffId(segment.staffId)));
      return matchesStaff && matchesCalendarStatuses(item.status, selectedStatuses);
    }),
    [appointments, canonicalStaffId, resolveStaffId, selectedStaffIds, selectedStatuses],
  );
  const selectedStaffLabel = selectedStaffIds.length === 0
    ? "All Staff"
    : selectedStaffIds.length === 1
      ? staffOptions.find((option) => option.id === selectedStaffIds[0])?.label ?? "1 Staff"
      : `${selectedStaffIds.length} Staff`;
  const rangeEnd = useMemo(() => { const value = new Date(`${date}T00:00:00`); value.setDate(value.getDate() + (viewMode === "week" ? 6 : 0)); return value; }, [date, viewMode]);
  const rangeEndKey = `${rangeEnd.getFullYear()}-${String(rangeEnd.getMonth() + 1).padStart(2, "0")}-${String(rangeEnd.getDate()).padStart(2, "0")}`;
  const selectedStaffId = ownOnly ? currentStaff?.id : selectedStaffIds.length === 1 && !selectedStaffIds[0].startsWith(SYNTHETIC_STAFF_ID_PREFIX)
    ? selectedStaffIds[0]
    : undefined;
  const changeDate = (amount: number) => { const value = new Date(`${date}T00:00:00`); value.setDate(value.getDate() + amount); setDate(`${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`); };
  const toggleStaffFilter = (staffId: string) => {
    if (!staffId) {
      setSelectedStaffIds([]);
      return;
    }

    setSelectedStaffIds((current) =>
      current.includes(staffId) ? current.filter((value) => value !== staffId) : [...current, staffId],
    );
  };

  const salonWide = staffMode && staffSalonWide;

  useEffect(() => {
    if (ownOnly && !currentStaff?.id) return;
    void fetchAppointments(viewMode === "week"
      ? { fromDate: date, limit: 200, reset: true, salonWide, search: "", staffId: selectedStaffId, status, toDate: rangeEndKey }
      : { date, limit: 200, reset: true, salonWide, search: "", staffId: selectedStaffId, status });
  }, [date, fetchAppointments, rangeEndKey, selectedStaffId, status, viewMode, ownOnly, salonWide, currentStaff?.id]);

  const refreshAppointments = useCallback(() => {
    void refreshStaffPresence(true);
    if (ownOnly && !currentStaff?.id) return;
    void fetchAppointments(viewMode === "week"
      ? { fromDate: date, limit: 200, refresh: true, salonWide, search: "", staffId: selectedStaffId, status, toDate: rangeEndKey }
      : { date, limit: 200, refresh: true, salonWide, search: "", staffId: selectedStaffId, status });
  }, [date, fetchAppointments, rangeEndKey, selectedStaffId, status, viewMode, ownOnly, salonWide, currentStaff?.id, refreshStaffPresence]);
  // The staff Calendar tab stays mounted while Quick Sale and its receipt
  // screens are open, so reload when staff come back to it: a bill saved as
  // pending (or just paid) then shows its current state.
  const refreshAppointmentsRef = useRef(refreshAppointments);
  refreshAppointmentsRef.current = refreshAppointments;
  const hasFocusedRef = useRef(false);
  useFocusEffect(useCallback(() => {
    if (staffMode && hasFocusedRef.current) refreshAppointmentsRef.current();
    hasFocusedRef.current = true;
  }, [staffMode]));
  const dayMatches = useMemo(
    () => visibleAppointments.filter((item) => getDateKey(item.scheduledAt) === date),
    [date, visibleAppointments],
  );
  const staffColumns = useMemo(() => {
    const staffOnly = selectedStaffIds.length ? presentStaffOptions.filter((option) => selectedStaffIds.includes(option.id)) : presentStaffOptions;
    // Web: the "Any Available" column leads Day view only on a day with such a booking.
    return viewMode === "day" && !ownOnly && dayMatches.some(isAnyStaffAppointment)
      ? [{ id: ANY_STAFF_COLUMN_ID, label: "Any Available", name: "Any Available" }, ...staffOnly]
      : staffOnly;
  }, [dayMatches, ownOnly, presentStaffOptions, selectedStaffIds, viewMode]);

  return (
    <ScreenShell
      onRefresh={refreshAppointments}
      refreshing={refreshing}
      hideHeader
      contentBottomPadding={viewMode === "list" ? footerClearance : 0}
      safeAreaEdges={['top']}
      scrollable={viewMode === "list"}
      title="Calendar"
      pearlBackground
      topSurfaceColor="transparent"
    >
      {staffMode && <View style={{flexDirection:"row",gap:8,paddingHorizontal:16,paddingBottom:10}}>{["Just me","All staff"].map(label=><TouchableOpacity key={label} disabled={label==="All staff"&&ownOnly} onPress={()=>setSelectedStaffIds(label==="Just me"&&currentStaff?[currentStaff.id]:[])} style={{borderRadius:20,paddingHorizontal:16,paddingVertical:9,backgroundColor:(label==="Just me"?(ownOnly||selectedStaffIds.length===1):selectedStaffIds.length===0)?pearl.accentWash:pearl.glass,opacity:label==="All staff"&&ownOnly?0.4:1}}><Text translate style={{color:pearl.accentDeep,fontSize:13,fontWeight:"600"}}>{label}</Text></TouchableOpacity>)}</View>}
      <View style={[styles.dinggToolbar, { backgroundColor: "transparent", borderBottomColor: pearl.glassBorder }]}>
        <View style={styles.calendarHeadingRow}>
          <Text translate accessibilityRole="header" style={[styles.calendarHeading, pearlType.h2]}>{staffMode ? "My schedule" : "Calendar"}</Text>
          <TourButton tourId="view" accessibilityLabel="Change calendar view" onPress={() => setViewMenuVisible(true)} style={[styles.calendarViewButton, { borderRadius: 14, backgroundColor: pearl.glass, borderColor: pearl.glassBorder }]}>
            <Text translate style={styles.dinggTodayText}>{viewMode === "day" ? "Day" : viewMode === "week" ? "Week" : "List"}</Text>
            <Ionicons name="chevron-down" size={14} color={Colors.appointmentTextSecondary} />
          </TourButton>
        </View>
        <View style={styles.dinggToolbarActions}>
          <TouchableOpacity
            onPress={() => setDate(localTodayKey())}
            style={[styles.dinggTodayButton, isAwayFromToday && styles.dinggTodayButtonHighlighted]}
          >
            <Text translate style={[styles.dinggTodayText, isAwayFromToday && styles.dinggTodayTextHighlighted]}>Today</Text>
          </TouchableOpacity>
          <TourView tourId="date" style={styles.dinggRangeControls}>
            <TouchableOpacity hitSlop={8} onPress={() => changeDate(viewMode === "week" ? -7 : -1)}><Ionicons name="chevron-back" size={17} color={pearl.accentDeep} /></TouchableOpacity>
            <TouchableOpacity accessibilityLabel="Select date" onPress={() => setDatePickerVisible(true)} style={styles.dinggRangeButton}><Text style={styles.dinggRangeText}>{formatAppDate(`${date}T00:00:00`)}{viewMode === "week" ? ` -\n${formatAppDate(rangeEnd)}` : ""}</Text><Ionicons name="chevron-down" size={16} color={Colors.appointmentText} /></TouchableOpacity>
            <TouchableOpacity hitSlop={8} onPress={() => changeDate(viewMode === "week" ? 7 : 1)}><Ionicons name="chevron-forward" size={17} color={pearl.accentDeep} /></TouchableOpacity>
          </TourView>
          <View style={styles.dinggToolbarIcons}>
            <TouchableOpacity accessibilityLabel="Select date" onPress={() => setDatePickerVisible(true)} style={styles.dinggToolbarIcon}><Ionicons name="calendar-outline" size={21} color={Colors.appointmentText} /></TouchableOpacity>
          </View>
        </View>
        <AppDatePickerModal
          subtitle="Tap the day to show on the calendar."
          visible={datePickerVisible}
          value={date}
          onChange={setDate}
          onClose={() => setDatePickerVisible(false)}
        />
        <TourView tourId="filters" style={styles.calendarFilterRow}>
          <TouchableOpacity disabled={ownOnly} onPress={() => setStaffFilterVisible(true)} style={[styles.dinggStylistSummary, styles.calendarStaffFilter]}><Text translate style={styles.dinggStylistLabel}>Staff:</Text><Text numberOfLines={1} style={styles.dinggStylistValue}>{ownOnly ? currentStaff?.name ?? "My calendar" : selectedStaffLabel}</Text>{!ownOnly ? <Ionicons name="chevron-down" size={15} color={Colors.appointmentTextSecondary} /> : null}</TouchableOpacity>
          <CalendarStatusFilter statuses={selectedStatuses} onChange={setSelectedStatuses} />
        </TourView>
      </View>
      {staffMode && (currentStaffError || error) ? <StateCard icon="cloud-offline-outline" title="Unable to load calendar" message={currentStaffError ?? error ?? "Please try again."} tone="error" actionLabel="Retry" onAction={refreshAppointments} /> : null}
      <CalendarPreview
        readOnly={staffMode}
        quickSaleEnabled={!staffMode || staffQuickSale}
        showEmptyState={!loading && !error}
        appointments={visibleAppointments}
        date={date}
        onRefresh={refreshAppointments}
        refreshing={refreshing}
        resolveStaffId={resolveStaffId}
        canonicalStaffId={canonicalStaffId}
        staffColumns={staffColumns}
        viewMode={viewMode}
      />
      <Modal animationType="fade" onRequestClose={() => setViewMenuVisible(false)} transparent visible={viewMenuVisible}><Pressable onPress={() => setViewMenuVisible(false)} style={styles.calendarMenuBackdrop}><Pressable style={styles.calendarMenuCard}>{([['week', 'calendar-outline', 'Week view'], ['day', 'today-outline', 'Day view'], ['list', 'list-outline', 'List view']] as const).map(([value, icon, label]) => <TouchableOpacity key={value} onPress={() => { setViewMode(value); setViewMenuVisible(false); }} style={[styles.calendarMenuOption, viewMode === value && styles.calendarMenuOptionActive]}><Ionicons name={icon} size={18} color={Colors.appointmentText} /><Text translate style={styles.calendarMenuText}>{label}</Text>{viewMode === value ? <Ionicons name="radio-button-on" size={16} color={pearl.accentDeep} /> : null}</TouchableOpacity>)}</Pressable></Pressable></Modal>
      <Modal animationType="fade" onRequestClose={() => setStaffFilterVisible(false)} transparent visible={staffFilterVisible}><Pressable onPress={() => setStaffFilterVisible(false)} style={styles.calendarMenuBackdrop}><Pressable style={styles.staffFilterCard}><View style={{ alignItems: "center", flexDirection: "row", justifyContent: "space-between" }}><Text translate style={styles.staffFilterTitle}>By Staff</Text><TouchableOpacity accessibilityLabel="Close" accessibilityRole="button" hitSlop={10} onPress={() => setStaffFilterVisible(false)}><Ionicons name="close" size={22} color={Colors.appointmentTextSecondary} /></TouchableOpacity></View><ScrollView>{[{ id: "", name: "All Staff", label: "All Staff" }, ...presentStaffOptions].map((option) => { const selected = option.id === "" ? selectedStaffIds.length === 0 : selectedStaffIds.includes(option.id); return <TouchableOpacity key={option.id || "all-staff"} onPress={() => toggleStaffFilter(option.id)} style={styles.staffFilterOption}><Ionicons name={selected ? "checkbox" : "square-outline"} size={20} color={selected ? pearl.accentDeep : Colors.appointmentMuted} /><Text translate style={styles.staffFilterText}>{option.label}</Text></TouchableOpacity>; })}</ScrollView><View style={styles.staffFilterActions}><TouchableOpacity onPress={() => setSelectedStaffIds([])}><Text translate style={[styles.staffFilterClear, { color: pearl.accentDeep }]}>Clear</Text></TouchableOpacity><TouchableOpacity onPress={() => setStaffFilterVisible(false)} style={[styles.staffFilterApply, { backgroundColor: pearl.accent, borderRadius: 14 }]}><Text translate style={[styles.staffFilterApplyText, { color: "#fff" }]}>Apply</Text></TouchableOpacity></View></Pressable></Pressable></Modal>
    </ScreenShell>
  );
}

export const AppointmentCalendarScreen = withScreenTour(AppointmentCalendarScreenContent, screenTours.calendar);
