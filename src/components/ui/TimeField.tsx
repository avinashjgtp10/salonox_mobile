import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { forwardRef, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { Radius, Spacing } from "@/theme/metrics";
import { useAppTheme } from "@/theme/ThemeProvider";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { usePearlPalette } from "@/components/auth/pearl/usePearlPalette";

/**
 * The time counterpart of DateField, with the same shape, props and behaviour:
 * tap anywhere on the field to open the picker, a clear button once a time is
 * set, and the app's own theme rather than the device's.
 *
 * Always optional: an empty value is a valid value, and clearing returns "".
 * StaffTimeField already existed but is built on the fixed light pearl tokens
 * and cannot be cleared, so it reads wrong in dark mode and cannot express
 * "no time chosen".
 */
export type TimeFieldProps = {
  pearlStyle?: boolean;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<ViewStyle>;
  error?: string;
  label: string;
  onChange: (time: string) => void;
  placeholder?: string;
  /** "HH:MM" on a 24-hour clock, or "" when no time is chosen. */
  value: string;
};

const DEFAULT_TIME = "09:00";

const toTimeValue = (time: string) => {
  const date = new Date();
  const [hours, minutes] = (time || DEFAULT_TIME).split(":").map(Number);

  date.setHours(Number.isFinite(hours) ? hours : 9, Number.isFinite(minutes) ? minutes : 0, 0, 0);

  return date;
};

const toStoredTime = (date: Date) =>
  `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

/** 24-hour "14:30" shown as "02:30 PM", the format used across the app. */
export const formatDisplayTime = (time: string) => {
  const [hours, minutes] = time.split(":");
  const hour = Number(hours);

  if (!Number.isFinite(hour) || !minutes) {
    return "";
  }

  return `${String(hour % 12 || 12).padStart(2, "0")}:${minutes} ${hour >= 12 ? "PM" : "AM"}`;
};

export const TimeField = forwardRef<View, TimeFieldProps>(function TimeField(
  { containerStyle, error, inputStyle, label, onChange, placeholder, value, pearlStyle = false },
  ref,
) {
  const Colors = usePearlColors(pearlStyle);
  const pearlPalette = usePearlPalette();
  const { scheme } = useAppTheme();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [isPickerVisible, setIsPickerVisible] = useState(false);
  // iOS commits on Done, so the wheel needs somewhere to hold the choice.
  const [draft, setDraft] = useState(() => toTimeValue(value));

  const openPicker = () => {
    setDraft(toTimeValue(value));
    setIsPickerVisible(true);
  };

  const handleChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === "android") {
      setIsPickerVisible(false);
    }

    if (event.type === "dismissed" || !selected) {
      return;
    }

    setDraft(selected);

    if (Platform.OS !== "ios") {
      onChange(toStoredTime(selected));
    }
  };

  const handleClear = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    onChange("");
  };

  return (
    <View ref={ref} style={[styles.group, containerStyle]}>
      <Text translate style={styles.label}>{label}</Text>
      <TouchableOpacity
        accessibilityRole="button"
        activeOpacity={0.84}
        onPress={openPicker}
        style={[styles.inputButton, pearlStyle && { borderRadius: 16 }, inputStyle, error ? styles.inputButtonError : null]}
      >
        <Ionicons name="time-outline" size={16} color={Colors.text2} style={styles.icon} />
        <Text style={[styles.value, !value ? styles.placeholder : null]}>
          {value ? formatDisplayTime(value) : (placeholder ?? "Select time")}
        </Text>
        {value ? (
          <Pressable accessibilityLabel={`Clear ${label}`} hitSlop={10} onPress={handleClear}>
            <Ionicons name="close-circle" size={16} color={Colors.text2} />
          </Pressable>
        ) : null}
      </TouchableOpacity>
      {error ? <Text translate style={styles.errorText}>{error}</Text> : null}

      {isPickerVisible && Platform.OS === "android" ? (
        <DateTimePicker is24Hour={false} mode="time" onChange={handleChange} value={draft} />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal animationType="fade" onRequestClose={() => setIsPickerVisible(false)} transparent visible={isPickerVisible}>
          <Pressable onPress={() => setIsPickerVisible(false)} style={styles.modalBackdrop}>
            {/* Pearl's card token is glass; a floating picker needs a solid surface. */}
            <Pressable style={[styles.modalCard, pearlStyle && { backgroundColor: pearlPalette.dialog }]}>
              <Text translate style={styles.modalTitle}>{label}</Text>
              {/* The spinner follows the iPhone's system theme by default, which draws
                  invisible wheel text when it differs from the app theme. */}
              <DateTimePicker
                display="spinner"
                is24Hour={false}
                mode="time"
                onChange={handleChange}
                style={styles.iosPicker}
                textColor={Colors.heading}
                themeVariant={scheme}
                value={draft}
              />
              <TouchableOpacity
                activeOpacity={0.84}
                onPress={() => {
                  onChange(toStoredTime(draft));
                  setIsPickerVisible(false);
                }}
                style={styles.modalDoneButton}
              >
                <Text translate style={styles.modalDoneText}>Done</Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
});

const createStyles = (Colors: ThemeColors) =>
  StyleSheet.create({
    group: {
      marginBottom: Spacing.md,
    },
    label: {
      color: Colors.heading,
      fontSize: 12,
      fontWeight: "800",
      marginBottom: 8,
    },
    inputButton: {
      alignItems: "center",
      backgroundColor: Colors.bg2,
      borderColor: Colors.border,
      borderRadius: Radius.md,
      borderWidth: 1,
      flexDirection: "row",
      height: 48,
      paddingHorizontal: 14,
    },
    inputButtonError: {
      borderColor: Colors.error,
    },
    icon: {
      marginRight: 8,
    },
    value: {
      color: Colors.heading,
      flex: 1,
      fontSize: 14,
      fontWeight: "500",
    },
    placeholder: {
      color: Colors.placeholder,
    },
    errorText: {
      color: Colors.error,
      fontSize: 11,
      fontWeight: "700",
      marginTop: 6,
    },
    modalBackdrop: {
      alignItems: "center",
      backgroundColor: "rgba(15, 23, 32, 0.45)",
      flex: 1,
      justifyContent: "flex-end",
    },
    modalCard: {
      backgroundColor: Colors.card,
      borderRadius: Radius.lg,
      paddingBottom: Spacing.md,
      paddingHorizontal: Spacing.md,
      paddingTop: Spacing.lg,
      width: "88%",
    },
    iosPicker: {
      alignSelf: "center",
    },
    modalTitle: {
      color: Colors.heading,
      fontSize: 14,
      fontWeight: "800",
      marginBottom: Spacing.sm,
      textAlign: "center",
    },
    modalDoneButton: {
      alignItems: "center",
      backgroundColor: Colors.primary,
      borderRadius: Radius.md,
      marginTop: Spacing.sm,
      paddingVertical: 12,
    },
    modalDoneText: {
      color: Colors.onPrimary,
      fontSize: 13,
      fontWeight: "800",
    },
  });
