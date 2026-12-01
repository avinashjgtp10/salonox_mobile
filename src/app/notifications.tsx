import { pearl } from "@/components/auth/pearl/themedPearl";
import { AppBackButton } from "@/components/ui/AppBackButton";
import { RefreshViewport } from "@/components/ui/RefreshViewport";
import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppStatusBar } from "@/components/ui/AppStatusBar";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { AppLayout, AppRadius } from "@/constants/layout";
import { Radius, Spacing } from "@/theme/metrics";
import { type ThemeColors } from "@/theme/colors";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { useAppForeground } from "@/hooks/useAppForeground";
import { appAlert } from "@/services/appAlert";
import {
  fetchNotificationsThunk,
  fetchUnreadCountThunk,
  clearAllNotificationsThunk,
  markAllNotificationsReadThunk,
  markNotificationReadThunk,
} from "@/middleware/notification/notification.thunk";
import {
  selectMarkingAllRead,
  selectClearingAllNotifications,
  selectMarkingReadIds,
  selectNotifications,
  selectNotificationsListError,
  selectNotificationsListLoading,
  selectNotificationsListRefreshing,
  selectUnreadCount,
} from "@/store/notification/notification.slice";
import {
  selectCurrentStaff,
  selectCurrentStaffError,
  selectCurrentStaffLoading,
} from "@/store/staff/staff.slice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { usePearlColors } from "@/components/auth/pearl/usePearlColors";
import type { NotificationItem } from "@/types/notification";
import { resolveNotificationCardRoute } from "@/utils/notificationRouting";

const getNotificationIconMap = (
  Colors: ThemeColors,
): Record<string, { bg: string; color: string; icon: keyof typeof Ionicons.glyphMap }> => ({
  appointment: { bg: Colors.successBg, color: Colors.success, icon: "calendar-outline" },
  campaign: { bg: Colors.purpleBg, color: Colors.purple, icon: "megaphone-outline" },
  client: { bg: Colors.purpleBg, color: Colors.purple, icon: "person-add-outline" },
  payment: { bg: Colors.warningBg, color: Colors.warning, icon: "cash-outline" },
  whatsapp: { bg: Colors.successBg, color: Colors.success, icon: "logo-whatsapp" },
});

const getNotificationIconFallback = (Colors: ThemeColors) => ({
  bg: Colors.bg2,
  color: Colors.text2,
  icon: "notifications-outline" as const,
});

const getNotificationIcon = (type: string, Colors: ThemeColors) =>
  getNotificationIconMap(Colors)[type] ?? getNotificationIconFallback(Colors);

const AUTO_REFRESH_INTERVAL_MS = 30_000;

const getResponsiveHorizontalPadding = (width = 393) => {
  if (width < 360) {
    return 16;
  }

  if (width >= 768) {
    return 40;
  }

  if (width >= 600) {
    return 32;
  }

  return AppLayout.contentHorizontalPadding;
};

const getResponsiveTitleSize = (width = 393) =>
  width < 360 ? AppLayout.headerTitleFontSize - 2 : AppLayout.headerTitleFontSize;

function NotificationSkeleton() {
  const Colors = usePearlColors();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => createStyles(Colors, width), [Colors, width]);

  return (
    <View style={styles.row}>
      <View style={[styles.iconWrap, styles.skeletonIcon]} />
      <View style={styles.copy}>
        <View style={styles.skeletonLine} />
        <View style={[styles.skeletonLine, styles.skeletonLineShort]} />
      </View>
    </View>
  );
}

function NotificationRow({
  isMarking,
  notification,
  onPress,
  showDetailMeta = false,
}: {
  isMarking: boolean;
  notification: NotificationItem;
  onPress: () => void;
  showDetailMeta?: boolean;
}) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const iconConfig = getNotificationIcon(notification.type, Colors);

  return (
    <TouchableOpacity
      activeOpacity={0.84}
      onPress={onPress}
      style={[styles.row, !notification.isRead && styles.rowUnread]}
    >
      <View style={[styles.iconWrap, { backgroundColor: iconConfig.bg }]}>
        <Ionicons name={iconConfig.icon} size={17} color={iconConfig.color} />
      </View>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text translate numberOfLines={1} style={styles.title}>
            {notification.title}
          </Text>
          {!notification.isRead ? <View style={styles.unreadDot} /> : null}
        </View>
        {notification.body ? (
          <Text numberOfLines={2} style={styles.body}>
            {notification.body}
          </Text>
        ) : null}
        <Text style={styles.time}>{notification.createdDateLabel}</Text>
        {showDetailMeta ? (
          <View style={styles.metaRow}>
            <View style={styles.metaPill}>
              <Text style={styles.metaPillText}>{notification.type || "general"}</Text>
            </View>
            <View style={styles.metaPill}>
              <Text translate style={styles.metaPillText}>{notification.isRead ? "Read" : "Unread"}</Text>
            </View>
          </View>
        ) : null}
      </View>
      {isMarking ? <ActivityIndicator color={pearl.accentDeep} size="small" /> : null}
    </TouchableOpacity>
  );
}

