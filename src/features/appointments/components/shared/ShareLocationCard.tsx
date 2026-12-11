import { Text } from "@/components/ui/AppTypography";
import { useAppointmentStyles } from "@/features/appointments/styles/useAppointmentStyles";
import { useShareHomeServiceLocation } from "@/features/appointments/hooks/useShareHomeServiceLocation";
import { Ionicons } from "@expo/vector-icons";
import { Linking, TouchableOpacity, View } from "react-native";

/**
 * The assigned staff member's control for sharing their position on the way
 * to a Home Service visit.
 *
 * Opt-in by design: the ticket asks for permission to be requested before
 * tracking starts, and nothing here moves until the staff member taps. It is
 * shown only on a Home Service booking that is still running, and only to the
 * staff member it is assigned to.
 */
export function ShareLocationCard({
  appointmentId,
  trackable,
}: {
  appointmentId: string;
  /** False once the booking is paid, cancelled or no-show. */
  trackable: boolean;
}) {
  const { Colors, styles } = useAppointmentStyles();
  const { status, isSharing, start, stop } = useShareHomeServiceLocation({
    appointmentId,
    trackable,
  });

  // A finished booking has nothing to share, and the card would only invite a
  // tap the server is going to refuse.
  if (!trackable && !isSharing) return null;

  const notice =
    status === "denied"
      ? "Location permission was declined. Turn it on for SalonOX in Settings to share your position."
      : status === "unavailable"
        ? "Location services are switched off on this phone."
        : status === "not-assigned"
          ? "This booking is assigned to someone else, so your location is not shared."
          : status === "closed"
            ? "This booking is no longer in progress, so sharing has stopped."
            : status === "error"
              ? "Could not start location sharing. Try again."
              : isSharing
                ? "Your salon can see where you are until you stop sharing or close the app."
                : "Share your position so the salon can see you are on the way. It stops when the visit is finished.";

  return (
    <View style={[styles.formCard, styles.homeServiceCard]}>
      <View style={styles.trackingHeader}>
        <View style={styles.homeServiceIcon}>
          <Ionicons name="navigate-outline" size={18} color={Colors.appointmentAccentDark} />
        </View>
        <View style={styles.trackingHeaderCopy}>
          <Text translate style={styles.sectionTitle}>
            Share my location
          </Text>
        </View>
        {isSharing ? (
          <View
            accessibilityLabel="Sharing live"
            style={[styles.trackingDot, styles.trackingDotLive]}
          />
        ) : null}
      </View>

      <Text translate style={styles.trackingNotice}>
        {notice}
      </Text>

      {status === "denied" ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => void Linking.openSettings()}
          style={styles.trackingButton}
        >
          <Ionicons name="settings-outline" size={18} color={Colors.appointmentAccent} />
          <Text translate style={styles.trackingButtonText}>
            Open settings
          </Text>
        </TouchableOpacity>
      ) : status === "closed" || status === "not-assigned" ? null : (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityState={{ busy: status === "requesting" }}
          disabled={status === "requesting"}
          onPress={() => (isSharing ? stop() : void start())}
          style={[styles.trackingButton, isSharing ? undefined : styles.trackingButtonFilled]}
        >
          <Ionicons
            name={isSharing ? "stop-circle-outline" : "navigate"}
            size={18}
            color={isSharing ? Colors.appointmentAccent : Colors.onPrimary}
          />
          <Text
            translate
            style={[styles.trackingButtonText, isSharing ? undefined : styles.trackingButtonTextFilled]}
          >
            {status === "requesting" ? "Starting…" : isSharing ? "Stop sharing" : "Start sharing"}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}
