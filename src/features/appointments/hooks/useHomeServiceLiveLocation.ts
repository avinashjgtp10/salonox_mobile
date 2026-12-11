import { useCallback, useEffect, useRef, useState } from "react";

import { realtimeSocket } from "@/services/realtimeSocket";
import { homeServiceTrackingService, type LiveLocation } from "@/services/homeServiceTracking.service";

/**
 * The owner's / manager's side: where the assigned staff member is now.
 *
 * Pushed over the salon socket the moment a ping lands, with a slow poll
 * behind it so the card still moves if the socket is down — the staff member
 * is on the road either way, and a stuck dot is worse than a late one.
 */

/** Only used when the socket is not delivering. */
const POLL_INTERVAL_MS = 25_000;
/** Matches the server's STALE_AFTER_MS. */
const STALE_AFTER_MS = 3 * 60_000;

type SocketPing = {
  appointmentId: string;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  headingDeg: number | null;
  speedMps: number | null;
  recordedAt: string;
  distanceM: number | null;
};

export function useHomeServiceLiveLocation(appointmentId: string | null, enabled: boolean) {
  const [live, setLive] = useState<LiveLocation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Written by both the socket and the poll; read to decide whether the poll
  // still has anything to do.
  const lastUpdate = useRef(0);

  const refresh = useCallback(async () => {
    if (!appointmentId) return;
    try {
      const next = await homeServiceTrackingService.getLive(appointmentId);
      lastUpdate.current = Date.now();
      setLive(next);
      setError(null);
    } catch (err: any) {
      // A manager without view_home_service_tracking gets 403 here; the card
      // simply does not appear rather than showing an error they cannot act on.
      setError(err?.response?.status === 403 ? null : "Could not load the staff location");
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => {
    if (!appointmentId || !enabled) {
      setLive(null);
      return;
    }
    setLoading(true);
    void refresh();
  }, [appointmentId, enabled, refresh]);

  // Live pushes.
  useEffect(() => {
    if (!appointmentId || !enabled) return;
    const socket = realtimeSocket.activeSocket;
    if (!socket) return;

    const onPing = (payload: SocketPing) => {
      if (payload?.appointmentId !== appointmentId) return;
      lastUpdate.current = Date.now();
      setLive((current) => {
        if (!current) return current;
        const ping = {
          latitude: payload.latitude,
          longitude: payload.longitude,
          accuracyM: payload.accuracyM ?? null,
          headingDeg: payload.headingDeg ?? null,
          speedMps: payload.speedMps ?? null,
          recordedAt: payload.recordedAt,
        };
        return {
          ...current,
          latest: ping,
          // Capped the same way the server caps its trail read.
          trail: [...current.trail, ping].slice(-500),
          distanceM: payload.distanceM ?? current.distanceM,
          isTracking: true,
          stoppedReason: null,
        };
      });
    };

    socket.on("home_service:location", onPing);
    return () => {
      socket.off("home_service:location", onPing);
    };
  }, [appointmentId, enabled]);

  // Fallback poll, and the thing that notices the staff member has gone quiet:
  // no ping ever arrives to say "I stopped", so only a re-read can turn the
  // card stale.
  useEffect(() => {
    if (!appointmentId || !enabled) return;
    const timer = setInterval(() => {
      if (Date.now() - lastUpdate.current >= POLL_INTERVAL_MS) void refresh();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [appointmentId, enabled, refresh]);

  // The socket keeps `isTracking` true as pings arrive; nothing would ever
  // flip it back without this, so a phone that drops off mid-journey would
  // read as live for ever.
  const stale =
    !!live?.latest && Date.now() - new Date(live.latest.recordedAt).getTime() > STALE_AFTER_MS;

  return {
    live: live && stale ? { ...live, isTracking: false, stoppedReason: "stale" as const } : live,
    loading,
    error,
    refresh,
  };
}
