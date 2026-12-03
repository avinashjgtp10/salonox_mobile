import { Ionicons } from "@expo/vector-icons";
import { useRegionalPreferences } from "@/localization/preferences";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, type Href } from "expo-router";
import { PearlBackground } from "@/components/auth/pearl/PearlBackground";
import { pearlType } from "@/components/auth/pearl/tokens";
import { Text } from "@/components/ui/AppTypography";
import { AppBackButton } from "@/components/ui/AppBackButton";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Avatar, Card, IconButton, ListRow, StatusPill, Tile } from "@/components/pearl/ui";
import { invoiceItemTax } from "@/features/quickSale/utils/invoiceItemTax";
import { useTaxName } from "@/hooks/useTaxName";
import { formatCurrency } from "@/utils/currency";
import { formatInvoiceNumber, formatPaymentSummary, invoiceDateLabel } from "@/utils/receipt";
import { maskPhone } from "@/utils/maskPhone";
import { useClientPrivacy } from "@/hooks/useClientPrivacy";
import { useAuth } from "@/context/AuthContext";
import { canAccessReceipts, canManageInvoices } from "@/utils/staffAccess";
import { useBlockScreenCapture } from "@/hooks/useBlockScreenCapture";
import type { SaleDetail } from "@/types/sales";
import { themedStyles } from "@/components/auth/pearl/themedStyles";
export function InvoiceDetailsView({ sale, onBack, onDelete, deleting }: { sale: SaleDetail; onBack: () => void; onDelete: () => void; deleting: boolean }) {
  "use no memo";
  useRegionalPreferences();
 const [actionsOpen, setActionsOpen] = useState(false);
 const taxName = useTaxName();
 const { clientName } = useClientPrivacy();
 const name = clientName(sale.clientName);
 const draft = ["draft", "pending"].includes(sale.status.toLowerCase());
 const receipt = formatInvoiceNumber(sale.receiptNumber) ?? "Invoice";
 const go = (href: Href) => { setActionsOpen(false); router.push(href); };
 // A staff member may read an invoice but not act on it: no receipt to print,
 // share or send, and no editing or deleting. Owners/admins keep everything; a
 // manager gets each half on the matching permission.
 const { user } = useAuth();
 const receipts = canAccessReceipts(user);
 const manage = canManageInvoices(user);
 const anyAction = receipts || manage;
 // Defence in depth: staff are kept off this screen by the route guard, but if
 // one ever lands here the invoice must not be capturable either.
 useBlockScreenCapture(!receipts, "invoice-details");
 return <PearlBackground><SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
  <ScrollView contentContainerStyle={s.page}>
   <View style={s.header}><AppBackButton onPress={onBack} /><View style={{ flex: 1 }}><Text style={pearlType.h2}>{receipt}</Text><Text style={pearlType.small}>{invoiceDateLabel(sale)}</Text></View>{receipts ? <IconButton icon="share" label="Share invoice" onPress={() => go({ pathname: "/quick-sale/checkout", params: { saleId: sale.id, shareReceipt: "1" } } as Href)} /> : null}{anyAction ? <IconButton icon="more" label="Invoice actions" onPress={() => setActionsOpen(true)} /> : null}</View>
   <Card><ListRow left={<Avatar initials={name.split(/\s+/).slice(0,2).map(word => word[0]).join("")} tone="rose" size={38} />} title={name} subtitle={maskPhone(sale.clientPhone)} right={<StatusPill tone={draft ? "warning" : sale.status === "completed" ? "success" : "danger"} label={draft ? "Pending" : sale.status === "completed" ? "Paid" : sale.status} />} onPress={sale.clientId ? () => go(('/clients/' + sale.clientId) as Href) : undefined} /></Card>
   <Card>{sale.lineItems.map(item => <ListRow key={item.id} left={<Tile icon={item.itemType === "product" ? "box" : "scissors"} tone="rose" />} title={item.name} subtitle={[item.staffName, 'Qty ' + item.quantity, invoiceItemTax(item, sale.taxAmount, taxName)].filter(Boolean).join(" \u00b7 ")} right={<Text style={s.price}>{formatCurrency(item.totalPrice)}</Text>} />)}{!sale.lineItems.length && <Text translate style={s.empty}>No items recorded for this invoice.</Text>}</Card>
   <Card><View style={s.kv}><Text translate style={pearlType.small}>Date</Text><Text style={s.price}>{invoiceDateLabel(sale)}</Text></View></Card>
   <Card>{[["Subtotal", formatCurrency(sale.subtotal)], ...(sale.discountAmount ? [["Discount", '- ' + formatCurrency(sale.discountAmount)]] : []), [taxName, formatCurrency(sale.taxAmount)], ["Paid by", formatPaymentSummary(sale.paymentMethod, sale.paymentReference)], ["Total", formatCurrency(sale.total)], ...(sale.outstandingAmount > 0 ? [["Outstanding", formatCurrency(sale.outstandingAmount)]] : [])].map(([label, value]) => <View key={label} style={s.kv}><Text translate style={label === "Total" ? s.price : pearlType.small}>{label}</Text><Text style={s.price}>{value}</Text></View>)}</Card>
   {sale.notes ? <Card padded><Text translate style={s.price}>Notes</Text><Text style={pearlType.small}>{sale.notes}</Text></Card> : null}
   {receipts ? <Pressable style={s.receipt} onPress={() => go({ pathname: "/quick-sale/checkout", params: { saleId: sale.id, openReceipt: "1" } } as Href)}><Text translate style={pearlType.link}>View receipt</Text></Pressable> : null}
  </ScrollView>
  <BottomSheet pearlStyle centered={false} visible={actionsOpen} onClose={() => setActionsOpen(false)} title="Invoice actions">
   {/* Same actions as the web's invoice menu: edit, print, WhatsApp, delete. */}
   <Card>{manage ? <ListRow left={<Tile icon="edit" tone="lilac" />} title="Edit invoice" onPress={() => go(('/quick-sale?draftId=' + sale.id) as Href)} /> : null}
    {receipts ? <ListRow left={<Tile icon="receipt" tone="peach" />} title="Print receipt" onPress={() => go({ pathname: "/quick-sale/checkout", params: { saleId: sale.id, printReceipt: "1" } } as Href)} /> : null}
    {receipts ? <ListRow left={<View style={s.waTile}><Ionicons name="logo-whatsapp" size={20} color="#25D366" /></View>} title="Send to WhatsApp" onPress={() => go({ pathname: "/quick-sale/checkout", params: { saleId: sale.id, shareReceipt: "1" } } as Href)} /> : null}
   </Card>
   {manage ? <Pressable accessibilityRole="button" disabled={deleting} onPress={() => { setActionsOpen(false); onDelete(); }} style={s.danger}><Text translate style={s.dangerText}>{deleting ? "Deleting..." : "Delete invoice"}</Text></Pressable> : null}
  </BottomSheet>
 </SafeAreaView></PearlBackground>;
}
const s=themedStyles((p) => ({page:{padding:18,gap:16,paddingBottom:40},header:{flexDirection:"row",gap:8,alignItems:"center"},price:{fontSize:14,fontWeight:"700",color:p.ink},kv:{paddingHorizontal:16,paddingVertical:13,flexDirection:"row",justifyContent:"space-between",gap:16,borderBottomWidth:1,borderBottomColor:p.divider},empty:{padding:16,color:p.muted},receipt:{padding:14,alignItems:"center",borderRadius:16,backgroundColor:p.glass},waTile:{width:40,height:40,borderRadius:13,alignItems:"center",justifyContent:"center",backgroundColor:"rgba(37,211,102,0.12)"},danger:{padding:15,marginTop:18,borderRadius:16,backgroundColor:"rgba(200,71,90,0.12)",alignItems:"center"},dangerText:{color:"#A8384A",fontSize:14,fontWeight:"700"}}));
