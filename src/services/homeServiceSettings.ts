import { useEffect, useState } from "react";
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

// Last known value, so a Quick Sale opened right after the setting is read
// already knows the answer instead of flashing the toggle in.
let cached = false;
const listeners = new Set<(value: boolean) => void>();

export const homeServiceSettings = {
  getCached: (): boolean => cached,

  async get(): Promise<boolean> {
    const response = await api.get<{ data: SettingRow[] }>("/settings");
    const row = (response.data.data ?? []).find((item) => item.key === KEY);
    cached = row ? parseHomeServiceEnabled(row.value) : false;
    listeners.forEach((listener) => listener(cached));
    return cached;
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
