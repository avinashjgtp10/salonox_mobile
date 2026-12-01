import { pearl } from "@/components/auth/pearl/themedPearl";
import { useRegionalPreferences } from "@/localization/preferences";
import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { router } from "expo-router";
import { useAppToast } from "@/hooks/useAppToast";
import { useTaxName } from "@/hooks/useTaxName";
import { invoiceItemTax } from "@/features/quickSale/utils/invoiceItemTax";
import { maskPhone } from "@/utils/maskPhone";
import { selectCurrentUser } from "@/store/user/user.slice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { deleteSaleThunk } from "@/middleware/sales/sales.thunk";
import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Alert, Clipboard, StyleSheet, TouchableOpacity, View } from "react-native";

import { BottomSheet } from "@/components/ui/BottomSheet";
import { AppRadius } from "@/constants/layout";
import { Spacing } from "@/theme/metrics";
import { formatReportValue } from "@/features/reports/report-data";
import { getApiErrorMessage } from "@/services/api";
import { reportService, type SalesSummaryDetailResponse } from "@/services/report.service";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { formatCurrency } from "@/utils/currency";
import { formatInvoiceNumber } from "@/utils/receipt";
import { computeBillRoundOff } from "@/utils/billRoundOff";

type SalesSummaryDetailSheetProps = {
  onClose: () => void;
  onDeleted?: () => void;
  onEdit?: () => void;
  saleId: string | null;
};

const money = (value: unknown) => formatCurrency(typeof value === "number" ? value : 0);

const labelize = (value: string | null | undefined) => {
  if (!value) return "-";
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

const formatPaymentMethod = (method: string | null, reference: string | null) => {
  if (!method) return "-";
  if (method.toLowerCase() !== "split" || !reference) return labelize(method);

  try {
    const parsed = JSON.parse(reference) as Record<string, unknown>;
    const entries = Object.entries(parsed)
      .map(([key, value]) => `${labelize(key)} ${money(Number(value) || 0)}`)
      .filter(Boolean);
    return entries.length ? entries.join(", ") : labelize(method);
  } catch {
    return labelize(method);
  }
};

function InfoRow({ label, value, action }: { label: string; value: string; action?: ReactNode }) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  return (
    <View style={styles.infoRow}>
      <Text translate allowFontScaling style={styles.infoLabel}>{label}</Text>
      <Text allowFontScaling selectable style={styles.infoValue}>{value}</Text>
      {action}
    </View>
  );
}

