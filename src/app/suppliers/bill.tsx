import { useLocalSearchParams } from "expo-router";

import { PastBillFormScreen } from "@/features/suppliers/screens/PastBillFormScreen";

/**
 * Add / edit a supplier bill. A flat route with the supplier in its params,
 * rather than nested under the supplier, so it opens the same way from the
 * supplier's Bills tab whichever navigator the user is in.
 */
export default function SupplierBillRoute() {
  const { billId, supplierId, supplierName } = useLocalSearchParams<{
    billId?: string;
    supplierId?: string;
    supplierName?: string;
  }>();

  return (
    <PastBillFormScreen
      billId={billId ? String(billId) : undefined}
      supplierId={String(supplierId ?? "")}
      supplierName={String(supplierName ?? "")}
    />
  );
}
