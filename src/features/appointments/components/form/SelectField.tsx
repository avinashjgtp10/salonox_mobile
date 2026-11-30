import { Text } from "@/components/ui/AppTypography";
import { createStyles } from "@/features/appointments/styles/appointmentStyles";
import { usePearlColors } from "@/components/auth/pearl/usePearlColors";
import { useMemo } from "react";
import { ScrollView, TouchableOpacity, View } from "react-native";

export function SelectField({
  error,
  label,
  options,
  value,
  onSelect,
}: {
  error?: string;
  label: string;
  options: { label: string; value: string }[];
  value: string;
  onSelect: (value: string) => void;
}) {
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  return (
    <View style={styles.inputGroup}>
      <Text translate style={styles.inputLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          {options.map((option) => {
            const selected = option.value === value;

            return (
              <TouchableOpacity
                key={`${label}-${option.value}`}
                activeOpacity={0.82}
                onPress={() => onSelect(option.value)}
                style={[styles.optionChip, selected && styles.optionChipActive]}
              >
                <Text translate style={[styles.optionChipText, selected && styles.optionChipTextActive]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
      {error ? <Text translate style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}
