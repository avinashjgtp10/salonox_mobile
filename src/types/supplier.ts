/**
 * Warehouse → Suppliers, mirroring the web app's types/inventory.types.ts so
 * both read the same records. Every field the backend sends is optional here:
 * the app renders what it gets and never assumes a column exists.
 */

export type SupplierType = "product" | "service" | "both" | string;

export type SupplierPaymentStatus = "paid" | "due" | "overdue";

/** A supplier as the list and detail endpoints return it. */
export type Supplier = {
  address: string | null;
  bankAccountHolderName: string | null;
  bankAccountNumber: string | null;
  bankIfscCode: string | null;
  bankName: string | null;
  businessRegistrationNumber: string | null;
  city: string | null;
  contactPerson: string | null;
  country: string | null;
  creditLimit: number;
  /** Server-generated; never sent from the app. */
  supplierCode: string | null;
  supplierType: SupplierType | null;
  dueAmount: number;
  email: string | null;
  gstin: string | null;
  id: string;
  isActive: boolean;
  mobileCountryCode: string | null;
  mobileNumber: string | null;
  name: string;
  notes: string | null;
  openOrderCount: number;
  pan: string | null;
  paymentTermsDays: number;
  state: string | null;
  status: SupplierPaymentStatus | null;
  totalPurchaseAmount: number;
  website: string | null;
  zipCode: string | null;
};

/** What the Add / Edit form collects, in the shape the API takes. */
export type SupplierPayload = {
  address?: string | null;
  bank_account_holder_name?: string | null;
  bank_account_number?: string | null;
  bank_ifsc_code?: string | null;
  bank_name?: string | null;
  business_registration_number?: string | null;
  city?: string | null;
  contact_person?: string | null;
  country?: string | null;
  credit_limit?: number;
  email?: string | null;
  gstin?: string | null;
  is_active?: boolean;
  mobile_country_code?: string | null;
  mobile_number?: string | null;
  name: string;
  notes?: string | null;
  pan?: string | null;
  payment_terms_days?: number;
  state?: string | null;
  supplier_type?: SupplierType;
  website?: string | null;
  zip_code?: string | null;
};

export type SupplierListQuery = {
  city?: string;
  page?: number;
  pageLimit?: number;
  search?: string;
  state?: string;
};

/** One of a supplier's bills, from the purchases list. */
export type SupplierBill = {
  amountDue: number;
  amountPaid: number;
  billNumber: string | null;
  id: string;
  /**
   * The server decides this: a past or migrated bill that never moved stock
   * and has no purchase order behind it. Only these can be edited or deleted,
   * and only these may have their products and quantities changed.
   */
  isHistorical: boolean;
  itemCount: number;
  notes: string | null;
  paymentStatus: SupplierPaymentStatus | null;
  purchaseDate: string | null;
  purchaseNumber: string | null;
  subtotalAmount: number;
  supplierId: string | null;
  taxAmount: number;
  totalAmount: number;
  totalQuantity: number;
};

/** A product line on a bill. */
export type SupplierBillItem = {
  expiryDate: string | null;
  id: string;
  productId: string;
  productName: string;
  purchasePrice: number;
  quantity: number;
  /** Per cent on this line. `totalPrice` already includes it. */
  taxPercent: number;
  totalPrice: number;
};

export type SupplierBillDetail = SupplierBill & { items: SupplierBillItem[] };

/** One product line as the past-bill endpoints take it. */
export type PastBillItemPayload = {
  /** Only when editing a bill that already moved stock: matches a stored row. */
  id?: string;
  product_id: string;
  purchase_price: number;
  quantity: number;
  tax_percent: number;
};

export type PastBillPayload = {
  bill_number: string | null;
  items: PastBillItemPayload[];
  notes: string | null;
  /** ISO YYYY-MM-DD, as the API stores it. The app shows DD-MM-YYYY. */
  purchase_date: string;
  supplier_id: string;
};
