import { api } from "@/services/api";
import { INVENTORY } from "@/services/api/endpoints";
import type { ApiResponse } from "@/types/auth";
import type {
  PastBillPayload,
  Supplier,
  SupplierBill,
  SupplierBillDetail,
  SupplierBillItem,
  SupplierListQuery,
  SupplierPayload,
  SupplierPaymentStatus,
} from "@/types/supplier";
import { asRecord, firstValue, toOptionalBoolean, toSafeNumber, toSafeString, type UnknownRecord } from "@/utils/apiNormalize";

export type ProductSupplierOption = { id: string; name: string; is_active: boolean };

const PAYMENT_STATUSES: SupplierPaymentStatus[] = ["paid", "due", "overdue"];

const toPaymentStatus = (value: unknown): SupplierPaymentStatus | null => {
  const raw = toSafeString(value).toLowerCase();
  return PAYMENT_STATUSES.find((status) => status === raw) ?? null;
};

const toNullableString = (value: unknown) => toSafeString(value) || null;

/** The API hands dates over as "YYYY-MM-DD" or a full timestamp; the day is all a bill needs. */
const toDayString = (value: unknown) => {
  const raw = toSafeString(value);
  return raw ? raw.slice(0, 10) : null;
};

const normalizeSupplier = (value: unknown): Supplier => {
  const row = asRecord(value);
  return {
    address: toNullableString(row.address),
    bankAccountHolderName: toNullableString(row.bank_account_holder_name),
    bankAccountNumber: toNullableString(row.bank_account_number),
    bankIfscCode: toNullableString(row.bank_ifsc_code),
    bankName: toNullableString(row.bank_name),
    businessRegistrationNumber: toNullableString(row.business_registration_number),
    city: toNullableString(row.city),
    contactPerson: toNullableString(row.contact_person),
    country: toNullableString(row.country),
    creditLimit: toSafeNumber(row.credit_limit),
    dueAmount: toSafeNumber(row.due_amount),
    email: toNullableString(row.email),
    gstin: toNullableString(row.gstin),
    id: toSafeString(row.id),
    // Only an explicit false deactivates a supplier: a row that omits the
    // column is active, which is how the web reads it too.
    isActive: toOptionalBoolean(row.is_active) !== false,
    mobileCountryCode: toNullableString(row.mobile_country_code),
    mobileNumber: toNullableString(row.mobile_number),
    name: toSafeString(row.name),
    notes: toNullableString(row.notes),
    openOrderCount: toSafeNumber(row.open_order_count),
    pan: toNullableString(row.pan),
    paymentTermsDays: toSafeNumber(row.payment_terms_days),
    state: toNullableString(row.state),
    status: toPaymentStatus(row.status),
    supplierCode: toNullableString(row.supplier_code),
    supplierType: toNullableString(row.supplier_type),
    totalPurchaseAmount: toSafeNumber(row.total_purchase_amount),
    website: toNullableString(row.website),
    zipCode: toNullableString(row.zip_code),
  };
};

const normalizeBill = (value: unknown): SupplierBill => {
  const row = asRecord(value);
  const total = toSafeNumber(row.total_amount);
  const paid = toSafeNumber(row.amount_paid);
  return {
    amountDue: row.amount_due === undefined ? Math.max(0, total - paid) : toSafeNumber(row.amount_due),
    amountPaid: paid,
    billNumber: toNullableString(row.bill_number),
    id: toSafeString(row.id),
    // Absent means "not a past bill": the web reads an undefined flag the same
    // way, and getting this wrong would offer Edit on a bill that moved stock.
    isHistorical: toOptionalBoolean(row.is_historical) === true,
    itemCount: toSafeNumber(row.item_count),
    notes: toNullableString(row.notes),
    paymentStatus: toPaymentStatus(row.payment_status),
    purchaseDate: toDayString(row.purchase_date),
    purchaseNumber: toNullableString(row.purchase_number),
    subtotalAmount: toSafeNumber(row.subtotal_amount),
    supplierId: toNullableString(row.supplier_id),
    taxAmount: toSafeNumber(row.tax_amount),
    totalAmount: total,
    totalQuantity: toSafeNumber(row.total_quantity),
  };
};

const normalizeBillItem = (value: unknown): SupplierBillItem => {
  const row = asRecord(value);
  return {
    expiryDate: toDayString(row.expiry_date),
    id: toSafeString(row.id),
    productId: toSafeString(firstValue(row, ["product_id", "productId"])),
    productName: toSafeString(firstValue(row, ["product_name", "name", "productName"])),
    purchasePrice: toSafeNumber(row.purchase_price),
    quantity: toSafeNumber(row.quantity),
    taxPercent: toSafeNumber(row.tax_percent),
    totalPrice: toSafeNumber(row.total_price),
  };
};

