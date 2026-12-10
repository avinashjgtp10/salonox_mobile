import { Text } from "@/components/ui/AppTypography";
import { DetailRow, lastVisibleFlags } from "@/features/appointments/components/shared/DetailRow";
import { useAppointmentStyles } from "@/features/appointments/styles/useAppointmentStyles";
import {
  HOME_SERVICE_FIELDS,
  addressNavigationUrl,
  getHomeServiceDetails,
  navigationUrl,
} from "@/features/appointments/utils/homeService";
import { appAlert } from "@/services/appAlert";
import type { AppointmentListItem } from "@/types/appointment";
import { Ionicons } from "@expo/vector-icons";
import { Linking, TouchableOpacity, View } from "react-native";

/**
 * Where the visit happens, for the staff member who has to get there — the
 * same details the web's booking window shows under Home Service. A salon
 * appointment renders nothing at all.
 *
 * It sits above the job card on purpose: the address has to be readable
 * before the service is started, not after.
 */
export function HomeServiceCard({ appointment }: { appointment: AppointmentListItem }) {
  const { Colors, styles } = useAppointmentStyles();
  const home = getHomeServiceDetails(appointment);
  if (!home) return null;

  const { address, addressHidden, location, travelMinutes } = home;
  // The pin wins when there is one: the client dropped it on their own
  // doorstep, while the typed address may only be good enough for a human to
  // read. Without a pin Google resolves the text, so staff still get a route.
  const destination = location
    ? navigationUrl(location.latitude, location.longitude)
    : address
      ? addressNavigationUrl(address)
      : "";

  const openDirections = () => {
    void Linking.openURL(destination).catch(() =>
      appAlert.alert("Unable to open Maps", "No maps app is available on this device."),
    );
  };

  const detailValues = HOME_SERVICE_FIELDS.map(({ key }) => location?.details[key] ?? null);
  const travelValue = travelMinutes && travelMinutes > 0 ? `${travelMinutes} mins` : null;
  const coordinatesValue = location ? `${location.latitude}, ${location.longitude}` : null;
  const rowValues = [...detailValues, coordinatesValue, travelValue];
  const lastFlags = lastVisibleFlags(rowValues);
  const hasRows = rowValues.some((value) => value);

  return (
    <View style={[styles.formCard, styles.homeServiceCard]}>
      <View style={styles.homeServiceHeader}>
        <View style={styles.homeServiceIcon}>
          <Ionicons name="home-outline" size={18} color={Colors.appointmentAccentDark} />
        </View>
        <View style={styles.homeServiceHeaderCopy}>
          <Text translate style={styles.sectionTitle}>Home Service location</Text>
          <View style={styles.homeServiceBadge}>
            <Text translate style={styles.homeServiceBadgeText}>HOME VISIT</Text>
          </View>
        </View>
      </View>

      {addressHidden ? (
        <Text translate style={styles.homeServiceNotice}>
          Only the assigned staff and managers can see the address.
        </Text>
      ) : address ? (
        <Text selectable style={styles.homeServiceAddress}>{address}</Text>
      ) : (
        <Text translate style={styles.homeServiceNotice}>
          No address was saved for this booking.
        </Text>
      )}

      {hasRows ? (
        <View style={styles.homeServiceFields}>
          {HOME_SERVICE_FIELDS.map(({ key, label }, index) => (
            <DetailRow key={key} label={label} value={detailValues[index]} last={lastFlags[index]} />
          ))}
          <DetailRow label="Coordinates" value={coordinatesValue} last={lastFlags[HOME_SERVICE_FIELDS.length]} />
          <DetailRow label="Travel time" value={travelValue} last={lastFlags[HOME_SERVICE_FIELDS.length + 1]} />
        </View>
      ) : null}

      {destination ? (
        <TouchableOpacity
          accessibilityRole="button"
          activeOpacity={0.84}
          onPress={openDirections}
          style={styles.homeServiceNavigate}
        >
          <Ionicons name="navigate" size={16} color={Colors.onPrimary} />
          <Text translate style={styles.homeServiceNavigateText}>Navigate to Customer</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
