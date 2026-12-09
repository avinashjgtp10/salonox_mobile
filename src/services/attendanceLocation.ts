import * as Location from "expo-location";

export type AttendanceLocation = {
  latitude: number;
  longitude: number;
  location: string | null;
};

const POSITION_TIMEOUT_MS = 5000;
// Two tries, longest first. Three seconds was one try, and on a slow salon
// connection it lost the race often enough that punches were saved as bare
// coordinates instead of an address.
const GEOCODE_TIMEOUT_MS = 6000;
const GEOCODE_RETRY_TIMEOUT_MS = 4000;
// Stop listening as soon as a reading is this precise (metres).
const TARGET_ACCURACY_M = 20;
// Only if no fresh GPS reading arrives in time: a fix at most this old is still
// treated as the punch location; anything older is not recorded.
const FALLBACK_MAX_AGE_MS = 2 * 60_000;

const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);

/**
 * Listens to live GPS at the highest accuracy for up to POSITION_TIMEOUT_MS and
 * returns the most precise fresh reading, finishing early once it is within
 * TARGET_ACCURACY_M. Never uses a cached position.
 */
const readFreshPosition = () =>
  new Promise<Location.LocationObject | null>((resolve) => {
    let best: Location.LocationObject | null = null;
    let subscription: Location.LocationSubscription | null = null;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      subscription?.remove();
      resolve(best);
    };
    const timer = setTimeout(finish, POSITION_TIMEOUT_MS);

    Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 500, distanceInterval: 0 },
      (reading) => {
        const accuracy = reading.coords.accuracy ?? Infinity;
        if (!best || accuracy < (best.coords.accuracy ?? Infinity)) best = reading;
        if (accuracy <= TARGET_ACCURACY_M) finish();
      },
    ).then(
      (watch) => {
        subscription = watch;
        if (finished) watch.remove();
      },
      finish,
    );
  });

const formatAddress = (address: Location.LocationGeocodedAddress | undefined) => {
  if (!address) return null;

  const parts = [
    address.name,
    address.street,
    address.district,
    address.city ?? address.subregion,
    address.region,
    address.postalCode,
  ].filter((part): part is string => Boolean(part?.trim()));

  return [...new Set(parts)].join(", ") || null;
};

/**
 * Turns the fix into a street address, retrying once.
 *
 * `reverseGeocodeAsync` goes to the platform geocoder (Apple's, or Android's,
 * which needs working Play Services), so it is a network call that can be slow
 * or come back empty. A retry covers the slow case. It costs nothing on a
 * device whose geocoder has no backend at all: that one answers empty at once,
 * and the caller falls back to coordinates as before.
 *
 * Returns null only when both tries fail, so the address is never a guess.
 */
const reverseGeocode = async (latitude: number, longitude: number) => {
  for (const timeout of [GEOCODE_TIMEOUT_MS, GEOCODE_RETRY_TIMEOUT_MS]) {
    const addresses = await withTimeout(
      Location.reverseGeocodeAsync({ latitude, longitude }),
      timeout,
    ).catch(() => null);
    const address = formatAddress(addresses?.[0]);
    if (address) return address;
  }

  return null;
};

/**
 * Reads the device's current location for a staff check-in/check-out.
 * Resolves null instead of throwing when permission is denied or GPS is unavailable,
 * so attendance can still be recorded without a location.
 */
export async function getAttendanceLocation(): Promise<AttendanceLocation | null> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();

    if (permission.status !== Location.PermissionStatus.GRANTED) {
      return null;
    }

    // Android 12+ lets the user grant only "approximate" location (~1–3 km).

    const position =
      (await readFreshPosition()) ??
      (await Location.getLastKnownPositionAsync({ maxAge: FALLBACK_MAX_AGE_MS }));

    if (!position) {
      return null;
    }

    const { latitude, longitude } = position.coords;
    return { latitude, longitude, location: await reverseGeocode(latitude, longitude) };
  } catch {
    return null;
  }
}

export const toAttendanceLocationBody = (position: AttendanceLocation | null) =>
  position
    ? {
        latitude: position.latitude,
        longitude: position.longitude,
        lat: position.latitude,
        lng: position.longitude,
        location: position.location ?? `${position.latitude}, ${position.longitude}`,
      }
    : {};
