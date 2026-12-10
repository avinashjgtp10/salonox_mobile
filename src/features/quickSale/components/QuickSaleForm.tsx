import { currencyLabel } from "@/utils/currency";
import { useRegionalPreferences } from "@/localization/preferences";
import { useTaxName } from "@/hooks/useTaxName";
import { NoteBox } from "@/components/pearl/Page";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ionicons } from "@expo/vector-icons";
import { FlatList, Keyboard, Pressable, ScrollView, View } from "react-native";
import { AppDatePickerModal } from "@/components/ui/AppDatePickerModal";
import { formatAppDate } from "@/utils/dateTime";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { itemTimeLabel, localItemTime } from "../utils/itemTime";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { KeyboardAwareForm, type KeyboardAwareFormHandle } from "@/components/ui/KeyboardAwareForm";
import { ClientSearchField } from "./ClientSearchField";
import { HomeServiceSection, type HomeServiceState } from "./HomeServiceSection";
import { ClientSummaryCard } from "./ClientSummaryCard";
import { StaffPickerSheet } from "./StaffPickerSheet";
import type { ClientListItem } from "@/types/client";
import type { CheckoutSheetProps } from "./checkout/types";
import type { useCart } from "../hooks/useCart";
import { getPackageCoveredQuantity } from "../utils/packageCoverage";
import { isMissingStaff, requiresStaff } from "../utils/staffRequirement";
import { buildPricingLine } from "../utils/calculations";
import { formatCurrency, parseAmount } from "../utils/money";
import type { CatalogTab } from "../constants";
import { themedStyles } from "@/components/auth/pearl/themedStyles";
import { themedTokens } from "@/components/auth/pearl/themedStyles";

// Visual tokens from the supplied Quick Sale reference. Shared with the
// appointment booking form so its client and item sections match.
export const c = themedTokens((p) => ({ bg: "transparent", card: p.glass, line: p.glassBorder, fg: p.ink, muted: p.muted, plum: p.accentDeep, soft: p.accentTint }));
export const types: Record<string, { label: string; color: string; bg: string }> = {
  service: { label: "Service", color: "#6D4DE0", bg: "#ECE9FB" },
  product: { label: "Product", color: "#2F64E6", bg: "#E3ECFF" },
  package: { label: "Package", color: "#B87A00", bg: "#FDF0C8" },
  membership: { label: "Membership", color: "#178A5C", bg: "#DFF4EA" },
};
type Props = { totals: CheckoutSheetProps["totals"] } & Pick<CheckoutSheetProps, "selectedClient" | "redemptions" | "staffOptions" | "onSetQuantity" | "onRemoveItem" | "productStockErrors" | "renderInline"> & {
  cart: ReturnType<typeof useCart>;
  saleDate?: string;
  onChangeSaleDate?: (date: string) => void;
  /** Opens the new-client form. */
  onAddClient: (prefill?: string) => void;
  /** Drops the chosen client so another can be searched. */
  onClearClient: () => void;
  onSelectClient: (client: ClientListItem) => void;
  notes: string;
  onChangeNotes: (value: string) => void;
  onAdd: (tab: CatalogTab) => void;
  /** Opens the selected client's Date of Birth / Anniversary editor. */
  onEditClientDates?: () => void;
  /** Opens the selected client's profile; omitted where it can't open (Calendar pop-up). */
  onViewClientHistory?: () => void;
  packageBanner?: ReactNode;
  pricingError?: string | null;
  isPricingLoading?: boolean;
  defaultTime?: string;
  /** Set after Save Pending is tried with a line that still has no staff. */
  showStaffErrors?: boolean;
  /** Omitted when the salon does not offer Home Service: the block is then absent entirely. */
  homeService?: HomeServiceState & {
    onToggle: (next: boolean) => void;
    onAddressChange: (address: string) => void;
    onTravelMinutesChange: (minutes: number | null) => void;
    loadingAddress?: boolean;
  };
};

export function Section({ title, children, aside }: { title?: string; children: ReactNode; aside?: ReactNode }) {
  "use no memo";
  useRegionalPreferences();
  return <View style={s.section}>{title || aside ? <View style={s.row}><Text translate style={s.title}>{title}</Text>{aside}</View> : null}{children}</View>;
}

