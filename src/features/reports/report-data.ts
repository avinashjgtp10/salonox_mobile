import type { ReportData } from "@/store/report/report.slice";
import type { ReportSlug } from "@/features/reports/report-config";
import { clientSourceLabel } from "@/features/clients/constants/clientSources";
import { formatCurrency } from "@/utils/currency";
import { formatAppDate, formatAppDateTime } from "@/utils/dateTime";
import { formatInvoiceNumber } from "@/utils/receipt";

export type ReportRow = Record<string, unknown>;

const asRows = (value: unknown): ReportRow[] =>
  Array.isArray(value)
    ? value.filter((item): item is ReportRow => item !== null && typeof item === "object")
    : [];

export const withWaCampaignRates = (rows: ReportRow[]): ReportRow[] => rows.map((row) => {
  const sent = Number(row.sent);
  const delivered = Number(row.delivered);
  const read = Number(row.read);
  const rate = (count: number) => sent > 0 && Number.isFinite(sent) && Number.isFinite(count)
    ? Math.round(count / sent * 1000) / 10
    : 0;
  return { ...row, deliveryRate: rate(delivered), readRate: rate(read) };
});

// The client rating report's serviceRatings column arrives as a list of
// objects, one per service the client rated. The table and the CSV both show
// plain text, so it is rendered the way the web report's "Services Rated"
// column reads: service name, the staff who did it, and that service's stars.
export const serviceRatingsLabel = (value: unknown): string => {
  if (typeof value === "string") return value || "—";
  if (!Array.isArray(value)) return "—";
  return value
    .map((entry) => {
      const item = (entry ?? {}) as Record<string, unknown>;
      const name = String(item.serviceName ?? item.service_name ?? "").trim();
      if (!name) return "";
      const staff = String(item.staffName ?? item.staff_name ?? "").trim();
      const rating = Number(item.rating ?? 0);
      return `${name}${staff ? ` (${staff})` : ""}${rating ? ` ${rating}★` : ""}`;
    })
    .filter(Boolean)
    .join(", ") || "—";
};

export const getReportRows = (slug: ReportSlug, data: ReportData | null): ReportRow[] => {
  if (!data) return [];
  const rows = asRows(data.rows);
  if (slug === "wa-marketing-campaign") return withWaCampaignRates(rows);
  // Flattened here rather than only at render time: reportColumns drops any
  // key whose values are objects, which is why this column never appeared.
  // Marketing Feedback & Ratings is the same report on the same endpoint,
  // listed under Marketing, so it needs the same row treatment.
  if (slug === "client-rating" || slug === "marketing-feedback") return rows.map((row) => ({ ...row, serviceRatings: serviceRatingsLabel(row.serviceRatings) }));
  // Highest quantity sold first. The endpoint orders by profit and offers no
  // sort option, so the ranking is applied here, over the whole report (see
  // report-request: this one is fetched unpaginated). Profit breaks ties.
  if (slug === "product-margin") {
    return [...rows].sort((left, right) =>
      Number(right.quantity ?? 0) - Number(left.quantity ?? 0)
      || Number(right.profit ?? 0) - Number(left.profit ?? 0));
  }
  if (slug !== "client-source") return rows;
  const total = rows.reduce((sum, row) => sum + Number(row.clients || 0), 0);
  return rows.map(row => {
    const source = String(row.source || "not_set");
    const clients = Number(row.clients || 0);
    const revenue = Number(row.revenue || 0);
    return {
      ...row, clients, revenue,
      source: source === "not_set" ? "Not set" : clientSourceLabel(source) || source.replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase()),
      clientSharePct: total ? Math.round(clients / total * 1000) / 10 : 0,
      avgRevenue: clients ? revenue / clients : 0,
    };
  });
};

export const getReportSummary = (slug: ReportSlug, data: ReportData | null): ReportRow | null => {
  if (!data) return null;
  if (slug === "client-source") {
    const stats = data.stats as ReportRow | undefined;
    const [top] = getReportRows(slug, data);
    return {
      totalClients: stats?.totalClients ?? 0,
      topSource: top ? { name: top.source, count: top.clients } : "—",
      totalVisits: stats?.totalVisits ?? 0,
      revenueGenerated: stats?.totalRevenue ?? 0,
    };
  }
  // Staff Sales drops its Total Sale card: the web report doesn't show one
  // either, and the figure is just Total Paid + Total Due, both of which stay.
  // Dropped from the summary itself so it stays gone under "More totals" too.
  if (slug === "staff-sales") {
    const stats = { ...((data.stats ?? {}) as ReportRow) };
    delete stats.totalSale;
    return stats;
  }
  if (slug === "staff-performance") {
    const stats = (data.stats ?? {}) as ReportRow;
    return {
      totalBill: stats.totalBill,
      pendingAmount: stats.pendingAmount,
      paidAmount: stats.paidAmount,
      totalStaff: stats.totalStaff,
      totalRevenue: stats.totalRevenue,
      serviceRevenue: stats.serviceRevenue,
      productRevenue: stats.productRevenue,
      packageRevenue: stats.packageRevenue,
      membershipRevenue: stats.membershipRevenue,
      totalCommission: stats.totalCommission,
    };
  }
  if (data.stats && typeof data.stats === "object") return data.stats as ReportRow;
  if (typeof data.totalAmount === "number") return { totalAmount: data.totalAmount };
  return null;
};

export const getReportPagination = (data: ReportData | null) => {
  if (!data?.pagination || typeof data.pagination !== "object") return null;
  const pagination = data.pagination as Record<string, unknown>;
  return {
    limit: typeof pagination.limit === "number" ? pagination.limit : 10,
    page: typeof pagination.page === "number" ? pagination.page : 1,
    total: typeof pagination.total === "number" ? pagination.total : 0,
    totalPages: typeof pagination.totalPages === "number" ? pagination.totalPages : 1,
  };
};

