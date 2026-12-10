import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";
import { FormField, Section, c, s } from "./QuickSaleForm";
import { DEFAULT_TRAVEL_MINUTES, departureTime } from "../utils/homeService";
import { itemTimeLabel } from "../utils/itemTime";
import { useRegionalPreferences } from "@/localization/preferences";
import { themedStyles } from "@/components/auth/pearl/themedStyles";

export type HomeServiceState = {
  /** Whether this sale is a home visit. */
  isHome: boolean;
  address: string;
  /** The server withheld this booking's address from the signed-in user. */
  addressHidden?: boolean;
  /** What the user typed; null means "use the service's own travel time". */
  travelOverride: number | null;
  /** The trip length actually in force, resolved by the screen. */
  travelMinutes: number;
  /** Billed on the spot: no trip to plan, so no departure and no staff alert. */
  noDeparture: boolean;
  /** The first item's start, for the "leave by" line. */
  startTime?: string;
  /** False while the cart holds items: home and salon prices can't share a bill. */
  canToggle: boolean;
};

type Props = HomeServiceState & {
  onToggle: (next: boolean) => void;
  onAddressChange: (address: string) => void;
  onTravelMinutesChange: (minutes: number | null) => void;
  /** True while the client's saved address is being fetched. */
  loadingAddress?: boolean;
};

/**
 * The web's Home Service block, as Quick Sale shows it: a switch, the address
 * staff will travel to, and the travel time that sets their leave-by moment.
 *
 * Rendered only when the salon has Home Service turned on in Settings, so a
 * salon that doesn't travel never sees it.
 */
export function HomeServiceSection(p: Props) {
  "use no memo";
  useRegionalPreferences();

  return (
    <Section title="Home Service">
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: p.isHome, disabled: !p.canToggle }}
        accessibilityLabel="Home Service"
        accessibilityHint={p.canToggle ? "Bills this sale as a visit to the client's address" : "Remove the added items to switch"}
        disabled={!p.canToggle}
        onPress={() => p.onToggle(!p.isHome)}
        style={[h.toggleRow, !p.canToggle && h.toggleLocked]}
      >
        <View style={h.toggleCopy}>
          <Text translate style={s.name}>Home Service</Text>
          <Text translate style={s.muted}>
            {p.canToggle
              ? "Staff travel to the client's address. Home prices apply."
              : "Remove the added items to switch."}
          </Text>
        </View>
        <View style={[h.switch, p.isHome && h.switchOn]}>
          <View style={[h.knob, p.isHome && h.knobOn]} />
        </View>
      </Pressable>

      {p.isHome ? (
        <>
          {p.addressHidden ? (
            <Text translate style={s.muted}>
              Only the assigned staff and managers can see the address.
            </Text>
          ) : (
            <>
              <FormField
                label="Client address"
                value={p.address}
                onChange={p.onAddressChange}
                numeric={false}
                multiline
              />
              {p.loadingAddress ? <Text translate style={s.muted}>Looking up the client&apos;s saved address…</Text> : null}
            </>
          )}

          {p.noDeparture ? (
            <Text translate style={s.muted}>
              Billing now: no departure time or staff alert. Choose a later time to plan the visit.
            </Text>
          ) : (
            <>
              <FormField
                label="Travel time (minutes)"
                value={p.travelOverride === null ? "" : String(p.travelOverride)}
                onChange={(value) => p.onTravelMinutesChange(value.trim() === "" ? null : Math.max(0, parseInt(value, 10) || 0))}
                numeric
                multiline={false}
              />
              {p.startTime ? (
                <View style={h.departure}>
                  <Ionicons name="time-outline" size={15} color={c.plum} />
                  <Text style={s.muted}>
                    <Text translate style={s.muted}>Appointment</Text>{` ${itemTimeLabel(p.startTime)} · `}
                    <Text translate style={s.muted}>Leave by</Text>
                    {` ${itemTimeLabel(departureTime(p.startTime, p.travelMinutes || DEFAULT_TRAVEL_MINUTES))}`}
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </>
      ) : null}
    </Section>
  );
}

const h = themedStyles(() => ({
  toggleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  toggleLocked: { opacity: 0.55 },
  toggleCopy: { flex: 1, gap: 2 },
  switch: { width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: c.line, justifyContent: "center" },
  switchOn: { backgroundColor: c.plum },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFFFF" },
  knobOn: { alignSelf: "flex-end" },
  departure: { flexDirection: "row", alignItems: "center", gap: 6 },
}));