export function QuickSaleForm(p: Props) {
  "use no memo";
  useRegionalPreferences();
  const taxName = useTaxName();
  const form = useRef<KeyboardAwareFormHandle>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [staffLine, setStaffLine] = useState<string | null>(null);
  const [timeLine, setTimeLine] = useState<string | null>(null);
  const defaultTime = useRef(p.defaultTime ?? localItemTime(new Date().toISOString()) ?? "09:00").current;
  const selectedTime = p.cart.items.find(item => item.lineId === timeLine)?.startTime ?? defaultTime;
  const times = Array.from(new Set([...Array.from({ length: 96 }, (_, index) => `${String(Math.floor(index / 4)).padStart(2, "0")}:${String(index % 4 * 15).padStart(2, "0")}`), selectedTime])).sort();
  // Both fields are persisted in the existing sale notes field, including drafts.
  const parts = /^Staff alert:\n([\s\S]*?)\n\nNotes:(?:\n([\s\S]*))?$/.exec(p.notes);
  const alert = parts?.[1] ?? "";
  const notes = parts ? parts[2] ?? "" : p.notes;
  // Web parity: a save blocked by a line with no staff scrolls that line into
  // view, so the flagged dropdown is never left off screen.
  const firstMissingStaffLineId = p.cart.items.find(isMissingStaff)?.lineId ?? null;
  const firstMissingStaffRow = useRef<View | null>(null);
  useEffect(() => {
    if (p.showStaffErrors && firstMissingStaffLineId) form.current?.revealField(firstMissingStaffRow.current);
  }, [firstMissingStaffLineId, p.showStaffErrors]);
  const changeNotes = (nextAlert: string, nextNotes: string) => p.onChangeNotes(nextAlert ? `Staff alert:\n${nextAlert}\n\nNotes:\n${nextNotes}` : nextNotes);
  const field = (label: string, value: string, onChange: (value: string) => void, numeric = false, multiline = false) => (
    <FormField key={label} label={label} value={value} onChange={onChange} numeric={numeric} multiline={multiline} reveal={node => form.current?.revealField(node)} />
  );
  const dateButton = p.saleDate && p.onChangeSaleDate ? <Pressable accessibilityRole="button" accessibilityLabel="Choose Quick Sale date" onPress={() => { Keyboard.dismiss(); setDatePickerOpen(true); }} style={s.dateButton}>
    <Ionicons name="calendar-outline" size={17} color={c.plum} /><Text style={s.link}>{formatAppDate(p.saleDate)}</Text>
  </Pressable> : null;
  return <>
    <KeyboardAwareForm ref={form}>
      <View style={s.page}>
        <Section title={p.selectedClient.id ? undefined : "Client"}>
          {p.selectedClient.id ? (
            <ClientSummaryCard key={p.selectedClient.id}
              clientId={p.selectedClient.id}
              initials={p.selectedClient.initials}
              membership={p.selectedClient.membership}
              name={p.selectedClient.name}
              onChange={p.onClearClient}
              onEditDates={p.onEditClientDates}
              onViewHistory={p.onViewClientHistory}
              phone={p.selectedClient.phone}
            />
          ) : (
            <ClientSearchField pearlStyle onAddClient={p.onAddClient} onSelect={p.onSelectClient} trailingAction={dateButton} />
          )}
          {p.selectedClient.id ? dateButton : null}
        </Section>
        {/* Before the cart, as on the web: the answer here decides which
            services can be added and at which price. */}
        {p.homeService ? <HomeServiceSection {...p.homeService} /> : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.addRow}>
            {([['services', 'Services'], ['products', 'Products'], ['packages', 'Packages'], ['membership', 'Membership']] as const).map(([tab, label]) => <Pressable key={tab} accessibilityRole="button" onPress={() => p.onAdd(tab)} style={s.add}><Text translate style={s.addText}>{label}</Text></Pressable>)}
          </ScrollView>
        <Section title={`Cart \u00b7 ${p.cart.itemCount} ${p.cart.itemCount === 1 ? "item" : "items"}`} aside={<Pressable onPress={() => p.onAdd("services")}><Text translate style={s.link}>+ Add item</Text></Pressable>}>
          {p.showStaffErrors && p.cart.items.some(isMissingStaff) ? <Text translate style={s.error}>Assign staff to every item before saving.</Text> : null}
          {!p.cart.items.length ? <View style={s.empty}><Ionicons name="bag-outline" size={26} color={c.plum}/><Text translate style={s.name}>No items added yet</Text><Text translate style={s.muted}>Add a service, product, package or membership.</Text></View> : null}
          {p.cart.items.map(item => {
            const type = types[item.itemType] ?? types.service;
            return <View key={item.lineId} collapsable={false} ref={item.lineId === firstMissingStaffLineId ? firstMissingStaffRow : undefined} style={s.lineCard}>
              <View style={[s.lineTop, { backgroundColor: type.bg }]}><Text translate style={[s.tag, {color: type.color}]}>{type.label}</Text><Pressable accessibilityLabel={`Remove ${item.name}`} onPress={() => p.onRemoveItem(item.lineId)} hitSlop={10}><Ionicons name="close" size={20} color="#E5484D"/></Pressable></View>
              <View style={s.lineBody}><Text style={s.name}>{item.name}</Text>
                <Text style={s.muted}>{formatCurrency(item.unitPrice)}{item.quantity > 1 ? ' each' : ''}{item.unitSize ? ` · ${item.unitSize}` : ''}{item.duration ? ` · ${item.duration}` : ''}</Text>
                <View style={s.staffRow}>
                  <View style={s.staffField}><Text translate style={s.label}>Staff{requiresStaff(item) ? " *" : ""}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Select staff for ${item.name}`} accessibilityHint="Assigns staff to this item only" onPress={() => { Keyboard.dismiss(); setStaffLine(item.lineId); }} style={[s.staffSelect, isMissingStaff(item) && (p.showStaffErrors ? s.staffError : s.staffRequired)]}>
                    <Ionicons name="person-outline" size={16} color={c.plum} />
                    <Text numberOfLines={1} style={[s.staffName, !item.staffId && s.link]}>{item.staffName || 'Select staff'}</Text>
                    {item.staffId
                      ? <Pressable accessibilityRole="button" accessibilityLabel={`Clear staff for ${item.name}`} hitSlop={10} onPress={() => p.cart.setStaff(item.lineId, null, null)}><Ionicons name="close" size={16} color={c.plum} /></Pressable>
                      : <Ionicons name="chevron-down" size={16} color={c.plum} />}
                  </Pressable>
                  {p.showStaffErrors && isMissingStaff(item) ? <Text translate style={s.error}>Select staff</Text> : null}</View>
                  <View style={s.timeField}><Text translate style={s.label}>Time</Text><Pressable accessibilityRole="button" accessibilityLabel={`Select time for ${item.name}`} onPress={() => { Keyboard.dismiss(); setTimeLine(item.lineId); }} style={s.timeSelect}><Text numberOfLines={1} style={s.timeText}>{itemTimeLabel(item.startTime ?? defaultTime)}</Text><Ionicons name="chevron-down" size={16} color={c.plum} /></Pressable></View>
                </View>
                {getPackageCoveredQuantity(item) > 0 ? <Text translate style={s.link}>Package coverage applied</Text> : null}
                <View style={s.row}>
                  <View style={s.stepper}><Pressable accessibilityLabel={`Decrease ${item.name}`} style={s.step} onPress={() => item.quantity === 1 ? p.onRemoveItem(item.lineId) : p.onSetQuantity(item.lineId, item.quantity - 1)}><Text translate style={s.name}>−</Text></Pressable><Text style={s.name}>{item.quantity}</Text><Pressable accessibilityLabel={`Increase ${item.name}`} style={s.step} onPress={() => p.onSetQuantity(item.lineId, item.quantity + 1)}><Text translate style={s.name}>+</Text></Pressable></View>
                  <Pressable onPress={() => setEditing(editing === item.lineId ? null : item.lineId)}><Text translate style={s.link}>{editing === item.lineId ? 'Done' : 'Edit'}</Text></Pressable>
                  <Text style={s.total}>{formatCurrency(buildPricingLine(item).total ?? 0)}</Text>
                </View>
                {p.productStockErrors[item.lineId] ? <Text style={s.error}>{p.productStockErrors[item.lineId]}</Text> : null}
                {editing === item.lineId ? <View style={s.editor}>
                  <View style={s.row}>
                    {field(currencyLabel("Price (₹)"), String(item.unitPrice), value => p.cart.setPrice(item.lineId, parseAmount(value)), true)}
                    <View style={s.field}>
                      <View style={s.discountHeader}>
                        <Text translate style={s.label}>Discount</Text>
                        {/* The same discount said two ways. The web takes service
                            rows as a percentage only; cash was already here, so
                            both are offered rather than taking one away. */}
                        <View style={s.discountModes}>
                          {([["amount", currencyLabel("₹")], ["percent", "%"]] as const).map(([mode, modeLabel]) => {
                            const active = (item.discountPercent !== undefined) === (mode === "percent");
                            return <Pressable key={mode} accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                              accessibilityLabel={mode === "percent" ? `Discount ${item.name} by percentage` : `Discount ${item.name} by amount`}
                              onPress={() => mode === "percent"
                                ? p.cart.setDiscountPercent(item.lineId, discountPercentOf(item))
                                : p.cart.setDiscount(item.lineId, item.discountAmount)}
                              style={[s.discountMode, active && s.discountModeOn]}>
                              <Text style={[s.discountModeText, active && s.discountModeTextOn]}>{modeLabel}</Text>
                            </Pressable>;
                          })}
                        </View>
                      </View>
                      <DiscountInput
                        key={item.discountPercent === undefined ? "amount" : "percent"}
                        item={item}
                        onChange={value => item.discountPercent === undefined
                          ? p.cart.setDiscount(item.lineId, parseAmount(value))
                          : p.cart.setDiscountPercent(item.lineId, Math.min(100, parseAmount(value)))}
                        reveal={node => form.current?.revealField(node)}
                      />
                      {item.discountPercent !== undefined && item.discountAmount > 0
                        ? <Text style={s.muted}>{`− ${formatCurrency(item.discountAmount)}`}</Text>
                        : null}
                    </View>
                  </View>
                </View> : null}
              </View>
            </View>;
          })}

          {p.packageBanner}
          {p.pricingError ? <Text style={s.error}>{p.pricingError}</Text> : p.isPricingLoading ? <Text translate style={s.muted}>Updating total…</Text> : null}
        </Section>
        <Section>
          {[["Subtotal", p.totals.subtotal], ...(p.totals.appliedMembershipDiscount ? [["Member discount", -p.totals.appliedMembershipDiscount]] : []), ...(p.totals.overallDiscount ? [["Discount", -p.totals.overallDiscount]] : []), [taxName, p.totals.taxAmount], ["Total", p.totals.grandTotal]].map(([label, amount]) => <View key={String(label)} style={s.row}><Text translate style={label === "Total" ? s.totalLabel : s.muted}>{label}</Text><Text style={label === "Total" ? s.total : s.name}>{formatCurrency(Number(amount))}</Text></View>)}
        </Section>
        <Section title="Alert assigned staff">
          {field('Staff alert', alert, value => changeNotes(value, notes), false, true)}
          {field('Notes', notes, value => changeNotes(alert, value), false, true)}
        </Section>
        <NoteBox><Text translate style={{ fontWeight: "700" }}>Save as pending</Text> keeps the bill open to collect later. <Text translate style={{ fontWeight: "700" }}>Checkout</Text> collects payment now.</NoteBox>
      </View>
    </KeyboardAwareForm>
    <AppDatePickerModal renderInline={p.renderInline} title="Quick Sale date" subtitle="Choose the date for this Quick Sale." visible={datePickerOpen} value={p.saleDate ?? null}
      onChange={(date) => p.onChangeSaleDate?.(date)} onClose={() => setDatePickerOpen(false)} />
    <StaffPickerSheet visible={Boolean(staffLine)} title="Select staff for this item" subtitle={p.cart.items.find(item => item.lineId === staffLine)?.name} renderInline={p.renderInline} staff={p.staffOptions} selectedStaffId={p.cart.items.find(item => item.lineId === staffLine)?.staffId ?? null} onClose={() => setStaffLine(null)} onSelect={id => { const staff = p.staffOptions.find(item => item.id === id); if(staffLine) p.cart.setStaff(staffLine, staff?.id ?? null, staff?.name ?? null); setStaffLine(null); }}/>
    <BottomSheet visible={Boolean(timeLine)} title="Select time" subtitle={p.cart.items.find(item => item.lineId === timeLine)?.name} onClose={() => setTimeLine(null)} renderInline={p.renderInline} scrollable={false}>
      <FlatList style={{ height: 320 }} data={times} keyExtractor={time => time} initialScrollIndex={Math.max(0, times.indexOf(selectedTime) - 2)} getItemLayout={(_, index) => ({ length: 48, offset: 48 * index, index })} renderItem={({ item: time }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: time === selectedTime }} onPress={() => { if (timeLine) p.cart.setTime(timeLine, time); setTimeLine(null); }} style={[s.timeOption, time === selectedTime && { backgroundColor: c.soft }]}><Text style={s.name}>{itemTimeLabel(time)}</Text>{time === selectedTime && <Ionicons name="checkmark" size={20} color={c.plum} />}</Pressable>} />
    </BottomSheet>
  </>;
}

/**
 * The percentage a line's cash discount works out to, so switching ₹ → % starts
 * from the discount already given instead of resetting it to zero.
 */
function discountPercentOf(item: { discountAmount: number; quantity: number; unitPrice: number }): number {
  const gross = item.unitPrice * item.quantity;
  if (gross <= 0 || item.discountAmount <= 0) return 0;
  return Math.min(100, Math.round((item.discountAmount / gross) * 10000) / 100);
}

/**
 * The discount box itself. Its label and unit live above it in the mode
 * switch, so unlike FormField it draws no label of its own.
 */
function DiscountInput({ item, onChange, reveal }: {
  item: { discountAmount: number; discountPercent?: number; quantity: number; unitPrice: number };
  onChange: (value: string) => void;
  reveal: (node: View | null) => void;
}) {
  "use no memo";
  useRegionalPreferences();
  const ref = useRef<View>(null);
  const isPercent = item.discountPercent !== undefined;
  const value = isPercent ? String(item.discountPercent ?? 0) : String(item.discountAmount);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (!focused) setDraft(value); }, [focused, value]);
  return <View ref={ref} collapsable={false}>
    <TextInput
      accessibilityLabel={isPercent ? "Discount percentage" : "Discount amount"}
      value={focused ? draft : value}
      onChangeText={next => {
        if (!/^\d*(\.\d{0,2})?$/.test(next)) return;
        // Above 100 cannot mean anything as a share of the line, and letting it
        // be typed would hand the reducer a figure it silently clamps, so the
        // box would disagree with the money below it.
        if (isPercent && Number(next) > 100) return;
        setDraft(next);
        onChange(next);
      }}
      onFocus={() => { setDraft(value); setFocused(true); reveal(ref.current); }}
      onBlur={() => setFocused(false)}
      placeholder="0"
      placeholderTextColor={c.muted}
      keyboardType="decimal-pad"
      style={s.input}
    />
  </View>;
}

/** The bill line's inline Price / Discount input. Shared with the appointment
 * booking form so its per-line editor matches Quick Sale.
 * `reveal` is optional: a form that already scrolls focused inputs into view
 * (KeyboardAwareScrollView) needs no manual nudge. */
export function FormField({ label, value, onChange, numeric, multiline, reveal }: { label: string; value: string; onChange: (value: string) => void; numeric: boolean; multiline: boolean; reveal?: (node: View | null) => void }) {
  "use no memo";
  useRegionalPreferences();
  const ref = useRef<View>(null);
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => { if (!focused) setDraft(value); }, [focused, value]);
  return <View ref={ref} collapsable={false} style={s.field}><Text translate style={s.label}>{label}</Text><TextInput accessibilityLabel={label} value={focused ? draft : value} onChangeText={next => {
    if (numeric && !/^\d*(\.\d{0,2})?$/.test(next)) return;
    setDraft(next); onChange(next);
  }} onFocus={() => { setDraft(value); setFocused(true); reveal?.(ref.current); }} onBlur={() => setFocused(false)} placeholder={numeric ? '0' : `Add ${label.toLowerCase()}…`} placeholderTextColor={c.muted} keyboardType={numeric ? 'decimal-pad' : 'default'} multiline={multiline} textAlignVertical={multiline ? 'top' : 'center'} style={[s.input, multiline && s.multiline]}/></View>;
}

export const s = themedStyles((p) => ({
  staffField: { flex: 1, gap: 6 },
  timeField: { width: 112, gap: 6 },
  timeSelect: { minHeight: 38, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.bg },
  timeText: { flex: 1, color: c.fg, fontSize: 13, fontWeight: '600' },
  timeOption: { height: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: 10 },
  staffRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  staffSelect: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: c.line, borderRadius: 12, backgroundColor: c.bg },
  staffRequired: { borderColor: c.plum },
  staffError: { borderColor: '#E5484D' },
  staffName: { flex: 1, color: c.fg, fontSize: 14, fontWeight: '600' },
  dateButton: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: p.glass, alignSelf: "flex-start" },
  page: { padding:16, paddingBottom:130, gap:14, backgroundColor:c.bg },
  section: { backgroundColor:c.card, borderWidth:1, borderColor:c.line, borderRadius:22, padding:14, gap:12 },
  row: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:10 },
  title: { color:c.fg, fontSize:14.5, fontWeight:'700', flex:1 }, flex:{flex:1},
  name:{color:c.fg,fontSize:16,fontWeight:'700'}, muted:{color:c.muted,fontSize:12.5,lineHeight:18},
  link:{color:c.plum,fontSize:13,fontWeight:'700'}, avatar:{width:46,height:46,borderRadius:23,backgroundColor:c.soft,alignItems:'center',justifyContent:'center'}, avatarText:{color:c.plum,fontSize:17,fontWeight:'700'},
  stat:{flex:1,backgroundColor:c.bg,borderRadius:12,padding:8,alignItems:'center'},statValue:{color:c.fg,fontWeight:'700',fontSize:13},
  empty:{borderWidth:1,borderStyle:'dashed',borderColor:c.line,borderRadius:14,padding:22,gap:8,alignItems:'center'},
  error:{color:'#E5484D',fontSize:12},
  lineCard:{borderWidth:1.5,borderColor:c.line,borderRadius:18,overflow:'hidden'},lineTop:{height:30,paddingHorizontal:12,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},tag:{fontSize:11,fontWeight:'700',letterSpacing:0.7,textTransform:'uppercase'},
  lineBody:{padding:10,gap:6},stepper:{flexDirection:'row',alignItems:'center',borderWidth:1,borderColor:c.line,borderRadius:10,gap:8},step:{padding:8},total:{fontSize:17,fontWeight:'700',color:c.fg},
  // The amount that is actually being charged. The word carried the same muted
  // 12.5px as Subtotal and Discount above it, so the one row that matters read
  // as the quietest; it now matches the weight of the figure beside it.
  totalLabel:{fontSize:15,fontWeight:'700',color:c.fg},editor:{gap:10,borderTopWidth:1,borderColor:c.line,paddingTop:12},
  addRow:{gap:8,paddingVertical:2},add:{backgroundColor:p.glass,borderWidth:1,borderColor:p.glassBorder,borderRadius:14,paddingHorizontal:14,paddingVertical:11},addText:{fontSize:12,fontWeight:'700',color:c.plum},
  field:{flex:1,gap:6},label:{fontSize:12,fontWeight:'600',color:c.muted},
  discountHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
  discountModes:{flexDirection:'row',borderWidth:1,borderColor:c.line,borderRadius:8,overflow:'hidden'},
  discountMode:{paddingHorizontal:10,paddingVertical:3,minWidth:30,alignItems:'center'},
  discountModeOn:{backgroundColor:c.plum},
  discountModeText:{fontSize:12,fontWeight:'700',color:c.muted},
  discountModeTextOn:{color:'#FFFFFF'},input:{borderWidth:1,borderColor:c.line,borderRadius:12,paddingHorizontal:12,paddingVertical:11,color:c.fg,fontSize:14,backgroundColor:c.bg,minHeight:44},multiline:{minHeight:76},
}));
