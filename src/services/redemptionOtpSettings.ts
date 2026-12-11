import { useCallback, useEffect, useState } from "react";
import { api } from "@/services/api";

// Per-salon switch for "the client must confirm a WhatsApp OTP before a package
// session / membership benefit is redeemed" — one for packages, one for
// memberships, independent of each other. Same salon_settings convention as the
// backend's redemption-otp.settings.ts: one reserved key, JSON value, default
// OFF for both. The key MUST match the backend's REDEEM_OTP_SETTING_KEY and the
// web's so the three stay in sync.
const KEY = "redeem_otp_required";

export type RedeemKind = "package" | "membership" | "rewardPoints";
export type RedemptionOtpConfig = Record<RedeemKind, boolean>;

const DEFAULTS: RedemptionOtpConfig = { package: false, membership: false, rewardPoints: false };

type SettingRow = { id: string; key: string; value: unknown };

// Matches the backend's tolerance for the legacy single switch ({ enabled: true }),
// which turned both on before packages and memberships became separate toggles.
const parse = (value: unknown): RedemptionOtpConfig => {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try { parsed = JSON.parse(value); } catch { return DEFAULTS; }
  }
  const record = (parsed ?? {}) as Partial<RedemptionOtpConfig> & { enabled?: boolean };
  if (record.package === undefined && record.membership === undefined && record.rewardPoints === undefined) {
    return record.enabled === true ? { package: true, membership: true, rewardPoints: true } : DEFAULTS;
  }
  return {
    package: record.package === true,
    membership: record.membership === true,
    rewardPoints: record.rewardPoints === true,
  };
};

async function readRow() {
  const response = await api.get<{ data: SettingRow[] }>("/settings");
  return (response.data.data ?? []).find((item) => item.key === KEY);
}

// Settings > Extras now offers all three switches this row holds, but the row
// may still carry fields neither app knows about. The web and the server both
// read a missing field as OFF, so rebuilding the JSON from our own switches
// alone would silently turn such a field off every time a toggle is saved from
// here. Keep whatever else the row carries and write our fields over it.
const storedFields = (raw: unknown): Record<string, unknown> => {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try { parsed = JSON.parse(raw); } catch { return {}; }
  }
  const record = (parsed ?? {}) as Record<string, unknown>;
  // Legacy single switch ({ enabled: true }) meant every kind was on — expand it
  // the same way the web and the server do, so saving here doesn't demote the
  // kinds this app has no toggle for.
  if (record.package === undefined && record.membership === undefined && record.rewardPoints === undefined) {
    return record.enabled === true ? { package: true, membership: true, rewardPoints: true } : {};
  }
  return record;
};

// Last known value, so a checkout right after the toggle changes is already in step.
let cached: RedemptionOtpConfig = DEFAULTS;
const listeners = new Set<(value: RedemptionOtpConfig) => void>();
const publish = (value: RedemptionOtpConfig) => {
  cached = value;
  listeners.forEach((listener) => listener(value));
};

export const redemptionOtpSettingsService = {
  getCached(): RedemptionOtpConfig {
    return cached;
  },

  async get(): Promise<RedemptionOtpConfig> {
    const row = await readRow();
    const value = row ? parse(row.value) : DEFAULTS;
    publish(value);
    return value;
  },

  // Takes only the switches that changed. The rest come from the row as it is on
  // the server, so a toggle can never write back a stale value for the other
  // switch — the two work independently even if the sheet is tapped before the
  // first read lands.
  async save(patch: Partial<RedemptionOtpConfig>) {
    const row = await readRow();
    const value = JSON.stringify({ ...storedFields(row?.value), ...patch });
    if (row) await api.put(`/settings/${encodeURIComponent(row.id)}`, { key: KEY, value });
    else await api.post("/settings", { key: KEY, value, description: "Require a WhatsApp OTP before redeeming a package or membership" });
    publish(parse(value));
  },
};

/** The salon's package / membership OTP requirement, refreshed from the server on mount. */
export function useRedemptionOtpConfig() {
  const [config, setConfig] = useState(cached);

  useEffect(() => {
    listeners.add(setConfig);
    // Unreadable setting = not required, i.e. today's behavior.
    redemptionOtpSettingsService.get().catch(() => undefined);
    return () => { listeners.delete(setConfig); };
  }, []);

  const toggle = useCallback(async (field: keyof RedemptionOtpConfig) => {
    const previous = cached;
    const value = !previous[field];
    publish({ ...previous, [field]: value });
    try {
      await redemptionOtpSettingsService.save({ [field]: value });
    } catch (error) {
      publish(previous);
      throw error;
    }
  }, []);

  return { config, toggle };
}
