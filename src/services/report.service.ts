import { API_BASE_URL, api } from "@/services/api";
import { REPORT } from "@/services/api/endpoints/report.endpoints";
import { salesService } from "@/services/sales.service";
import type { ApiResponse } from "@/types/auth";
import type { ConsumableUsageReportResponse, ConsumableUsageReportRow } from "@/types/report";

const getApiOrigin = (apiBaseUrl: string) => {
  try {
    return new URL(apiBaseUrl).origin;
  } catch {
    throw new Error("The Reports API origin could not be derived from the API configuration.");
  }
};

const getReportApiOrigin = () => getApiOrigin(API_BASE_URL);

const camelizeKey = (key: string) =>
  key.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());

const camelize = <T>(value: unknown): T => {
  if (Array.isArray(value)) {
    return value.map((item) => camelize(item)) as T;
  }

  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, nestedValue]) => [
        camelizeKey(key),
        camelize(nestedValue),
      ]),
    ) as T;
  }

  return value as T;
};

const unwrap = <T>(response: { data: ApiResponse<unknown> }) =>
  camelize<T>(response.data.data);

const toReportNumber = (value: unknown): number => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  const parsed = typeof value === "string" ? Number(value) : NaN;

  return Number.isFinite(parsed) ? parsed : 0;
};

export type RevenueCategoryKey = "service" | "product" | "membership" | "packages";
export type RevenueCategoryBreakdown = Record<RevenueCategoryKey, number | null>;

export type GenericReportRequest = Record<string, unknown>;
export type GenericReportResponse = Record<string, unknown>;

export type SalesSummaryDetailItem = {
  taxAmount?: number;
  taxableAmount?: number;
  discountAmount: number;
  id: string;
  itemId: string | null;
  itemType: string;
  name: string;
  quantity: number;
  staffName: string | null;
  totalPrice: number;
  unitPrice: number;
};

export type SalesSummaryDetailPayment = {
  membershipDiscountUsed?: number;
  dueAmount: number;
  ewalletUsed: number;
  membershipWalletUsed: number;
  paidAmount: number;
  referralCreditUsed: number;
  rewardPointsValue: number;
  taxBreakdown: unknown[] | null;
};

export type SalesSummaryDetailSale = {
  appointmentId: string | null;
  clientName: string | null;
  clientPhone: string | null;
  couponCode: string | null;
  couponDiscountAmount: number;
  createdAt: string;
  discountAmount: number;
  exCharges: number;
  id: string;
  invoiceNumber: string | null;
  manualDiscountAmount: number;
  notes: string | null;
  paymentMethod: string | null;
  paymentReference: string | null;
  referralDiscountAmount: number;
  staffName: string | null;
  status: string;
  subtotal: number;
  taxAmount: number;
  tipAmount: number;
  totalAmount: number;
};

export type SalesSummaryDetailResponse = {
  items: SalesSummaryDetailItem[];
  payment: SalesSummaryDetailPayment | null;
  sale: SalesSummaryDetailSale | null;
};