/** Both list endpoints answer `{ data: { data: [...], total } }`; some older ones answer a bare array. */
const unwrapList = (payload: unknown) => {
  const record = asRecord(payload);
  const rows = Array.isArray(record.data) ? record.data : Array.isArray(payload) ? (payload as unknown[]) : [];
  return { rows, total: toSafeNumber(record.total) || rows.length };
};

const cleanPayload = (payload: SupplierPayload): UnknownRecord => {
  const entries = Object.entries(payload).filter(([, value]) => value !== undefined && value !== "");
  return Object.fromEntries(entries);
};

export const supplierService = {
  /**
   * The picker's slim list, kept as it was: every active supplier, unpaginated.
   * Warehouse uses `search` below, which is the paginated server-side one.
   */
  async list(): Promise<ProductSupplierOption[]> {
    const { data } = await api.get<ApiResponse<ProductSupplierOption[]>>(INVENTORY.SUPPLIERS);
    return (data.data ?? []).filter((supplier) => supplier.is_active !== false);
  },

  /** Quick create from the product form — name only, everything else defaulted by the server. */
  async create(name: string): Promise<ProductSupplierOption> {
    const { data } = await api.post<ApiResponse<ProductSupplierOption>>(INVENTORY.SUPPLIERS, { name: name.trim() });
    if (!data.data?.id) throw new Error("Supplier response did not include an id.");
    return data.data;
  },

  /**
   * Warehouse list. POST, not GET: the server paginates and counts, exactly as
   * the web's Suppliers page does, so a salon with hundreds of suppliers loads
   * one page rather than all of them.
   */
  async search(query: SupplierListQuery = {}): Promise<{ suppliers: Supplier[]; total: number }> {
    const page = query.page ?? 1;
    const pageLimit = query.pageLimit ?? 20;
    const { data } = await api.post<ApiResponse<unknown>>(INVENTORY.SUPPLIERS_LIST, {
      city: query.city || undefined,
      page,
      page_limit: pageLimit,
      search: query.search || undefined,
      state: query.state || undefined,
    });
    const { rows, total } = unwrapList(data.data);
    return { suppliers: rows.map(normalizeSupplier), total };
  },

  async getById(id: string): Promise<Supplier> {
    const { data } = await api.get<ApiResponse<unknown>>(INVENTORY.SUPPLIER_BY_ID(id));
    return normalizeSupplier(data.data);
  },

  async createSupplier(payload: SupplierPayload): Promise<Supplier> {
    const { data } = await api.post<ApiResponse<unknown>>(INVENTORY.SUPPLIERS, cleanPayload(payload));
    return normalizeSupplier(data.data);
  },

  /** PATCH, matching the web — a partial update, so untouched columns keep their values. */
  async updateSupplier(id: string, payload: SupplierPayload): Promise<Supplier> {
    const { data } = await api.patch<ApiResponse<unknown>>(INVENTORY.SUPPLIER_BY_ID(id), cleanPayload(payload));
    return normalizeSupplier(data.data);
  },

  /** A supplier's bills, newest first, as the server orders them. */
  async bills(supplierId: string, page = 1, limit = 20): Promise<{ bills: SupplierBill[]; total: number }> {
    const { data } = await api.get<ApiResponse<unknown>>(INVENTORY.PURCHASES, {
      params: { limit, page, supplier_id: supplierId },
    });
    const { rows, total } = unwrapList(data.data);
    const bills = rows.map(normalizeBill);
    // The supplier filter is applied server-side; this keeps a backend that
    // ignores the parameter from showing another supplier's bills here.
    const mine = bills.filter((bill) => !bill.supplierId || bill.supplierId === supplierId);
    return { bills: mine, total: mine.length === bills.length ? total : mine.length };
  },

  async bill(id: string): Promise<SupplierBillDetail> {
    const { data } = await api.get<ApiResponse<unknown>>(INVENTORY.PURCHASE_BY_ID(id));
    const record = asRecord(data.data);
    const items = Array.isArray(record.items) ? record.items : [];
    return { ...normalizeBill(record), items: items.map(normalizeBillItem) };
  },

  async createPastBill(payload: PastBillPayload): Promise<void> {
    await api.post(INVENTORY.PURCHASES_HISTORICAL, payload);
  },

  /** PUT, same body as create. Only a bill the server marks historical may change its lines. */
  async updatePastBill(id: string, payload: PastBillPayload): Promise<void> {
    await api.put(INVENTORY.PURCHASE_HISTORICAL_BY_ID(id), payload);
  },

  async deletePastBill(id: string): Promise<void> {
    await api.delete(INVENTORY.PURCHASE_HISTORICAL_BY_ID(id));
  },
};
