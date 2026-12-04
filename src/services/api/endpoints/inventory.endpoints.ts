/**
 * Warehouse endpoints, as the web app calls them (salon_mgm_frontend's
 * services/api/endpoints/inventory.endpoints.ts) minus the `/api/v1` prefix,
 * which this app's base URL already carries. Same routes, same bodies, so a
 * supplier or bill saved here is the one the web shows, and the reverse.
 */
export const INVENTORY = {
  // Suppliers. The list is a POST: real server-side pagination with a COUNT,
  // not a client-side filter over everything.
  SUPPLIERS: "/inventory/suppliers",
  SUPPLIERS_LIST: "/inventory/suppliers/list",
  SUPPLIER_FILTER_OPTIONS: "/inventory/suppliers/filter-options",
  SUPPLIER_BY_ID: (id: string) => `/inventory/suppliers/${id}`,

  // Purchases — a supplier's bills. The list covers both kinds: bills that
  // moved stock (a delivery received on the web) and past bills recorded for
  // the books only.
  PURCHASES: "/inventory/product-inventory/purchases",
  PURCHASE_BY_ID: (id: string) => `/inventory/product-inventory/purchases/${id}`,

  // Past bills — recorded for the books, never touching stock, the stock
  // history or the stock ledger. Only a bill the server marks is_historical
  // can be edited or deleted through these.
  PURCHASES_HISTORICAL: "/inventory/product-inventory/purchases/historical",
  PURCHASE_HISTORICAL_BY_ID: (id: string) => `/inventory/product-inventory/purchases/historical/${id}`,
  PURCHASE_HISTORICAL_ITEMS: (id: string) => `/inventory/product-inventory/purchases/historical/${id}/items`,
} as const;
