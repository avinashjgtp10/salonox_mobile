import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { AppStatusBar } from "@/components/ui/AppStatusBar";
import { Text } from "@/components/ui/AppTypography";
import { PearlBackground } from "@/components/auth/pearl/PearlBackground";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { EmptyState, ErrorState, InlineLoader } from "@/components/ui/StateViews";
import { SegmentedTabs } from "@/components/ui/SegmentedTabs";
import { StaffHeader } from "@/features/staff/components/StaffPearl";
import { appAlert as Alert } from "@/services/appAlert";
import { useAppToast } from "@/hooks/useAppToast";
import { usePermissions } from "@/hooks/usePermissions";
import { getApiErrorMessage } from "@/services/api";
import { supplierService } from "@/services/supplier.service";
import { Radius } from "@/theme/metrics";
import type { Supplier, SupplierBill, SupplierBillDetail } from "@/types/supplier";
import { formatCurrency } from "@/utils/currency";
import { formatAppDate } from "@/utils/dateTime";

const BILLS_PAGE_SIZE = 20;

type Tab = "bills" | "details";

/**
 * A supplier, with every bill ever recorded against them — deliveries received
 * on the web and past bills added for the books alike. The same two lists the
 * web's Supplier Detail page shows, from the same endpoints.
 */
