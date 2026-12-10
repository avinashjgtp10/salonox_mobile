import { pearl } from "@/components/auth/pearl/themedPearl";
import { currencyLabel, formatCurrencyRounded } from "@/utils/currency";
import { formatInvoiceNumber } from "@/utils/receipt";
import { useRegionalPreferences } from "@/localization/preferences";
import { usePaymentMethods } from "@/hooks/usePaymentMethods";
import { activePaymentMethods } from "@/services/paymentMethods.service";
import type { PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { useClientPrivacy } from "@/hooks/useClientPrivacy";
import { useBenefitCards } from "../hooks/useBenefitCards";
import { maskPhone } from "@/utils/maskPhone";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { PearlActionFooter } from "@/components/ui/PearlActionFooter";
import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, BackHandler, Dimensions, Easing, Keyboard, KeyboardAvoidingView, LayoutAnimation, PanResponder, Platform, Pressable, ScrollView, StyleSheet, TouchableOpacity, UIManager, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FormFieldFocusContext } from "@/components/ui/KeyboardAwareForm";
import { Portal } from "@/components/ui/Portal";
import { AppRadius } from "@/constants/layout";
import { Radius, Spacing } from "@/theme/metrics";
import { StaffPickerSheet } from "@/features/quickSale/components/StaffPickerSheet";
import { SummaryRow, SummaryTile } from "@/features/quickSale/components/checkout/CheckoutSummary";
import { ModeButton } from "@/features/quickSale/components/checkout/ModeButton";
import type { CartConsumableItem, CartItem } from "@/features/quickSale/types";
import { getCartItemBillableQuantity } from "@/features/quickSale/utils/calculations";
import { getPackageCoveredQuantity } from "@/features/quickSale/utils/packageCoverage";
import { formatCurrency, parseAmount } from "@/features/quickSale/utils/money";
import { isMissingStaff } from "@/features/quickSale/utils/staffRequirement";
import { usePearlColors } from "@/components/auth/pearl/usePearlColors";
import { useTaxName } from "@/hooks/useTaxName";
import type { CheckoutSaleSplitEntry, SalePaymentMethod } from "@/types/sales";
import type {
  CheckoutSheetProps,
  CheckoutStep,
  DiscountApplyTarget,
} from "@/features/quickSale/components/checkout/types";

export type { DiscountApplyTarget } from "@/features/quickSale/components/checkout/types";

const CHECKOUT_ANIMATION_MS = 250;

/** The quick tip choices on the payment step. Custom opens the free-text field. */
const TIP_PRESET_AMOUNTS = [50, 100];
const TIP_PRESET_PERCENT = 10;

type DiscountMode = "amount" | "percent";

const DISCOUNT_APPLY_OPTIONS: { label: string; value: DiscountApplyTarget }[] = [
  { label: "Service", value: "service" },
  { label: "Product", value: "product" },
  { label: "Package", value: "package" },
  { label: "Membership", value: "membership" },
  { label: "Entire Bill", value: "entireBill" },
];

