import { useCallback, useEffect, useState } from "react";
import { api } from "@/services/api";

/**
 * The shared machinery behind the plain on/off rows in Settings > Extras.
 *
 * Every one of them is the same shape as the hand-written services next door
 * (clientRequiredFields, redemptionOtpSettings, homeServiceSettings): one
 * reserved salon_settings key, a JSON value, read through GET /settings and
 * written with POST (first time) or PUT (afterwards). Writing that out four
 * more times is how the four copies would drift apart, so the parts that never
 * differ live here and each switch supplies only its key, its default and its
 * description.
 *
 * Anything with more than one field in its JSON — Home Service, which also
 * stores the owner's online notice hours, or the redemption OTP row with its
 * three kinds — keeps its own file: this helper would have to spread unknown
 * fields back in, and getting that subtly wrong silently erases a setting the
 * web owns.
 */

type SettingRow = { id: string; key: string; value: unknown };

const readValue = (raw: unknown): Record<string, unknown> => {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try { parsed = JSON.parse(raw); } catch { return {}; }
  }
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
};

export type SalonSwitch = {
  getCached: () => boolean;
  get: () => Promise<boolean>;
  save: (enabled: boolean) => Promise<void>;
  use: () => { enabled: boolean; toggle: () => Promise<void> };
};

/**
 * @param key         the salon_settings key, which MUST match the web's.
 * @param defaultOn   what an absent row means. Some switches default on (the
 *                    client-source prompt), most default off.
 * @param description stored with the row the first time it is created, so the
 *                    rows this app makes read the same as the web's.
 * @param extraFields other fields to keep in the JSON, for a key the web
 *                    writes more into than `enabled`.
 */
export function salonSwitch(
  key: string,
  defaultOn: boolean,
  description: string,
  extraFields: (stored: Record<string, unknown>) => Record<string, unknown> = () => ({}),
): SalonSwitch {
  const parse = (raw: unknown): boolean => {
    const value = readValue(raw).enabled;
    // An absent `enabled` keeps the default: a row written by an older build,
    // or one holding only the other fields, must not read as off.
    return value === undefined ? defaultOn : value === true;
  };

  let cached = defaultOn;
  const listeners = new Set<(value: boolean) => void>();
  const publish = (value: boolean) => {
    cached = value;
    listeners.forEach((listener) => listener(value));
  };

  const readRow = async () => {
    const response = await api.get<{ data: SettingRow[] }>("/settings");
    return (response.data.data ?? []).find((item) => item.key === key);
  };

  const self: SalonSwitch = {
    getCached: () => cached,

    async get() {
      const row = await readRow();
      publish(row ? parse(row.value) : defaultOn);
      return cached;
    },

    async save(enabled: boolean) {
      // Re-read first: the row's other fields come from the server as they are
      // now, never from a copy this device may have been holding since launch.
      const row = await readRow();
      const stored = readValue(row?.value);
      const value = JSON.stringify({ ...stored, ...extraFields(stored), enabled });
      if (row) await api.put(`/settings/${encodeURIComponent(row.id)}`, { key, value });
      else await api.post("/settings", { key, value, description });
      publish(enabled);
    },

    use() {
      const [enabled, setEnabled] = useState(cached);

      useEffect(() => {
        listeners.add(setEnabled);
        // Unreadable setting = the default, i.e. exactly today's behaviour.
        self.get().catch(() => undefined);
        return () => { listeners.delete(setEnabled); };
      }, []);

      const toggle = useCallback(async () => {
        const previous = cached;
        publish(!previous);
        try {
          await self.save(!previous);
        } catch (error) {
          publish(previous);
          throw error;
        }
      }, []);

      return { enabled, toggle };
    },
  };

  return self;
}
