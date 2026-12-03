import { useCallback } from "react";
import { useFocusEffect } from "expo-router";

type ScreenCaptureModule = {
  allowScreenCaptureAsync: (key?: string) => Promise<void>;
  preventScreenCaptureAsync: (key?: string) => Promise<void>;
};

/**
 * expo-screen-capture is a native module, and its entry point calls
 * requireNativeModule() while the module is being imported — so a static import
 * throws as the bundle loads on any build made before the package was added,
 * taking the whole app down rather than just this feature.
 *
 * Loading it on first use, inside a try, keeps the app running on those builds:
 * screen capture simply is not blocked until a new native build ships, which it
 * could not have been anyway. `undefined` means "not tried yet", `null` means
 * "tried and unavailable", so the require runs at most once.
 */
let cached: ScreenCaptureModule | null | undefined;

const getScreenCapture = (): ScreenCaptureModule | null => {
  if (cached !== undefined) return cached;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = require("expo-screen-capture") as ScreenCaptureModule;
  } catch {
    cached = null;
  }

  return cached;
};

/**
 * Blocks screen capture while the screen is focused, used on the payment pages
 * a staff member can open so invoice and earnings figures cannot be captured
 * and passed on.
 *
 * What this actually does, per platform:
 * - Android: sets FLAG_SECURE, so screenshots *and* screen recordings are
 *   refused by the OS.
 * - iOS: blocks screen *recording* only. Apple gives no way to stop a
 *   screenshot — it can only be detected after the fact — so on iPhone this
 *   raises the bar rather than closing the door.
 *
 * It is tied to focus, not to mount: screens inside the staff tab navigator
 * stay mounted in the background, and protection must lift when the member
 * navigates on, or it would leak to unrelated screens.
 *
 * `key` scopes the request so two protected screens cannot cancel each other —
 * the native module keeps a set of keys and only lifts the flag once the last
 * one is released.
 */
export function useBlockScreenCapture(enabled: boolean, key: string) {
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;

      const screenCapture = getScreenCapture();
      if (!screenCapture) return;

      // Unsupported platforms (web, older simulators) reject rather than throw
      // synchronously; a screen must never fail to open over this.
      void screenCapture.preventScreenCaptureAsync(key).catch(() => undefined);

      return () => {
        void screenCapture.allowScreenCaptureAsync(key).catch(() => undefined);
      };
    }, [enabled, key]),
  );
}
