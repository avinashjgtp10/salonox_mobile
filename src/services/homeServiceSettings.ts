import { useCallback, useEffect, useState } from "react";
import { api } from "@/services/api";

// Per-salon switch for Home Service (Settings > Extras on the web). Same
// salon_settings convention as the backend and the web app: one reserved key,
// a JSON value, default OFF. The key MUST match the web's
// HOME_SERVICE_SETTING_KEY so the two never disagree about whether this salon
// offers home visits at all.
const KEY = "home_service";

type SettingRow = { id: string; key: string; value: unknown };

const readValue = (raw: unknown): Record<string, unknown> => {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try { parsed = JSON.parse(raw); } catch { return {}; }
  }
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
};

/** Off unless the salon has turned it on — the web's rule, not a guess. */
export const parseHomeServiceEnabled = (raw: unknown): boolean => readValue(raw).enabled === true;

async function readRow() {
  const response = await api.get<{ data: SettingRow[] }>("/settings");
  return (response.data.data ?? []).find((item) => item.key === KEY);
}

// Last known value, so a Quick Sale opened right after the setting is read
// already knows the answer instead of flashing the toggle in.
let cached = false;
const listeners = new Set<(value: boolean) => void>();
const publish = (value: boolean) => {
  cached = value;
  listeners.forEach((listener) => listener(value));
};

export const homeServiceSettings = {
  getCached: (): boolean => cached,

  async get(): Promise<boolean> {
    const row = await readRow();
    publish(row ? parseHomeServiceEnabled(row.value) : false);
    return cached;
  },

  /**
   * Writes the switch, keeping everything else the row carries.
   *
   * The same row also holds `online_notice_hours` (the owner's minimum notice
   * for online Home Service bookings), which only the web sets. Rebuilding the
   * JSON from `enabled` alone would wipe it every time this toggle is tapped,
   * so the stored fields are read back from the server first and written over —
   * the web's homeServiceValue() does exactly this.
   */
  async save(enabled: boolean) {
    const row = await readRow();
    const value = JSON.stringify({ ...readValue(row?.value), enabled });
    if (row) await api.put(`/settings/${encodeURIComponent(row.id)}`, { key: KEY, value });
    else await api.post("/settings", { key: KEY, value, description: "Offer services at the client's address" });
    publish(enabled);
  },
};

/** Whether this salon offers Home Service, refreshed from the server on mount. */
export function useHomeServiceEnabled(): boolean {
  const [enabled, setEnabled] = useState(cached);

  useEffect(() => {
    listeners.add(setEnabled);
    // An unreadable setting means no toggle, i.e. exactly today's behaviour.
    homeServiceSettings.get().catch(() => undefined);
    return () => { listeners.delete(setEnabled); };
  }, []);

  return enabled;
}

/** The same switch, plus the writer Settings > Extras needs. */
export function useHomeServiceSetting() {
  const enabled = useHomeServiceEnabled();

  const toggle = useCallback(async () => {
    const previous = cached;
    publish(!previous);
    try {
      await homeServiceSettings.save(!previous);
    } catch (error) {
      publish(previous);
      throw error;
    }
  }, []);

  return { enabled, toggle };
}
