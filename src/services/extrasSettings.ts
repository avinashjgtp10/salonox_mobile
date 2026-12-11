import { useCallback, useEffect, useState } from "react";
import { api } from "@/services/api";
import { salonSwitch } from "@/services/salonSwitch";

// The remaining salon-wide switches on Settings > Extras. Each key MUST match
// the web's, which owns the same rows: settings/utils/clientFormSettings.ts,
// staffCollectionSetting.ts and cashCounterSettings.ts.

/**
 * "Ask client source at checkout" — on unless the salon turned it off, which
 * is the web's rule (parseClientSourcePromptValue reads a missing row, and a
 * missing `enabled`, as on).
 *
 * The row carries a second field, `mode`, so the switch is told to keep
 * whatever mode is stored when only `enabled` changes.
 */
export const clientSourcePromptSwitch = salonSwitch(
  "client_source_prompt",
  true,
  "Ask where the client came from after checkout",
  (stored) => (stored.mode === undefined ? {} : { mode: stored.mode }),
);

/** How often the prompt appears. */
export type ClientSourcePromptMode = "once" | "every";

type SettingRow = { id: string; key: string; value: unknown };

const SOURCE_KEY = "client_source_prompt";

const readValue = (raw: unknown): Record<string, unknown> => {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try { parsed = JSON.parse(raw); } catch { return {}; }
  }
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
};

/** "once" unless the salon chose otherwise — the web's default. */
export const parseClientSourcePromptMode = (raw: unknown): ClientSourcePromptMode =>
  readValue(raw).mode === "every" ? "every" : "once";

let cachedMode: ClientSourcePromptMode = "once";
const modeListeners = new Set<(value: ClientSourcePromptMode) => void>();
const publishMode = (value: ClientSourcePromptMode) => {
  cachedMode = value;
  modeListeners.forEach((listener) => listener(value));
};

async function readSourceRow() {
  const response = await api.get<{ data: SettingRow[] }>("/settings");
  return (response.data.data ?? []).find((item) => item.key === SOURCE_KEY);
}

/**
 * The prompt's mode, which shares a row with its on/off switch.
 *
 * Kept apart from the switch because it is not a boolean; both re-read the row
 * before writing, so changing one never writes back a stale copy of the other.
 */
export function useClientSourcePromptMode() {
  const [mode, setMode] = useState(cachedMode);

  useEffect(() => {
    modeListeners.add(setMode);
    readSourceRow()
      .then((row) => publishMode(parseClientSourcePromptMode(row?.value)))
      .catch(() => undefined);
    return () => { modeListeners.delete(setMode); };
  }, []);

  const change = useCallback(async (next: ClientSourcePromptMode) => {
    const previous = cachedMode;
    if (next === previous) return;
    publishMode(next);
    try {
      const row = await readSourceRow();
      const value = JSON.stringify({ ...readValue(row?.value), mode: next });
      if (row) await api.put(`/settings/${encodeURIComponent(row.id)}`, { key: SOURCE_KEY, value });
      else await api.post("/settings", { key: SOURCE_KEY, value, description: "Ask where the client came from after checkout" });
    } catch (error) {
      publishMode(previous);
      throw error;
    }
  }, []);

  return { mode, change };
}

/** "Staff collection" — the Collected By field in Quick Sale. Off by default. */
export const staffCollectionSwitch = salonSwitch(
  "staff_collection",
  false,
  "Ask who collected the payment in Quick Sale",
);

/**
 * "Open / Close Counter pop-ups" — on unless the salon turned them off, which
 * is the web's rule (parseCashCounterPromptsValue reads anything but an
 * explicit false as on).
 */
export const cashCounterPromptsSwitch = salonSwitch(
  "cash_counter_prompts",
  true,
  "Pop up Open / Close Cash Counter by itself",
);
