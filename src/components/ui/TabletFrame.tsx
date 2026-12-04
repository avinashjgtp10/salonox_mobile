import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useThemeColors } from "@/theme/ThemeProvider";
import { CONTENT_MAX_WIDTH, useIsWideScreen } from "@/theme/responsive";

/**
 * Holds the whole app to a readable column on a tablet, centred, with the
 * theme background filling what is left either side.
 *
 * Wrapped around the root navigator, so every screen is covered at once and no
 * screen has to know about it. On a phone it returns its children untouched —
 * not a View with no style, the children themselves — so there is no extra
 * node in the tree and phone layout is bit-for-bit what it was before.
 *
 * Anything rendered outside the navigator keeps the full width on purpose:
 * toasts, alerts and the splash are overlays, and sheets already cap their own
 * width (BottomSheet at 520).
 */
export function TabletFrame({ children }: { children: ReactNode }) {
  const isWide = useIsWideScreen();
  const colors = useThemeColors();

  if (!isWide) {
    return <>{children}</>;
  }

  return (
    <View style={[styles.surround, { backgroundColor: colors.bg }]}>
      <View style={styles.column}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, maxWidth: CONTENT_MAX_WIDTH, width: "100%" },
  surround: { alignItems: "center", flex: 1 },
});
