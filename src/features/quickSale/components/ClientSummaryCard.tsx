import { useRegionalPreferences } from "@/localization/preferences";
import { useEffect, useState } from "react";
import { Text } from "@/components/ui/AppTypography";
import { Ionicons } from "@expo/vector-icons";
import { Modal, Pressable, ScrollView, View } from "react-native";

import { useClientSummary } from "@/features/quickSale/hooks/useClientSummary";
import { membershipService } from "@/services/membership.service";
import { selectActiveBranchId } from "@/store/branch/branch.slice";
import { useAppSelector } from "@/store/hooks";
import type { LoyaltyEligibility } from "@/types/wallet";
import { formatCurrency } from "@/features/quickSale/utils/money";
import { useClientPrivacy } from "@/hooks/useClientPrivacy";
import { formatAppDate } from "@/utils/dateTime";
import { maskPhone } from "@/utils/maskPhone";
import { themedStyles } from "@/components/auth/pearl/themedStyles";
import { themedTokens } from "@/components/auth/pearl/themedStyles";

// Quick Sale reference tokens, plus the web card's grey labels and blue figures.
const c = themedTokens((p) => ({ line: p.glassBorder, fg: p.ink, label: p.muted, plum: p.accentDeep, blue: p.accentDeep, ink: p.accent }));

type ClientSummaryCardProps = {
  compact?: boolean;
  clientId: string;
  initials?: string;
  // Fallback when the history has no active membership (e.g. still loading).
  membership?: string | null;
  name: string;
  onChange: () => void;
  onEditDates?: () => void;
  // Omitted inside the Calendar pop-up, which can't open the client screen over itself.
  onViewHistory?: () => void;
  phone?: string;
};

const initialsOf = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";

