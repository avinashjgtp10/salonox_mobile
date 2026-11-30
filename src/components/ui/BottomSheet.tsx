import type { PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { usePearlColors } from "@/components/auth/pearl/usePearlColors";
import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import type { ReactNode, Ref } from "react";
import { useEffect, useMemo, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TouchableOpacity, View, useWindowDimensions } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { KeyboardInsetView } from "@/components/ui/KeyboardInsetView";
import { Portal } from "@/components/ui/Portal";
import { KeyboardAwareForm, type KeyboardAwareFormHandle } from "@/components/ui/KeyboardAwareForm";
import { AppLayout, AppRadius } from "@/constants/layout";
import {
  DashboardRadius as Radius,
  DashboardSpacing as Spacing,
  DashboardTypography as Typography,
} from "@/constants/theme";

type BottomSheetProps = {
  pearlStyle?: boolean;
  avoidKeyboard?: boolean;
  centered?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  keyboardAwareFormRef?: Ref<KeyboardAwareFormHandle>;
  onClose: () => void;
  renderInline?: boolean;
  scrollable?: boolean;
  stacked?: boolean;
  subtitle?: string;
  title: string;
  visible: boolean;
};

const OPEN_DURATION = 280;
const CLOSE_DURATION = 220;
const OPEN_EASING = Easing.bezier(0.16, 1, 0.3, 1);
const CLOSE_EASING = Easing.bezier(0.4, 0, 1, 1);

export function BottomSheet({
  avoidKeyboard = false,
  centered = true,
  children,
  footer,
  keyboardAwareFormRef,
  pearlStyle = false,
  onClose,
  renderInline = false,
  scrollable = true,
  stacked = false,
  subtitle,
  title,
  visible,
}: BottomSheetProps) {
  const Colors = usePearlColors(pearlStyle);
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(Colors, insets.bottom), [Colors, insets.bottom]);
  const { height: screenHeight } = useWindowDimensions();
  const [availableHeight, setAvailableHeight] = useState<number | null>(null);
  const centeredPadding = centered ? Math.max(insets.top, 16) + Math.max(insets.bottom, 16) : 0;
  const sheetMaxHeight = Math.min(Math.round(screenHeight * 0.9), Math.max(0, (availableHeight ?? screenHeight) - centeredPadding));
  // The scrolling area gets what is left of the panel once the handle, header
  // and footer have taken theirs. A flat 72% of the screen plus that chrome
  // added up to more than the panel's own cap, so on a sheet with long content
  // the footer - Apply / Clear all on the catalog filters - was pushed off the
  // bottom of the screen and could not be reached at all.
  const [chromeHeight, setChromeHeight] = useState(0);
  const scrollMaxHeight = Math.max(160, Math.min(Math.round(screenHeight * 0.72), sheetMaxHeight - chromeHeight));
  const progress = useSharedValue(0);
  const [isPresented, setIsPresented] = useState(visible);

  useEffect(() => {
    if (visible) {
      setIsPresented(true);
      progress.value = withTiming(1, { duration: OPEN_DURATION, easing: OPEN_EASING });
      return;
    }

    if (isPresented) {
      progress.value = withTiming(0, { duration: CLOSE_DURATION, easing: CLOSE_EASING }, (finished) => {
        if (finished) {
          runOnJS(setIsPresented)(false);
        }
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });

    return () => subscription.remove();
  }, [visible, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * screenHeight }],
  }));

  if (!isPresented) {
    return null;
  }

  const sheet = (
    <Animated.View
      style={[styles.sheet, pearlStyle && { borderTopLeftRadius: 30, borderTopRightRadius: 30, backgroundColor: Colors.bg }, centered && styles.sheetCentered, { maxHeight: sheetMaxHeight }, sheetStyle]}
    >
      {!centered ? <View style={styles.handle} /> : null}
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text translate style={styles.title}>{title}</Text>
          {subtitle ? <Text translate style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <TouchableOpacity activeOpacity={0.84} onPress={onClose} style={styles.closeButton}>
          <Ionicons name="close" size={18} color={Colors.primaryText} />
        </TouchableOpacity>
      </View>

      {scrollable ? (
        <KeyboardAwareForm
          ref={keyboardAwareFormRef}
          embedded
          autoReveal
          padForKeyboard={!avoidKeyboard}
          style={{ maxHeight: scrollMaxHeight, minHeight: 0, flexShrink: 1 }}
          contentContainerStyle={styles.content}
        >
          {children}
        </KeyboardAwareForm>
      ) : (
        <View style={[styles.content, avoidKeyboard && styles.constrainedContent]}>{children}</View>
      )}

      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Animated.View>
  );

  const overlay = (
      <Animated.View
        pointerEvents="auto"
        style={[
          styles.overlay,
          // Pearl screens are light and low-contrast, so the standard scrim
          // barely registers behind a popup; dim harder so the sheet reads as
          // a modal layer over the screen rather than part of it.
          pearlStyle && styles.overlayPearl,
          renderInline && styles.overlayInline,
          renderInline && stacked && styles.overlayInlineStacked,
          backdropStyle,
        ]}
      >
        <Pressable onPress={onClose} style={StyleSheet.absoluteFill} />
        {avoidKeyboard ? (
          <KeyboardInsetView
            // Bottom-attached sheets already include the safe area inside their
            // panel. Subtract it here so the panel reaches the screen edge.
            bottomOffset={centered ? 0 : insets.bottom}
            onContentLayout={event => setAvailableHeight(event.nativeEvent.layout.height)}
            contentContainerStyle={[styles.keyboardAvoiding, centered && styles.keyboardAvoidingCentered, centered && { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            {sheet}
          </KeyboardInsetView>
        ) : (
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            pointerEvents="box-none"
            style={[styles.keyboardAvoiding, centered && styles.keyboardAvoidingCentered, centered && { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 16) }]}
          >
            {sheet}
          </KeyboardAvoidingView>
        )}
      </Animated.View>
  );

  return renderInline ? overlay : <Portal>{overlay}</Portal>;
}

const createStyles = (Colors: ThemeColors, bottomInset: number) => StyleSheet.create({
  overlay: {
    backgroundColor: "rgba(20, 18, 16, 0.42)",
    flex: 1,
  },
  overlayPearl: {
    backgroundColor: "rgba(3, 7, 18, 0.72)",
  },
  overlayInline: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
  },
  overlayInlineStacked: {
    elevation: 60,
    zIndex: 1200,
  },
  keyboardAvoiding: {
    flex: 1,
    justifyContent: "flex-end",
  },
  keyboardAvoidingCentered: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  sheet: {
    flexShrink: 1,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.glassEdge,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    paddingBottom: Math.max(bottomInset, Spacing.lg),
    paddingHorizontal: AppLayout.contentHorizontalPadding,
    paddingTop: 10,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: -12 },
    shadowOpacity: 0.12,
    shadowRadius: 28,
    elevation: 16,
  },
  sheetCentered: {
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.lg,
    borderRadius: Radius.xl,
    maxWidth: 520,
    width: "100%",
  },
  handle: {
    alignSelf: "center",
    backgroundColor: Colors.border,
    borderRadius: Radius.full,
    height: 4,
    marginBottom: Spacing.md,
    width: 42,
  },
  header: {
    flexShrink: 0,
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
  },
  headerCopy: {
    flex: 1,
  },
  title: {
    color: Colors.heading,
    fontFamily: Typography.fontFamilies.display,
    fontSize: 18,
    fontWeight: "600",
    letterSpacing: 0,
  },
  subtitle: {
    color: Colors.text2,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  closeButton: {
    alignItems: "center",
    backgroundColor: Colors.backgroundElement,
    borderRadius: AppRadius.control,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  content: {
    paddingTop: Spacing.lg,
  },
  constrainedContent: {
    flexShrink: 1,
    minHeight: 0,
    overflow: "hidden",
  },
  scroll: {
    flexShrink: 1,
  },
  footer: {
    flexShrink: 0,
    flexDirection: "row",
    gap: 10,
    paddingTop: Spacing.md,
  },
});