export default function NotificationsScreen({
  backFallback = "/dashboard" as Href,
  enableDeepLinks = false,
  requireStaffIdentity = false,
  routeScope = "owner",
  showDetailMeta = false,
}: {
  backFallback?: Href;
  enableDeepLinks?: boolean;
  requireStaffIdentity?: boolean;
  routeScope?: "owner" | "staff";
  showDetailMeta?: boolean;
} = {}) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const dispatch = useAppDispatch();
  const notifications = useAppSelector(selectNotifications);
  const loading = useAppSelector(selectNotificationsListLoading);
  const refreshing = useAppSelector(selectNotificationsListRefreshing);
  const error = useAppSelector(selectNotificationsListError);
  const unreadCount = useAppSelector(selectUnreadCount);
  const markingReadIds = useAppSelector(selectMarkingReadIds);
  const markingAllRead = useAppSelector(selectMarkingAllRead);
  const clearingAll = useAppSelector(selectClearingAllNotifications);
  const currentStaff = useAppSelector(selectCurrentStaff);
  const currentStaffError = useAppSelector(selectCurrentStaffError);
  const currentStaffLoading = useAppSelector(selectCurrentStaffLoading);
  const { isAuthenticated, user } = useAuth();
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("unread");
  const staffIdentityReady = !requireStaffIdentity || Boolean(currentStaff?.id);
  const staffProfilePending = requireStaffIdentity && isAuthenticated && Boolean(user?.id) && !currentStaff?.id && !currentStaffError;
  const blockingError =
    requireStaffIdentity && !currentStaff?.id && !currentStaffLoading && !staffProfilePending
      ? currentStaffError ?? "Staff profile is not available for this session."
      : error;

  const visibleNotifications = useMemo(
    () => (filter === "unread" ? notifications.filter((notification) => !notification.isRead) : notifications),
    [filter, notifications],
  );

  const refresh = useCallback(
    (args?: { refresh?: boolean }) => {
      if (!staffIdentityReady) {
        return;
      }

      void dispatch(fetchNotificationsThunk(args));
      void dispatch(fetchUnreadCountThunk());
    },
    [dispatch, staffIdentityReady],
  );

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();

      intervalRef.current = setInterval(() => refresh(), AUTO_REFRESH_INTERVAL_MS);

      return () => {
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      };
    }, [refresh]),
  );

  useAppForeground(refresh);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace(backFallback);
  };

  const handlePressNotification = async (notification: NotificationItem) => {
    if (!notification.isRead) {
      void dispatch(markNotificationReadThunk(notification.id));
    }

    if (enableDeepLinks) {
      try {
        router.push(await resolveNotificationCardRoute(notification, routeScope));
      } catch (error) {
        appAlert.alert("Could not open invoice", error instanceof Error ? error.message : "Please try again.");
      }
    }
  };

  const handleMarkAllRead = () => {
    if (unreadCount === 0 || markingAllRead) {
      return;
    }

    void dispatch(markAllNotificationsReadThunk());
  };

  const handleClearAll = () => {
    if (notifications.length === 0 || clearingAll) return;
    void dispatch(clearAllNotificationsThunk(notifications.map(item => item.id))).unwrap().catch(() => {
      appAlert.alert("Unable to clear notifications", "Please try again.");
    });
  };

  return (
    <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
      <AppStatusBar />

      <View style={styles.header}>
        <AppBackButton activeOpacity={0.84} hitSlop={12} onPress={handleBack} />
        <Text translate style={styles.headerTitle}>{routeScope === "staff" ? "My Appointment Activity" : "Notifications"}</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            activeOpacity={0.84}
            disabled={unreadCount === 0 || markingAllRead}
            onPress={handleMarkAllRead}
            style={[styles.markAllButton, (unreadCount === 0 || markingAllRead) && styles.markAllButtonDisabled]}
          >
            {markingAllRead ? (
              <ActivityIndicator color={pearl.accentDeep} size="small" />
            ) : (
              <Text translate style={styles.markAllButtonText}>Mark all read</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Clear all notifications"
            activeOpacity={0.84}
            disabled={notifications.length === 0 || clearingAll}
            onPress={handleClearAll}
            style={[styles.markAllButton, (notifications.length === 0 || clearingAll) && styles.markAllButtonDisabled]}
          >
            {clearingAll ? <ActivityIndicator color={Colors.error} size="small" /> : (
              <Text translate style={styles.clearAllButtonText}>Clear all</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.segmentedWrap}>
        <SegmentedTabs
          activeKey={filter}
          onChange={setFilter}
          segments={[
            { key: "unread", label: `Unread${unreadCount > 0 ? ` (${unreadCount})` : ""}` },
            { key: "all", label: "All" },
          ]}
        />
      </View>

      {(loading || currentStaffLoading || staffProfilePending) && notifications.length === 0 ? (
        <View style={styles.listContent}>
          {Array.from({ length: 5 }).map((_, index) => (
            <NotificationSkeleton key={`notification-skeleton-${index}`} />
          ))}
        </View>
      ) : blockingError && notifications.length === 0 ? (
        <ErrorState message={blockingError} onRetry={() => refresh()} />
      ) : (
        <RefreshViewport><FlatList
          contentContainerStyle={styles.listContent}
          data={visibleNotifications}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <EmptyState
              accent={filter === "unread" ? "green" : "blue"}
              description={
                filter === "unread"
                  ? "There are no unread notifications right now."
                  : "You'll see appointment, client, and sale updates here as they happen."
              }
              icon={filter === "unread" ? "checkmark-done-outline" : "notifications-off-outline"}
              title={filter === "unread" ? "You're all caught up" : "No notifications yet"}
            />
          }
          refreshControl={
            <RefreshControl
              colors={[pearl.accent]}
              onRefresh={() => refresh({ refresh: true })}
              refreshing={refreshing}
              tintColor={pearl.accent}
            />
          }
          renderItem={({ item }) => (
            <NotificationRow
              isMarking={markingReadIds.includes(item.id)}
              notification={item}
              onPress={() => handlePressNotification(item)}
              showDetailMeta={showDetailMeta}
            />
          )}
          showsVerticalScrollIndicator={false}
        /></RefreshViewport>
      )}
    </SafeAreaView>
  );
}

const createStyles = (Colors: ThemeColors, width = 393) => StyleSheet.create({
  safeArea: {
    backgroundColor: Colors.bg,
    flex: 1,
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: Spacing.sm,
    paddingHorizontal: getResponsiveHorizontalPadding(width),
    paddingTop: width < 360 ? Spacing.sm : Spacing.md,
  },
  iconButton: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: AppRadius.control,
    borderWidth: 1,
    height: AppLayout.headerActionSize,
    justifyContent: "center",
    width: AppLayout.headerActionSize,
  },
  headerTitle: {
    color: Colors.heading,
    flex: 1,
    fontSize: getResponsiveTitleSize(width),
    fontWeight: AppLayout.screenTitleFontWeight,
    textAlign: "center",
  },
  headerActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.xs,
  },
  markAllButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: AppLayout.headerActionSize,
    paddingHorizontal: 4,
  },
  markAllButtonDisabled: {
    opacity: 0.4,
  },
  markAllButtonText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "800",
  },
  clearAllButtonText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: "800",
  },
  segmentedWrap: {
    paddingHorizontal: getResponsiveHorizontalPadding(width),
    paddingTop: Spacing.md,
  },
  listContent: {
    paddingBottom: AppLayout.contentBottomPadding,
    paddingHorizontal: getResponsiveHorizontalPadding(width),
    paddingTop: Spacing.md,
  },
  row: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
    padding: Spacing.md,
  },
  rowUnread: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
  },
  iconWrap: {
    alignItems: "center",
    borderRadius: Radius.md,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  skeletonIcon: {
    backgroundColor: Colors.bg2,
  },
  copy: {
    flex: 1,
  },
  titleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  title: {
    color: Colors.heading,
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "800",
  },
  unreadDot: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    height: 7,
    width: 7,
  },
  body: {
    color: Colors.text2,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  time: {
    color: Colors.text2,
    fontSize: 10,
    fontWeight: "600",
    marginTop: 4,
  },
  metaRow: {
    alignItems: "flex-start",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 6,
  },
  metaPill: {
    alignItems: "center",
    justifyContent: "center",
    maxWidth: "100%",
    backgroundColor: Colors.bg,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  metaPillText: {
    color: Colors.text2,
    fontSize: 10,
    lineHeight: 14,
    includeFontPadding: false,
    fontWeight: "800",
    textTransform: "capitalize",
  },
  skeletonLine: {
    backgroundColor: Colors.bg2,
    borderRadius: Radius.full,
    height: 12,
    marginBottom: 6,
    width: "80%",
  },
  skeletonLineShort: {
    width: "45%",
  },
});
import { useAuth } from "@/context/AuthContext";
