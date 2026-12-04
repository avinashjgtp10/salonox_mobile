import { useLocalSearchParams } from "expo-router";

import { SupplierFormScreen } from "@/features/suppliers/screens/SupplierFormScreen";

export default function EditSupplierRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SupplierFormScreen supplierId={String(id ?? "")} />;
}
