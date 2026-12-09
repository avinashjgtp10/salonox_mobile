import { pearl } from "@/components/auth/pearl/themedPearl";
import type { createStyles } from "./appointmentStyles";

/** Styling only: native date, availability and status pickers retain their handlers. */
export function pearlBookingFields(styles: ReturnType<typeof createStyles>) {
  const field = { backgroundColor: pearl.glassStrong, borderColor: "rgba(120,118,150,0.18)", borderWidth: 1, borderRadius: 16, minHeight: 52, paddingHorizontal: 14 };
  return {
    ...styles,
    inputLabel: { ...styles.inputLabel, fontSize: 12.5, fontWeight: "700" as const, color: pearl.ink2 },
    dateButton: { ...styles.dateButton, ...field },
    dateButtonText: { ...styles.dateButtonText, fontSize: 14, color: pearl.ink },
    timeDropdownButton: { ...styles.timeDropdownButton, ...field },
    timeDropdownValue: { ...styles.timeDropdownValue, fontSize: 14, color: pearl.ink },
    // The time list floats in a Modal over the booking form. Everything else
    // here is glass on purpose, but at 52% opacity the form showed straight
    // through the menu and the times were unreadable against it, so this one
    // surface is opaque - the same reason `dialog` exists for alerts.
    timeDropdownMenu: { ...styles.timeDropdownMenu, backgroundColor: pearl.dialog, borderColor: pearl.fieldBorder },
    // Row separators were the glass border, which is near-white: fine over
    // glass, invisible once the menu behind them turned opaque.
    timeDropdownOption: { ...styles.timeDropdownOption, borderBottomColor: pearl.divider },
    compactSelectButton: { ...styles.compactSelectButton, ...field },
    compactSelectText: { ...styles.compactSelectText, fontSize: 14, color: pearl.ink },
  };
}
