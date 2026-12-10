import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { ActivityIndicator } from "@/components/ui/AppActivityIndicator";
import { Text, TextInput } from "@/components/ui/AppTypography";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { usePearlColors } from "@/components/auth/pearl/usePearlColors";
import { getApiErrorMessage } from "@/services/api";
import { productService } from "@/services/product.service";
import type { Product } from "@/types/product";

export type PickedProduct = { id: string; name: string; supplyPrice: number | null };

/**
 * Picks a product for a bill line. Searches the catalog on the server the way
 * the web's product search on the Past Bill modal does, rather than loading
 * the whole catalog onto the device.
 */
export function ProductPickerSheet({ onClose, onSelect, visible }: {
  onClose: () => void;
  onSelect: (product: PickedProduct) => void;
  visible: boolean;
}) {
  const colors = usePearlColors();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    setQuery("");
    setSearch("");
    setError("");
  }, [visible]);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError("");
    productService.fetchProducts({ limit: 25, offset: 0, search, sort_by: "name", sort_order: "asc" })
      .then((result) => { if (active) setProducts(result.products); })
      .catch((caught) => { if (active) setError(getApiErrorMessage(caught)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [search, visible]);

  return (
    <BottomSheet avoidKeyboard centered={false} onClose={onClose} pearlStyle title="Select product" visible={visible}>
      <TextInput
        autoCapitalize="none"
        onChangeText={setQuery}
        placeholder="Search products"
        placeholderTextColor={colors.placeholder}
        style={{
          borderColor: colors.border, borderRadius: 16, borderWidth: 1,
          color: colors.heading, minHeight: 48, padding: 12,
        }}
        value={query}
      />
      {error ? <Text translate style={{ color: colors.error, marginTop: 12 }}>{error}</Text> : null}
      {loading ? <ActivityIndicator style={{ marginTop: 16 }} /> : null}
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 320 }}>
        {products.map((product) => (
          <Pressable
            key={product.id}
            onPress={() => {
              onSelect({ id: product.id, name: product.name, supplyPrice: product.supplyPrice ?? null });
              onClose();
            }}
            style={{ borderBottomColor: colors.border, borderBottomWidth: 1, paddingVertical: 14 }}
          >
            <Text style={{ color: colors.heading, fontWeight: "600" }}>{product.name}</Text>
            {product.sku ? <Text style={{ color: colors.text2, fontSize: 12, marginTop: 2 }}>{product.sku}</Text> : null}
          </Pressable>
        ))}
        {!loading && !products.length && !error ? (
          <View style={{ paddingVertical: 16 }}>
            <Text translate style={{ color: colors.text2 }}>No products match that search.</Text>
          </View>
        ) : null}
      </ScrollView>
    </BottomSheet>
  );
}