function Section({ children, title }: { children: ReactNode; title: string }) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);

  return (
    <View style={styles.section}>
      <Text translate allowFontScaling style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export const SalesSummaryDetailSheet = memo(function SalesSummaryDetailSheet({
  onClose,
  onDeleted,
  onEdit,
  saleId,
}: SalesSummaryDetailSheetProps) {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const requestIdRef = useRef(0);
  const dispatch = useAppDispatch();
  const toast = useAppToast();
  const taxName = useTaxName();
  const [deleting, setDeleting] = useState(false);
  const [data, setData] = useState<SalesSummaryDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!saleId) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setData(null);
    setError(null);

    try {
      const detail = await reportService.getSalesSummaryDetail(saleId);
      if (requestId === requestIdRef.current) {
        setData(detail);
      }
    } catch (loadError) {
      if (requestId === requestIdRef.current) {
        setData(null);
        setError(getApiErrorMessage(loadError) || "Bill details not available.");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [saleId]);

  useEffect(() => {
    if (!saleId) {
      setData(null);
      setError(null);
      setLoading(false);
      requestIdRef.current += 1;
      return;
    }

    void load();
    return () => { requestIdRef.current += 1; };
  }, [saleId, load]);

  const sale = data?.sale ?? null;
  const items = data?.items ?? [];
  const payment = data?.payment ?? null;
  const invoice = formatInvoiceNumber(sale?.invoiceNumber) ?? sale?.invoiceNumber ?? "Bill Details";
  const sheetTitle = sale ? invoice : "Bill Details";
  const phone = sale?.clientPhone?.trim();
  const user = useAppSelector(selectCurrentUser);
  const fullNumber = !!user && (["salon_owner", "admin", "super_admin"].includes(user.role) ||
    (user.role === "staff" && user.effective_permissions?.view_full_client_numbers === true));
  const copyPhone = () => {
    if (!phone || !fullNumber) return;
    try {
      Clipboard.setString(phone);
      toast.showSuccess("Mobile number copied");
    } catch {
      toast.showError("Could not copy the mobile number.");
    }
  };
  const confirmDelete = () => {
    if (!sale || deleting) return;
    Alert.alert("Delete sale?", `Permanently delete ${invoice}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        setDeleting(true);
        try {
          await dispatch(deleteSaleThunk(sale.id)).unwrap();
          onClose();
          onDeleted?.();
          toast.showSuccess("Sale deleted");
        } catch (error) {
          toast.showError(getApiErrorMessage(error) || "Unable to delete sale.");
        } finally {
          setDeleting(false);
        }
      } },
    ]);
  };
  const sheetSubtitle = sale?.clientName ?? (loading ? "Loading bill details..." : "Please try again.");
  // Same inputs as the web Sale Detail modal. sale.totalAmount is revenue (no
  // redemptions taken off), so redemptions are netted off the grand total.
  const roundOff = sale ? computeBillRoundOff({
    subtotal: sale.subtotal,
    couponDiscount: sale.couponDiscountAmount,
    membershipDiscount: payment?.membershipDiscountUsed,
    taxBreakdown: payment?.taxBreakdown,
    legacyTaxAmount: sale.taxAmount,
    exCharges: sale.exCharges,
    discountAmount: sale.manualDiscountAmount > 0 || sale.couponDiscountAmount > 0 || sale.referralDiscountAmount > 0
      ? sale.manualDiscountAmount
      : sale.discountAmount,
    referralDiscount: sale.referralDiscountAmount,
    membershipWalletUsed: payment?.membershipWalletUsed,
    ewalletUsed: payment?.ewalletUsed,
    rewardPointsValue: payment?.rewardPointsValue,
    grandTotal: Math.max(0, Math.round((sale.totalAmount
      - (payment?.membershipWalletUsed ?? 0)
      - (payment?.ewalletUsed ?? 0)
      - (payment?.rewardPointsValue ?? 0)
      - (payment?.referralCreditUsed ?? 0)) * 100) / 100),
  }) : 0;

  return (
    <BottomSheet pearlStyle centered={false}
      onClose={() => { if (!deleting) onClose(); }}
      subtitle={sheetSubtitle}
      title={sheetTitle}
      visible={Boolean(saleId)}
    >
      {loading && !sale ? (
        <View style={styles.stateCard}>
          <ActivityIndicator color={pearl.accentDeep} size="large" />
          <Text translate style={styles.stateTitle}>Loading bill details</Text>
          <Text translate style={styles.stateText}>Fetching the invoice from the current Reports API.</Text>
        </View>
      ) : error || !sale ? (
        <View style={styles.stateCard}>
          <Ionicons name="receipt-outline" size={28} color={Colors.hint} />
          <Text translate style={styles.stateTitle}>Bill details not available</Text>
          <Text style={styles.stateText}>{error ?? "This bill could not be found."}</Text>
          <TouchableOpacity activeOpacity={0.85} onPress={() => void load()} style={styles.retryButton}>
            <Ionicons name="refresh" size={16} color="#FFFFFF" />
            <Text translate style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.content}>
          <View style={styles.actions}>
            {([
              ["Edit", "pencil-outline", () => {
                onEdit?.();
                onClose();
                router.push({ pathname: "/quick-sale", params: { draftId: sale.id } });
              }],
              ["Print", "print-outline", () => {
                onClose();
                router.push({ pathname: "/quick-sale/checkout", params: { saleId: sale.id, printReceipt: "1" } });
              }],
              ["Delete", "trash-outline", confirmDelete],
            ] as const).map(([label, icon, press]) => (
              <TouchableOpacity key={label} accessibilityRole="button" disabled={deleting} onPress={press} style={styles.action}>
                <Ionicons name={icon} size={17} color={label === "Delete" ? Colors.error : Colors.heading} />
                <Text translate style={styles.sectionTitleText}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Section title="Customer">
            <InfoRow label="Name" value={sale.clientName ?? "Walk-in"} />
            <InfoRow label="Mobile number" value={(fullNumber ? phone : maskPhone(phone)) || "—"} action={fullNumber && phone && /^[+\d\s().-]+$/.test(phone) && /\d/.test(phone) ? (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Copy mobile number" hitSlop={8} onPress={copyPhone}>
                <Ionicons name="copy-outline" size={19} color={Colors.primaryText} />
              </TouchableOpacity>
            ) : null} />
          </Section>

          <Section title="Invoice">
            <InfoRow label="Invoice number" value={invoice} />
            <InfoRow label="Sale date" value={formatReportValue("createdAt", sale.createdAt)} />
            <InfoRow label="Status" value={labelize(sale.status)} />
            <InfoRow label="Staff" value={sale.staffName ?? "-"} />
          </Section>

          <Section title="Items">
            {items.length ? items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <View style={styles.itemCopy}>
                  <Text allowFontScaling selectable style={styles.itemName}>{item.name}</Text>
                  <Text allowFontScaling style={styles.itemMeta}>
                    {labelize(item.itemType)} - Qty {item.quantity}
                    {item.staffName ? ` - ${item.staffName}` : ""}
                  </Text>
                  {item.discountAmount > 0 ? (
                    <Text allowFontScaling style={styles.itemDiscount}>
                      Discount {money(item.discountAmount)}
                    </Text>
                  ) : null}
                  <Text allowFontScaling style={styles.itemMeta}>
                    {invoiceItemTax(item, sale.taxAmount, taxName)}
                  </Text>
                </View>
                <View style={styles.itemAmount}>
                  <Text allowFontScaling style={styles.itemTotal}>{money(item.totalPrice)}</Text>
                  <Text allowFontScaling style={styles.itemUnit}>{money(item.unitPrice)} each</Text>
                </View>
              </View>
            )) : (
              <Text translate style={styles.emptyText}>No line items.</Text>
            )}
          </Section>

          <Section title="Totals">
            <InfoRow label="Subtotal" value={money(sale.subtotal)} />
            {payment && (payment.membershipDiscountUsed ?? 0) > 0 ? (
              <InfoRow label="Membership loyalty" value={money(payment.membershipDiscountUsed ?? 0)} />
            ) : null}
            <InfoRow label="Manual discount" value={money(sale.manualDiscountAmount || sale.discountAmount)} />
            {sale.couponDiscountAmount > 0 ? (
              <InfoRow label={sale.couponCode ? `Coupon (${sale.couponCode})` : "Coupon"} value={money(sale.couponDiscountAmount)} />
            ) : null}
            {sale.referralDiscountAmount > 0 ? (
              <InfoRow label="Referral discount" value={money(sale.referralDiscountAmount)} />
            ) : null}
            <InfoRow label="Total tax" value={money(sale.taxAmount)} />
            <InfoRow label="Additional charges" value={money(sale.exCharges)} />
            {roundOff !== 0 ? (
              <InfoRow label="Round off" value={`${roundOff > 0 ? "+" : "-"} ${money(Math.abs(roundOff))}`} />
            ) : null}
            <InfoRow label="Grand total" value={money(sale.totalAmount)} />
          </Section>

          <Section title="Payment">
            <InfoRow label="Payment mode" value={formatPaymentMethod(sale.paymentMethod, sale.paymentReference)} />
            {payment ? (
              <>
                <InfoRow label="Paid" value={money(payment.paidAmount)} />
                <InfoRow label="Due" value={money(payment.dueAmount)} />
                <InfoRow label="E-Wallet" value={money(payment.ewalletUsed)} />
                <InfoRow label="Membership wallet used" value={money(payment.membershipWalletUsed)} />
                <InfoRow label="Rewards" value={money(payment.rewardPointsValue)} />
                <InfoRow label="Referral credit" value={money(payment.referralCreditUsed)} />
              </>
            ) : (
              <Text translate style={styles.emptyText}>No linked payment record.</Text>
            )}
            {sale.tipAmount > 0 ? <InfoRow label="Staff tip" value={money(sale.tipAmount)} /> : null}
          </Section>

          {sale.notes ? (
            <Section title="Notes">
              <Text allowFontScaling selectable style={styles.notes}>{sale.notes}</Text>
            </Section>
          ) : null}
        </View>
      )}
    </BottomSheet>
  );
});

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  actions: { flexDirection: "row", gap: Spacing.sm },
  action: { flex: 1, minHeight: 44, justifyContent: "center", alignItems: "center", flexDirection: "row", gap: 5, backgroundColor: Colors.backgroundElement, borderRadius: 12, borderWidth: 1, borderColor: Colors.border },
  sectionTitleText: { color: Colors.heading, fontSize: 13, fontWeight: "700" },
  content: { gap: Spacing.md, paddingBottom: 72 },
  emptyText: { color: Colors.text2, fontSize: 12, lineHeight: 18 },
  infoLabel: { color: Colors.text2, flex: 1, fontSize: 12, lineHeight: 18 },
  infoRow: {
    alignItems: "flex-start", borderTopColor: Colors.divider, borderTopWidth: 1,
    flexDirection: "row", gap: Spacing.md, paddingVertical: 9,
  },
  infoValue: { color: Colors.heading, flex: 1.2, fontSize: 12, fontWeight: "700", lineHeight: 18, textAlign: "right" },
  itemAmount: { alignItems: "flex-end", gap: 3 },
  itemCopy: { flex: 1, gap: 3 },
  itemDiscount: { color: Colors.warning, fontSize: 11, fontWeight: "700" },
  itemMeta: { color: Colors.text2, fontSize: 11, lineHeight: 16 },
  itemName: { color: Colors.heading, fontSize: 13, fontWeight: "800", lineHeight: 18 },
  itemRow: {
    alignItems: "flex-start", borderTopColor: Colors.divider, borderTopWidth: 1,
    flexDirection: "row", gap: Spacing.md, paddingVertical: 10,
  },
  itemTotal: { color: Colors.heading, fontSize: 13, fontWeight: "900" },
  itemUnit: { color: Colors.text2, fontSize: 10, fontWeight: "600" },
  notes: { color: Colors.text, fontSize: 13, lineHeight: 20 },
  retryButton: {
    alignItems: "center", backgroundColor: Colors.primaryDark, borderRadius: AppRadius.pill,
    flexDirection: "row", gap: Spacing.sm, minHeight: 44, paddingHorizontal: Spacing.xl,
  },
  retryText: { color: Colors.onPrimary, fontSize: 13, fontWeight: "800" },
  section: {
    backgroundColor: Colors.backgroundElement, borderColor: Colors.border,
    borderRadius: AppRadius.card, borderWidth: 1, paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm, paddingTop: Spacing.md,
  },
  sectionTitle: { color: Colors.heading, fontSize: 13, fontWeight: "900", paddingBottom: Spacing.sm },
  stateCard: { alignItems: "center", gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingVertical: 40 },
  stateText: { color: Colors.text2, fontSize: 12, lineHeight: 18, textAlign: "center" },
  stateTitle: { color: Colors.heading, fontSize: 15, fontWeight: "900" },
});
