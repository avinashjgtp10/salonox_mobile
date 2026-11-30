import { useContext, useEffect, useRef } from "react";
import { View, type ViewProps } from "react-native";

import { Text } from "@/components/ui/AppTypography";
import { FormFieldFocusContext } from "@/components/ui/KeyboardAwareForm";
import { themedStyles } from "@/components/auth/pearl/themedStyles";

type Focusable = { focus?: () => void };

/**
 * Wraps one form field so that failing validation takes the user to it.
 *
 * When `error` turns truthy the field scrolls itself into view (through the
 * enclosing KeyboardAwareForm/KeyboardAwareScrollView, same channel a focused
 * input uses) and renders the message underneath. Without this, each screen
 * repeated its own scroll-to-error wiring, and a message could sit off screen
 * while the user wondered why saving did nothing.
 *
 * Pass `focusRef` for a field that can take keyboard focus (a TextInput); it is
 * focused as well as revealed. Fields that are picked rather than typed - a
 * staff or client selector - only need revealing, so leave it out.
 */
export function ValidatedField({
  children,
  error,
  focusRef,
  showMessage = true,
  style,
  ...viewProps
}: ViewProps & {
  error?: string | null;
  focusRef?: { current: Focusable | null };
  /** False for a control that already prints its own error (PhoneInput, DateField) - it is then only revealed. */
  showMessage?: boolean;
}) {
  const revealField = useContext(FormFieldFocusContext);
  const fieldRef = useRef<View | null>(null);
  // Only act when the message appears, not on every re-render while it shows.
  const wasInvalid = useRef(false);

  useEffect(() => {
    const invalid = Boolean(error);

    if (invalid && !wasInvalid.current) {
      revealField?.(fieldRef.current);
      focusRef?.current?.focus?.();
    }

    wasInvalid.current = invalid;
  }, [error, focusRef, revealField]);

  return (
    <View {...viewProps} ref={fieldRef} style={[s.field, style]}>
      {children}
      {error && showMessage ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    </View>
  );
}

const s = themedStyles((p) => ({
  field: { gap: 6 },
  error: { color: p.dangerText, fontSize: 12, lineHeight: 18 },
}));
