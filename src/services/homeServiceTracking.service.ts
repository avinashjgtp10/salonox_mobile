import { api } from "@/services/api";

/**
 * Live staff location for Home Service bookings.
 *
 * Mirrors the backend module of the same name: the assigned staff member's
 * phone POSTs positions while it travels, and the owner's phone GETs the
 * latest plus the trail. Nothing here is used for a salon appointment — the
 * server refuses a booking that is not Home Service, and the callers below are
 * only mounted for one that is.
 */

const BASE = "/home-service-tracking";

export type TrackingPing = {
  latitude: number;
  longitude: number;
  accuracyM?: number | null;
  headingDeg?: number | null;
  speedMps?: number | null;
  /** When the phone took the reading, so a ping delayed by a dead spot is not filed as "now". */
  recordedAt?: string;
};

export type StoredPing = {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  headingDeg: number | null;
  speedMps: number | null;
  recordedAt: string;
};

export type LiveLocation = {
  appointmentId: string;
  latest: StoredPing | null;
  trail: StoredPing[];
  staff: { userId: string | null; name: string | null };
  destination: { latitude: number; longitude: number } | null;
  distanceM: number | null;
  isTracking: boolean;
  stoppedReason: "finished" | "cancelled" | "no-pings" | "stale" | null;
};

/** The server says the booking is over; the phone must stop its watcher. */
export class TrackingClosedError extends Error {
  constructor() {
    super("This booking is no longer in progress");
    this.name = "TrackingClosedError";
  }
}

/** The signed-in account is not the staff member on this booking. */
export class NotAssignedError extends Error {
  constructor() {
    super("Only the assigned staff member can share their location");
    this.name = "NotAssignedError";
  }
}

export const homeServiceTrackingService = {
  async sendPing(appointmentId: string, ping: TrackingPing): Promise<void> {
    try {
      await api.post(`${BASE}/${encodeURIComponent(appointmentId)}`, ping);
    } catch (error: any) {
      const status = error?.response?.status;
      const code = error?.response?.data?.code ?? error?.response?.data?.error?.code;
      // These two are answers, not failures: the caller stops rather than
      // retrying a booking that will never accept another ping.
      if (status === 409 || code === "TRACKING_CLOSED") throw new TrackingClosedError();
      if (status === 403 || code === "NOT_ASSIGNED_STAFF") throw new NotAssignedError();
      throw error;
    }
  },

  async getLive(appointmentId: string): Promise<LiveLocation> {
    const response = await api.get<{ data: LiveLocation }>(
      `${BASE}/${encodeURIComponent(appointmentId)}`,
    );
    return response.data.data;
  },
};
