import { useLocalSearchParams } from "expo-router";

import { SupplierDetailScreen } from "@/features/suppliers/screens/SupplierDetailScreen";

export default function SupplierDetailRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SupplierDetailScreen supplierId={String(id ?? "")} />;
}
