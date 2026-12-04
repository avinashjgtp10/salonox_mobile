import { useEffect, useMemo, useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { AppStatusBar } from "@/components/ui/AppStatusBar";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { PearlBackground } from "@/components/auth/pearl/PearlBackground";
import { GlassButton, PrimaryButton } from "@/components/auth/pearl/Buttons";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { DateField } from "@/components/ui/DateField";
import { StickyFooterLayout } from "@/components/ui/StickyFooterLayout";
import { InlineLoader } from "@/components/ui/StateViews";
import { StaffHeader } from "@/features/staff/components/StaffPearl";
import { ProductPickerSheet, type PickedProduct } from "@/features/suppliers/components/ProductPickerSheet";
import { useAppToast } from "@/hooks/useAppToast";
import { usePermissions } from "@/hooks/usePermissions";
import { getApiErrorMessage } from "@/services/api";
import { supplierService } from "@/services/supplier.service";
import { Radius } from "@/theme/metrics";
import type { PastBillItemPayload } from "@/types/supplier";
import { formatCurrency } from "@/utils/currency";

type BillLine = {
  key: string;
  /** The stored row id, when editing a bill that already moved stock. */
  itemId?: string;
  product: PickedProduct | null;
  purchasePrice: string;
  quantity: string;
  taxPercent: string;
};

const emptyLine = (): BillLine => ({
  key: Math.random().toString(36).slice(2),
  product: null,
  purchasePrice: "",
  quantity: "",
  taxPercent: "",
});

/** qty x price x (1 + tax%/100), to the cent — the same formula the server uses, so the form and the saved bill agree. */
const lineTotalOf = (quantity: number, price: number, taxPercent: number) =>
  Math.round(quantity * price * (1 + (Number.isFinite(taxPercent) ? taxPercent : 0) / 100) * 100) / 100;

/**
 * Add / Edit a past supplier bill.
 *
 * "Past bill" means recorded for the books only: the endpoint behind this never
 * touches product stock, stock history or the stock ledger, which is why it is
 * separate from receiving a delivery. A bill that *did* move stock can still be
 * opened here — the server marks it, and then its products and quantities are
 * locked so stock and the ledger stay correct, leaving price, tax, date, bill
 * number and notes editable.
 */
export function PastBillFormScreen({ billId, supplierId, supplierName }: {
  billId?: string;
  supplierId: string;
  supplierName: string;
}) {
  "use no memo";
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const toast = useAppToast();
  const { can } = usePermissions();
  const canSave = can("edit_suppliers");

  const isEdit = Boolean(billId);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [billDate, setBillDate] = useState("");
  const [billNumber, setBillNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<BillLine[]>([emptyLine()]);
  // Set by the server, not guessed here: a bill that already added stock keeps
  // its products and quantities.
  const [stockLocked, setStockLocked] = useState(false);
  const [pickerFor, setPickerFor] = useState<string | null>(null);

  useEffect(() => {
    if (!billId) return;
    let active = true;
    setLoading(true);
    supplierService.bill(billId)
      .then((bill) => {
        if (!active) return;
        setStockLocked(!bill.isHistorical);
        setBillDate(bill.purchaseDate ?? "");
        setBillNumber(bill.billNumber ?? "");
        setNotes(bill.notes ?? "");
        setLines(bill.items.length
          ? bill.items.map((item) => ({
              itemId: item.id,
              key: item.id,
              product: { id: item.productId, name: item.productName, supplyPrice: null },
              purchasePrice: String(item.purchasePrice),
              quantity: String(item.quantity),
              taxPercent: item.taxPercent ? String(item.taxPercent) : "",
            }))
          : [emptyLine()]);
      })
      .catch((caught) => { if (active) setError(getApiErrorMessage(caught)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [billId]);

  const patchLine = (key: string, patch: Partial<BillLine>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const removeLine = (key: string) =>
    setLines((current) => (current.length > 1 ? current.filter((line) => line.key !== key) : current));

  const lineIsValid = (line: BillLine) => {
    const quantity = parseFloat(line.quantity);
    const price = parseFloat(line.purchasePrice);
    const tax = line.taxPercent.trim() === "" ? 0 : parseFloat(line.taxPercent);
    return Boolean(line.product)
      // A bill that moved stock can hold a fractional quantity it was received
      // with; a new past bill is whole units, as on the web.
      && (stockLocked ? Number.isFinite(quantity) : Number.isInteger(quantity))
      && quantity > 0
      && Number.isFinite(price) && price >= 0
      && Number.isFinite(tax) && tax >= 0 && tax <= 100;
  };

  const validLines = lines.filter(lineIsValid);
  // A line the user started but did not finish is flagged, never silently dropped.
  const hasIncompleteLine = lines.some((line) => Boolean(line.product) && !lineIsValid(line));
  const totalAmount = validLines.reduce(
    (sum, line) => sum + lineTotalOf(parseFloat(line.quantity), parseFloat(line.purchasePrice), parseFloat(line.taxPercent || "0")),
    0,
  );
  const canSubmit = Boolean(billDate) && validLines.length > 0 && !hasIncompleteLine;

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    if (!canSubmit || saving || !canSave) return;

    const items: PastBillItemPayload[] = validLines.map((line) => ({
      ...(stockLocked && line.itemId ? { id: line.itemId } : {}),
      product_id: line.product!.id,
      purchase_price: parseFloat(line.purchasePrice),
      quantity: parseFloat(line.quantity),
      tax_percent: parseFloat(line.taxPercent || "0"),
    }));
    const payload = {
      bill_number: billNumber.trim() || null,
      items,
      notes: notes.trim() || null,
      purchase_date: billDate,
      supplier_id: supplierId,
    };

    setSaving(true);
    try {
      if (billId) {
        await supplierService.updatePastBill(billId, payload);
        toast.showSuccess("Bill updated.");
      } else {
        await supplierService.createPastBill(payload);
        toast.showSuccess("Bill saved.");
      }
      router.back();
    } catch (caught) {
      setError(getApiErrorMessage(caught));
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <PearlBackground>
        <SafeAreaView edges={["top"]} style={styles.safeArea}>
          <AppStatusBar />
          <StaffHeader onBack={() => router.back()} subtitle={supplierName} title="Edit bill" />
          <InlineLoader label="Loading bill" />
        </SafeAreaView>
      </PearlBackground>
    );
  }

  return (
    <PearlBackground>
      <SafeAreaView edges={["top"]} style={styles.safeArea}>
        <AppStatusBar />
        <StickyFooterLayout
          contentContainerStyle={styles.content}
          footer={
            <>
              <GlassButton onPress={() => router.back()} style={styles.footerButton} title="Cancel" />
              <PrimaryButton
                disabled={saving || !canSave}
                loading={saving}
                onPress={() => void submit()}
                style={styles.footerButton}
                title={isEdit ? "Save changes" : "Save bill"}
              />
            </>
          }
          header={
            <StaffHeader
              onBack={() => router.back()}
              subtitle={supplierName}
              title={isEdit ? (stockLocked ? "Edit bill" : "Edit past bill") : "Add past bill"}
            />
          }
        >
          {!canSave ? (
            <Text translate style={styles.noteBanner}>
              You do not have permission to record supplier bills. Ask your salon owner to enable it in Settings.
            </Text>
          ) : null}
          {stockLocked ? (
            <Text translate style={styles.noteBanner}>
              This bill already added stock, so its products and quantities cannot be changed. Price, tax, date, bill number and notes still can.
            </Text>
          ) : (
            <Text translate style={styles.hintBanner}>
              A past bill is recorded for the books only. It does not change stock levels.
            </Text>
          )}

          <View style={styles.field}>
            <DateField
              label="Bill date"
              onChange={setBillDate}
              pearlStyle
              placeholder="Select the date on the bill"
              value={billDate}
            />
            {submitted && !billDate ? <Text translate style={styles.errorText}>Pick the date on the bill.</Text> : null}
          </View>

          <View style={styles.field}>
            <Text translate style={styles.label}>Bill number</Text>
            <TextInput
              autoCapitalize="characters"
              onChangeText={setBillNumber}
              placeholder="Optional"
              placeholderTextColor={Colors.placeholder}
              style={styles.input}
              value={billNumber}
            />
          </View>

          <Text translate style={styles.section}>Products</Text>
          {lines.map((line, index) => {
            const invalid = submitted && Boolean(line.product) && !lineIsValid(line);
            const quantity = parseFloat(line.quantity);
            const price = parseFloat(line.purchasePrice);
            const tax = parseFloat(line.taxPercent || "0");
            const lineTotal = lineIsValid(line) ? lineTotalOf(quantity, price, tax) : 0;
            return (
              <View key={line.key} style={[styles.lineCard, invalid && styles.lineCardError]}>
                <View style={styles.lineHead}>
                  <Text style={styles.lineIndex}>Item {index + 1}</Text>
                  {!stockLocked && lines.length > 1 ? (
                    <TouchableOpacity accessibilityLabel="Remove this item" hitSlop={8} onPress={() => removeLine(line.key)}>
                      <Ionicons color={Colors.error} name="trash-outline" size={17} />
                    </TouchableOpacity>
                  ) : null}
                </View>

                <TouchableOpacity
                  disabled={stockLocked}
                  onPress={() => setPickerFor(line.key)}
                  style={[styles.productButton, stockLocked && styles.disabledField]}
                >
                  <Text numberOfLines={1} style={line.product ? styles.productName : styles.productPlaceholder}>
                    {line.product?.name ?? "Select a product"}
                  </Text>
                  {!stockLocked ? <Ionicons color={Colors.text2} name="chevron-down" size={16} /> : null}
                </TouchableOpacity>

                <View style={styles.lineRow}>
                  <View style={styles.lineCell}>
                    <Text translate style={styles.lineLabel}>Qty</Text>
                    <TextInput
                      editable={!stockLocked}
                      keyboardType="numeric"
                      onChangeText={(value) => patchLine(line.key, { quantity: value })}
                      placeholder="0"
                      placeholderTextColor={Colors.placeholder}
                      style={[styles.input, stockLocked && styles.disabledField]}
                      value={line.quantity}
                    />
                  </View>
                  <View style={styles.lineCell}>
                    <Text translate style={styles.lineLabel}>Price</Text>
                    <TextInput
                      keyboardType="numeric"
                      onChangeText={(value) => patchLine(line.key, { purchasePrice: value })}
                      placeholder="0.00"
                      placeholderTextColor={Colors.placeholder}
                      style={styles.input}
                      value={line.purchasePrice}
                    />
                  </View>
                  <View style={styles.lineCell}>
                    <Text translate style={styles.lineLabel}>Tax %</Text>
                    <TextInput
                      keyboardType="numeric"
                      onChangeText={(value) => patchLine(line.key, { taxPercent: value })}
                      placeholder="0"
                      placeholderTextColor={Colors.placeholder}
                      style={styles.input}
                      value={line.taxPercent}
                    />
                  </View>
                </View>
                <Text style={styles.lineTotal}>{formatCurrency(lineTotal)}</Text>
              </View>
            );
          })}

          {!stockLocked ? (
            <TouchableOpacity onPress={() => setLines((current) => [...current, emptyLine()])} style={styles.addLine}>
              <Ionicons color={Colors.primaryText} name="add-circle-outline" size={18} />
              <Text translate style={styles.addLineText}>Add another product</Text>
            </TouchableOpacity>
          ) : null}

          {submitted && hasIncompleteLine ? (
            <Text translate style={styles.errorText}>Finish or remove the incomplete item above.</Text>
          ) : null}
          {submitted && !validLines.length ? (
            <Text translate style={styles.errorText}>Add at least one product to the bill.</Text>
          ) : null}

          <View style={styles.field}>
            <Text translate style={styles.label}>Notes</Text>
            <TextInput
              multiline
              onChangeText={setNotes}
              placeholder="Optional"
              placeholderTextColor={Colors.placeholder}
              style={[styles.input, styles.inputMultiline]}
              value={notes}
            />
          </View>

          <View style={styles.totalRow}>
            <Text translate style={styles.totalLabel}>Total amount</Text>
            <Text style={styles.totalValue}>{formatCurrency(totalAmount)}</Text>
          </View>

          {error ? <Text translate style={styles.errorBanner}>{error}</Text> : null}
        </StickyFooterLayout>

        <ProductPickerSheet
          onClose={() => setPickerFor(null)}
          onSelect={(product) => {
            if (!pickerFor) return;
            patchLine(pickerFor, {
              product,
              // Pre-fill the price from the catalog's supply price, as the web does.
              ...(product.supplyPrice ? { purchasePrice: String(product.supplyPrice) } : {}),
            });
          }}
          visible={Boolean(pickerFor)}
        />
      </SafeAreaView>
    </PearlBackground>
  );
}

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  addLine: { alignItems: "center", flexDirection: "row", gap: 7, marginTop: 12, paddingVertical: 8 },
  addLineText: { color: Colors.primaryText, fontSize: 14, fontWeight: "700" },
  content: { paddingBottom: 24, paddingHorizontal: 20 },
  disabledField: { opacity: 0.6 },
  errorBanner: {
    backgroundColor: Colors.errorBg,
    borderRadius: Radius.md,
    color: Colors.error,
    fontSize: 13,
    marginTop: 14,
    padding: 12,
  },
  errorText: { color: Colors.error, fontSize: 12, marginTop: 6 },
  field: { marginTop: 16 },
  footerButton: { flex: 1 },
  hintBanner: { color: Colors.text2, fontSize: 12.5, marginTop: 12 },
  input: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    color: Colors.heading,
    fontSize: 14.5,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inputMultiline: { minHeight: 84, textAlignVertical: "top" },
  label: { color: Colors.heading, fontSize: 13, fontWeight: "700", marginBottom: 8 },
  lineCard: {
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    marginTop: 12,
    padding: 14,
  },
  lineCardError: { borderColor: Colors.error },
  lineCell: { flex: 1 },
  lineHead: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 10 },
  lineIndex: { color: Colors.text2, fontSize: 12, fontWeight: "700" },
  lineLabel: { color: Colors.text2, fontSize: 11.5, marginBottom: 5 },
  lineRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  lineTotal: { color: Colors.heading, fontSize: 13.5, fontWeight: "700", marginTop: 10, textAlign: "right" },
  noteBanner: {
    backgroundColor: Colors.warningBg,
    borderRadius: Radius.md,
    color: Colors.heading,
    fontSize: 12.5,
    marginTop: 12,
    padding: 12,
  },
  productButton: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    justifyContent: "space-between",
    minHeight: 46,
    paddingHorizontal: 12,
  },
  productName: { color: Colors.heading, flex: 1, fontSize: 14, fontWeight: "600" },
  productPlaceholder: { color: Colors.placeholder, flex: 1, fontSize: 14 },
  safeArea: { flex: 1 },
  section: { color: Colors.heading, fontSize: 15, fontWeight: "800", marginTop: 26 },
  totalLabel: { color: Colors.heading, fontSize: 14, fontWeight: "700" },
  totalRow: {
    alignItems: "center",
    borderTopColor: Colors.border,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 22,
    paddingTop: 14,
  },
  totalValue: { color: Colors.heading, fontSize: 17, fontWeight: "800" },
});