function planDate(raw?: string | null) {
  if (!raw) return null;
  const date = new Date(raw.length === 10 ? raw + "T00:00:00" : raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function displayDate(raw?: string | null) {
  const d = planDate(raw);
  return d ? [d.getDate(), d.getMonth() + 1, d.getFullYear()].map(n => String(n).padStart(2, "0")).join("-") : "—";
}

function planStatus(status: string, expiry?: string | null) {
  const label = status.trim().toLowerCase().replace(/[_-]/g, " ");
  if (label && !["active", "ongoing", "expiring soon"].includes(label)) return label[0].toUpperCase() + label.slice(1);
  const date = planDate(expiry);
  if (date) {
    const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
    const remaining = (day(date) - day(new Date())) / 86400000;
    if (remaining < 0) return "Expired";
    if (remaining <= 7) return "Expiring Soon";
  }
  return label === "expiring soon" ? "Expiring Soon" : "Active";
}

function PlanHeading({ name, status }: { name: string; status: string }) {
  return <View style={s.detailRow}>
    <Text style={[s.detailName, s.flex]}>{name}</Text>
    <Text translate style={[s.badge, status === "Expiring Soon" && s.expiring]}>{status}</Text>
  </View>;
}

/** The selected client's details as on the web app's client card. */
export function ClientSummaryCard({
  compact = false,
  clientId,
  initials,
  membership,
  name,
  onChange,
  onEditDates,
  onViewHistory,
  phone,
}: ClientSummaryCardProps) {
  "use no memo";
  useRegionalPreferences();
  const [expanded, setExpanded] = useState(false);
  const { clientName, staffMode } = useClientPrivacy();
  // Staff can't open client profiles.
  const handleViewHistory = staffMode ? undefined : onViewHistory;
  const { error, loading, metrics, retry, stats, summary } = useClientSummary(clientId);
  const pending = loading || !metrics;
  const show = (value: string) => (pending ? "…" : value);

  // Loyalty ("automatic") membership — the web counts it alongside purchased
  // memberships (e.g. "Membership (2)"), but it comes from the loyalty endpoint,
  // not the client's purchased-membership history. Fetched here so the card
  // works the same in Quick Sale and the Calendar form without prop plumbing.
  const salonId = useAppSelector(selectActiveBranchId);
  const [loyalty, setLoyalty] = useState<LoyaltyEligibility | null>(null);
  useEffect(() => {
    setLoyalty(null);
    if (!clientId) return undefined;
    let active = true;
    membershipService.getLoyaltyEligibility(clientId, salonId)
      .then((result) => { if (active) setLoyalty(result); })
      .catch(() => { if (active) setLoyalty(null); });
    return () => { active = false; };
  }, [clientId, salonId]);

  const activeMembershipRecords = metrics?.activeMemberships ?? [];
  const loyaltyMembership = loyalty?.eligible ? loyalty : null;
  const activeMemberships = [
    ...activeMembershipRecords.map((item) => item.membershipName),
    ...(loyaltyMembership?.name ? [loyaltyMembership.name] : []),
  ].filter(Boolean);
  const membershipCount = activeMembershipRecords.length + (loyaltyMembership ? 1 : 0);
  const membershipLabel = activeMemberships.length ? activeMemberships.join(", ") : membership || "N/A";
  const activePackageRecords = (metrics?.packages ?? []).filter((pkg) => ["Active", "Expiring Soon"].includes(planStatus(pkg.status, pkg.expiryDate)));

  // Which detail popover is open (like the web client card's (i) hover).
  const [detail, setDetail] = useState<"package" | "membership" | null>(null);

  const stat = (label: string, value: string, tone?: "blue", wide = false) => (
    <View key={label} style={[s.stat, wide && s.statWide]}>
      <Text translate numberOfLines={1} style={s.label}>{label}</Text>
      <Text numberOfLines={2} style={[s.value, tone === "blue" && s.blue]}>{value}</Text>
    </View>
  );

  // A stat with an (i) button that opens its details overlay, for package /
  // membership — the mobile twin of the web card's hover popover.
  const statWithInfo = (label: string, count: number, value: string, onInfo: () => void, wide = false) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} details`} onPress={onInfo} key={label} style={[s.stat, wide && s.statWide]}>
      <View style={s.statLabelRow}>
        <Text translate numberOfLines={1} style={s.label}>{count > 1 ? `${label} (${count})` : label}</Text>
        <Ionicons name="information-circle-outline" size={15} color={c.plum} />
      </View>
      <Text numberOfLines={2} style={[s.value, s.blue]}>{value}</Text>
    </Pressable>
  );

  const detailRow = (rowLabel: string, rowValue: string) => (
    <View key={rowLabel} style={s.detailRow}>
      <Text translate style={s.detailLabel}>{rowLabel}</Text>
      <Text style={s.detailValue}>{rowValue}</Text>
    </View>
  );

  return (
    <View style={s.card}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Client details" onPress={() => setExpanded(value => !value)} style={s.avatar}><Text style={s.avatarText}>{initials || initialsOf(name)}</Text></Pressable>
        <View style={s.flex}>
          <Text numberOfLines={1} style={s.name}>{clientName(name)}</Text>
          {phone ? <Text style={s.phone}>{maskPhone(phone)}{compact && membership && membership !== "N/A" ? ` \u00b7 ${membership}` : ""}</Text> : null}
        </View>
        {/* Edit opens the same "Edit client" form the footer link used to;
            Change swaps the selected client. Both sit beside the name so they
            are reachable while the card is collapsed. */}
        <View style={s.headerActions}>
          {onEditDates ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Edit client details" hitSlop={8} onPress={onEditDates} style={s.headerIcon}>
              <Ionicons name="create-outline" size={18} color={c.plum} />
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Change client" hitSlop={8} onPress={onChange} style={s.headerIcon}>
            <Ionicons name="swap-horizontal" size={18} color={c.plum} />
          </Pressable>
        </View>
      </View>

      {(!compact || expanded) && <><View style={s.grid}>
        {stat("E-Wallet", show(formatCurrency(summary?.walletBalance ?? 0)))}
        {stat("Unpaid", show(formatCurrency(metrics?.amountDue ?? 0)))}
        {stat("Reward", show(`${summary?.rewardPointsBalance ?? 0} pts`))}
        {stat("Referral", show(formatCurrency(summary?.referralBalance ?? 0)))}
        {stat("Visits", show(String(metrics?.totalVisits ?? 0)))}
        {stat("Last Visit", show(formatAppDate(metrics?.lastVisit ?? null)))}
        {stat("Cancelled", show(String(stats?.cancellations ?? 0)))}
        {stat("Total Revenue", show(formatCurrency(metrics?.totalSpend ?? 0)), "blue")}
      </View>

      <View style={s.grid}>
        {pending
          ? stat("Package", "…", "blue", true)
          : statWithInfo("Package", activePackageRecords.length, activePackageRecords.length ? activePackageRecords.map((pkg) => pkg.packageName).join(", ") : "N/A", () => { retry(); setDetail("package"); }, true)}
        {pending
          ? stat("Membership", "…", "blue", true)
          : statWithInfo("Membership", membershipCount, activeMemberships.length ? membershipLabel : "N/A", () => { retry(); setDetail("membership"); }, true)}
      </View>

      {error ? (
        <Pressable accessibilityRole="button" onPress={retry} style={s.errorRow}>
          <Ionicons name="alert-circle-outline" size={15} color="#E5484D" />
          <Text translate style={s.error}>Could not load client details. Tap to retry.</Text>
        </Pressable>
      ) : null}

      {/* Editing moved to the icon beside the client's name, so this row now
          carries View History alone. */}
      {handleViewHistory ? (
        <View style={[s.footer, { justifyContent: "flex-end" }]}>
          <Pressable accessibilityRole="button" onPress={handleViewHistory} style={s.historyButton}>
            <Text translate style={s.historyText}>View History</Text>
          </Pressable>
        </View>
      ) : null}
      </>}

      <Modal animationType="fade" onRequestClose={() => setDetail(null)} transparent visible={detail !== null}>
        <Pressable accessibilityLabel="Close details" onPress={() => setDetail(null)} style={s.overlayBackdrop}>
          <Pressable style={s.overlayCard}>
            <View style={s.overlayHeader}>
              <Text translate style={s.overlayTitle}>{detail === "package" ? "Packages" : "Memberships"}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={() => setDetail(null)}>
                <Ionicons name="close" size={20} color={c.label} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={s.overlayScroll}>
              {loading ? <Text translate style={s.detailEmpty}>Loading...</Text> : error ? <Pressable onPress={retry}><Text translate style={s.error}>Could not load client details. Tap to retry.</Text></Pressable> : detail === "package" ? (
                metrics?.packages.length ? metrics.packages.map((pkg) => (
                  <View key={pkg.id} style={s.detailGroup}>
                    <PlanHeading name={pkg.packageName} status={planStatus(pkg.status, pkg.expiryDate)} />
                    {detailRow("Purchase Date", displayDate(pkg.createdDate))}
                    {detailRow("Expiry Date", displayDate(pkg.expiryDate))}
                    {detailRow("Sessions", `${pkg.completedSessions} used / ${pkg.totalSessions} total`)}
                    {detailRow("Price", formatCurrency(pkg.totalAmount))}
                    <Text translate style={s.label}>Services &amp; Usage</Text>
                    <View style={s.serviceRow}>
                      <Text translate style={[s.detailLabel, s.flex]}>Name</Text>
                      <Text translate style={[s.detailLabel, s.quantity]}>Avl</Text>
                      <Text translate style={[s.detailLabel, s.quantity]}>Usage</Text>
                    </View>
                    {pkg.services.map((service, index) => (
                      <View key={index} style={s.serviceRow}>
                        <Text style={[s.serviceName, s.flex]}>{service.serviceName}</Text>
                        <Text style={[s.detailValue, s.quantity]}>{Math.max(0, service.totalSessions - service.completedSessions)}</Text>
                        <Text style={[s.detailValue, s.quantity]}>{service.completedSessions}</Text>
                      </View>
                    ))}
                  </View>
                )) : <Text translate style={s.detailEmpty}>No purchased packages.</Text>
              ) : (
                membershipCount ? (
                  <>
                    {activeMembershipRecords.map((item) => (
                      <View key={item.id} style={s.detailGroup}>
                        <PlanHeading name={item.membershipName} status={planStatus(item.status, item.expiresAt)} />
                        {detailRow("Purchase Date", displayDate(item.purchasedAt))}
                        {detailRow("Expiry Date", displayDate(item.expiresAt))}
                        {detailRow("Sessions", item.totalSessions > 0 ? `${item.usedSessions} used / ${item.totalSessions} total` : "Unlimited")}
                        {detailRow("Price", formatCurrency(item.pricePaid))}
                        {item.membershipWalletBalance > 0 ? detailRow("Balance Amount", formatCurrency(item.membershipWalletBalance)) : null}
                        {item.discountBalanceRemaining > 0 ? detailRow("Discount Left", formatCurrency(item.discountBalanceRemaining)) : null}
                      </View>
                    ))}
                    {loyaltyMembership ? (
                      <View style={s.detailGroup}>
                        <PlanHeading name={loyaltyMembership.name || "Loyalty"} status="Active" />
                        {detailRow("Type", "Loyalty (Automatic)")}
                        {detailRow("Current Discount", `${loyaltyMembership.discountPercent}% off`)}
                        {detailRow("Next Tier", loyaltyMembership.nextTier ? `${loyaltyMembership.nextTier.discountPercent}% at ${loyaltyMembership.nextTier.thresholdValue} visits` : "Highest tier reached")}
                      </View>
                    ) : null}
                  </>
                ) : <Text translate style={s.detailEmpty}>No active memberships.</Text>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const s = themedStyles((p) => ({
  card: { gap: 12 },
  header: { alignItems: "center", flexDirection: "row", gap: 12 },
  avatar: { alignItems: "center", backgroundColor: p.accentTint, borderRadius: 23, height: 46, justifyContent: "center", width: 46 },
  avatarText: { color: p.accentDeep, fontSize: 17, fontWeight: "700" },
  flex: { flex: 1, minWidth: 0 },
  name: { color: c.fg, fontSize: 16, fontWeight: "700" },
  phone: { color: c.label, fontSize: 13, marginTop: 2 },
  link: { color: c.plum, fontSize: 13, fontWeight: "700" },
  grid: { borderColor: c.line, borderTopWidth: 1, flexDirection: "row", flexWrap: "wrap", paddingTop: 12, rowGap: 12 },
  stat: { gap: 4, paddingRight: 8, width: "33.33%" },
  // Package and Membership hold long names, so with Total Revenue moved up to
  // the row above they take half the width each instead of a third.
  statWide: { width: "50%" },
  label: { color: c.label, fontSize: 11, fontWeight: "700", letterSpacing: 0.3, textTransform: "uppercase" },
  value: { color: c.fg, fontSize: 14, fontWeight: "700" },
  blue: { color: c.blue },
  errorRow: { alignItems: "center", flexDirection: "row", gap: 6 },
  error: { color: "#E5484D", fontSize: 12 },
  footer: { alignItems: "center", borderColor: c.line, borderTopWidth: 1, flexDirection: "row", justifyContent: "space-between", paddingTop: 12 },
  headerActions: { alignItems: "center", flexDirection: "row", gap: 4 },
  headerIcon: { alignItems: "center", borderColor: c.line, borderRadius: 10, borderWidth: 1, height: 34, justifyContent: "center", width: 34 },
  historyButton: { backgroundColor: c.ink, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9 },
  historyText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  statLabelRow: { alignItems: "center", flexDirection: "row", gap: 4 },
  overlayBackdrop: { alignItems: "center", backgroundColor: "rgba(15, 23, 32, 0.45)", flex: 1, justifyContent: "center", padding: 24 },
  overlayCard: { backgroundColor: p.bgTop, borderColor: c.line, borderRadius: 20, borderWidth: 1, maxHeight: "72%", padding: 18, width: "100%" },
  overlayHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 12 },
  overlayTitle: { color: c.fg, fontSize: 16, fontWeight: "800" },
  overlayScroll: { flexGrow: 0 },
  detailGroup: { backgroundColor: p.glass, borderColor: c.line, borderRadius: 14, borderWidth: 1, gap: 6, marginBottom: 12, padding: 14 },
  detailName: { color: c.plum, fontSize: 14, fontWeight: "800", marginBottom: 2 },
  detailRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", gap: 12 },
  detailLabel: { color: c.label, fontSize: 12, fontWeight: "600" },
  detailValue: { color: c.fg, flexShrink: 1, fontSize: 13, fontWeight: "700", textAlign: "right" },
  serviceRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 7, borderBottomWidth: 1, borderColor: c.line },
  serviceName: { color: c.fg, fontSize: 13 },
  quantity: { width: 46, textAlign: "right" },
  badge: { color: c.plum, backgroundColor: p.accentTint, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4, fontSize: 12, fontWeight: "700" },
  expiring: { color: "#754500", backgroundColor: "#FFEAB7" },
  detailEmpty: { color: c.label, fontSize: 13, paddingVertical: 8, textAlign: "center" },
}));
