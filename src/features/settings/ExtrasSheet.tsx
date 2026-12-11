import { useState } from "react";
import { AppSwitch } from "@/components/ui/AppSwitch";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/AppTypography";
import { BottomSheet } from "@/components/ui/BottomSheet";
import {
  useClientRequiredFields,
  type ClientRequiredFields,
} from "@/services/clientRequiredFields";
import {
  useRedemptionOtpConfig,
  type RedemptionOtpConfig,
} from "@/services/redemptionOtpSettings";
import { useHomeServiceSetting } from "@/services/homeServiceSettings";
import {
  cashCounterPromptsSwitch,
  clientSourcePromptSwitch,
  staffCollectionSwitch,
  useClientSourcePromptMode,
  type ClientSourcePromptMode,
} from "@/services/extrasSettings";
import { getApiErrorMessage } from "@/services/api";
import { themedStyles } from "@/components/auth/pearl/themedStyles";
import { useSettingsStyles } from "./SettingsUI";

// Salon-wide switches for Quick Sale and Calendar, gathered on one screen like
// the web's Settings > Extras. Each toggle is its own salon_settings row.
export function ExtrasSheet({ onClose }: { onClose: () => void }) {
  const ui = useSettingsStyles();
  const { config: requiredFields, toggle: toggleRequired } = useClientRequiredFields();
  const { config: otpConfig, toggle: toggleOtp } = useRedemptionOtpConfig();
  const { enabled: homeService, toggle: toggleHomeService } = useHomeServiceSetting();
  const { enabled: askClientSource, toggle: toggleAskClientSource } = clientSourcePromptSwitch.use();
  const { mode: clientSourceMode, change: changeClientSourceMode } = useClientSourcePromptMode();
  const { enabled: staffCollection, toggle: toggleStaffCollection } = staffCollectionSwitch.use();
  const { enabled: cashCounterPrompts, toggle: toggleCashCounterPrompts } = cashCounterPromptsSwitch.use();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const row = (
    label: string,
    hint: string,
    value: boolean,
    onToggle: () => void,
  ) => (
    <View key={label} style={ui.row}>
      <View style={{ flex: 1 }}>
        <Text translate style={ui.title}>{label}</Text>
        <Text translate style={ui.muted}>{hint}</Text>
      </View>
      <AppSwitch
        accessibilityLabel={label}
        value={value}
        disabled={saving}
        onValueChange={onToggle}
      />
    </View>
  );

  return (
    <BottomSheet visible pearlStyle centered={false} title="Extras" onClose={onClose}>
      <View style={{ gap: 16 }}>
        <View style={{ gap: 10 }}>
          <Text translate style={ui.body}>
            Required fields when adding a client in Quick Sale, Calendar or Add client.
          </Text>
          <View style={ui.card}>
            {(
              [
                ["require_dob", "Date of birth"],
                ["require_doa", "Anniversary"],
              ] as const satisfies readonly (readonly [keyof ClientRequiredFields, string])[]
            ).map(([field, label]) =>
              row(label, requiredFields[field] ? "Required" : "Optional", requiredFields[field], () => void run(() => toggleRequired(field))),
            )}
          </View>
          <Text translate style={ui.muted}>
            Mobile number is always required so bills and reminders can be sent.
          </Text>
        </View>

        <View style={{ gap: 10 }}>
          <Text translate style={ui.body}>
            Require a WhatsApp OTP from the client before redeeming at checkout.
          </Text>
          <View style={ui.card}>
            {(
              [
                ["package", "Package OTP"],
                ["membership", "Membership OTP"],
                ["rewardPoints", "Reward points OTP"],
              ] as const satisfies readonly (readonly [keyof RedemptionOtpConfig, string])[]
            ).map(([field, label]) =>
              row(label, otpConfig[field] ? "OTP required" : "No OTP", otpConfig[field], () => void run(() => toggleOtp(field))),
            )}
          </View>
          <Text translate style={ui.muted}>
            When on, the client confirms a code sent to their registered WhatsApp number before a package session, membership benefit or reward points are used.
          </Text>
        </View>

        <View style={{ gap: 10 }}>
          <Text translate style={ui.body}>
            After a successful checkout in Quick Sale and Calendar, ask where the client came from.
          </Text>
          <View style={ui.card}>
            {row(
              "Ask client source at checkout",
              askClientSource ? "On" : "Off",
              askClientSource,
              () => void run(toggleAskClientSource),
            )}
            {/* A choice of two, not a switch, so it stacks: the pills need the
                full width of the sheet and would otherwise crush the label
                into a one-character column beside them. */}
            {askClientSource ? (
              <View style={modeStyles.block}>
                <Text translate style={ui.title}>How often to ask</Text>
                <View style={modeStyles.group}>
                  {(
                    [
                      ["once", "Once per client"],
                      ["every", "After every checkout"],
                    ] as const satisfies readonly (readonly [ClientSourcePromptMode, string])[]
                  ).map(([value, label]) => (
                    <Pressable
                      key={value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: clientSourceMode === value, disabled: saving }}
                      accessibilityLabel={label}
                      disabled={saving}
                      onPress={() => void run(() => changeClientSourceMode(value))}
                      style={[modeStyles.option, clientSourceMode === value && modeStyles.optionOn]}
                    >
                      <Text
                        translate
                        numberOfLines={1}
                        style={[modeStyles.optionText, clientSourceMode === value && modeStyles.optionTextOn]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
          {askClientSource ? (
            <Text translate style={ui.muted}>
              Choose whether the question is asked after every checkout, or only the first time for each client.
            </Text>
          ) : null}
        </View>

        <View style={{ gap: 10 }}>
          <Text translate style={ui.body}>
            Record who took the payment.
          </Text>
          <View style={ui.card}>
            {row(
              "Staff collection",
              staffCollection ? "On" : "Off",
              staffCollection,
              () => void run(toggleStaffCollection),
            )}
          </View>
          <Text translate style={ui.muted}>
            When on, Quick Sale shows a Collected By field so you can record which staff member took the payment. Choosing one is optional.
          </Text>
        </View>

        <View style={{ gap: 10 }}>
          <Text translate style={ui.body}>
            Cash Counter.
          </Text>
          <View style={ui.card}>
            {row(
              "Open / Close Counter pop-ups",
              cashCounterPrompts ? "On" : "Off",
              cashCounterPrompts,
              () => void run(toggleCashCounterPrompts),
            )}
          </View>
          <Text translate style={ui.muted}>
            Pop up &quot;Close Cash Counter&quot; when yesterday&apos;s counter is still open, and &quot;Open Cash Counter&quot; when none is open for today. Turn off if you don&apos;t use the cash counter. You can still open and close it from Cash Management.
          </Text>
        </View>

        <View style={{ gap: 10 }}>
          <Text translate style={ui.body}>
            Services at the client&apos;s address.
          </Text>
          <View style={ui.card}>
            {row(
              "Home Service",
              homeService ? "On" : "Off",
              homeService,
              () => void run(toggleHomeService),
            )}
          </View>
          <Text translate style={ui.muted}>
            On: you can offer services at the client&apos;s home, with their own price and travel time. Off (default): Home Service is hidden in services and new bookings.
          </Text>
        </View>

        {!!error && (
          <Text translate accessibilityRole="alert" style={ui.error}>
            {error}
          </Text>
        )}
      </View>
    </BottomSheet>
  );
}

// The one non-boolean control on this sheet: "how often to ask" is a choice of
// two, so it reads as a pair of pills rather than a switch. Colours come from
// the Pearl palette, like every other surface here.
const modeStyles = themedStyles((p) => ({
  // The card itself has no padding — its rows supply it — so this block must
  // match ui.row's horizontal inset or the pills sit flush against the edge.
  block: { gap: 8, paddingHorizontal: 14, paddingBottom: 14 },
  group: { flexDirection: "row", gap: 8 },
  // Equal halves: the two labels differ in length, and pills sized to their
  // own text read as a mistake rather than a choice.
  option: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: p.glassBorder,
    alignItems: "center",
  },
  optionOn: { backgroundColor: p.accent, borderColor: p.accent },
  optionText: { fontSize: 12, color: p.muted },
  optionTextOn: { color: "#FFFFFF", fontWeight: "700" },
}));