function CheckoutSheetComponent({
  appliedCoupon,
  consumableProductNames,
  couponCode,
  couponError,
  discountApplyTo,
  extraCharges,
  gstPreviewAmount,
  hasItems,
  includeGst,
  initialStep,
  initialStaffValidationAttempted = false,
  invoiceNumber,
  isApplyingCoupon,
  isCheckingOut,
  isPricingLoading,
  isPricingPending,
  isSaving,
  isSuccess,
  items,
  onAddMore,
  onApplyCoupon,
  onAssignStaff,
  onChangeCouponCode,
  onChangeDiscountApplyTo,
  onChangeCustomer,
  onChangeExtraCharge,
  onChangeOverallDiscount,
  onChangeTip,
  onClose,
  onCompleteSale,
  onRemoveCoupon,
  onRemoveItem,
  onRequireClientDetails,
  onSavePending,
  onSetConsumableActualQty,
  onSetQuantity,
  onToggleIncludeGst,
  overallDiscountInput,
  overallDiscountPercent,
  overallDiscountType,
  packageBenefit,
  pricingError,
  productStockErrors,
  redemptions,
  renderInline = false,
  selectedClient,
  staffOptions,
  submitError,
  tipInput,
  totals,
  visible,
}: CheckoutSheetProps) {
  "use no memo";
  useRegionalPreferences();
  const { clientName } = useClientPrivacy();
  const Colors = usePearlColors();
  const paymentConfig = usePaymentMethods(visible);
  const paymentOptions = useMemo(() => paymentConfig.options.map(method => ({ ...method,
    icon: (method.value === "cash" ? "cash-outline"
      : method.value === "card" ? "card-outline"
      : method.value === "upi" ? "phone-portrait-outline"
      : /wallet/i.test(`${method.value} ${method.label}`) ? "wallet-outline"
      : /gift/i.test(`${method.value} ${method.label}`) ? "gift-outline"
      : "receipt-outline") as keyof typeof Ionicons.glyphMap,
  })), [paymentConfig.options]);
  const [methodError, setMethodError] = useState("");
  const [checkingMethod, setCheckingMethod] = useState(false);
  const methodCheckLock = useRef(false);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(height)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const [isMounted, setIsMounted] = useState(visible);
  const [paymentMethod, setPaymentMethod] = useState<SalePaymentMethod | null>(null);
  const [lastSingleMethod, setLastSingleMethod] = useState<Exclude<SalePaymentMethod, "split"> | null>(null);
  const [splitAmounts, setSplitAmounts] = useState<Record<string, string>>({});
  const splitAmountInput = useCallback((method: string) => Object.prototype.hasOwnProperty.call(splitAmounts, method) ? splitAmounts[method] : "", [splitAmounts]);
  useEffect(() => {
    if (!paymentConfig.ready) return;
    const allowed = new Set(paymentConfig.options.map(method => method.value));
    setPaymentMethod(current => current && current !== "split" && !allowed.has(current) ? null : current);
    setLastSingleMethod(current => current && !allowed.has(current) ? null : current);
    setSplitAmounts(current => Object.keys(current).some(key => !allowed.has(key)) ? Object.fromEntries(Object.entries(current).filter(([key]) => allowed.has(key))) : current);
  }, [paymentConfig.ready, paymentConfig.options]);
  // The amount field is prefilled with the full payable amount. This only
  // records whether the cashier has typed something else, so the prefill can
  // keep following the total until they do.
  // GST in India, VAT in the UAE, on the bill as well as in reports.
  const taxName = useTaxName();
  const [amountEdited, setAmountEdited] = useState(false);
  const [amountInput, setAmountInput] = useState("");
  const [discountMode, setDiscountMode] = useState<DiscountMode>(
    overallDiscountType === "percentage" ? "percent" : "amount",
  );
  const [discountDraft, setDiscountDraft] = useState(
    overallDiscountType === "percentage" ? String(overallDiscountPercent || "") : overallDiscountInput,
  );
  const [discountApplyMenuVisible, setDiscountApplyMenuVisible] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<CheckoutStep>(initialStep);
  const [customTipVisible, setCustomTipVisible] = useState(Boolean(tipInput));
  const [staffPickerLineId, setStaffPickerLineId] = useState<string | null>(null);
  const [staffValidationAttempted, setStaffValidationAttempted] = useState(false);
  const [paymentValidationAttempted, setPaymentValidationAttempted] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  // Scrolls whichever field is focused (e.g. tapping Card after Cash in Split Payment) into view
  // above the keyboard — the sheet's own ScrollView has no such behaviour by default, unlike
  // KeyboardAwareForm elsewhere in the app, which this mirrors for a sheet with its own animation.
  const scrollViewportRef = useRef<View>(null);
  const focusedFieldRef = useRef<Pick<View, "measureInWindow"> | null>(null);
  const keyboardOpenRef = useRef(false);
  const scrollOffsetRef = useRef(0);
  const revealGenerationRef = useRef(0);
  const keyboardTopRef = useRef<number | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealFocusedField = useCallback((mode: "comfort" | "ensureVisible") => {
    const field = focusedFieldRef.current;
    const viewport = scrollViewportRef.current;
    if (!keyboardOpenRef.current || !field || !viewport) return;
    const request = revealGenerationRef.current;
    viewport.measureInWindow((_vx, viewportY, _vw, viewportHeight) => {
      field.measureInWindow((_fx, fieldY, _fw, fieldHeight) => {
        if (!keyboardOpenRef.current || focusedFieldRef.current !== field || revealGenerationRef.current !== request || !fieldHeight) return;
        const margin = 16;
        const kbTop = keyboardTopRef.current ?? Dimensions.get("window").height * 0.6;
        const visibleTop = viewportY + margin;
        const visibleBottom = Math.min(kbTop - margin, viewportY + viewportHeight);
        let delta: number;
        if (mode === "comfort") {
          delta = fieldY - (visibleTop + Math.max(0, visibleBottom - visibleTop - fieldHeight) * 0.35);
        } else if (fieldY + fieldHeight > visibleBottom) {
          delta = fieldY + fieldHeight - visibleBottom;
        } else if (fieldY < visibleTop) {
          delta = fieldY - visibleTop;
        } else {
          return;
        }
        const target = Math.max(0, scrollOffsetRef.current + delta);
        if (Math.abs(target - scrollOffsetRef.current) > 24) scrollRef.current?.scrollTo({ y: target, animated: true });
      });
    });
  }, []);
  const scheduleReveal = useCallback((mode: "comfort" | "ensureVisible", delay: number) => {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    revealGenerationRef.current += 1;
    revealTimerRef.current = setTimeout(() => {
      revealTimerRef.current = null;
      revealFocusedField(mode);
    }, delay);
  }, [revealFocusedField]);
  const revealField = useCallback((field: Pick<View, "measureInWindow"> | null) => {
    if (!field || (focusedFieldRef.current === field && keyboardOpenRef.current)) return;
    focusedFieldRef.current = field;
    keyboardOpenRef.current = true;
    scheduleReveal("comfort", keyboardTopRef.current !== null ? 30 : 450);
  }, [scheduleReveal]);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (event) => {
      keyboardOpenRef.current = true;
      const { height: kbHeight, screenY } = event.endCoordinates;
      keyboardTopRef.current = kbHeight > 0 ? screenY : Dimensions.get("window").height - kbHeight;
      scheduleReveal("comfort", 40);
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      keyboardOpenRef.current = false;
      focusedFieldRef.current = null;
      keyboardTopRef.current = null;
      revealGenerationRef.current += 1;
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    });
    return () => { shown.remove(); hidden.remove(); };
  }, [scheduleReveal]);
  const [staffTipsVisible, setStaffTipsVisible] = useState(false);
  const [staffTipInputs, setStaffTipInputs] = useState<Record<string, string>>({});
  // Once the GST card has been shown, keep it visible so the toggle stays reachable after
  // switching GST off (tax becomes 0) and while totals recalculate after switching it back on.
  const [isGstSectionPinned, setIsGstSectionPinned] = useState(false);
  const showGstSection = gstPreviewAmount > 0 || !includeGst || isGstSectionPinned;
  const hasSelectedStaff = items.some((item) => Boolean(item.staffId));
  const staffTipRows = useMemo(() => {
    const grouped = new Map<string, { id: string; itemNames: string[]; name: string; salesTotal: number }>();

    items.forEach((item) => {
      if (!item.staffId || !item.staffName) return;
      const current = grouped.get(item.staffId) ?? {
        id: item.staffId,
        itemNames: [],
        name: item.staffName,
        salesTotal: 0,
      };
      current.itemNames.push(item.name);
      current.salesTotal += Math.max(0, item.unitPrice * getCartItemBillableQuantity(item) - item.discountAmount);
      grouped.set(item.staffId, current);
    });

    return Array.from(grouped.values());
  }, [items]);
  const staffTipTotal = useMemo(
    () => staffTipRows.reduce((total, staff) => total + parseAmount(staffTipInputs[staff.id] ?? ""), 0),
    [staffTipInputs, staffTipRows],
  );

  const resetCheckoutState = useCallback(() => {
    setPaymentMethod(null);
    setLastSingleMethod(null);
    setSplitAmounts({});
    setAmountEdited(false);
    setAmountInput("");
    setDiscountMode(overallDiscountType === "percentage" ? "percent" : "amount");
    setDiscountDraft(
      overallDiscountType === "percentage"
        ? String(overallDiscountPercent || "")
        : overallDiscountInput,
    );
    setDiscountApplyMenuVisible(false);
    setCheckoutStep(initialStep);
    setCustomTipVisible(Boolean(tipInput));
    setStaffPickerLineId(null);
    setStaffTipsVisible(false);
    setStaffTipInputs({});
    setStaffValidationAttempted(initialStaffValidationAttempted);
    setPaymentValidationAttempted(false);
    setIsGstSectionPinned(false);
  }, [
    initialStep,
    initialStaffValidationAttempted,
    overallDiscountInput,
    overallDiscountPercent,
    overallDiscountType,
    tipInput,
  ]);

  useEffect(() => {
    if (discountMode === "amount") {
      setDiscountDraft(overallDiscountInput);
    }
  }, [discountMode, overallDiscountInput]);

  useEffect(() => {
    if (Platform.OS === "android") {
      UIManager.setLayoutAnimationEnabledExperimental?.(true);
    }
  }, []);

  const runOpen = () => {
    translateY.setValue(height);
    backdropOpacity.setValue(0);
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        duration: CHECKOUT_ANIMATION_MS,
        easing: Easing.inOut(Easing.cubic),
        toValue: 1,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        duration: CHECKOUT_ANIMATION_MS,
        easing: Easing.inOut(Easing.cubic),
        toValue: 0,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const runClose = (afterClose?: () => void) => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        duration: CHECKOUT_ANIMATION_MS,
        easing: Easing.inOut(Easing.cubic),
        toValue: 0,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        duration: CHECKOUT_ANIMATION_MS,
        easing: Easing.inOut(Easing.cubic),
        toValue: height,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        setIsMounted(false);
        afterClose?.();
      }
    });
  };

  useEffect(() => {
    if (visible) {
      resetCheckoutState();
      setIsMounted(true);
      requestAnimationFrame(runOpen);
      return;
    }

    if (isMounted) {
      runClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialStep]);

  // Runs after the reset above so a sheet opened with GST already OFF stays pinned.
  useEffect(() => {
    if (visible && (gstPreviewAmount > 0 || !includeGst)) {
      setIsGstSectionPinned(true);
    }
  }, [gstPreviewAmount, includeGst, visible, initialStep]);

  useEffect(() => {
    if (!isMounted) {
      return undefined;
    }

    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      requestClose();
      return true;
    });

    return () => subscription.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMounted, isCheckingOut, isSaving, isSuccess]);

  const requestClose = () => {
    if (isCheckingOut || isSaving || isSuccess || methodCheckLock.current) {
      return;
    }

    runClose(onClose);
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 8 && gesture.dy > 0,
        onPanResponderMove: (_, gesture) => {
          const nextTranslateY = Math.max(0, gesture.dy);
          translateY.setValue(nextTranslateY);
          backdropOpacity.setValue(Math.max(0.35, 1 - nextTranslateY / height));
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy > 90 || gesture.vy > 0.8) {
            requestClose();
            return;
          }

          Animated.parallel([
            Animated.timing(backdropOpacity, {
              duration: CHECKOUT_ANIMATION_MS,
              easing: Easing.inOut(Easing.cubic),
              toValue: 1,
              useNativeDriver: true,
            }),
            Animated.timing(translateY, {
              duration: CHECKOUT_ANIMATION_MS,
              easing: Easing.inOut(Easing.cubic),
              toValue: 0,
              useNativeDriver: true,
            }),
          ]).start();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [backdropOpacity, height, isCheckingOut, isSaving, translateY],
  );

  const splitEntries = useMemo<CheckoutSaleSplitEntry[]>(
    () =>
      paymentOptions.map((method) => ({
        amount: parseAmount(splitAmountInput(method.value)),
        method: method.value as CheckoutSaleSplitEntry["method"],
      })).filter((entry) => entry.amount > 0),
    [splitAmountInput, paymentOptions],
  );

  const amountToCollect = amountEdited
    ? Math.max(0, Math.min(parseAmount(amountInput), totals.grandTotal))
    : totals.grandTotal;
  const dueAmount = Math.max(0, totals.grandTotal - amountToCollect);
  // Until the cashier types an amount of their own, the field shows the full
  // payable amount and keeps following it as discounts or charges move the
  // total — so collecting in full is one tap, with nothing to enter.
  useEffect(() => {
    if (!amountEdited) setAmountInput(totals.grandTotal.toFixed(2));
  }, [amountEdited, totals.grandTotal]);
  // Web parity (PaymentMethodPicker's pay-due-row): anything above the grand
  // total is clamped to it rather than rejected, and typing the full amount
  // back hands the field to the prefill again.
  // The typed text is the single source of truth, so every keystroke —
  // backspace included — is kept exactly as entered. Matching on the raw text
  // rather than its parsed value matters: deleting a digit from "100.00"
  // leaves "100.0", which still PARSES to the grand total, so comparing
  // numbers would snap the field back to "100.00" and make it impossible to
  // clear.
  const handleChangeAmountToCollect = (raw: string) => {
    setAmountInput(parseAmount(raw) > totals.grandTotal ? totals.grandTotal.toFixed(2) : raw);
    setAmountEdited(raw !== totals.grandTotal.toFixed(2));
  };
  // Only reachable when the total DROPS below an amount already typed (a
  // discount applied after the fact); fresh input is clamped above.
  const amountExceedsTotal = amountEdited && parseAmount(amountInput) > totals.grandTotal;
  const splitTotal = splitEntries.reduce((total, entry) => total + entry.amount, 0);
  const splitRemaining = Math.max(
    0,
    (Math.round(amountToCollect * 100) - Math.round(splitTotal * 100)) / 100,
  );
  const splitExcess = Math.max(
    0,
    (Math.round(splitTotal * 100) - Math.round(amountToCollect * 100)) / 100,
  );
  const splitMismatch = paymentMethod === "split" && Math.round(splitTotal * 100) !== Math.round(amountToCollect * 100);
  // What the cashier has actually entered, as opposed to what the bill asks
  // for. In split these differ until the entries add up, and the Collect
  // button must show the real figure rather than promising the bill total.
  const collectedAmount = paymentMethod === "split" ? splitTotal : amountToCollect;
  // A sale on the payment step collects something. Nothing entered means the
  // cashier wants Save Pending on the review step, not a zero-value sale.
  const nothingToCollect = collectedAmount <= 0;
  const discountValue = parseAmount(discountDraft);
  const discountEligibleSubtotal = useMemo(() => {
    if (totals.discountBase !== undefined) return totals.discountBase;
    if (discountApplyTo.includes("entireBill")) {
      return totals.subtotal;
    }

    return items.reduce((subtotal, item) => {
      if (!discountApplyTo.includes(item.itemType as DiscountApplyTarget)) {
        return subtotal;
      }

      return subtotal + Math.max(
        0,
        item.unitPrice * getCartItemBillableQuantity(item) - item.discountAmount,
      );
    }, 0);
  }, [discountApplyTo, items, totals.subtotal, totals.discountBase]);
  const invalidDiscountPercentage = discountMode === "percent" && discountValue > 100;
  const discountExceedsEligibleSubtotal = totals.overallDiscount > discountEligibleSubtotal + 0.005;
  const discountExceedsSubtotal = totals.discountBase === undefined
    && totals.overallDiscount + totals.couponDiscount > totals.subtotal + 0.005;
  const customTipInvalid = customTipVisible && tipInput.trim().length === 0;
  /**
   * The quick tip row. A percentage has to be taken off the bill *before* the
   * tip, or re-tapping 10% would compound on the tip it just added.
   */
  const paymentHeroMeta = [clientName(selectedClient.name), formatInvoiceNumber(invoiceNumber ?? null)]
    .filter(Boolean)
    .join(" · ");
  const tipValue = parseAmount(tipInput);
  const billBeforeTip = Math.max(0, totals.grandTotal - totals.tipAmount);
  const percentTip = Math.round(billBeforeTip * TIP_PRESET_PERCENT) / 100;
  const tipIs = (amount: number) =>
    !customTipVisible && Math.round(tipValue * 100) === Math.round(amount * 100);
  const applyTip = (amount: number | null) => {
    setCustomTipVisible(amount === null);
    onChangeTip(amount === null || amount <= 0 ? "" : String(amount));
  };
  // A tip typed into Extra Charges on the review step belongs to no preset, so
  // Custom owns it and opens showing the amount - rather than leaving the row
  // with nothing selected and the figure nowhere on screen.
  const tipOnAPreset = tipValue <= 0
    || TIP_PRESET_AMOUNTS.some((amount) => tipIs(amount))
    || (percentTip > 0 && tipIs(percentTip));
  const showCustomTip = customTipVisible || !tipOnAPreset;
  const tipChoices = [
    { active: !customTipVisible && tipValue <= 0, key: "tip-none", label: "None", onPress: () => applyTip(0) },
    ...TIP_PRESET_AMOUNTS.map((amount) => ({
      active: tipIs(amount),
      key: `tip-${amount}`,
      label: formatCurrencyRounded(amount),
      onPress: () => applyTip(amount),
    })),
    {
      active: percentTip > 0 && tipIs(percentTip),
      key: "tip-percent",
      label: `${TIP_PRESET_PERCENT}%`,
      onPress: () => applyTip(Number(percentTip.toFixed(2))),
    },
    { active: showCustomTip, key: "tip-custom", label: "Custom", onPress: () => applyTip(null) },
  ];
  const chargesInvalid =
    discountExceedsEligibleSubtotal || discountExceedsSubtotal || invalidDiscountPercentage || customTipInvalid;
  const isBusy = isSaving || isCheckingOut || isApplyingCoupon || isSuccess || checkingMethod;
  const missingStaffCount = useMemo(
    () => items.filter(isMissingStaff).length,
    [items],
  );
  const hasMissingStaff = missingStaffCount > 0;
  const showStaffValidation = staffValidationAttempted && hasMissingStaff;
  const activeStaffItem = useMemo(
    () => (staffPickerLineId ? items.find((item) => item.lineId === staffPickerLineId) ?? null : null),
    [items, staffPickerLineId],
  );
  const noPaymentRequired = hasItems && totals.grandTotal <= 0;
  // Everything the button needs *except* "a payment method is actually chosen" — kept separate so
  // the button stays pressable with no method picked, and a tap can show the validation message
  // below instead of just sitting there disabled with no explanation.
  const canAttemptComplete =
    hasItems &&
    !chargesInvalid &&
    (noPaymentRequired || !amountExceedsTotal) &&
    // A recalculation in flight no longer disables the button: a tap made
    // during one is held by handleComplete until the new totals land.
    !pricingError &&
    (noPaymentRequired || (paymentConfig.ready && !paymentConfig.error)) &&
    (noPaymentRequired || !nothingToCollect) &&
    (noPaymentRequired || paymentMethod !== "split" || (splitEntries.length > 0 && !splitMismatch));
  const showPaymentMethodValidation = paymentValidationAttempted && !noPaymentRequired && paymentMethod === null;
  // Set when Complete is tapped mid-recalculation; released below once the
  // settled totals have rendered.
  const [submitHeldForPricing, setSubmitHeldForPricing] = useState(false);
  const handleCompleteRef = useRef<() => Promise<void>>(async () => {});

  const groupedItems = useMemo(
    () => [
      { data: items.filter((item) => item.itemType === "service"), key: "service", title: "Services" },
      { data: items.filter((item) => item.itemType === "package"), key: "package", title: "Packages" },
      { data: items.filter((item) => item.itemType === "product"), key: "product", title: "Products" },
      { data: items.filter((item) => item.itemType === "membership"), key: "membership", title: "Memberships" },
      { data: items.filter((item) => item.itemType === "quick"), key: "quick", title: "Other" },
    ].filter((group) => group.data.length > 0),
    [items],
  );

  const benefitCards = useBenefitCards({ packageBenefit, redemptions, selectedClient, totals });

  const handleDiscountChange = (value: string) => {
    setDiscountDraft(value);

    if (discountMode === "percent") {
      const percent = Math.min(100, parseAmount(value));
      onChangeOverallDiscount(
        String(Math.round(discountEligibleSubtotal * percent) / 100),
        "percentage",
        percent,
      );
      return;
    }

    onChangeOverallDiscount(value, "flat", 0);
  };

  const handleDiscountModeChange = (mode: "amount" | "percent") => {
    setDiscountMode(mode);

    if (mode === "percent") {
      const percent = discountEligibleSubtotal > 0
        ? (parseAmount(overallDiscountInput) / discountEligibleSubtotal) * 100
        : 0;
      setDiscountDraft(percent ? String(Math.round(percent * 100) / 100) : "");
      onChangeOverallDiscount(overallDiscountInput, "percentage", percent);
      return;
    }

    setDiscountDraft(overallDiscountInput);
    onChangeOverallDiscount(overallDiscountInput, "flat", 0);
  };

  const handleDiscountApplyTarget = (target: DiscountApplyTarget) => {
    let nextTargets: DiscountApplyTarget[];

    if (target === "entireBill") {
      nextTargets = ["entireBill"];
    } else {
      const categoryTargets = discountApplyTo.filter((value) => value !== "entireBill");
      nextTargets = categoryTargets.includes(target)
        ? categoryTargets.filter((value) => value !== target)
        : [...categoryTargets, target];
      if (nextTargets.length === 0) {
        return;
      }
    }

    onChangeDiscountApplyTo(nextTargets);
    if (discountMode === "percent") {
      const nextEligibleSubtotal = nextTargets.includes("entireBill")
        ? totals.subtotal
        : items.reduce((subtotal, item) => {
            if (!nextTargets.includes(item.itemType as DiscountApplyTarget)) return subtotal;
            return subtotal + Math.max(
              0,
              item.unitPrice * getCartItemBillableQuantity(item) - item.discountAmount,
            );
          }, 0);
      const percent = Math.min(100, parseAmount(discountDraft));
      onChangeOverallDiscount(
        String(Math.round(nextEligibleSubtotal * percent) / 100),
        "percentage",
        percent,
      );
    }
  };

  const handleComplete = async () => {
    if (isBusy || !canAttemptComplete) {
      return;
    }

    // The totals are still catching up with the bill. Remember the tap and
    // run it again from a render that has the settled figures, rather than
    // charging what is currently on screen.
    if (isPricingPending) {
      setSubmitHeldForPricing(true);
      return;
    }

    if (!noPaymentRequired && paymentMethod === null) {
      setPaymentValidationAttempted(true);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }

    if (hasMissingStaff) {
      setStaffValidationAttempted(true);
      setCheckoutStep("review");
      return;
    }

    if (noPaymentRequired) {
      onCompleteSale({ method: paymentMethod && paymentMethod !== "split" ? paymentMethod : "cash", paidAmount: 0 });
      return;
    }

    if (methodCheckLock.current) return;
    methodCheckLock.current = true; setCheckingMethod(true); setMethodError("");
    try {
      const current = await paymentConfig.refresh();
      if (!visibleRef.current) return;
      const allowed = new Set(activePaymentMethods(current, paymentConfig.offersUpi).map(method => method.value));
      const selected = paymentMethod === "split" ? splitEntries.map(entry => entry.method) : [paymentMethod!];
      if (selected.some(method => !allowed.has(method))) {
        setMethodError("Payment methods changed. Select an active method and try again.");
        return;
      }

      if (paymentMethod === "split") onCompleteSale({ method: paymentMethod, paidAmount: amountToCollect, splitEntries });
      else onCompleteSale({ method: paymentMethod!, paidAmount: amountToCollect });
    } catch (error) {
      setMethodError(error instanceof Error ? error.message : "Unable to verify payment methods. Please try again.");
    } finally { methodCheckLock.current = false; setCheckingMethod(false); }
  };

  handleCompleteRef.current = handleComplete;

  // Runs the held tap once the settled totals have rendered, so the sale is
  // submitted with the figures the cashier ends up seeing.
  useEffect(() => {
    if (!submitHeldForPricing) return;
    if (!visible || pricingError) {
      setSubmitHeldForPricing(false);
      return;
    }
    if (isPricingPending) return;
    setSubmitHeldForPricing(false);
    void handleCompleteRef.current();
  }, [isPricingPending, pricingError, submitHeldForPricing, visible]);

  const handleSavePending = () => {
    if (hasMissingStaff) {
      setStaffValidationAttempted(true);
      setCheckoutStep("review");
      return;
    }

    onSavePending?.();
  };

  const handleSelectSinglePaymentMethod = (method: Exclude<SalePaymentMethod, "split">) => {
    setPaymentMethod(method);
    setLastSingleMethod(method);
  };

  // Split used to open with every field at zero, so the sheet showed ₹0 owing
  // against a ₹300 bill until the cashier typed the whole thing in by hand.
  // Seed the full amount into the method they were already on (or the first
  // one offered); splitting it is then a matter of moving part of it across.
  const handleSelectSplit = () => {
    setPaymentMethod("split");
    setSplitAmounts((current) => {
      const alreadyStarted = paymentOptions.some((method) => parseAmount(current[method.value] ?? "") > 0);

      if (alreadyStarted || amountToCollect <= 0) {
        return current;
      }

      const seeded =
        lastSingleMethod && paymentOptions.some((method) => method.value === lastSingleMethod)
          ? lastSingleMethod
          : paymentOptions[0]?.value;

      return seeded ? { ...current, [seeded]: amountToCollect.toFixed(2) } : current;
    });
  };

  const handleContinueToPayment = () => {
    if (!hasItems) {
      return;
    }

    if (hasMissingStaff) {
      setStaffValidationAttempted(true);
      return;
    }

    if (!selectedClient.id && onRequireClientDetails) {
      onRequireClientDetails();
      return;
    }

    setCheckoutStep("payment");
  };

  // Opened straight at payment (from the Checkout bar): Back returns to the
  // Quick Sale screen. Opened from the cart review: Back returns to the review.
  const handlePaymentBack = () => {
    if (initialStep === "review") {
      setCheckoutStep("review");
      return;
    }

    requestClose();
  };

  useEffect(() => {
    if (staffValidationAttempted && !hasMissingStaff) {
      setStaffValidationAttempted(false);
    }
  }, [hasMissingStaff, staffValidationAttempted]);

  useEffect(() => {
    if (paymentValidationAttempted && paymentMethod !== null) {
      setPaymentValidationAttempted(false);
    }
  }, [paymentMethod, paymentValidationAttempted]);

  const animateItemLayout = () => {
    LayoutAnimation.configureNext({
      duration: 150,
      create: { property: LayoutAnimation.Properties.opacity, type: LayoutAnimation.Types.easeInEaseOut },
      delete: { property: LayoutAnimation.Properties.opacity, type: LayoutAnimation.Types.easeInEaseOut },
      update: { type: LayoutAnimation.Types.easeInEaseOut },
    });
  };

  const handleIncreaseQuantity = (item: CartItem) => {
    animateItemLayout();
    onSetQuantity(item.lineId, item.quantity + 1);
  };

  const handleDecreaseQuantity = (item: CartItem) => {
    animateItemLayout();

    if (item.quantity <= 1) {
      onRemoveItem(item.lineId);
      return;
    }

    onSetQuantity(item.lineId, item.quantity - 1);
  };

  if (!isMounted) {
    return null;
  }

  const checkoutOverlay = (
        <View style={styles.modalRoot}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.backdrop,
            renderInline && styles.backdropInline,
            { opacity: backdropOpacity },
          ]}
        />
        <Pressable accessibilityLabel="Close checkout" onPress={requestClose} style={styles.backdropPressTarget} />
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          pointerEvents="box-none"
          style={styles.keyboardAvoiding}
        >
          <Animated.View
            accessibilityState={{ busy: isBusy }}
            style={[
              styles.sheet,
              {
                maxHeight: Math.max(520, height * 0.9),
                paddingBottom: Math.max(insets.bottom, 10),
                transform: [{ translateY }],
              },
            ]}
          >
            <View style={styles.handleZone} {...panResponder.panHandlers}>
              <View style={styles.dragHandle} />
            </View>

            <View style={styles.header}>
              <View>
                <Text translate style={styles.title}>
                  {checkoutStep === "review" ? "Review cart" : "Collect payment"}
                </Text>
                <Text style={styles.subtitle}>
                  {checkoutStep === "review"
                    ? `${items.length} line item${items.length === 1 ? "" : "s"} ready`
                    : `Payment due ${formatCurrency(amountToCollect)}`}
                </Text>
              </View>
              <TouchableOpacity
                activeOpacity={isBusy ? 1 : 0.84}
                disabled={isBusy}
                onPress={requestClose}
                style={[styles.closeButton, isBusy && styles.buttonDisabled]}
              >
                <Ionicons name="close" size={20} color={Colors.heading} />
              </TouchableOpacity>
            </View>

            <View ref={scrollViewportRef} style={styles.scrollViewport}>
            <ScrollView
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              onScroll={(event) => { scrollOffsetRef.current = event.nativeEvent.contentOffset.y; }}
              pointerEvents={isBusy ? "none" : "auto"}
              ref={scrollRef}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              style={styles.scroll}
            >
              <FormFieldFocusContext.Provider value={revealField}>
              {checkoutStep === "payment" ? (
                <View style={styles.paymentHeroBlock}>
                  <Text style={styles.paymentHeroValue}>{formatCurrency(amountToCollect)}</Text>
                  {/* A brand-new sale has no invoice number until the server
                      issues one, so the name stands alone rather than carrying
                      a placeholder that would not match the printed bill. */}
                  {paymentHeroMeta ? (
                    <View style={styles.paymentHeroMeta}>
                      <Text numberOfLines={1} style={styles.paymentHeroMetaText}>{paymentHeroMeta}</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {checkoutStep === "payment" && !noPaymentRequired ? (
                <View style={styles.formCard}>
                  <Text translate style={styles.sectionTitle}>Payment Method</Text>
                  {showPaymentMethodValidation ? (
                    <Text translate style={styles.errorText}>Please select a payment method.</Text>
                  ) : null}
                  <View style={[styles.methodGrid, showPaymentMethodValidation && styles.methodGridError]}>
                    {paymentOptions.map((method) => {
                      const isActive = method.value === paymentMethod;

                      return (
                        <TouchableOpacity
                          key={`payment-${method.value}`}
                          activeOpacity={0.84}
                          onPress={() =>
                            handleSelectSinglePaymentMethod(method.value as Exclude<SalePaymentMethod, "split">)
                          }
                          style={[styles.methodCard, isActive && styles.methodCardActive]}
                        >
                          <Ionicons name={method.icon} size={18} color={isActive ? Colors.primaryDark : Colors.primaryText} />
                          <Text translate style={[styles.methodText, isActive && styles.methodTextActive]}>{method.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      key="payment-split"
                      activeOpacity={0.84}
                      onPress={handleSelectSplit}
                      style={[styles.methodCard, paymentMethod === "split" && styles.methodCardActive]}
                    >
                      <Ionicons
                        name="swap-horizontal-outline"
                        size={18}
                        color={paymentMethod === "split" ? Colors.primaryDark : Colors.primaryText}
                      />
                      <Text translate style={[styles.methodText, paymentMethod === "split" && styles.methodTextActive]}>Split</Text>
                    </TouchableOpacity>
                  </View>
                  {/* Split's own detail fields sit right below the Split button, not scrolled away past
                      Discount/Coupon/GST/Extra Charges — that's what made them hard to find/use. */}
                  {paymentMethod === "split" ? (
                    <View style={styles.paymentDetailCard}>
                      <Text translate style={styles.inputLabel}>Split Payment</Text>
                      {paymentOptions.map((method) => {
                        const methodValue = splitAmountInput(method.value);

                        return (
                          <View key={`split-${method.value}`} style={styles.inputGroup}>
                            <Text translate style={styles.inputLabel}>{method.label}</Text>
                            <TextInput
                              keyboardType="decimal-pad"
                              onChangeText={(value) => setSplitAmounts((current) => ({ ...current, [method.value]: value }))}
                              placeholder="0"
                              placeholderTextColor={Colors.placeholder}
                              style={styles.input}
                              value={methodValue}
                            />
                            {/* Right under the field being typed into, right-aligned — visible next to the
                                keyboard instead of only in the Remaining Amount row further down, past the fold. */}
                            <Text style={[styles.splitFieldRemaining, splitExcess > 0 && styles.errorText]}>
                              {splitExcess > 0 ? `${formatCurrency(splitExcess)} over` : `${formatCurrency(splitRemaining)} left`}
                            </Text>
                          </View>
                        );
                      })}
                      <View style={styles.splitTotalRow}>
                        <Text translate style={styles.summaryLabel}>Total Paid</Text>
                        <Text style={[styles.splitTotalText, splitMismatch && styles.errorText]}>
                          {formatCurrency(splitTotal)} of {formatCurrency(amountToCollect)}
                        </Text>
                      </View>
                      <View style={styles.splitRemainingRow}>
                        <Text translate style={styles.splitRemainingLabel}>Remaining Amount</Text>
                        <Text style={[styles.splitRemainingValue, splitExcess > 0 && styles.errorText]}>
                          {formatCurrency(splitRemaining)}
                        </Text>
                      </View>
                      {splitMismatch ? (
                        <Text style={styles.errorText}>
                          {splitExcess > 0
                            ? `Split amount exceeds the amount to collect by ${formatCurrency(splitExcess)}.`
                            : `${formatCurrency(splitRemaining)} is still remaining.`}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : null}
              {checkoutStep === "payment" && !noPaymentRequired ? (
                <View style={styles.formCard}>
                  <Text translate style={styles.sectionTitle}>Add a tip?</Text>
                  <View style={styles.tipChipRow}>
                    {tipChoices.map((choice) => (
                      <TouchableOpacity
                        activeOpacity={0.84}
                        key={choice.key}
                        onPress={choice.onPress}
                        style={[styles.tipChip, choice.active && styles.tipChipActive]}
                      >
                        <Text style={[styles.tipChipText, choice.active && styles.tipChipTextActive]}>
                          {choice.label}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  {showCustomTip ? (
                    <View style={styles.tipCustomGroup}>
                      <TextInput
                        keyboardType="decimal-pad"
                        onChangeText={onChangeTip}
                        placeholder="0"
                        placeholderTextColor={Colors.placeholder}
                        style={[styles.input, customTipInvalid && styles.inputError]}
                        value={tipInput}
                      />
                      {customTipInvalid ? (
                        <Text translate style={styles.errorText}>Enter a tip amount, or choose None.</Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ) : null}
              {checkoutStep === "payment" && totals.grandTotal > 0 ? (
                <View style={styles.formCard}>
                  <Text translate style={styles.sectionTitle}>Amount</Text>
                  {/* Prefilled with the full payable amount, so a full payment
                      is one tap. Typing a smaller figure (0 included, for a
                      booking saved unpaid) moves the rest to the due line
                      below; typing the full amount back restores the prefill. */}
                  <TextInput
                    keyboardType="decimal-pad"
                    onChangeText={handleChangeAmountToCollect}
                    placeholder={totals.grandTotal.toFixed(2)}
                    placeholderTextColor={Colors.placeholder}
                    style={[styles.input, amountExceedsTotal && styles.inputError]}
                    value={amountInput}
                  />
                  {amountExceedsTotal ? (
                    <Text style={styles.errorText}>
                      Amount cannot exceed the grand total ({formatCurrency(totals.grandTotal)}).
                    </Text>
                  ) : nothingToCollect && paymentMethod !== "split" ? (
                    <Text translate style={styles.errorText}>
                      Enter an amount to collect, or go back and save the bill as pending.
                    </Text>
                  ) : (
                    <Text style={styles.gstPreviewText}>Due after this payment: {formatCurrency(dueAmount)}</Text>
                  )}
                </View>
              ) : null}

              {checkoutStep === "review" ? (
                <>
                  <View style={styles.customerCard}>
                    <View style={styles.customerAvatar}>
                      <Text style={styles.customerAvatarText}>{selectedClient.initials}</Text>
                    </View>
                    <View style={styles.customerCopy}>
                      <Text numberOfLines={1} style={styles.customerName}>
                        {clientName(selectedClient.name)}
                      </Text>
                      <Text numberOfLines={1} style={styles.customerPhone}>
                        {maskPhone(selectedClient.phone)}
                      </Text>
                    </View>
                    <TouchableOpacity activeOpacity={0.84} onPress={onChangeCustomer} style={styles.customerChangeButton}>
                      <Text translate style={styles.customerChangeText}>Change</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.sectionHeaderRow}>
                    <Text translate style={styles.sectionTitle}>Bill Items</Text>
                    <View style={styles.billItemActions}>
                      {hasSelectedStaff ? (
                        <TouchableOpacity
                          activeOpacity={0.84}
                          onPress={() => setStaffTipsVisible(true)}
                          style={styles.splitTipAction}
                        >
                          <Ionicons name="cash-outline" size={14} color={Colors.primaryText} />
                          <Text translate style={styles.splitTipActionText}>Split Tip by Staff</Text>
                        </TouchableOpacity>
                      ) : null}
                      {onAddMore ? (
                        <TouchableOpacity activeOpacity={0.84} onPress={onAddMore} style={styles.addMoreButton}>
                          <Ionicons name="add" size={15} color={Colors.primaryText} />
                          <Text translate style={styles.addMoreText}>Add More</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>

                  {groupedItems.length === 0 ? (
                    <View style={styles.emptyBill}>
                      <Ionicons name="cart-outline" size={22} color={Colors.primaryText} />
                      <Text translate style={styles.emptyBillTitle}>No items in this sale</Text>
                      <Text translate style={styles.emptyBillText}>Add a service or product to continue checkout.</Text>
                    </View>
                  ) : (
                    groupedItems.map((group) => (
                      <View key={`checkout-group-${group.key}`} style={styles.itemGroup}>
                        <Text translate style={styles.itemGroupTitle}>{group.title}</Text>
                        {group.data.map((item) => (
                          <CheckoutItemCard
                            consumableProductNames={consumableProductNames}
                            item={item}
                            key={`checkout-item-${item.lineId}`}
                            onClearStaff={() => onAssignStaff(item.lineId, null, null)}
                            onDecrease={() => handleDecreaseQuantity(item)}
                            onIncrease={() => handleIncreaseQuantity(item)}
                            onPressStaff={() => setStaffPickerLineId(item.lineId)}
                            onRemove={() => {
                              animateItemLayout();
                              onRemoveItem(item.lineId);
                            }}
                            onSetConsumableActualQty={(productId, actualQty) =>
                              onSetConsumableActualQty(item.lineId, productId, actualQty)
                            }
                            showStaffError={showStaffValidation && isMissingStaff(item)}
                            stockError={productStockErrors[item.lineId]}
                          />
                        ))}
                      </View>
                    ))
                  )}
                </>
              ) : (
                <>
                  <View style={styles.paymentSummaryCard}>
                    <SummaryTile label="Client" value={clientName(selectedClient.name)} />
                    <SummaryTile label="Items" value={String(items.length)} />
                    <SummaryTile label="Grand Total" value={formatCurrency(totals.grandTotal)} />
                    <SummaryTile label="Outstanding" value={formatCurrency(dueAmount)} />
                  </View>

                  {benefitCards.length > 0 ? (
                    <View style={styles.formCard}>
                      <Text translate style={styles.sectionTitle}>Available Benefits</Text>
                      <View style={styles.benefitsGrid}>
                        {benefitCards.map((card) => (
                          <BenefitCard card={card} key={card.key} />
                        ))}
                      </View>
                    </View>
                  ) : null}

                  <View style={styles.formCard}>
                    <Text translate style={styles.sectionTitle}>Discount</Text>
                    <Text translate style={styles.inputLabel}>Discount Type</Text>
                    <View style={styles.discountModeRow}>
                      <ModeButton active={discountMode === "percent"} label="Percentage (%)" onPress={() => handleDiscountModeChange("percent")} />
                      <ModeButton active={discountMode === "amount"} label={currencyLabel("Flat Amount (₹)")} onPress={() => handleDiscountModeChange("amount")} />
                    </View>
                    <Text translate style={styles.inputLabel}>Discount Value</Text>
                    <TextInput
                      keyboardType="decimal-pad"
                      onChangeText={handleDiscountChange}
                      placeholder={discountMode === "percent" ? "10%" : currencyLabel("₹200")}
                      placeholderTextColor={Colors.placeholder}
                      style={[
                        styles.input,
                        (discountExceedsSubtotal || invalidDiscountPercentage) && styles.inputError,
                      ]}
                      value={discountDraft}
                    />
                    <Text translate style={[styles.inputLabel, styles.discountApplyLabel]}>Apply To</Text>
                    <TouchableOpacity
                      activeOpacity={0.84}
                      onPress={() => setDiscountApplyMenuVisible((current) => !current)}
                      style={[styles.input, styles.discountApplyTrigger]}
                    >
                      <Text style={styles.discountApplyTriggerText}>
                        {discountApplyTo.includes("entireBill")
                          ? "Entire Bill"
                          : discountApplyTo.length === 1
                            ? DISCOUNT_APPLY_OPTIONS.find((option) => option.value === discountApplyTo[0])?.label
                            : `${discountApplyTo.length} selected`}
                      </Text>
                      <Ionicons
                        color={Colors.text2}
                        name={discountApplyMenuVisible ? "chevron-up" : "chevron-down"}
                        size={17}
                      />
                    </TouchableOpacity>
                    {discountApplyMenuVisible ? (
                      <View style={styles.discountApplyMenu}>
                        {DISCOUNT_APPLY_OPTIONS.map((option) => {
                          const isSelected = discountApplyTo.includes(option.value);
                          return (
                            <TouchableOpacity
                              activeOpacity={0.82}
                              key={`discount-apply-${option.value}`}
                              onPress={() => handleDiscountApplyTarget(option.value)}
                              style={styles.discountApplyOption}
                            >
                              <Ionicons
                                color={isSelected ? Colors.primaryText : Colors.text2}
                                name={isSelected ? "checkbox" : "square-outline"}
                                size={19}
                              />
                              <Text translate
                                style={[
                                  styles.discountApplyOptionText,
                                  isSelected && styles.discountApplyOptionTextSelected,
                                ]}
                              >
                                {option.label}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : null}
                    {invalidDiscountPercentage ? (
                      <Text translate style={styles.errorText}>Percentage discount cannot exceed 100%.</Text>
                    ) : discountExceedsEligibleSubtotal ? (
                      <Text style={styles.errorText}>
                        Discount cannot exceed the selected subtotal ({formatCurrency(discountEligibleSubtotal)}).
                      </Text>
                    ) : discountExceedsSubtotal ? (
                      <Text style={styles.errorText}>Discount cannot exceed subtotal ({formatCurrency(totals.subtotal)}).</Text>
                    ) : null}
                  </View>

                  <View style={styles.formCard}>
                    <Text translate style={styles.sectionTitle}>Coupon</Text>
                    {appliedCoupon?.valid ? (
                      <View style={styles.membershipRow}>
                        <View>
                          <Text style={styles.membershipStatus}>{appliedCoupon.couponCode}</Text>
                          <Text style={styles.membershipName}>
                            {appliedCoupon.discountType === "percentage"
                              ? `${appliedCoupon.discountValue}% off`
                              : "Flat discount"}
                          </Text>
                        </View>
                        <View style={styles.couponAppliedRight}>
                          <Text style={styles.membershipSavings}>
                            - {formatCurrency(appliedCoupon.discountAmount)}
                          </Text>
                          <TouchableOpacity activeOpacity={0.84} onPress={onRemoveCoupon} style={styles.secondaryPill}>
                            <Text translate style={styles.secondaryPillText}>Remove</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <>
                        <View style={styles.couponRow}>
                          <TextInput
                            autoCapitalize="characters"
                            editable={!isApplyingCoupon}
                            onChangeText={onChangeCouponCode}
                            placeholder="Enter Coupon Code"
                            placeholderTextColor={Colors.placeholder}
                            style={styles.couponInput}
                            value={couponCode}
                          />
                          <TouchableOpacity
                            activeOpacity={0.84}
                            disabled={isApplyingCoupon || !couponCode.trim()}
                            onPress={onApplyCoupon}
                            style={[
                              styles.secondaryPill,
                              (isApplyingCoupon || !couponCode.trim()) && styles.buttonDisabled,
                            ]}
                          >
                            {isApplyingCoupon ? (
                              <ActivityIndicator color={pearl.accentDeep} size="small" />
                            ) : (
                              <Text translate style={styles.secondaryPillText}>Apply</Text>
                            )}
                          </TouchableOpacity>
                        </View>
                        {couponError ? <Text style={styles.errorText}>{couponError}</Text> : null}
                      </>
                    )}
                  </View>

                  {showGstSection ? (
                    <View style={styles.formCard}>
                      <Text style={styles.sectionTitle}>{taxName}</Text>
                      <View style={styles.membershipRow}>
                        <View>
                          <Text translate style={styles.membershipStatus}>
                            {includeGst ? "Included in this bill" : "Excluded from this bill"}
                          </Text>
                          <Text translate style={styles.membershipName}>Calculated from catalog tax rates</Text>
                        </View>
                        <TouchableOpacity
                          activeOpacity={0.84}
                          onPress={onToggleIncludeGst}
                          style={[styles.quickChip, includeGst && styles.quickChipActive]}
                        >
                          <Text translate style={[styles.quickChipText, includeGst && styles.quickChipTextActive]}>
                            {includeGst ? "ON" : "OFF"}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      <Text style={styles.gstPreviewText}>
                        {!includeGst
                          ? `${taxName} not applied`
                          : isPricingLoading
                            ? `Calculating ${taxName}…`
                            : `${taxName} applied: ${formatCurrency(gstPreviewAmount)}`}
                      </Text>
                    </View>
                  ) : null}

                  <View style={styles.formCard}>
                    <Text translate style={styles.sectionTitle}>Extra Charges</Text>
                    <View style={styles.inputGroup}>
                      <Text translate style={styles.inputLabel}>Tip</Text>
                      <TextInput
                        keyboardType="decimal-pad"
                        onChangeText={onChangeTip}
                        placeholder="0"
                        placeholderTextColor={Colors.placeholder}
                        style={styles.input}
                        value={tipInput}
                      />
                    </View>
                    {(
                      [
                        { key: "serviceCharge", label: "Service Charge" },
                        { key: "convenienceFee", label: "Convenience Fee" },
                        { key: "otherCharges", label: "Other Charges" },
                      ] as const
                    ).map(({ key, label }) => (
                      <View key={`extra-charge-${key}`} style={styles.inputGroup}>
                        <Text translate style={styles.inputLabel}>{label}</Text>
                        <TextInput
                          keyboardType="decimal-pad"
                          onChangeText={(value) => onChangeExtraCharge(key, value)}
                          placeholder="0"
                          placeholderTextColor={Colors.placeholder}
                          style={styles.input}
                          value={extraCharges[key]}
                        />
                      </View>
                    ))}
                  </View>
                </>
              )}

              {checkoutStep === "payment" && noPaymentRequired && !isPricingLoading && !pricingError ? <View style={styles.formCard}><Text translate style={styles.sectionTitle}>No payment to collect</Text><Text translate style={styles.gstPreviewText}>The bill is fully covered. Applied client benefits are deducted when you complete the sale.</Text></View> : null}


              {checkoutStep === "payment" && paymentMethod === "cash" ? (
                <View style={styles.formCard}>
                  <Text translate style={styles.sectionTitle}>Cash Details</Text>
                  <View style={styles.paymentAmountCard}>
                    <Text translate style={styles.paymentAmountLabel}>Amount to Collect</Text>
                    <Text style={styles.paymentAmountValue}>{formatCurrency(amountToCollect)}</Text>
                  </View>
                </View>
              ) : null}

              {checkoutStep === "payment" && paymentMethod === "upi" ? (
                <View style={styles.formCard}>
                  <Text translate style={styles.sectionTitle}>UPI Details</Text>
                  <View style={styles.selectedPaymentCard}>
                    <Ionicons name="phone-portrait-outline" size={18} color={Colors.primaryText} />
                    <Text translate style={styles.selectedPaymentText}>UPI Selected</Text>
                  </View>
                  <Text translate style={styles.inputLabel}>Reference Number (Optional)</Text>
                  <TextInput
                    editable={false}
                    placeholder="Not required"
                    placeholderTextColor={Colors.placeholder}
                    style={[styles.input, styles.inputDisabled]}
                    value=""
                  />
                </View>
              ) : null}

              {checkoutStep === "payment" && paymentMethod === "card" ? (
                <View style={styles.formCard}>
                  <Text translate style={styles.sectionTitle}>Card Details</Text>
                  <View style={styles.selectedPaymentCard}>
                    <Ionicons name="card-outline" size={18} color={Colors.primaryText} />
                    <Text translate style={styles.selectedPaymentText}>Card Payment Selected</Text>
                  </View>
                  <Text translate style={styles.inputLabel}>Transaction Reference (Optional)</Text>
                  <TextInput
                    editable={false}
                    placeholder="Not required"
                    placeholderTextColor={Colors.placeholder}
                    style={[styles.input, styles.inputDisabled]}
                    value=""
                  />
                </View>
              ) : null}

              <View style={styles.summaryCard}>
                <Text translate style={styles.sectionTitle}>{checkoutStep === "payment" ? "Payment Summary" : "Summary"}</Text>
                <SummaryRow label="Subtotal" value={formatCurrency(totals.lineSubtotal)} />
                {totals.itemDiscountTotal > 0 ? (
                  <SummaryRow label="Item Discount" tone="discount" value={`- ${formatCurrency(totals.itemDiscountTotal)}`} />
                ) : null}
                {totals.overallDiscount > 0 ? (
                  <SummaryRow label="Discount" tone="discount" value={`- ${formatCurrency(totals.overallDiscount)}`} />
                ) : null}
                {totals.appliedMembershipDiscount > 0 ? (
                  <SummaryRow
                    label="Membership Discount"
                    tone="discount"
                    value={`- ${formatCurrency(totals.appliedMembershipDiscount)}`}
                  />
                ) : null}
                {totals.couponDiscount > 0 ? (
                  <SummaryRow label={`Coupon (${appliedCoupon?.couponCode ?? "Applied"})`} tone="discount" value={`- ${formatCurrency(totals.couponDiscount)}`} />
                ) : null}
                {totals.exCharges > 0 ? (
                  <SummaryRow label="Extra Charges" value={formatCurrency(totals.exCharges)} />
                ) : null}
                {totals.taxableAmount > 0 && totals.taxBreakdown && totals.taxBreakdown.length > 0 ? (
                  <SummaryRow label="Taxable Amount" value={formatCurrency(totals.taxableAmount)} />
                ) : null}
                {totals.taxBreakdown && totals.taxBreakdown.length > 0 ? (
                  totals.taxBreakdown.map((tax, idx) => (
                    <SummaryRow
                      key={`${tax.name}-${idx}`}
                      label={`${tax.name} (${tax.rate}%)${tax.inclusive ? " (Incl.)" : ""}`}
                      value={formatCurrency(tax.amount)}
                    />
                  ))
                ) : totals.taxAmount > 0 ? (
                  <SummaryRow label="Tax" value={formatCurrency(totals.taxAmount)} />
                ) : null}
                {totals.tipAmount > 0 ? <SummaryRow label="Tip" value={formatCurrency(totals.tipAmount)} /> : null}
                {Math.abs(totals.roundOff) > 0.001 ? (
                  <SummaryRow
                    label="Round Off"
                    value={`${totals.roundOff > 0 ? "+" : "-"} ${formatCurrency(Math.abs(totals.roundOff))}`}
                  />
                ) : null}
                <View style={styles.grandTotalRow}>
                  <Text translate style={styles.grandTotalLabel}>Grand Total</Text>
                  <Text style={styles.grandTotalValue}>{formatCurrency(totals.grandTotal)}</Text>
                </View>
                {totals.appliedMembershipWallet > 0 ? (
                  <SummaryRow
                    label="Membership Wallet"
                    tone="discount"
                    value={`- ${formatCurrency(totals.appliedMembershipWallet)}`}
                  />
                ) : null}
                {totals.appliedEWallet > 0 ? (
                  <SummaryRow label="E-Wallet" tone="discount" value={`- ${formatCurrency(totals.appliedEWallet)}`} />
                ) : null}
                {totals.appliedRewardPointsValue > 0 ? (
                  <SummaryRow
                    label="Reward Points"
                    tone="discount"
                    value={`- ${formatCurrency(totals.appliedRewardPointsValue)}`}
                  />
                ) : null}
                {totals.appliedReferralCredit > 0 ? (
                  <SummaryRow
                    label="Referral Credit"
                    tone="discount"
                    value={`- ${formatCurrency(totals.appliedReferralCredit)}`}
                  />
                ) : null}
                {checkoutStep === "payment" ? (
                  <>
                    <SummaryRow label="Paid Amount" value={formatCurrency(amountToCollect)} />
                    <SummaryRow label="Balance" value={formatCurrency(dueAmount)} />
                  </>
                ) : null}
              </View>
              </FormFieldFocusContext.Provider>
            </ScrollView>
            </View>

            <PearlActionFooter floating style={styles.footer} contentStyle={{ flexDirection: "column", alignItems: "stretch", paddingHorizontal: Spacing.xl, paddingBottom: Math.max(insets.bottom, 10) + Spacing.sm }}>
              {pricingError ? <Text style={styles.footerError}>Pricing error: {pricingError}</Text> : null}
              {checkoutStep === "payment" && (paymentConfig.error || methodError || paymentConfig.loading) ? <View style={{ gap: 8 }}>
                <Text style={styles.footerError}>{methodError || paymentConfig.error || "Loading payment methods…"}</Text>
                {(paymentConfig.error || methodError) && <Pressable accessibilityRole="button" onPress={() => { setMethodError(""); void paymentConfig.refresh().catch(() => {}); }}><Text style={styles.pendingButtonText}>Refresh payment methods</Text></Pressable>}
              </View> : null}
              {submitError ? <Text style={styles.footerError}>{submitError}</Text> : null}
              {isSuccess ? (
                <View style={styles.successBanner}>
                  <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
                  <Text translate style={styles.successText}>Sale completed</Text>
                </View>
              ) : null}
              <View style={styles.footerActions}>
                {checkoutStep === "payment" ? (
                  <TouchableOpacity
                    activeOpacity={0.84}
                    disabled={isBusy}
                    onPress={handlePaymentBack}
                    style={[styles.pendingButton, isBusy && styles.footerButtonDisabled]}
                  >
                    <Text translate style={styles.pendingButtonText}>Back</Text>
                  </TouchableOpacity>
                ) : onSavePending ? (
                  <TouchableOpacity
                    activeOpacity={0.84}
                    disabled={isBusy || !hasItems || chargesInvalid}
                    onPress={handleSavePending}
                    style={[
                      styles.pendingButton,
                      (isBusy || !hasItems || chargesInvalid) && styles.footerButtonDisabled,
                    ]}
                  >
                    {isSaving ? (
                      <ActivityIndicator color={pearl.accentDeep} size="small" />
                    ) : (
                      <Text translate style={styles.pendingButtonText}>Save Pending</Text>
                    )}
                  </TouchableOpacity>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  disabled={
                    checkoutStep === "payment"
                      ? isBusy || !canAttemptComplete
                      : isBusy || !hasItems || showStaffValidation
                  }
                  onPress={checkoutStep === "payment" ? handleComplete : handleContinueToPayment}
                  style={[
                    styles.completeButton,
                    !isSuccess &&
                      (checkoutStep === "payment"
                        ? isBusy || !canAttemptComplete
                        : isBusy || !hasItems || showStaffValidation) &&
                      styles.completeButtonDisabled,
                    isSuccess && styles.completeButtonSuccess,
                  ]}
                >
                  <View collapsable={false} pointerEvents="none" style={styles.completeButtonContent}>
                  {isCheckingOut || checkingMethod || submitHeldForPricing ? (
                      <>
                        <ActivityIndicator color={Colors.onPrimary} size="small" />
                      <Text translate style={styles.completeButtonText}>{checkingMethod ? "Checking payment method…" : "Processing sale..."}</Text>
                      </>
                    ) : isSuccess ? (
                      <>
                        <Text translate style={styles.completeButtonText}>Completed</Text>
                        <Ionicons name="checkmark-circle" size={18} color={Colors.onPrimary} />
                      </>
                    ) : (
                      <>
                        <Text style={styles.completeButtonText}>
                          {checkoutStep === "payment"
                            ? dueAmount > 0
                              ? "Record Payment"
                              : `Collect ${formatCurrency(collectedAmount)}`
                            : "Continue to Payment"}
                        </Text>
                        <Ionicons
                          name={checkoutStep === "payment" ? "checkmark-circle" : "arrow-forward"}
                          size={18}
                          color={Colors.onPrimary}
                        />
                      </>
                    )}
                  </View>
                </Pressable>
              </View>
            </PearlActionFooter>
          </Animated.View>
        </KeyboardAvoidingView>
        {staffTipsVisible ? (
          <View style={styles.staffTipsOverlay}>
            <Pressable onPress={() => setStaffTipsVisible(false)} style={StyleSheet.absoluteFill} />
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={styles.staffTipsKeyboard}
            >
              <View style={styles.staffTipsDialog}>
                <View style={styles.staffTipsHeader}>
                  <Text translate style={styles.staffTipsTitle}>Staff Tips</Text>
                  <TouchableOpacity
                    accessibilityLabel="Close staff tips"
                    activeOpacity={0.82}
                    onPress={() => setStaffTipsVisible(false)}
                    style={styles.staffTipsClose}
                  >
                    <Ionicons color={Colors.heading} name="close" size={18} />
                  </TouchableOpacity>
                </View>
                <Text translate style={styles.staffTipsDescription}>{currencyLabel("Enter a tip for each staff member - leave blank for ₹0.")}</Text>
                <ScrollView keyboardShouldPersistTaps="handled" style={styles.staffTipsRows}>
                {staffTipRows.map((staff) => (
                  <View key={`staff-tip-${staff.id}`} style={styles.staffTipRow}>
                    <View style={styles.staffTipCopy}>
                      <Text numberOfLines={1} style={styles.staffTipName}>{staff.name}</Text>
                      <Text numberOfLines={2} style={styles.staffTipMeta}>
                        {staff.itemNames.join(", ")} - {formatCurrency(staff.salesTotal)}
                      </Text>
                    </View>
                    <View style={styles.staffTipInputWrap}>
                      <Text translate style={styles.staffTipCurrency}>{currencyLabel("₹")}</Text>
                      <TextInput
                        keyboardType="decimal-pad"
                        onChangeText={(value) => setStaffTipInputs((current) => ({ ...current, [staff.id]: value }))}
                        placeholder="0"
                        placeholderTextColor={Colors.placeholder}
                        style={styles.staffTipInput}
                        value={staffTipInputs[staff.id] ?? ""}
                      />
                    </View>
                  </View>
                ))}
                </ScrollView>
                <View style={styles.staffTipTotalRow}>
                  <Text translate style={styles.staffTipTotalLabel}>Total Tip</Text>
                  <Text style={styles.staffTipTotalValue}>{formatCurrency(staffTipTotal)}</Text>
                </View>
                <View style={styles.staffTipActions}>
                  <TouchableOpacity activeOpacity={0.82} onPress={() => setStaffTipsVisible(false)} style={styles.staffTipCancel}>
                    <Text translate style={styles.staffTipCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    activeOpacity={0.84}
                    onPress={() => {
                      onChangeTip(staffTipTotal > 0 ? String(staffTipTotal) : "");
                      setCustomTipVisible(staffTipTotal > 0);
                      setStaffTipsVisible(false);
                    }}
                    style={styles.staffTipSave}
                  >
                    <Text translate style={styles.staffTipSaveText}>Save Split</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </KeyboardAvoidingView>
          </View>
        ) : null}
        </View>
  );

  return (
    <>
      {renderInline ? checkoutOverlay : <Portal>{checkoutOverlay}</Portal>}
      <StaffPickerSheet
        onClose={() => setStaffPickerLineId(null)}
        onSelect={(staffId, staffName) => {
          if (staffPickerLineId) {
            onAssignStaff(staffPickerLineId, staffId, staffName);
          }
          setStaffPickerLineId(null);
        }}
        renderInline={renderInline}
        selectedStaffId={activeStaffItem?.staffId ?? null}
        stacked
        staff={staffOptions}
        visible={Boolean(staffPickerLineId)}
      />
    </>
  );
}

function BenefitCard({ card }: { card: ReturnType<typeof useBenefitCards>[number] }) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  return (
    <TouchableOpacity
      activeOpacity={0.84}
      onPress={() => card.onToggle(!card.checked)}
      style={[
        styles.benefitCard,
        card.checked && { backgroundColor: Colors.backgroundSelected, borderColor: card.accent },
      ]}
    >
      <View style={styles.benefitCardHeader}>
        <Ionicons
          color={card.checked ? card.accent : Colors.text2}
          name={card.checked ? "checkbox" : "square-outline"}
          size={17}
        />
        <View style={[styles.benefitCardIconWrap, { backgroundColor: `${card.accent}22` }]}>
          <Ionicons color={card.accent} name={card.icon} size={12} />
        </View>
        <Text translate numberOfLines={1} style={styles.benefitCardTitle}>{card.title}</Text>
      </View>
      <Text style={styles.benefitCardValue}>{card.value}</Text>
      <Text translate numberOfLines={1} style={styles.benefitCardSubtitle}>{card.subtitle}</Text>
      {card.checked && card.input ? (
        <View style={styles.benefitCardInputRow}>
          <TextInput
            keyboardType={card.input.keyboardType}
            onChangeText={card.input.onChangeText}
            placeholder={card.input.placeholder ?? "0"}
            placeholderTextColor={Colors.placeholder}
            style={styles.benefitCardInput}
            value={card.input.value}
          />
          {card.input.suffix ? <Text style={styles.benefitCardInputSuffix}>{card.input.suffix}</Text> : null}
        </View>
      ) : null}
      {card.note ? <Text style={styles.errorText}>{card.note}</Text> : null}
    </TouchableOpacity>
  );
}

function StaffAssignmentChip({
  hasError,
  onClear,
  onPress,
  staffName,
}: {
  hasError: boolean;
  onClear?: () => void;
  onPress: () => void;
  staffName: string | null;
}) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  if (staffName) {
    return (
      <View style={styles.staffChip}>
        <TouchableOpacity
          accessibilityHint="Opens the staff list"
          accessibilityLabel={`Change assigned staff from ${staffName}`}
          activeOpacity={0.82}
          onPress={onPress}
          style={styles.staffChipBody}
        >
          <Ionicons name="person-outline" size={13} color={Colors.primaryText} />
          <Text numberOfLines={1} style={styles.staffChipText}>{staffName}</Text>
          <Ionicons name="chevron-down" size={12} color={Colors.text2} />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.staffChip, hasError && styles.staffChipError]}>
      <TouchableOpacity activeOpacity={0.82} onPress={onPress} style={styles.staffChipBody}>
        <Ionicons name="person-outline" size={13} color={hasError ? Colors.error : Colors.primaryText} />
        <Text translate numberOfLines={1} style={[styles.staffChipText, hasError && styles.staffChipTextError]}>
          Assign staff
        </Text>
        <Ionicons name="chevron-down" size={12} color={hasError ? Colors.error : Colors.text2} />
      </TouchableOpacity>
      {onClear ? (
        <TouchableOpacity
          accessibilityLabel="Clear staff assignment"
          activeOpacity={0.7}
          onPress={onClear}
          style={styles.staffChipClear}
        >
          <Ionicons name="close" size={12} color={Colors.text2} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const CheckoutItemCard = memo(function CheckoutItemCard({
  consumableProductNames,
  item,
  onClearStaff,
  onDecrease,
  onIncrease,
  onPressStaff,
  onRemove,
  onSetConsumableActualQty,
  showStaffError,
  stockError,
}: {
  consumableProductNames: Record<string, string>;
  item: CartItem;
  onClearStaff: () => void;
  onDecrease: () => void;
  onIncrease: () => void;
  onPressStaff: () => void;
  onRemove: () => void;
  onSetConsumableActualQty: (productId: string, actualQty: number) => void;
  showStaffError: boolean;
  stockError?: string;
}) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const scale = useRef(new Animated.Value(1)).current;
  const lineTotal = item.unitPrice * getCartItemBillableQuantity(item) - item.discountAmount;
  const packageCoveredQuantity = getPackageCoveredQuantity(item);
  const increaseDisabled =
    item.itemType === "product" && item.quantity >= Math.max(0, item.availableStock ?? 0);

  useEffect(() => {
    Animated.sequence([
      Animated.timing(scale, {
        duration: 75,
        easing: Easing.out(Easing.cubic),
        toValue: 1.05,
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        duration: 75,
        easing: Easing.out(Easing.cubic),
        toValue: 1,
        useNativeDriver: true,
      }),
    ]).start();
  }, [item.quantity, scale]);

  return (
    <Animated.View style={[styles.itemCard, (stockError || showStaffError) && styles.itemCardError, { transform: [{ scale }] }]}>
      <View style={styles.itemMedia}>
        <Ionicons
          name={item.itemType === "service" ? "cut-outline" : item.itemType === "membership" ? "card-outline" : "cube-outline"}
          size={18}
          color={Colors.primaryText}
        />
      </View>

      <View style={styles.itemMain}>
        <View style={styles.itemTitleRow}>
          <Text numberOfLines={1} style={styles.itemName}>
            {item.name}
          </Text>
          <Text style={styles.itemTotal}>{formatCurrency(lineTotal)}</Text>
        </View>
        <Text numberOfLines={1} style={styles.itemMeta}>
          {[
            packageCoveredQuantity > 0
              ? packageCoveredQuantity === item.quantity
                ? "Package covered"
                : `${packageCoveredQuantity} of ${item.quantity} package covered`
              : null,
            item.duration,
          ].filter(Boolean).join(" - ")}
        </Text>
        {stockError ? <Text style={styles.stockErrorText}>{stockError}</Text> : null}
        {item.itemType !== "quick" ? (
          <StaffAssignmentChip
            hasError={showStaffError}
            onClear={item.staffId ? onClearStaff : undefined}
            onPress={onPressStaff}
            staffName={item.staffName}
          />
        ) : null}
        <View style={styles.itemBottomRow}>
          <Text style={styles.unitPrice}>{formatCurrency(item.unitPrice)} each</Text>
          <View style={styles.quantityStepper}>
            <TouchableOpacity
              accessibilityLabel={`Decrease ${item.name} quantity`}
              activeOpacity={0.82}
              onPress={onDecrease}
              style={styles.stepperButton}
            >
              <Ionicons name="remove" size={14} color={Colors.primaryText} />
            </TouchableOpacity>
            <Text style={styles.quantityValue}>{item.quantity}</Text>
            <TouchableOpacity
              accessibilityLabel={`Increase ${item.name} quantity`}
              activeOpacity={increaseDisabled ? 1 : 0.82}
              disabled={increaseDisabled}
              onPress={onIncrease}
              style={[styles.stepperButton, increaseDisabled && styles.stepperButtonDisabled]}
            >
              <Ionicons
                name="add"
                size={14}
                color={increaseDisabled ? Colors.text2 : Colors.primaryText}
              />
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            accessibilityLabel={`Remove ${item.name}`}
            activeOpacity={0.82}
            onPress={onRemove}
            style={styles.removeIconButton}
          >
            <Ionicons name="trash-outline" size={15} color={Colors.error} />
          </TouchableOpacity>
        </View>
        {item.itemType === "service" && item.consumables && item.consumables.length > 0 ? (
          <View style={styles.consumablesSection}>
            <Text translate style={styles.consumablesSectionTitle}>Consumables</Text>
            {item.consumables.map((consumable) => (
              <ConsumableActualQtyRow
                consumable={consumable}
                key={`consumable-${item.lineId}-${consumable.productId}`}
                onChangeActualQty={(actualQty) => onSetConsumableActualQty(consumable.productId, actualQty)}
                productName={consumableProductNames[consumable.productId] ?? consumable.productId}
              />
            ))}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
});

function ConsumableActualQtyRow({
  consumable,
  onChangeActualQty,
  productName,
}: {
  consumable: CartConsumableItem;
  onChangeActualQty: (actualQty: number) => void;
  productName: string;
}) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const [draft, setDraft] = useState(String(consumable.actualQty ?? consumable.qty));

  useEffect(() => {
    setDraft(String(consumable.actualQty ?? consumable.qty));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumable.actualQty]);

  return (
    <View style={styles.consumableRow}>
      <View style={styles.consumableCopy}>
        <Text numberOfLines={1} style={styles.consumableName}>
          {productName}
        </Text>
        <Text style={styles.consumableStandard}>
          Standard: {consumable.qty} {consumable.unit}
        </Text>
      </View>
      <View style={styles.consumableActualField}>
        <Text translate style={styles.consumableActualLabel}>Actual</Text>
        <TextInput
          keyboardType="decimal-pad"
          onChangeText={(value) => {
            setDraft(value);
            onChangeActualQty(parseAmount(value));
          }}
          style={styles.consumableActualInput}
          value={draft}
        />
        <Text style={styles.consumableUnit}>{consumable.unit}</Text>
      </View>
    </View>
  );
}

export const CheckoutSheet = memo(CheckoutSheetComponent);

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  modalRoot: {
    ...StyleSheet.absoluteFillObject,
    elevation: 50,
    flex: 1,
    justifyContent: "flex-end",
    zIndex: 1000,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(35,33,52,0.35)",
  },
  backdropInline: {
    backgroundColor: "rgba(20, 18, 16, 0.45)",
  },
  backdropPressTarget: {
    ...StyleSheet.absoluteFillObject,
  },
  staffTipsOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.58)",
    zIndex: 1100,
  },
  staffTipsKeyboard: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 18,
  },
  staffTipsDialog: {
    backgroundColor: Colors.card,
    borderRadius: 12,
    elevation: 28,
    maxHeight: "86%",
    maxWidth: 520,
    overflow: "hidden",
    padding: 18,
    shadowColor: "#000000",
    shadowOffset: { height: 12, width: 0 },
    shadowOpacity: 0.26,
    shadowRadius: 24,
    width: "100%",
  },
  staffTipsHeader: {
    alignItems: "center",
    borderBottomColor: Colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginHorizontal: -18,
    paddingBottom: 14,
    paddingHorizontal: 18,
  },
  staffTipsTitle: {
    color: Colors.heading,
    fontSize: 18,
    fontWeight: "900",
  },
  staffTipsClose: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: 8,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  staffTipsDescription: {
    color: Colors.text2,
    fontSize: 12,
    lineHeight: 18,
    paddingVertical: 14,
  },
  staffTipsRows: {
    flexGrow: 0,
    flexShrink: 1,
    maxHeight: 280,
  },
  staffTipRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginBottom: 12,
  },
  staffTipCopy: {
    flex: 1,
    minWidth: 0,
  },
  staffTipName: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "900",
  },
  staffTipMeta: {
    color: Colors.text2,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 3,
  },
  staffTipInputWrap: {
    alignItems: "center",
    borderColor: Colors.border,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 46,
    paddingHorizontal: 10,
    width: 112,
  },
  staffTipCurrency: {
    color: Colors.text2,
    fontSize: 16,
    fontWeight: "800",
  },
  staffTipInput: {
    color: Colors.heading,
    flex: 1,
    fontSize: 14,
    paddingHorizontal: 7,
    textAlign: "right",
  },
  staffTipTotalRow: {
    alignItems: "center",
    borderTopColor: Colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
    paddingVertical: 14,
  },
  staffTipTotalLabel: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "900",
  },
  staffTipTotalValue: {
    color: Colors.heading,
    fontSize: 14,
    fontWeight: "900",
  },
  staffTipActions: {
    borderTopColor: Colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    marginHorizontal: -18,
    marginBottom: -18,
    padding: 18,
  },
  staffTipCancel: {
    alignItems: "center",
    borderColor: Colors.border,
    borderRadius: 9,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
  },
  staffTipCancelText: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "900",
  },
  staffTipSave: {
    alignItems: "center",
    backgroundColor: Colors.primaryDark,
    borderRadius: 9,
    flex: 1,
    justifyContent: "center",
    minHeight: 48,
  },
  staffTipSaveText: {
    color: Colors.onPrimary,
    fontSize: 13,
    fontWeight: "900",
  },
  keyboardAvoiding: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    alignSelf: "center",
    backgroundColor: "#F8F7FB",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    maxWidth: 760,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: -10 },
    shadowOpacity: 0.12,
    shadowRadius: 28,
    width: "100%",
    elevation: 20,
  },
  handleZone: {
    alignItems: "center",
    paddingTop: 10,
    paddingBottom: 6,
  },
  dragHandle: {
    backgroundColor: Colors.border,
    borderRadius: Radius.full,
    height: 5,
    width: 46,
  },
  header: {
    alignItems: "center",
    borderBottomColor: Colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.xl,
    paddingBottom: Spacing.md,
  },
  title: {
    color: Colors.heading,
    fontSize: 20,
    fontWeight: "800",
  },
  subtitle: {
    color: Colors.text2,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  closeButton: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: 14,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  scrollViewport: {
    flexShrink: 1,
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: Spacing.xl,
    paddingBottom: 118,
  },
  customerCard: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: Spacing.md,
    marginBottom: Spacing.lg,
    padding: Spacing.md,
  },
  customerAvatar: {
    alignItems: "center",
    backgroundColor: Colors.successBg,
    borderRadius: Radius.lg,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  customerAvatarText: {
    color: Colors.primaryText,
    fontSize: 14,
    fontWeight: "900",
  },
  customerCopy: {
    flex: 1,
  },
  customerName: {
    color: Colors.heading,
    fontSize: 15,
    fontWeight: "900",
  },
  customerPhone: {
    color: Colors.text2,
    fontSize: 12,
    marginTop: 3,
  },
  customerChangeButton: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  customerChangeText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  sectionHeaderRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: Spacing.sm,
  },
  sectionTitle: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "900",
    marginBottom: Spacing.sm,
  },
  billItemActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  splitTipAction: {
    alignItems: "center",
    borderColor: Colors.primaryDark,
    borderRadius: Radius.full,
    borderStyle: "dashed",
    borderWidth: 1,
    flexDirection: "row",
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 10,
  },
  splitTipActionText: {
    color: Colors.primaryText,
    fontSize: 11,
    fontWeight: "900",
  },
  addMoreButton: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: Radius.full,
    flexDirection: "row",
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 12,
  },
  addMoreText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  emptyBill: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: AppRadius.card,
    marginBottom: Spacing.lg,
    padding: Spacing.xl,
  },
  emptyBillTitle: {
    color: Colors.heading,
    fontSize: 14,
    fontWeight: "900",
    marginTop: Spacing.sm,
  },
  emptyBillText: {
    color: Colors.text2,
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
  itemGroup: {
    marginBottom: Spacing.lg,
  },
  itemGroupTitle: {
    color: Colors.text2,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0,
    marginBottom: 6,
    textTransform: "uppercase",
  },
  itemCard: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
    minHeight: 96,
    padding: 10,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.035,
    shadowRadius: 14,
    elevation: 1,
  },
  itemCardError: {
    borderColor: Colors.error,
  },
  itemMedia: {
    alignItems: "center",
    backgroundColor: Colors.successBg,
    borderRadius: Radius.md,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  itemMain: {
    flex: 1,
    minWidth: 0,
  },
  itemTitleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.sm,
    justifyContent: "space-between",
  },
  itemName: {
    color: Colors.heading,
    flex: 1,
    fontSize: 14,
    fontWeight: "900",
  },
  itemMeta: {
    color: Colors.text2,
    fontSize: 11,
    marginTop: 3,
  },
  stockErrorText: {
    color: Colors.error,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 4,
  },
  staffChip: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    flexDirection: "row",
    marginTop: 6,
    maxWidth: "100%",
    paddingRight: 3,
  },
  staffChipError: {
    backgroundColor: Colors.errorBg,
    borderColor: Colors.error,
  },
  staffChipBody: {
    alignItems: "center",
    flexDirection: "row",
    gap: 5,
    flexShrink: 1,
    minHeight: 26,
    paddingLeft: 9,
    paddingRight: 5,
  },
  staffChipText: {
    color: Colors.primaryText,
    flexShrink: 1,
    fontSize: 11,
    fontWeight: "800",
  },
  staffChipTextError: {
    color: Colors.error,
  },
  staffChipClear: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: Radius.full,
    height: 20,
    justifyContent: "center",
    width: 20,
  },
  itemBottomRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.sm,
    justifyContent: "space-between",
    marginTop: 10,
  },
  itemTotal: {
    color: Colors.primaryText,
    fontSize: 14,
    fontWeight: "900",
  },
  unitPrice: {
    color: Colors.text2,
    flex: 1,
    fontSize: 11,
    fontWeight: "800",
  },
  quantityStepper: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    minHeight: 34,
    paddingHorizontal: 4,
  },
  stepperButton: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderRadius: Radius.full,
    height: 28,
    justifyContent: "center",
    width: 28,
  },
  quantityValue: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "900",
    minWidth: 18,
    textAlign: "center",
  },
  stepperButtonDisabled: {
    opacity: 0.45,
  },
  removeIconButton: {
    alignItems: "center",
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.full,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  consumablesSection: {
    borderTopColor: Colors.border,
    borderTopWidth: 1,
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
  },
  consumablesSectionTitle: {
    color: Colors.text2,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  consumableRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: Spacing.sm,
    justifyContent: "space-between",
  },
  consumableCopy: {
    flex: 1,
  },
  consumableName: {
    color: Colors.heading,
    fontSize: 12,
    fontWeight: "700",
  },
  consumableStandard: {
    color: Colors.text2,
    fontSize: 10.5,
    marginTop: 1,
  },
  consumableActualField: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  consumableActualLabel: {
    color: Colors.text2,
    fontSize: 10.5,
    fontWeight: "700",
  },
  consumableActualInput: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    borderWidth: 1,
    color: Colors.heading,
    fontSize: 12,
    fontWeight: "700",
    minWidth: 52,
    paddingHorizontal: 8,
    paddingVertical: 6,
    textAlign: "center",
  },
  consumableUnit: {
    color: Colors.text2,
    fontSize: 10.5,
    fontWeight: "700",
  },
  formCard: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    marginBottom: Spacing.lg,
    padding: Spacing.md,
  },
  orderSummaryCard: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    flexDirection: "row",
    gap: Spacing.sm,
    marginBottom: Spacing.lg,
    padding: Spacing.md,
  },
  paymentSummaryCard: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.md,
    marginBottom: Spacing.lg,
    padding: Spacing.md,
  },
  discountModeRow: {
    alignSelf: "stretch",
    backgroundColor: Colors.card,
    borderRadius: Radius.full,
    flexDirection: "row",
    marginBottom: Spacing.sm,
    minHeight: 42,
    overflow: "hidden",
    padding: 3,
  },
  input: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "800",
    minHeight: 44,
    paddingHorizontal: 12,
  },
  inputError: {
    borderColor: Colors.error,
  },
  inputDisabled: {
    opacity: 0.55,
  },
  inputLabel: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 6,
    textTransform: "uppercase",
  },
  discountApplyLabel: {
    marginTop: Spacing.md,
  },
  discountApplyTrigger: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  discountApplyTriggerText: {
    color: Colors.heading,
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
  },
  // No elevation or shadow. Colors.card is a translucent glass fill, and on
  // Android an elevated view with a see-through background is given an opaque
  // white backing rectangle to cast its shadow from — which showed through as
  // a hard-edged white box behind the options. The menu sits inline in the
  // layout (it pushes the Coupon card down rather than floating over it), so
  // it never needed to be lifted off the surface: the border and radius alone
  // group it, exactly as they do for the trigger field above it.
  discountApplyMenu: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    marginTop: 4,
    overflow: "hidden",
  },
  discountApplyOption: {
    alignItems: "center",
    borderBottomColor: Colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 9,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  discountApplyOptionText: {
    color: Colors.text2,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  discountApplyOptionTextSelected: {
    color: Colors.primaryText,
  },
  inputGroup: {
    flex: 1,
  },
  splitFieldRemaining: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 4,
    textAlign: "right",
  },
  couponRow: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  couponInput: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    color: Colors.heading,
    flex: 1,
    fontSize: 13,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  secondaryPill: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 44,
    minWidth: 82,
  },
  secondaryPillText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  membershipRow: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    padding: Spacing.md,
  },
  membershipStatus: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  membershipName: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
  },
  membershipSavings: {
    color: Colors.primaryText,
    fontSize: 14,
    fontWeight: "900",
  },
  couponAppliedRight: {
    alignItems: "flex-end",
    gap: 6,
  },
  gstPreviewText: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "700",
    marginTop: Spacing.sm,
  },
  quickChip: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 38,
    paddingHorizontal: 14,
  },
  quickChipActive: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.primaryDark,
  },
  quickChipText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  quickChipTextActive: {
    color: Colors.onPrimary,
  },
  benefitsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  benefitCard: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexBasis: "47%",
    flexGrow: 1,
    padding: Spacing.sm,
  },
  benefitCardHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  benefitCardIconWrap: {
    alignItems: "center",
    borderRadius: Radius.sm,
    height: 20,
    justifyContent: "center",
    width: 20,
  },
  benefitCardTitle: {
    color: Colors.heading,
    flex: 1,
    fontSize: 11.5,
    fontWeight: "800",
  },
  benefitCardValue: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "900",
    marginTop: 6,
  },
  benefitCardSubtitle: {
    color: Colors.text2,
    fontSize: 10.5,
    fontWeight: "600",
    marginTop: 2,
  },
  benefitCardInputRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    marginTop: 8,
  },
  benefitCardInput: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    borderWidth: 1,
    color: Colors.heading,
    flex: 1,
    fontSize: 12,
    minHeight: 34,
    paddingHorizontal: 8,
  },
  benefitCardInputSuffix: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "700",
  },
  methodGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  methodCard: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    minWidth: 88,
    flexBasis: "28%",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "column",
    gap: 6,
    minHeight: 64,
    paddingHorizontal: 13,
  },
  methodGridError: {
    borderColor: Colors.error,
    borderRadius: 16,
    borderWidth: 1,
    padding: Spacing.xs,
  },
  methodCardActive: {
    backgroundColor: Colors.backgroundSelected,
    borderColor: Colors.primaryDark,
    borderWidth: 2,
  },
  methodText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "900",
  },
  methodTextActive: {
    color: Colors.primaryDark,
  },
  paymentHeroBlock: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 14,
  },
  paymentHeroValue: {
    color: Colors.heading,
    fontSize: 34,
    fontWeight: "800",
  },
  paymentHeroMeta: {
    backgroundColor: Colors.backgroundSelected,
    borderRadius: Radius.full,
    maxWidth: "90%",
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  paymentHeroMetaText: {
    color: Colors.primaryText,
    fontSize: 12,
    fontWeight: "700",
  },
  tipChipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  tipChip: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 14,
  },
  tipChipActive: {
    backgroundColor: Colors.backgroundSelected,
    borderColor: Colors.primaryDark,
  },
  tipChipText: {
    color: Colors.primaryText,
    fontSize: 12.5,
    fontWeight: "800",
  },
  tipChipTextActive: {
    color: Colors.primaryDark,
  },
  tipCustomGroup: {
    gap: 6,
    marginTop: Spacing.sm,
  },
  paymentDetailCard: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginTop: Spacing.md,
    padding: Spacing.md,
  },
  paymentAmountCard: {
    backgroundColor: Colors.successBg,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginBottom: Spacing.md,
    padding: Spacing.md,
  },
  paymentAmountLabel: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  paymentAmountValue: {
    color: Colors.heading,
    fontSize: 24,
    fontWeight: "900",
    marginTop: 2,
  },
  selectedPaymentCard: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    marginBottom: Spacing.md,
    padding: Spacing.md,
  },
  selectedPaymentText: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "900",
  },
  splitTotalRow: {
    alignItems: "center",
    borderTopColor: Colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
  },
  summaryCard: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: AppRadius.card,
    borderWidth: 1,
    padding: Spacing.md,
  },
  summaryLabel: {
    color: Colors.text2,
    fontSize: 12,
    fontWeight: "700",
  },
  splitTotalText: {
    color: Colors.text2,
    fontSize: 11,
    fontWeight: "800",
    textAlign: "right",
  },
  splitRemainingRow: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: Radius.md,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 13,
  },
  splitRemainingLabel: {
    color: Colors.heading,
    fontSize: 13,
    fontWeight: "800",
  },
  splitRemainingValue: {
    color: Colors.primaryText,
    fontSize: 17,
    fontWeight: "900",
  },
  grandTotalRow: {
    alignItems: "center",
    borderTopColor: Colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: Spacing.sm,
    paddingTop: Spacing.md,
  },
  grandTotalLabel: {
    color: Colors.heading,
    fontSize: 15,
    fontWeight: "900",
  },
  grandTotalValue: {
    color: Colors.primaryText,
    fontSize: 24,
    fontWeight: "900",
  },
  errorText: {
    color: Colors.error,
    fontSize: 12,
    fontWeight: "800",
    marginTop: Spacing.sm,
  },
  // The existing floating bar reserves space in scrollContent.
  footer: {
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
  },
  footerError: {
    alignSelf: "flex-start",
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.full,
    color: Colors.error,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: Spacing.sm,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  successBanner: {
    alignItems: "center",
    backgroundColor: Colors.successBg,
    borderRadius: Radius.full,
    flexDirection: "row",
    gap: 6,
    marginBottom: Spacing.sm,
    minHeight: 34,
    paddingHorizontal: 12,
  },
  successText: {
    color: Colors.success,
    fontSize: 12,
    fontWeight: "900",
  },
  footerActions: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  pendingButton: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "rgba(126,120,176,0.45)",
    flex: 0.9,
    justifyContent: "center",
    minHeight: 54,
  },
  pendingButtonText: {
    color: Colors.primaryText,
    fontSize: 13,
    fontWeight: "900",
  },
  completeButton: {
    alignItems: "center",
    backgroundColor: Colors.primaryDark,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "transparent",
    overflow: "hidden",
    flex: 1.35,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    minHeight: 54,
  },
  completeButtonSuccess: {
    backgroundColor: Colors.success,
  },
  completeButtonContent: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexShrink: 1,
  },
  completeButtonDisabled: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.border,
    borderWidth: 1,
  },
  completeButtonText: {
    color: Colors.onPrimary,
    fontSize: 14,
    fontWeight: "900",
    flexShrink: 1,
    textAlign: "center",
  },
  buttonDisabled: {
    opacity: 0.48,
  },
  // Solid, not translucent: the footer floats over the scroll content, so an
  // opacity-dimmed button would let the fields behind it show through.
  footerButtonDisabled: {
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderWidth: 1,
  },
});
