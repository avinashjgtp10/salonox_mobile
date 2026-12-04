import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, TouchableOpacity, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { router, type Href } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { pearl } from "@/components/auth/pearl/themedPearl";
import { usePearlColors, type PearlColors as ThemeColors } from "@/components/auth/pearl/usePearlColors";
import { AppBackButton } from "@/components/ui/AppBackButton";
import { AppStatusBar } from "@/components/ui/AppStatusBar";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { RefreshViewport } from "@/components/ui/RefreshViewport";
import { EmptyState, ErrorState, InlineLoader } from "@/components/ui/StateViews";
import { useRegionalPreferences } from "@/localization/preferences";
import { usePermissions } from "@/hooks/usePermissions";
import { getApiErrorMessage } from "@/services/api";
import { supplierService } from "@/services/supplier.service";
import { Radius, Spacing } from "@/theme/metrics";
import type { Supplier } from "@/types/supplier";
import { formatCurrency } from "@/utils/currency";

const PAGE_SIZE = 20;

/**
 * Warehouse → Suppliers.
 *
 * The same paginated server-side list the web's Suppliers page uses: one page
 * at a time with a COUNT, searched on the server rather than filtered on the
 * device, so a salon with hundreds of suppliers does not load all of them.
 */
export function SuppliersListScreen() {
  "use no memo";
  useRegionalPreferences();
  const Colors = usePearlColors();
  const styles = useMemo(() => createStyles(Colors), [Colors]);
  const insets = useSafeAreaInsets();
  const { can } = usePermissions();
  const canAdd = can("create_suppliers");

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped to refetch the same search from scratch — on pull-to-refresh, on
  // Retry, and whenever this screen is returned to after an add or an edit.
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  // Page 1 for the current search. A new search always starts over, so the
  // list can never mix rows from two different queries.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    supplierService.search({ page: 1, pageLimit: PAGE_SIZE, search })
      .then((result) => {
        if (!active) return;
        setSuppliers(result.suppliers);
        setTotal(result.total);
        setPage(1);
      })
      .catch((caught) => { if (active) setError(getApiErrorMessage(caught)); })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        setRefreshing(false);
      });
    return () => { active = false; };
  }, [search, reloadToken]);

  const hasMore = suppliers.length < total;

  const loadMore = useCallback(() => {
    if (loading || loadingMore || refreshing || !hasMore) return;
    const next = page + 1;
    setLoadingMore(true);
    supplierService.search({ page: next, pageLimit: PAGE_SIZE, search })
      .then((result) => {
        setSuppliers((current) => {
          // Append without duplicating: a supplier added on the web between
          // two page fetches shifts the window and can repeat a row.
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...result.suppliers.filter((item) => !seen.has(item.id))];
        });
        setTotal(result.total);
        setPage(next);
      })
      .catch(() => { /* The page stays as it is; pulling to refresh retries. */ })
      .finally(() => setLoadingMore(false));
  }, [hasMore, loading, loadingMore, page, refreshing, search]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    setReloadToken((token) => token + 1);
  }, []);

  const header = (
    <View>
      <View style={styles.header}>
        <AppBackButton fallbackHref="/dashboard" />
        <Text translate style={styles.title}>Suppliers</Text>
        <View style={styles.headerSpacer} />
      </View>
      <View style={styles.search}>
        <Ionicons name="search-outline" size={19} color={Colors.text2} />
        <TextInput
          autoCapitalize="none"
          onChangeText={setQuery}
          placeholder="Search name, code or contact"
          placeholderTextColor={Colors.placeholder}
          style={styles.searchInput}
          value={query}
        />
        {query ? (
          <TouchableOpacity accessibilityLabel="Clear search" onPress={() => setQuery("")}>
            <Ionicons name="close-circle" size={18} color={Colors.placeholder} />
          </TouchableOpacity>
        ) : null}
      </View>
      {suppliers.length > 0 ? (
        <Text style={styles.resultText}>{suppliers.length} of {total} shown</Text>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={["top"]} style={styles.safeArea}>
      <AppStatusBar />
      <RefreshViewport>
        <FlatList
          contentContainerStyle={styles.content}
          data={suppliers}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            loading ? <InlineLoader label="Loading suppliers" />
              : error ? <ErrorState message={error} onRetry={() => setReloadToken((token) => token + 1)} />
                : (
                  <EmptyState
                    accent="indigo"
                    description={search ? "Try a different search." : "Add your first supplier to start recording bills against them."}
                    icon="storefront-outline"
                    title="No suppliers found"
                  />
                )
          }
          ListFooterComponent={
            <View style={{ paddingBottom: 105 + insets.bottom }}>
              {loadingMore ? <InlineLoader /> : null}
            </View>
          }
          ListHeaderComponent={header}
          onEndReached={loadMore}
          onEndReachedThreshold={0.35}
          refreshControl={<RefreshControl colors={[pearl.accent]} onRefresh={refresh} refreshing={refreshing} tintColor={pearl.accent} />}
          renderItem={({ item }) => <SupplierCard Colors={Colors} styles={styles} supplier={item} />}
          showsVerticalScrollIndicator={false}
        />
      </RefreshViewport>
      {canAdd ? (
        <View style={[styles.floatingWrap, { bottom: insets.bottom + 12 }]}>
          <TouchableOpacity onPress={() => router.push("/suppliers/new" as Href)} style={styles.addButton}>
            <Ionicons name="add-circle-outline" size={19} color="#FFFFFF" />
            <Text translate style={styles.addText}>Add Supplier</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function SupplierCard({ Colors, styles, supplier }: { Colors: ThemeColors; styles: Styles; supplier: Supplier }) {
  const due = supplier.dueAmount > 0;
  const subtitle = [supplier.supplierCode, supplier.contactPerson, supplier.city].filter(Boolean).join("  |  ");

  return (
    <TouchableOpacity
      activeOpacity={0.84}
      onPress={() => router.push(`/suppliers/${supplier.id}` as Href)}
      style={styles.card}
    >
      <View style={styles.cardIcon}>
        <Ionicons name="storefront-outline" size={21} color={Colors.primaryText} />
      </View>
      <View style={styles.cardCopy}>
        <View style={styles.nameRow}>
          <Text numberOfLines={1} style={styles.cardName}>{supplier.name}</Text>
          <View style={[styles.badge, supplier.isActive ? styles.activeBadge : styles.inactiveBadge]}>
            <Text translate style={[styles.badgeText, !supplier.isActive && styles.inactiveText]}>
              {supplier.isActive ? "Active" : "Inactive"}
            </Text>
          </View>
        </View>
        <Text numberOfLines={1} style={styles.meta}>{subtitle || supplier.mobileNumber || "No contact details"}</Text>
        <View style={styles.cardBottom}>
          <View style={styles.amountRow}>
            <Text translate style={styles.amountLabel}>Purchased</Text>
            <Text numberOfLines={1} style={styles.amountValue}>{formatCurrency(supplier.totalPurchaseAmount)}</Text>
          </View>
          <View style={styles.amountRow}>
            <Text translate style={styles.amountLabel}>Due</Text>
            <Text numberOfLines={1} style={[styles.amountValue, due && styles.dueWarning]}>
              {due ? formatCurrency(supplier.dueAmount) : "Settled"}
            </Text>
          </View>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Colors.placeholder} />
    </TouchableOpacity>
  );
}

type Styles = ReturnType<typeof createStyles>;

const createStyles = (Colors: ThemeColors) => StyleSheet.create({
  activeBadge: { backgroundColor: Colors.successBg },
  addButton: {
    alignItems: "center",
    backgroundColor: Colors.primary,
    borderRadius: Radius.full,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingVertical: 14,
  },
  addText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  badge: { borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { color: Colors.success, fontSize: 11, fontWeight: "700" },
  card: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    gap: 14,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  // Label left, figure right, one per line. Side by side, two amounts of any
  // real size (AED 34,660.00 twice, at a large system font scale) left no room
  // for either and both ellipsized away to "AED 34,660…".
  amountLabel: { color: Colors.text2, flexShrink: 0, fontSize: 12.5 },
  amountRow: { alignItems: "center", flexDirection: "row", gap: 12, justifyContent: "space-between", paddingVertical: 2 },
  amountValue: { color: Colors.heading, flexShrink: 1, fontSize: 13.5, fontWeight: "700", lineHeight: 19, textAlign: "right" },
  cardBottom: { marginTop: 10 },
  cardCopy: { flex: 1, minWidth: 0 },
  cardIcon: {
    alignItems: "center",
    backgroundColor: Colors.bg2,
    borderRadius: Radius.md,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  cardName: { color: Colors.heading, flexShrink: 1, fontSize: 15.5, fontWeight: "700", lineHeight: 21 },
  content: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  dueWarning: { color: Colors.error },
  floatingWrap: { left: 0, position: "absolute", right: 0, alignItems: "center" },
  header: { alignItems: "center", flexDirection: "row", gap: 10, paddingVertical: Spacing.sm },
  headerSpacer: { width: 38 },
  inactiveBadge: { backgroundColor: Colors.bg2 },
  inactiveText: { color: Colors.text2 },
  meta: { color: Colors.text2, fontSize: 12.5, lineHeight: 17, marginTop: 5 },
  nameRow: { alignItems: "center", flexDirection: "row", gap: 8, justifyContent: "space-between" },
  resultText: { color: Colors.text2, fontSize: 12.5, marginBottom: 8 },
  safeArea: { backgroundColor: Colors.bg, flex: 1 },
  search: {
    alignItems: "center",
    backgroundColor: Colors.card,
    borderColor: Colors.border,
    borderRadius: Radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
    paddingHorizontal: 12,
  },
  searchInput: { color: Colors.heading, flex: 1, fontSize: 14.5, paddingVertical: 12 },
  title: { color: Colors.heading, flex: 1, fontSize: 19, fontWeight: "800" },
});
