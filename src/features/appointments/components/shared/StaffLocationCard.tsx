import { Text } from "@/components/ui/AppTypography";
import { useAppointmentStyles } from "@/features/appointments/styles/useAppointmentStyles";
import { useHomeServiceLiveLocation } from "@/features/appointments/hooks/useHomeServiceLiveLocation";
import { navigationUrl } from "@/features/appointments/utils/homeService";
import { appAlert } from "@/services/appAlert";
import { Ionicons } from "@expo/vector-icons";
import { Linking, TouchableOpacity, View } from "react-native";

/**
 * Where the assigned staff member is, for the owner or manager watching a
 * Home Service visit.
 *
 * There is no map here, and that is a build constraint rather than a choice:
 * no map component is installed (react-native-maps/WebView would both be new
 * native modules, so a new store build), and this release ships over OTA. The
 * card therefore says the two things a map would be read for anyway — how far
 * away they are and whether they are still moving — and hands off to the
 * phone's own maps app for the picture.
 *
 * Renders nothing unless the server returns a position, so a salon
 * appointment, a booking nobody is travelling to, and a manager without
 * view_home_service_tracking all see the screen exactly as before.
 */
export function StaffLocationCard({
  appointmentId,
  enabled,
}: {
  appointmentId: string;
  /** False for a salon appointment, and once the booking is over. */
  enabled: boolean;
}) {
  const { Colors, styles } = useAppointmentStyles();
  const { live } = useHomeServiceLiveLocation(appointmentId, enabled);

  if (!live?.latest) return null;

  const { latest, distanceM, isTracking, stoppedReason, staff } = live;

  const distanceLabel =
    distanceM === null
      ? null
      : distanceM < 1000
        ? `${Math.round(distanceM)} m away`
        : `${(distanceM / 1000).toFixed(distanceM < 10_000 ? 1 : 0)} km away`;

  const minutesAgo = Math.max(
    0,
    Math.round((Date.now() - new Date(latest.recordedAt).getTime()) / 60_000),
  );
  const seenLabel = minutesAgo === 0 ? "Updated just now" : `Updated ${minutesAgo} min ago`;

  // Speed is metres per second and often absent on a stationary phone.
  const speedLabel =
    latest.speedMps && latest.speedMps > 0.5
      ? `${Math.round(latest.speedMps * 3.6)} km/h`
      : "Not moving";

  const notice =
    stoppedReason === "finished"
      ? "The visit is finished, so location sharing has stopped. This is the last position."
      : stoppedReason === "cancelled"
        ? "The booking was called off, so location sharing has stopped. This is the last position."
        : stoppedReason === "stale"
          ? "No update for a few minutes. The staff member may have closed the app or lost signal."
          : null;

  const openInMaps = () => {
    void Linking.openURL(navigationUrl(latest.latitude, latest.longitude)).catch(() =>
      appAlert.alert("Unable to open Maps", "No maps app is available on this device."),
    );
  };

  return (
    <View style={[styles.formCard, styles.homeServiceCard]}>
      <View style={styles.trackingHeader}>
        <View style={styles.homeServiceIcon}>
          <Ionicons name="navigate-outline" size={18} color={Colors.appointmentAccentDark} />
        </View>
        <View style={styles.trackingHeaderCopy}>
          <Text translate style={styles.sectionTitle}>
            Staff on the way
          </Text>
          <Text style={styles.trackingMeta}>{staff.name ?? "Assigned staff"}</Text>
        </View>
        <View
          accessibilityLabel={isTracking ? "Sharing live" : "Not sharing"}
          style={[styles.trackingDot, isTracking ? styles.trackingDotLive : styles.trackingDotIdle]}
        />
      </View>

      {distanceLabel ? (
        <Text style={styles.trackingDistance}>{distanceLabel}</Text>
      ) : (
        <Text translate style={styles.trackingDistance}>
          Location shared
        </Text>
      )}

      <Text style={styles.trackingMeta}>
        {seenLabel}
        {" · "}
        {speedLabel}
      </Text>

      {notice ? <Text translate style={styles.trackingNotice}>{notice}</Text> : null}

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Open the staff member's location in Maps"
        onPress={openInMaps}
        style={styles.trackingButton}
      >
        <Ionicons name="map-outline" size={18} color={Colors.appointmentAccent} />
        <Text translate style={styles.trackingButtonText}>
          Open in Maps
        </Text>
      </TouchableOpacity>
    </View>
  );
}
