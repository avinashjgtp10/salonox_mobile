import { useWindowDimensions } from "react-native";

/**
 * Screen-width rules for tablets (iPad 10 and the larger Android tablets).
 *
 * The app's screens are written for a phone: full-bleed rows, one column, no
 * side gutters. Stretched across a 10.9" iPad those rows become very long
 * lines with a label pinned to one edge and its value to the other, which is
 * what "does not fit" looks like on a big screen.
 *
 * Rather than rewrite every screen, the whole navigator is held to a column of
 * CONTENT_MAX_WIDTH and centred once a display is wide enough to need it. That
 * is the convention the app already follows in the places that met wide
 * screens first: the tab bar (AppTabLayout) caps itself at 600, bottom sheets
 * at 520, the auth screens at 480.
 */

/**
 * Widest the content column grows to. Matches the tab bar's own cap so the bar
 * and the screen above it share one edge instead of being offset from it.
 */
export const CONTENT_MAX_WIDTH = 600;

/**
 * Where a layout stops being a large phone and starts being a tablet, measured
 * on the display's SHORTEST side.
 *
 * Measuring the current width instead would call a phone a tablet the moment
 * it is turned on its side: an iPhone 16 Pro Max is 932pt wide in landscape,
 * far past any sane threshold. Its shortest side is 440pt, so the shortest
 * side identifies the device rather than the way it is being held, and the
 * answer does not change as it rotates.
 *
 * 700 sits above every phone (the largest is ~440) and below an iPad 10
 * (810pt) and the iPad mini (744pt). The gap is wide enough that no phone
 * crosses it, so the frame stays a no-op on phones and their layouts render
 * exactly as they do today.
 */
export const TABLET_MIN_WIDTH = 700;

/** True only on tablet-sized displays, in either orientation. */
export const useIsWideScreen = () => {
  const { height, width } = useWindowDimensions();

  return Math.min(width, height) >= TABLET_MIN_WIDTH;
};
