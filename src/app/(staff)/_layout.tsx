import { hasBusinessDashboard } from "@/utils/staffExperience";
import { Tabs } from "expo-router";

import { AppTabLayout, type AppTabItem } from "@/components/navigation/AppTabLayout";
import { useAuth } from "@/context/AuthContext";
import { canUseStaffQuickSale, canViewStaffSalonCalendar } from "@/utils/staffAccess";
import { useStaffSelfAttendance } from "@/features/attendance/components/StaffAttendanceGate";
import { canUnlockStaffApp } from "@/features/attendance/utils/staffAttendanceGate";
import { View } from "react-native";
import { StaffHomeRouteContent } from "./home";

export const unstable_settings = {
  initialRouteName: "home",
};

const STAFF_TABS: AppTabItem[] = [
  { icon: "home", name: "home", title: "Home" },
  { icon: "clock", name: "appointments", title: "Bookings" },
  { icon: "calendar", name: "calendar", title: "Calendar" },
  { icon: "wallet", name: "revenue", title: "Revenue" },
  { icon: "gear", name: "more", title: "Settings" },
];

// With Quick Sale AND the salon-wide Calendar, the middle tab opens Quick Sale
// (as for owners); Bookings stays reachable from Home and the Calendar.
const STAFF_QUICK_SALE_TABS: AppTabItem[] = [
  { icon: "home", name: "home", title: "Home" },
  { icon: "calendar", name: "calendar", title: "Calendar" },
  { icon: "bolt", name: "quick-sale-action", title: "Quick Sale", actionHref: "/quick-sale", raised: "action" },
  { icon: "wallet", name: "revenue", title: "Revenue" },
  { icon: "gear", name: "more", title: "Settings" },
];

// Quick Sale granted on its own, without view_calendar. Bookings keeps the slot
// the Calendar tab takes above: this staff member's calendar only ever shows
// their own column, so Bookings is the more useful of the two, and dropping it
// (as the set above does) would leave them no list of their own appointments.
const STAFF_QUICK_SALE_ONLY_TABS: AppTabItem[] = [
  { icon: "home", name: "home", title: "Home" },
  { icon: "clock", name: "appointments", title: "Bookings" },
  { icon: "bolt", name: "quick-sale-action", title: "Quick Sale", actionHref: "/quick-sale", raised: "action" },
  { icon: "wallet", name: "revenue", title: "Revenue" },
  { icon: "gear", name: "more", title: "Settings" },
];

export default function StaffTabsLayout() {
  const attendance = useStaffSelfAttendance();
  const { user } = useAuth();
  const quickSale = canUseStaffQuickSale(user);
  const salonCalendar = canViewStaffSalonCalendar(user);
  const tabs = quickSale ? (salonCalendar ? STAFF_QUICK_SALE_TABS : STAFF_QUICK_SALE_ONLY_TABS) : STAFF_TABS;
  // Show the dashboard beneath the modal without loading business data or routes.
  if (!hasBusinessDashboard(user) && !canUnlockStaffApp(attendance?.state ?? null)) return (
    <View style={{ flex: 1 }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <StaffHomeRouteContent locked />
    </View>
  );
  // Settings, Attendance activity, My schedule, Notifications and Profile are all
  // routes of this one tab navigator (hidden with href: null), opened from the
  // Settings tab. With the navigator's default "firstRoute", Back from any of them
  // jumped to Home; "history" returns to the tab that opened them.
  return (
    <AppTabLayout backBehavior="history" tabs={tabs}>
      {/* Whichever of the two the chosen set leaves out must be hidden, or the
          navigator renders a sixth tab for it. Quick-Sale-only keeps Bookings
          and hides Calendar; the full set hides Bookings; neither grant hides
          the Quick Sale action. */}
      {quickSale ? <Tabs.Screen name={salonCalendar ? "appointments" : "calendar"} options={{ href: null }} />
        : <Tabs.Screen name="quick-sale-action" options={{ href: null }} />}
      <Tabs.Screen name="appointment-details/[id]" options={{ href: null }} />

      <Tabs.Screen name="attendance" options={{ href: null }} />
      <Tabs.Screen name="schedule" options={{ href: null }} />
      <Tabs.Screen name="notifications" options={{ href: null }} />
      <Tabs.Screen name="profile" options={{ href: null }} />
      <Tabs.Screen name="revenue-items" options={{ href: null }} />
    </AppTabLayout>
  );
}
