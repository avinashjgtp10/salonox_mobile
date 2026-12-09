import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "@/components/ui/AppTypography";
import { usePearlPalette } from "@/components/auth/pearl/usePearlPalette";
import type { AttendanceRecord } from "@/types/attendance";

type PunchLocations = Pick<
  AttendanceRecord,
  | "checkInTime"
  | "checkOutTime"
  | "checkInLocation"
  | "checkOutLocation"
  | "checkInDistanceM"
  | "checkOutDistanceM"
>;

/**
 * How far the punch was from the salon, in words.
 *
 * Under a kilometre reads in metres, because that is the range where the
 * answer matters and where rounding to "0.0 km" would throw the answer away.
 * Above it, metres are false precision on a GPS fix, so it rounds to a tenth
 * of a kilometre.
 */
const formatDistance = (metres: number) =>
  metres < 1000 ? `${metres} m from salon` : `${(metres / 1000).toFixed(1)} km from salon`;

/** Show the saved punch location, never the salon address or the viewer's GPS. */
export function AttendancePunchLocations({ record }: { record?: PunchLocations | null }) {
  const p = usePearlPalette();
  if (!record?.checkInTime) return null;
  const punches = [
    { distance: record.checkInDistanceM, label: "Check-in location", location: record.checkInLocation },
    ...(record.checkOutTime
      ? [{ distance: record.checkOutDistanceM, label: "Checkout location", location: record.checkOutLocation }]
      : []),
  ];
  return <View style={{ gap: 6, marginTop: 6 }}>{punches.map(punch => <View key={punch.label} style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
    <Ionicons name="location-outline" size={14} color={p.accentDeep} style={{ marginTop: 2 }} />
    <View style={{ flex: 1, gap: 2 }}>
      <Text translate style={{ color: p.accentDeep, fontSize: 11, fontWeight: "600" }}>{punch.label}</Text>
      {/*
        The distance leads when the server could measure one: it is the figure
        that answers whether the staff member was at work, and unlike the text
        below it, it cannot be a street away or blank. The address text stays
        underneath as context, and carries the line on its own for older
        records and for salons whose place was never set on the map.
      */}
      {typeof punch.distance === "number" ? (
        <Text style={{ color: p.accentDeep, fontSize: 12, fontWeight: "700", lineHeight: 17 }}>
          {formatDistance(punch.distance)}
        </Text>
      ) : null}
      <Text selectable style={{ color: p.muted, fontSize: 12, lineHeight: 17 }}>{punch.location?.trim() || "Not captured"}</Text>
    </View>
  </View>)}</View>;
}