export const humanizeReportKey = (key: string) =>
  key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (letter) => letter.toUpperCase());

const currencyKey = /(amount|revenue|price|sale|spend|cost|profit|balance|payout|earned|value|tax|total|paid|due|commission|pay|avgticket)$/i;
const percentKey = /(pct|percent|deliveryRate|readRate)$/i;
// Money fields whose names don't end in one of the words above. Each is shown
// with formatAmount (₹, 2 decimals) in the matching web report.
const MONEY_KEYS = new Set([
  "amountDeducted", "avgBill", "avgSpendPerClient", "baseSalary", "billAverage", "bonus",
  "pending", "cashExpense", "collected", "deductions", "ewalletUsed", "inStoreCash", "membershipWalletUsed",
  "packageUsed", "paidOut", "referralCreditUsed", "revenueGenerated", "salaryAdvance", "tips", "membershipLoyaltyUsed",
  "totalAmountCollected", "totalBilled", "totalCashExpense", "totalCollected", "totalDiscount",
  "totalDiscountGiven", "totalEwallet", "totalGst", "totalLoyaltyGiven", "totalMembership",
  "totalNetPayroll", "totalPackage", "totalPending", "totalReceived", "totalReferral",
  "totalRevenueGenerated", "totalRewards", "totalSpendWhenActive", "totalTaxCollected", "totalTip",
  "totalTips", "totalWalletUsed",
]);
// Counts and points whose names happen to end in a money word; the web shows
// these as plain numbers.
const NOT_MONEY_KEYS = new Set([
  "daysSinceLastSale", "invoicesWithTax", "pointsEarned", "totalCustomersWithDue",
  "totalPointsEarned", "withBalance",
]);
const isMoneyKey = (key: string) => !NOT_MONEY_KEYS.has(key) && (MONEY_KEYS.has(key) || currencyKey.test(key));
const NUMERIC_STRING = /^-?\d+(\.\d+)?$/;

export const isCollectedByMethod = (key: string) => /^collected_?by_?method$/i.test(key);

// Worked/break time reads as "8 hours 30 min", never as a raw seconds or
// decimal-hours number. Same wording and rounding as the web's
// formatDurationHours, so the attendance table matches it cell for cell.
const formatDurationHours = (hours: number): string => {
  const total = Math.max(0, Math.round(hours * 60));
  const wholeHours = Math.floor(total / 60);
  const minutes = total % 60;
  const parts: string[] = [];
  if (wholeHours > 0) parts.push(`${wholeHours} ${wholeHours === 1 ? "hour" : "hours"}`);
  if (minutes > 0 || wholeHours === 0) parts.push(`${minutes} min`);
  return parts.join(" ");
};

// hoursWorked arrives in hours, the break columns in seconds.
const DURATION_KEYS: Record<string, number> = { breakSeconds: 3600, hoursWorked: 1, totalBreakSeconds: 3600 };

export const formatReportValue = (key: string, value: unknown, multilineDate = false): string => {
  // CSV export formats the raw rows, which still hold the object list.
  if (key === "serviceRatings" || key === "service_ratings") return serviceRatingsLabel(value);
  if (isCollectedByMethod(key) && Array.isArray(value)) {
    return value.flatMap((entry) => {
      if (typeof entry?.method !== "string") return [];
      return [`${humanizeReportKey(entry.method)}: ${formatReportValue("amount", entry.amount)}`];
    }).join("\n") || "—";
  }
  if (value === null || value === undefined || value === "") return "—";
  if (/^payment_?reference$/i.test(key)) {
    let reference = value;
    if (typeof reference === "string") {
      try { reference = JSON.parse(reference); } catch { return String(value); }
    }
    if (reference && typeof reference === "object" && !Array.isArray(reference)) {
      const entries = Object.entries(reference).map(([method, amount]) => {
        const label = humanizeReportKey(method.replace(/_/g, " "));
        const numeric = typeof amount === "number" || (typeof amount === "string" && NUMERIC_STRING.test(amount.trim()));
        return `${label}: ${numeric ? formatCurrency(Number(amount)) : String(amount ?? "—")}`;
      });
      return entries.join(", ") || "—";
    }
  }
  if (key === "invoiceNumber" || key === "invoiceNo") {
    return formatInvoiceNumber(
      typeof value === "string" || typeof value === "number" ? value : null,
    ) ?? "—";
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  // An empty list reads as "—", like every other empty cell (the web reports
  // do the same) rather than leaving the cell blank.
  if (Array.isArray(value)) return value.join(", ") || "—";
  // Postgres numeric columns can arrive as strings ("1856.40"); money must still
  // be shown as money.
  if (typeof value === "string" && isMoneyKey(key) && NUMERIC_STRING.test(value.trim())) {
    return formatCurrency(Number(value));
  }
  if (typeof value === "number") {
    if (DURATION_KEYS[key]) return formatDurationHours(value / DURATION_KEYS[key]);
    if (percentKey.test(key)) return `${value.toLocaleString("en-IN")}%`;
    if (isMoneyKey(key)) return formatCurrency(value);
    return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatAppDate(value, "—");
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T| )/.test(value)) {
    return formatAppDateTime(value, "—", multilineDate ? "\n" : undefined);
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (typeof record.name === "string") {
      return typeof record.count === "number"
        ? `${record.name} (${record.count.toLocaleString("en-IN")})`
        : record.name;
    }
    if (typeof record.label === "string") return record.label;
    if (typeof record.title === "string") return record.title;
    return "—";
  }
  return String(value);
};
