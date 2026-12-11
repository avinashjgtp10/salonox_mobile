import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import * as Location from "expo-location";

import {
  NotAssignedError,
  TrackingClosedError,
  homeServiceTrackingService,
} from "@/services/homeServiceTracking.service";

/**
 * The assigned staff member's side of Home Service tracking: watch this
 * phone's position while travelling and send it to the salon.
 *
 * Foreground only, on purpose. Background location needs expo-task-manager,
 * ACCESS_BACKGROUND_LOCATION and a Play Store background-location
 * declaration; none of that is in this build, and adding it changes the
 * native fingerprint so it could not ship over OTA. The watcher therefore
 * pauses when the app is backgrounded and resumes when it comes forward,
 * which the viewer shows honestly as a stale position rather than pretending
 * the staff member stopped moving.
 *
 * Nothing starts without the staff member tapping to share: this never turns
 * itself on.
 */

/** Send at most this often, however chatty the GPS is. */
const MIN_SEND_INTERVAL_MS = 12_000;
/** ...or sooner if they have moved this far since the last send. */
const MIN_SEND_DISTANCE_M = 40;
/** How often the OS is asked for a reading. */
const WATCH_INTERVAL_MS = 5_000;
const WATCH_DISTANCE_M = 15;

export type ShareStatus =
  | "idle"
  | "requesting"
  | "sharing"
  | "denied"
  | "unavailable"
  | "closed"
  | "not-assigned"
  | "error";

const EARTH_RADIUS_M = 6_371_000;

const metresBetween = (
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
) => {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLon / 2) ** 2 * Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude));
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

type Options = {
  appointmentId: string | null;
  /** False once the booking is paid, cancelled or no longer this staff member's. */
  trackable: boolean;
};

export function useShareHomeServiceLocation({ appointmentId, trackable }: Options) {
  const [status, setStatus] = useState<ShareStatus>("idle");
  const [lastSentAt, setLastSentAt] = useState<string | null>(null);

  const subscription = useRef<Location.LocationSubscription | null>(null);
  const lastSent = useRef<{ at: number; latitude: number; longitude: number } | null>(null);
  const inFlight = useRef(false);
  // Read inside the watch callback, which is created once and must not close
  // over a stale appointment id.
  const appointmentRef = useRef(appointmentId);
  appointmentRef.current = appointmentId;

  const stopWatching = useCallback(() => {
    subscription.current?.remove();
    subscription.current = null;
    lastSent.current = null;
  }, []);

  const stop = useCallback(() => {
    stopWatching();
    setStatus("idle");
  }, [stopWatching]);

  const handleReading = useCallback(
    async (reading: Location.LocationObject) => {
      const id = appointmentRef.current;
      if (!id || inFlight.current) return;

      const { latitude, longitude, accuracy, heading, speed } = reading.coords;
      const now = Date.now();
      const previous = lastSent.current;

      if (previous) {
        const movedFar =
          metresBetween(previous, { latitude, longitude }) >= MIN_SEND_DISTANCE_M;
        // Rate limit on both axes: a phone sitting at a traffic light should
        // not spend the staff member's data, and a fast car should not be
        // reported only every twelve seconds.
        if (!movedFar && now - previous.at < MIN_SEND_INTERVAL_MS) return;
      }

      inFlight.current = true;
      try {
        await homeServiceTrackingService.sendPing(id, {
          latitude,
          longitude,
          accuracyM: accuracy ?? null,
          headingDeg: heading !== null && heading !== undefined && heading >= 0 ? heading : null,
          speedMps: speed !== null && speed !== undefined && speed >= 0 ? speed : null,
          recordedAt: new Date(reading.timestamp).toISOString(),
        });
        lastSent.current = { at: now, latitude, longitude };
        setLastSentAt(new Date().toISOString());
      } catch (error) {
        if (error instanceof TrackingClosedError) {
          stopWatching();
          setStatus("closed");
        } else if (error instanceof NotAssignedError) {
          stopWatching();
          setStatus("not-assigned");
        }
        // Anything else — a tunnel, a flaky salon connection — is left alone:
        // the next reading retries, and one dropped ping is not worth telling
        // the staff member about mid-journey.
      } finally {
        inFlight.current = false;
      }
    },
    [stopWatching],
  );

  const start = useCallback(async () => {
    if (!appointmentId || !trackable || subscription.current) return;

    setStatus("requesting");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== Location.PermissionStatus.GRANTED) {
        setStatus("denied");
        return;
      }

      if (!(await Location.hasServicesEnabledAsync())) {
        setStatus("unavailable");
        return;
      }

      subscription.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: WATCH_INTERVAL_MS,
          distanceInterval: WATCH_DISTANCE_M,
        },
        (reading) => void handleReading(reading),
      );
      setStatus("sharing");
    } catch {
      setStatus("error");
    }
  }, [appointmentId, handleReading, trackable]);

  // The booking ending stops the watcher wherever the staff member is: the
  // ticket's "stop when completed or cancelled", enforced on this side too and
  // not only by the server's refusal.
  useEffect(() => {
    if (!trackable && subscription.current) {
      stopWatching();
      setStatus((current) => (current === "sharing" ? "idle" : current));
    }
  }, [stopWatching, trackable]);

  // Foreground-only means the OS may silence the watcher while the app is
  // away. Re-arm on return so sharing survives a glance at the map app.
  useEffect(() => {
    const listener = AppState.addEventListener("change", (next) => {
      if (next === "active" && status === "sharing" && !subscription.current) void start();
    });
    return () => listener.remove();
  }, [start, status]);

  useEffect(() => stopWatching, [stopWatching]);

  return { status, lastSentAt, start, stop, isSharing: status === "sharing" };
}