export function SupplierDetailScreen({ supplierId }: { supplierId: string }) {
  "use no memo";
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const toast = useAppToast();
  const { can } = usePermissions();
  const canEdit = can("edit_suppliers");
  const canDelete = can("delete_suppliers");
  const canSeeBills = can("view_product_inventory") || can("view_report_purchase_history");

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [supplierError, setSupplierError] = useState<string | null>(null);
  const [bills, setBills] = useState<SupplierBill[]>([]);
  const [billsTotal, setBillsTotal] = useState(0);
  const [billsPage, setBillsPage] = useState(1);
  const [billsLoading, setBillsLoading] = useState(canSeeBills);
  const [billsError, setBillsError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("bills");
  const [openBill, setOpenBill] = useState<SupplierBillDetail | null>(null);
  const [openBillLoading, setOpenBillLoading] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  // Reloaded on every return to this screen, so a bill added or edited on the
  // next screen (and one saved on the web meanwhile) is already here.
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  useEffect(() => {
    let active = true;
    setSupplierError(null);
    supplierService.getById(supplierId)
      .then((result) => { if (active) setSupplier(result); })
      .catch((caught) => { if (active) setSupplierError(getApiErrorMessage(caught)); });
    return () => { active = false; };
  }, [supplierId, reloadToken]);

  useEffect(() => {
    if (!canSeeBills) return;
    let active = true;
    setBillsLoading(true);
    setBillsError(null);
    supplierService.bills(supplierId, 1, BILLS_PAGE_SIZE)
      .then((result) => {
        if (!active) return;
        setBills(result.bills);
        setBillsTotal(result.total);
        setBillsPage(1);
      })
      .catch((caught) => { if (active) setBillsError(getApiErrorMessage(caught)); })
      .finally(() => { if (active) setBillsLoading(false); });
    return () => { active = false; };
  }, [canSeeBills, supplierId, reloadToken]);

  const loadMoreBills = () => {
    if (billsLoading || bills.length >= billsTotal) return;
    const next = billsPage + 1;
    setBillsLoading(true);
    supplierService.bills(supplierId, next, BILLS_PAGE_SIZE)
      .then((result) => {
        setBills((current) => {
          const seen = new Set(current.map((bill) => bill.id));
          return [...current, ...result.bills.filter((bill) => !seen.has(bill.id))];
        });
        setBillsPage(next);
      })
      .catch(() => { /* The list stays as it is; the next visit retries. */ })
      .finally(() => setBillsLoading(false));
  };

  const showBill = (bill: SupplierBill) => {
    setOpenBillLoading(true);
    setOpenBill({ ...bill, items: [] });
    supplierService.bill(bill.id)
      .then(setOpenBill)
      .catch((caught) => {
        setOpenBill(null);
        toast.showError(getApiErrorMessage(caught));
      })
      .finally(() => setOpenBillLoading(false));
  };

  const confirmDelete = (bill: SupplierBill) => Alert.alert(
    "Delete bill",
    `Delete ${bill.purchaseNumber || "this bill"}? This cannot be undone.`,
    [
      { style: "cancel", text: "Cancel" },
      {
        onPress: async () => {
          try {
            await supplierService.deletePastBill(bill.id);
            toast.showSuccess("Bill deleted.");
            setOpenBill(null);
            reload();
          } catch (caught) {
            // The server refuses, for instance, when payouts already exceed
            // what the remaining bills would cover — show what it said.
            Alert.alert("Unable to delete bill", getApiErrorMessage(caught));
          }
        },
        style: "destructive",
        text: "Delete",
      },
    ],
  );

  const openBillForm = (bill?: SupplierBill) => router.push({
    pathname: "/suppliers/bill",
    params: {
      ...(bill ? { billId: bill.id } : {}),
      supplierId,
      supplierName: supplier?.name ?? "",
    },
  } as Href);

  if (supplierError && !supplier) {
    return (
      <PearlBackground>
        <SafeAreaView edges={["top"]} style={styles.safeArea}>
          <AppStatusBar />
          <StaffHeader onBack={() => router.back()} title="Supplier" />
          <ErrorState message={supplierError} onRetry={reload} />
        </SafeAreaView>
      </PearlBackground>
    );
  }

  if (!supplier) {
    return (
      <PearlBackground>
        <SafeAreaView edges={["top"]} style={styles.safeArea}>
          <AppStatusBar />
          <StaffHeader onBack={() => router.back()} title="Supplier" />
          <InlineLoader label="Loading supplier" />
        </SafeAreaView>
      </PearlBackground>
    );
  }

  return (
    <PearlBackground>
      <SafeAreaView edges={["top"]} style={styles.safeArea}>
        <AppStatusBar />
        <StaffHeader
          onBack={() => router.back()}
          right={canEdit ? (
            <TouchableOpacity
              accessibilityLabel="Edit supplier"
              onPress={() => router.push(`/suppliers/${supplierId}/edit` as Href)}
              style={styles.headerButton}
            >
              <Ionicons color={Colors.primaryText} name="create-outline" size={18} />
            </TouchableOpacity>
          ) : undefined}
          subtitle={supplier.supplierCode ?? undefined}
          title={supplier.name}
        />

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.summaryCard}>
            <SummaryRow label="Purchased" styles={styles} value={formatCurrency(supplier.totalPurchaseAmount)} />
            <SummaryRow
              label="Due"
              styles={styles}
              tone={supplier.dueAmount > 0 ? "warn" : undefined}
              value={formatCurrency(supplier.dueAmount)}
            />
            <SummaryRow label="Open orders" last styles={styles} value={String(supplier.openOrderCount)} />
          </View>

          <SegmentedTabs
            activeKey={tab}
            onChange={setTab}
            segments={[{ key: "bills", label: "Bills" }, { key: "details", label: "Details" }]}
          />

          {tab === "bills" ? (
            <View style={styles.tabBody}>
              {!canSeeBills ? (
                <Text translate style={styles.noteBanner}>
                  You do not have permission to view this supplier&apos;s bills.
                </Text>
              ) : billsError ? (
                <ErrorState message={billsError} onRetry={reload} />
              ) : billsLoading && !bills.length ? (
                <InlineLoader label="Loading bills" />
              ) : !bills.length ? (
                <EmptyState
                  accent="indigo"
                  description="Bills received on the web and past bills added here both show up in this list."
                  icon="receipt-outline"
                  title="No bills yet"
                />
              ) : (
                <>
                  {bills.map((bill) => (
                    <BillRow bill={bill} key={bill.id} onPress={() => showBill(bill)} styles={styles} />
                  ))}
                  {bills.length < billsTotal ? (
                    <TouchableOpacity onPress={loadMoreBills} style={styles.loadMore}>
                      <Text translate style={styles.loadMoreText}>
                        {billsLoading ? "Loading…" : "Show more bills"}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </>
              )}

              {canEdit ? (
                <TouchableOpacity onPress={() => openBillForm()} style={styles.addBill}>
                  <Ionicons color="#FFFFFF" name="add-circle-outline" size={18} />
                  <Text translate style={styles.addBillText}>Add past bill</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            <View style={styles.tabBody}>
              <DetailRow label="Status" styles={styles} value={supplier.isActive ? "Active" : "Inactive"} />
              <DetailRow label="Supplier code" styles={styles} value={supplier.supplierCode} />
              <DetailRow label="Supplies" styles={styles} value={supplier.supplierType} />
              <DetailRow label="Contact person" styles={styles} value={supplier.contactPerson} />
              <DetailRow label="Mobile" styles={styles} value={supplier.mobileNumber} />
              <DetailRow label="Email" styles={styles} value={supplier.email} />
              <DetailRow label="Website" styles={styles} value={supplier.website} />
              <DetailRow
                label="Address"
                styles={styles}
                value={[supplier.address, supplier.city, supplier.state, supplier.zipCode, supplier.country].filter(Boolean).join(", ")}
              />
              <DetailRow label="GSTIN" styles={styles} value={supplier.gstin} />
              <DetailRow label="PAN" styles={styles} value={supplier.pan} />
              <DetailRow label="Registration number" styles={styles} value={supplier.businessRegistrationNumber} />
              <DetailRow label="Payment terms" styles={styles} value={supplier.paymentTermsDays ? `${supplier.paymentTermsDays} days` : null} />
              <DetailRow label="Credit limit" styles={styles} value={supplier.creditLimit ? formatCurrency(supplier.creditLimit) : null} />
              <DetailRow label="Account holder" styles={styles} value={supplier.bankAccountHolderName} />
              <DetailRow label="Bank" styles={styles} value={supplier.bankName} />
              <DetailRow label="Account number" styles={styles} value={supplier.bankAccountNumber} />
              <DetailRow label="IFSC" styles={styles} value={supplier.bankIfscCode} />
              <DetailRow label="Notes" styles={styles} value={supplier.notes} />
            </View>
          )}
        </ScrollView>

        <BottomSheet
          onClose={() => setOpenBill(null)}
          pearlStyle
          title={openBill?.purchaseNumber || "Bill"}
          visible={Boolean(openBill)}
        >
          {openBill ? (
            <View>
              <View style={styles.sheetHead}>
                <Text style={styles.sheetDate}>{formatAppDate(openBill.purchaseDate)}</Text>
                <Text style={styles.sheetTotal}>{formatCurrency(openBill.totalAmount)}</Text>
              </View>
              {openBill.billNumber ? (
                <Text style={styles.sheetMeta}>Bill no. {openBill.billNumber}</Text>
              ) : null}
              {!openBill.isHistorical ? (
                <Text translate style={styles.sheetMeta}>This bill added stock when it was received.</Text>
              ) : null}

              {openBillLoading ? <InlineLoader /> : (
                <ScrollView style={styles.sheetItems}>
                  {openBill.items.map((item) => (
                    <View key={item.id} style={styles.sheetItem}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={styles.sheetItemName}>{item.productName || "Product"}</Text>
                        <Text style={styles.sheetItemMeta}>
                          {item.quantity} x {formatCurrency(item.purchasePrice)}
                          {item.taxPercent ? `  |  ${item.taxPercent}% tax` : ""}
                        </Text>
                      </View>
                      <Text style={styles.sheetItemTotal}>{formatCurrency(item.totalPrice)}</Text>
                    </View>
                  ))}
                  {!openBill.items.length ? (
                    <Text translate style={styles.sheetMeta}>This bill has no product lines.</Text>
                  ) : null}
                </ScrollView>
              )}

              <View style={styles.sheetSummary}>
                <SheetTotal label="Subtotal" styles={styles} value={formatCurrency(openBill.subtotalAmount)} />
                <SheetTotal label="Tax" styles={styles} value={formatCurrency(openBill.taxAmount)} />
                <SheetTotal label="Paid" styles={styles} value={formatCurrency(openBill.amountPaid)} />
                <SheetTotal label="Due" styles={styles} value={formatCurrency(openBill.amountDue)} />
              </View>
              {openBill.notes ? <Text style={styles.sheetMeta}>{openBill.notes}</Text> : null}

              <View style={styles.sheetActions}>
                {canEdit ? (
                  <TouchableOpacity
                    onPress={() => { const bill = openBill; setOpenBill(null); openBillForm(bill); }}
                    style={styles.sheetAction}
                  >
                    <Ionicons color={Colors.primaryText} name="create-outline" size={17} />
                    <Text translate style={styles.sheetActionText}>Edit</Text>
                  </TouchableOpacity>
                ) : null}
                {/* Only a bill the server marks historical can be deleted: one
                    that moved stock would leave the ledger wrong. */}
                {canDelete && openBill.isHistorical ? (
                  <TouchableOpacity onPress={() => confirmDelete(openBill)} style={styles.sheetAction}>
                    <Ionicons color={Colors.error} name="trash-outline" size={17} />
                    <Text translate style={[styles.sheetActionText, { color: Colors.error }]}>Delete</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}
        </BottomSheet>
      </SafeAreaView>
    </PearlBackground>
  );
}

/**
 * Label left, figure right. Three of these side by side as cards left each one
 * about a third of the screen, which is not enough for a real currency amount
 * at a large system font scale — both money cards ellipsized to "AED 34,6…".
 */
function SummaryRow({ label, last, styles, tone, value }: { label: string; last?: boolean; styles: Styles; tone?: "warn"; value: string }) {
  return (
    <View style={[styles.summaryRow, last && styles.summaryRowLast]}>
      <Text translate style={styles.summaryLabel}>{label}</Text>
      <Text numberOfLines={1} style={[styles.summaryValue, tone === "warn" && styles.summaryWarn]}>{value}</Text>
    </View>
  );
}

function DetailRow({ label, styles, value }: { label: string; styles: Styles; value: string | null | undefined }) {
  return (
    <View style={styles.detailRow}>
      <Text translate style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || "—"}</Text>
    </View>
  );
}

function SheetTotal({ label, styles, value }: { label: string; styles: Styles; value: string }) {
  return (
    <View style={styles.sheetTotalRow}>
      <Text translate style={styles.sheetTotalLabel}>{label}</Text>
      <Text style={styles.sheetTotalValue}>{value}</Text>
    </View>
  );
}

function BillRow({ bill, onPress, styles }: { bill: SupplierBill; onPress: () => void; styles: Styles }) {
  return (
    <TouchableOpacity activeOpacity={0.84} onPress={onPress} style={styles.billCard}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={styles.billHead}>
          <Text numberOfLines={1} style={styles.billNumber}>{bill.purchaseNumber || bill.billNumber || "Bill"}</Text>
          {bill.isHistorical ? (
            <View style={styles.pastBadge}><Text translate style={styles.pastBadgeText}>Past bill</Text></View>
          ) : null}
        </View>
        <Text style={styles.billMeta}>
          {formatAppDate(bill.purchaseDate)}
          {bill.itemCount ? `  |  ${bill.itemCount} item${bill.itemCount === 1 ? "" : "s"}` : ""}
        </Text>
      </View>
      <View style={styles.billAmounts}>
        <Text style={styles.billTotal}>{formatCurrency(bill.totalAmount)}</Text>
        {bill.amountDue > 0 ? (
          <Text style={styles.billDue}>{formatCurrency(bill.amountDue)} due</Text>
        ) : (
          <Text translate style={styles.billPaid}>Paid</Text>
        )}
      </View>
    </TouchableOpacity>
  );
}

type Styles = ReturnType<typeof createStyles>;

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  addBill: {
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 18,
    paddingVertical: 14,
  },
  addBillText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  billAmounts: { alignItems: "flex-end" },
  billCard: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
    padding: 14,
  },
  billDue: { color: Colors.error, fontSize: 12, fontWeight: "600", marginTop: 3 },
  billHead: { alignItems: "center", flexDirection: "row", gap: 8 },
  billMeta: { color: Colors.text2, fontSize: 12.5, marginTop: 4 },
  billNumber: { color: Colors.heading, flexShrink: 1, fontSize: 14.5, fontWeight: "700" },
  billPaid: { color: Colors.success, fontSize: 12, fontWeight: "600", marginTop: 3 },
  billTotal: { color: Colors.heading, fontSize: 14.5, fontWeight: "800" },
  content: { paddingBottom: 40, paddingHorizontal: 20 },
  detailLabel: { color: Colors.text2, fontSize: 12.5, width: 140 },
  detailRow: {
    borderBottomColor: Colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingVertical: 12,
  },
  detailValue: { color: Colors.heading, flex: 1, fontSize: 13.5, fontWeight: "600" },
  headerButton: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.full,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  loadMore: { alignItems: "center", paddingVertical: 12 },
  loadMoreText: { color: Colors.primaryText, fontSize: 13.5, fontWeight: "700" },
  noteBanner: {
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.md,
    color: Colors.heading,
    fontSize: 12.5,
    padding: 12,
  },
  pastBadge: { backgroundColor: Colors.bg2, borderRadius: Radius.full, paddingHorizontal: 8, paddingVertical: 2 },
  pastBadgeText: { color: Colors.text2, fontSize: 10.5, fontWeight: "700" },
  safeArea: { flex: 1 },
  sheetAction: { alignItems: "center", flexDirection: "row", gap: 7, paddingVertical: 10 },
  sheetActionText: { color: Colors.primaryText, fontSize: 14, fontWeight: "700" },
  sheetActions: { flexDirection: "row", gap: 22, marginTop: 10 },
  sheetDate: { color: Colors.text2, fontSize: 13 },
  sheetHead: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  sheetItem: {
    alignItems: "center",
    borderBottomColor: Colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 12,
    paddingVertical: 11,
  },
  sheetItemMeta: { color: Colors.text2, fontSize: 12, marginTop: 2 },
  sheetItemName: { color: Colors.heading, fontSize: 13.5, fontWeight: "600" },
  sheetItemTotal: { color: Colors.heading, fontSize: 13.5, fontWeight: "700" },
  sheetItems: { marginTop: 12, maxHeight: 260 },
  sheetMeta: { color: Colors.text2, fontSize: 12.5, marginTop: 6 },
  sheetSummary: { borderTopColor: Colors.border, borderTopWidth: 1, marginTop: 12, paddingTop: 10 },
  sheetTotal: { color: Colors.heading, fontSize: 17, fontWeight: "800" },
  sheetTotalLabel: { color: Colors.text2, fontSize: 12.5 },
  sheetTotalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  sheetTotalValue: { color: Colors.heading, fontSize: 13, fontWeight: "700" },
  summaryCard: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginBottom: 16,
    paddingHorizontal: 16,
  },
  summaryLabel: { color: Colors.text2, flexShrink: 0, fontSize: 13 },
  summaryRow: {
    alignItems: "center",
    borderBottomColor: Colors.border,
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
    paddingVertical: 13,
  },
  summaryRowLast: { borderBottomWidth: 0 },
  summaryValue: { color: Colors.heading, flexShrink: 1, fontSize: 15, fontWeight: "800", textAlign: "right" },
  summaryWarn: { color: Colors.error },
  tabBody: { marginTop: 16 },
});