export const reportService = {
  async getStaffPerformanceReport(request: GenericReportRequest): Promise<GenericReportResponse> {
    // Export returns all filtered staff. Sum the backend's bill-level allocation,
    // rather than deriving due from item revenue or only the visible page.
    const response = await this.getReport(REPORT.STAFF_PERFORMANCE, { ...request, is_export: true });
    const rows = (Array.isArray(response.rows) ? response.rows : []) as Record<string, unknown>[];
    const totals = rows.reduce<{ totalBill: number; pendingAmount: number; paidAmount: number }>((sum, row) => ({
      totalBill: sum.totalBill + toReportNumber(row.invoiceCount),
      pendingAmount: sum.pendingAmount + toReportNumber(row.due),
      paidAmount: sum.paidAmount + toReportNumber(row.collected),
    }), { totalBill: 0, pendingAmount: 0, paidAmount: 0 });
    const page = Math.max(1, Number(request.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(request.limit) || 10));
    return {
      ...response,
      rows: rows.slice((page - 1) * limit, page * limit),
      stats: { ...(response.stats as Record<string, unknown> ?? {}), ...totals },
      pagination: { page, limit, total: rows.length, totalPages: Math.ceil(rows.length / limit) },
    };
  },
  /**
   * Collected and billed revenue for exact dates — the same request and stats
   * as the web Sales Summary report: only paid/partial sales, GST included.
   * `billed` is the backend's total_sale (sum of each invoice's rounded total),
   * so it matches the web instead of re-adding unrounded item amounts.
   */
  async getRevenueSummary(range: { start_date: string; end_date: string }) {
    const response = await this.getReport(REPORT.SALES_SUMMARY, {
      ...range,
      payment_statuses: ["paid", "partial"],
      include_gst: true,
      page: 1,
      limit: 1,
    });
    const stats = response.stats as { receivedAmount?: unknown; totalSale?: unknown; totalGst?: unknown } | undefined;
    const toAmount = (value: unknown) => {
      const amount = typeof value === "string" ? Number(value) : value;
      return typeof amount === "number" && Number.isFinite(amount) ? amount : null;
    };
    const collected = toAmount(stats?.receivedAmount);
    if (collected === null) throw new Error("Revenue total is unavailable for the selected date range.");
    return { collected, billed: toAmount(stats?.totalSale), gst: toAmount(stats?.totalGst) };
  },
  /** Collected revenue split by item type, for the Revenue breakdown sheet.
   * Each item type has its own salon-wide report; the Sales Summary stats
   * carry no per-category split. Shares are of the category total, which can
   * differ slightly from Sales Summary's received amount (different bases).
   * One failing category must not blank the sheet, so each resolves to null.
   */
  async getRevenueCategoryBreakdown(
    range: { start_date: string; end_date: string },
    onPartial?: (key: RevenueCategoryKey, value: number | null) => void,
  ): Promise<RevenueCategoryBreakdown> {
    const base = { ...range, page: 1, limit: 1 };
    const amount = (value: unknown) => {
      const parsed = typeof value === "string" ? Number(value) : value;
      return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null;
    };
    const pick = async (
      key: RevenueCategoryKey,
      endpoint: `/api/report/${string}`,
      read: (stats: Record<string, unknown>) => unknown,
    ) => {
      let value: number | null = null;
      try {
        const response = await this.getReport(endpoint, base);
        value = amount(read((response.stats ?? {}) as Record<string, unknown>));
      } catch {
        value = null;
      }
      // Report the slice the moment it lands, so the sheet fills in rather
      // than waiting on the slowest of the four reports.
      onPartial?.(key, value);
      return value;
    };

    const [service, product, membership, packages] = await Promise.all([
      pick("service", REPORT.SERVICE_SALE, (s) => s.totalRevenue),
      pick("product", REPORT.PRODUCT_RETAIL, (s) => s.totalRevenue),
      pick("membership", REPORT.MEMBER_SALE, (s) => s.totalRevenue),
      // Packages bill up front, so the collected figure is the right one here.
      pick("packages", REPORT.PACKAGE_SALE, (s) => s.totalReceived ?? s.totalSaleValue),
    ]);
    return { service, product, membership, packages };
  },
  /** Same item-level revenue (including GST) as the Staff Performance drill-down.
   * The report endpoint resolves the salon from the authenticated session.
   */
  async getStaffPerformanceRevenue(range: { start_date: string; end_date: string }, allStaff = false) {
    const records: { id: string; name: string; revenue: number }[] = [];
    let page = 1;
    do {
      const response = await this.getReport(REPORT.STAFF_PERFORMANCE, {
        ...range,
        include_gst: true,
        page,
        limit: allStaff ? 200 : 8,
      });
      const rows = response.rows as {
        staffId: string; staffName: string; totalRevenue: number | string;
      }[] | undefined;
      const mapped = (Array.isArray(rows) ? rows : []).map((row) => ({
        id: row.staffId,
        name: row.staffName,
        revenue: toReportNumber(row.totalRevenue),
      }));
      records.push(...mapped);
      const pagination = response.pagination as { totalPages?: number } | undefined;
      if (!allStaff || page >= (pagination?.totalPages ?? 1)) return records;
      if (mapped.length === 0) throw new Error("Incomplete staff revenue pagination");
      page += 1;
    } while (true);
  },

  /** Average customer rating for staff in a date range (client-rating report stats). */
  async getStaffRating(staffIds: string[], range: { start_date: string; end_date: string }) {
    const response = await this.getReport(REPORT.CLIENT_RATING, { ...range, staff_ids: staffIds, page: 1, limit: 1 });
    const stats = (response.stats ?? {}) as { averageRating?: unknown; totalReviews?: unknown };
    return { averageRating: toReportNumber(stats.averageRating), totalReviews: toReportNumber(stats.totalReviews) };
  },

  async getReport(
    endpoint: `/api/report/${string}`,
    request: GenericReportRequest,
  ): Promise<GenericReportResponse> {
    const response = await api.post<ApiResponse<unknown>>(
      `${getReportApiOrigin()}${endpoint}`,
      request,
    );

    const report = unwrap<GenericReportResponse>(response);
    if (endpoint !== REPORT.SALES_SUMMARY || !Array.isArray(report.rows)) return report;
    const rows = await Promise.all(report.rows.map(async (row) => {
      const item = row as Record<string, unknown>;
      if (!item.id || toReportNumber(item.membershipWalletUsed) <= 0) return row;
      const detailResponse = await api.get<ApiResponse<unknown>>(
        `${getReportApiOrigin()}${REPORT.SALES_SUMMARY_DETAIL(String(item.id))}`,
      );
      const detail = unwrap<SalesSummaryDetailResponse>(detailResponse);
      return detail.payment ? {
        ...item,
        membershipWalletUsed: detail.payment.membershipWalletUsed,
        membershipLoyaltyUsed: detail.payment.membershipDiscountUsed ?? 0,
      } : row;
    }));
    return { ...report, rows };
  },

  async getSalesSummaryDetail(saleId: string): Promise<SalesSummaryDetailResponse> {
    const [response, invoice] = await Promise.all([
      api.get<ApiResponse<unknown>>(`${getReportApiOrigin()}${REPORT.SALES_SUMMARY_DETAIL(saleId)}`),
      salesService.getSale(saleId).catch(() => null),
    ]);
    const detail = unwrap<SalesSummaryDetailResponse>(response);
    const lines = new Map(invoice?.lineItems.map(line => [line.id, line]));
    return { ...detail, items: (detail.items ?? []).map(item => {
      const line = lines.get(item.id);
      return line ? { ...item, taxAmount: line.taxAmount, taxableAmount: line.taxableAmount } : item;
    }) };
  },

  async getConsumableUsage(branchId: string): Promise<ConsumableUsageReportResponse> {
    const response = await api.get<ApiResponse<unknown>>(REPORT.STOCK_RECONCILIATION, {
      params: { branch_id: branchId },
    });
    const rows = camelize<ConsumableUsageReportRow[]>(response.data.data);

    return {
      rows: (Array.isArray(rows) ? rows : []).map((row) => ({
        ...row,
        actualConsumable: toReportNumber(row.actualConsumable),
        actualStock: toReportNumber(row.actualStock),
        adjustConsumable: toReportNumber(row.adjustConsumable),
        adjustStock: toReportNumber(row.adjustStock),
        consumableDifference: toReportNumber(row.consumableDifference),
        stockDifference: toReportNumber(row.stockDifference),
        stockValue: toReportNumber(row.stockValue),
      })),
    };
  },
};
