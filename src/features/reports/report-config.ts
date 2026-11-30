import { WEB_REPORT_CATALOG, type WebReportSlug } from "./web-report-catalog";
import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";
import { REPORT_FILTER_FIELDS } from "./report-filters";
import { getDateRangePreset } from "@/utils/dateRangePresets";

export type ReportSlug = WebReportSlug
  | "sales-summary"
  | "daily-sheet"
  | "product-retail"
  | "service-sale"
  | "gst-report"
  | "product-margin"
  | "reward"
  | "ewallet"
  | "payment-collection"
  | "cash-management"
  | "client-revenue"
  | "customer-frequency"
  | "lost-customers"
  | "vip-customers"
  | "service-frequency"
  | "referral-report"
  | "client-rating"
  | "staff-sales"
  | "staff-performance"
  | "staff-item-sales"
  | "commission-report"
  | "attendance-report"
  | "staff-leave-report"
  | "payroll-history"
  | "rebooking-rate"
  | "appointment-detail"
  | "upcoming-appointments"
  | "product-inventory"
  | "consumable-usage"
  | "supplier-report"
  | "package-sale"
  | "package-history"
  | "member-sale"
  | "membership-history"
  | "wa-marketing-campaign"
  | "marketing-feedback"
  | "open-rate"
  | "reply-rate";

export type ReportGroup =
  | "Sales"
  | "Payments"
  | "Customers"
  | "Staff"
  | "Appointments"
  | "Inventory"
  | "Package & Membership"
  | "Marketing";

export type ReportFilterKey =
  | "genders" | "sources" | "client_source" | "has_membership" | "has_package" | "birth_month" | "anniversary_month"
  | "total_spend_min" | "total_spend_max" | "joined_from" | "joined_to" | "last_visit_from" | "last_visit_to"
  | "follow_up_date" | "product_ids" | "product_type" | "supplier_id" | "city" | "country" | "category"
  | "new_within_days" | "cancelled_within_days" | "window_days" | "upcoming_within_days" | "rebooking_days"
  | "gst_mode" | "sort_by" | "sort_dir" | "opening_from" | "opening_to"
  | "brand_ids" | "payment_modes" | "item_types" | "include_gst" | "leave_types"
  | "gender" | "membership_status" | "reward_status" | "min_visits"
  | "membership_ids" | "package_names" | "service_names" | "package_statuses"
  | "template_ids" | "delivery_bucket" | "read_bucket" | "campaign_ids"
  | "channels" | "message_statuses" | "campaign_statuses"
  | "date_from" | "date_to" | "expiry_from" | "expiry_to"
  | "start_date"
  | "end_date"
  | "date"
  | "staff_id"
  | "staff_ids"
  | "client_ids"
  | "service_ids"
  | "category_ids"
  | "package_ids"
  | "membership_names"
  | "benefit_types"
  | "pricing_types"
  | "payment_statuses"
  | "payment_methods"
  | "segments"
  | "appointment_types"
  | "vip_min_spend"
  | "low_max_spend"
  | "status"
  | "category_id"
  | "search"
  | "service_id"
  | "product_id"
  | "period"
  | "item_type"
  | "from"
  | "to"
  | "statuses"
  | "branch_id"
  | "campaign_id"
  | "report_type"
  | "customer_type"
  | "lost_days"
  | "min_rating"
  | "brand_id"
  | "stock_status"
  | "engagement_bucket"
  | "include_trend";

export type ReportFilters = Partial<Record<ReportFilterKey, string>> & {
  page?: number;
  limit?: number;
};

type ReportAvailability = "available" | "unavailable";

export type ReportConfig = {
  source?: "commissions" | "tips" | "attendance" | "leaves" | "suppliers" | "purchases" | "consumables";
  columns?: readonly { key: string; label: string }[];
  emptyMessage: string;
  endpoint?: `/api/report/${string}` | "/inventory/stock-reconciliation";
  exportSupported: boolean;
  filters: ReportFilterKey[];
  group: ReportGroup;
  icon: ComponentProps<typeof Ionicons>["name"];
  paginated: boolean;
  permission: "view_reports";
  primaryFields: string[];
  /** Search box hint; defaults to "Search <report title>". */
  searchPlaceholder?: string;
  slug: ReportSlug;
  status: ReportAvailability;
  statusReason?: string;
  subtitle: string;
  title: string;
  /**
   * Website report layout: date range + "Filters" button in one row, then the
   * summary cards, then the search box directly above the list.
   */
  websiteLayout?: boolean;
  /** Show `columns` and nothing else - no extra column per leftover row key. */
  exactColumns?: boolean;
};

// Tip Report is specified as these five columns only (the web grid also
// carries a Tips Earned column; the app's table is kept to the tip payout
// figures). "status" is derived per staff member - see report-operational-data.
const TIP_REPORT_COLUMNS = [
  { key: "staffName", label: "Staff" },
  { key: "transactions", label: "Transaction" },
  { key: "pending", label: "Tip Pending" },
  { key: "paid", label: "Paid" },
  { key: "status", label: "Status" },
] as const;

// Commission Report is specified as these eight columns only. Same shape as
// the web grid; "status" is derived per staff member in report-operational-data.
const COMMISSION_REPORT_COLUMNS = [
  { key: "staffName", label: "Staff Full Name" },
  { key: "items", label: "Item" },
  { key: "transactions", label: "Transaction" },
  { key: "revenue", label: "Revenue" },
  { key: "earned", label: "Commission Earned" },
  { key: "pending", label: "Pending" },
  { key: "paid", label: "Paid" },
  { key: "status", label: "Status" },
] as const;

// Attendance Report shows these seven columns only - the same set as the web
// grid. Everything else the attendance API returns per row (createdAt,
// updatedAt, staffRole, scheduledSeconds, totalWorkedSeconds, the session
// lists) is deliberately left out.
const ATTENDANCE_REPORT_COLUMNS = [
  { key: "date", label: "Date" },
  { key: "staffName", label: "Staff" },
  { key: "status", label: "Status" },
  { key: "checkIn", label: "Check In" },
  { key: "checkOut", label: "Check Out" },
  { key: "breakSeconds", label: "Break Time" },
  { key: "hoursWorked", label: "Actual Working Hours" },
] as const;

// Reports whose table is a fixed set of columns, rather than the preferred
// list plus a column for every other key the API happens to return.
const EXACT_COLUMN_REPORTS = new Set<string>(["attendance-report", "commission-report", "product-retail", "purchase-history", "staff-leave-report", "tip-report"]);

// Product Retail Report is specified as these twelve columns only. The API
// also returns the client's phone, unit price, tax/taxable amounts and the due
// amount per line; none of them belong in this table.
const PRODUCT_RETAIL_REPORT_COLUMNS = [
  { key: "date", label: "Date" },
  { key: "invoiceNo", label: "Invoice No." },
  { key: "clientName", label: "Client" },
  { key: "staffName", label: "Staff" },
  { key: "productName", label: "Product Name" },
  { key: "categoryName", label: "Category" },
  { key: "brandName", label: "Brand" },
  { key: "quantity", label: "Quantity" },
  { key: "total", label: "Total" },
  { key: "paidAmount", label: "Paid Amount" },
  { key: "paymentMethod", label: "Payment Method" },
  { key: "status", label: "Status" },
] as const;

// Staff Leave Report. The web grid shows Staff/Type/From/To/Days/Reason only,
// but /staff/leaves/report also returns each record's status and created_at,
// so this table reports those two as well.
const STAFF_LEAVE_REPORT_COLUMNS = [
  { key: "staffName", label: "Staff Full Name" },
  { key: "leaveType", label: "Leave Type" },
  { key: "startDate", label: "Leave Start Date" },
  { key: "endDate", label: "Leave End Date" },
  { key: "days", label: "Total Leave Days" },
  { key: "reason", label: "Reason" },
  { key: "appliedDate", label: "Applied Date" },
  { key: "status", label: "Status" },
] as const;

const available = (
  config: Omit<ReportConfig, "exportSupported" | "permission" | "status">,
): ReportConfig => ({
  ...config,
  exportSupported: false,
  permission: "view_reports",
  status: "available",
});

const unavailable = (
  config: Omit<ReportConfig, "endpoint" | "exportSupported" | "permission" | "status">,
): ReportConfig => ({
  ...config,
  exportSupported: false,
  permission: "view_reports",
  status: "unavailable",
});

const baseReportConfigs: ReportConfig[] = [
  available({ slug: "sales-summary", title: "Sales Summary", subtitle: "View every bill raised for a period - totals, payments, balances and status.", group: "Sales", icon: "analytics-outline", endpoint: "/api/report/sales-summary", filters: ["start_date", "end_date", "staff_id", "status", "category_id", "search"], paginated: true, primaryFields: ["invoiceNumber", "clientName", "price", "status"], emptyMessage: "No sales found" }),
  available({ slug: "daily-sheet", title: "Daily Sheet", subtitle: "A single day's transactions - tickets, services, staff and collections.", group: "Sales", icon: "calendar-outline", endpoint: "/api/report/daily-sheet", filters: ["date", "staff_id", "service_id", "search"], paginated: true, primaryFields: ["ticketNo", "clientName", "service", "amount"], emptyMessage: "No daily transactions found" }),
  available({ slug: "product-retail", title: "Product Retail", subtitle: "Products sold directly to clients.", group: "Sales", icon: "bag-handle-outline", endpoint: "/api/report/product-retail", filters: ["start_date", "end_date", "product_id", "search"], paginated: true, primaryFields: ["productName", "clientName", "quantity", "total"], emptyMessage: "No product sales found", searchPlaceholder: "Product, client or invoice", websiteLayout: true }),
  available({ slug: "service-sale", title: "Service Sale", subtitle: "Every service sold, with revenue and staff/client detail.", group: "Sales", icon: "cut-outline", endpoint: "/api/report/service-sale", filters: ["start_date", "end_date", "staff_id", "search"], paginated: true, primaryFields: ["serviceName", "staffName", "clientName", "price"], emptyMessage: "No service sales found" }),
  available({ slug: "gst-report", title: "GST Report", subtitle: "Tax collected per invoice.", group: "Sales", icon: "document-text-outline", endpoint: "/api/report/gst", filters: ["start_date", "end_date", "staff_id", "search"], paginated: true, primaryFields: ["invoiceNo", "clientName", "taxableAmount", "taxAmount"], emptyMessage: "No GST records found" }),
  available({ slug: "product-margin", title: "Product Margin", subtitle: "Profit margin per product.", group: "Sales", icon: "trending-up-outline", endpoint: "/api/report/product-margin", filters: ["start_date", "end_date"], paginated: false, primaryFields: ["productName", "quantity", "profit", "marginPct"], emptyMessage: "No product margins found" }),
  available({ slug: "reward", title: "Reward", subtitle: "Reward points available and redeemed to date, per client.", group: "Sales", icon: "gift-outline", endpoint: "/api/report/reward-points", filters: ["search"], paginated: true, primaryFields: ["clientName", "pointsAvailable", "pointsEarned", "pointsRedeemed"], emptyMessage: "No reward points found" }),
  available({ slug: "ewallet", title: "E-Wallet", subtitle: "Client e-wallet balances.", group: "Sales", icon: "wallet-outline", endpoint: "/api/report/ewallet", filters: ["start_date", "end_date", "search"], paginated: true, primaryFields: ["clientName", "phone", "balance", "email"], emptyMessage: "No wallet balances found" }),

  available({ slug: "payment-collection", title: "Payment Collection Report", subtitle: "Outstanding balances per bill.", group: "Payments", icon: "cash-outline", endpoint: "/api/report/payment-collection", filters: ["start_date", "end_date", "staff_ids", "payment_statuses", "payment_methods", "search"], paginated: true, primaryFields: ["invoiceNumber", "customerName", "contact", "totalAmount", "paidAmount", "dueAmount", "paymentMethod", "paymentStatus", "staffName", "paymentDate"], emptyMessage: "No payment collection records" }),
  unavailable({ slug: "cash-management", title: "Cash Management Report", subtitle: "Live POS cash management is a separate module.", group: "Payments", icon: "receipt-outline", filters: ["date"], paginated: false, primaryFields: ["label", "amount"], emptyMessage: "No cash management data", statusReason: "Separate live POS/Cash Management feature, not a Reports API route." }),

  available({ slug: "client-revenue", title: "Client Revenue", subtitle: "Total spend, visit count and average ticket per client.", group: "Customers", icon: "people-outline", endpoint: "/api/report/client-revenue", filters: ["start_date", "end_date", "search"], paginated: true, primaryFields: ["clientName", "visits", "totalSpend", "lastVisit"], emptyMessage: "No client revenue found" }),
  available({ slug: "customer-frequency", title: "Customer Frequency", subtitle: "New, returning, frequent and lost customer analysis.", group: "Customers", icon: "repeat-outline", endpoint: "/api/report/customer-frequency", filters: ["start_date", "end_date", "search", "customer_type"], paginated: true, primaryFields: ["clientName", "visits", "totalSpend", "lastVisit"], emptyMessage: "No customer frequency records found" }),
  available({ slug: "lost-customers", title: "Lost Clients Report", subtitle: "Clients who stopped visiting within your chosen inactivity window.", group: "Customers", icon: "person-remove-outline", endpoint: "/api/report/lost-customers", filters: ["start_date", "end_date", "search", "lost_days", "staff_ids"], paginated: true, primaryFields: ["clientName", "lastVisit", "daysSinceLastVisit", "totalSpend"], emptyMessage: "No lost customers found" }),
  available({ slug: "vip-customers", title: "VIP Customers", subtitle: "Top spending customers by configurable thresholds.", group: "Customers", icon: "star-outline", endpoint: "/api/report/customer-spend", filters: ["start_date", "end_date", "vip_min_spend", "low_max_spend", "segments", "staff_ids", "search"], paginated: true, primaryFields: ["clientName", "contact", "spendSegment", "visits", "totalSpend", "avgTicket", "firstVisit", "lastVisit", "daysSinceLastVisit"], emptyMessage: "No VIP customers found" }),
  available({ slug: "service-frequency", title: "Service Frequency", subtitle: "How often each client returns for a given service.", group: "Customers", icon: "cut-outline", endpoint: "/api/report/service-frequency", filters: ["start_date", "end_date", "service_ids", "category_ids", "staff_ids", "search"], paginated: true, primaryFields: ["clientName", "contact", "serviceName", "categoryName", "visits", "totalSpend", "firstVisit", "lastVisit", "daysSinceLastVisit"], emptyMessage: "No service frequency records" }),
  available({ slug: "referral-report", title: "Referral Report", subtitle: "Who referred whom, visits, revenue and reward status.", group: "Customers", icon: "people-circle-outline", endpoint: "/api/report/referral", filters: ["start_date", "end_date", "search"], paginated: true, primaryFields: ["referredClientName", "referrerName", "visits", "totalSpend"], emptyMessage: "No referral records found" }),
  available({ slug: "client-rating", title: "Client Rating Report", subtitle: "Post-visit ratings, reviews per client and spend.", group: "Customers", icon: "star-half-outline", endpoint: "/api/report/client-rating", filters: ["start_date", "end_date", "search", "min_rating"], paginated: true, primaryFields: ["clientName", "rating", "staffName", "reviewDate"], emptyMessage: "No client ratings found" }),

  available({ slug: "staff-sales", title: "Staff Sales", subtitle: "Revenue generated by each staff member.", group: "Staff", icon: "bar-chart-outline", endpoint: "/api/report/staff-sales", filters: ["start_date", "end_date", "period", "staff_id"], paginated: false, primaryFields: ["staffName", "itemDescription", "price", "status"], emptyMessage: "No staff sales found" }),
  available({ slug: "staff-performance", title: "Staff Performance", subtitle: "Invoices, items sold, revenue, commission, collected and due.", group: "Staff", icon: "speedometer-outline", endpoint: "/api/report/staff-performance", filters: ["start_date", "end_date", "staff_ids", "search"], paginated: true, primaryFields: ["staffName", "invoiceCount", "totalRevenue", "commission"], emptyMessage: "No staff performance records found" }),
  available({ slug: "staff-item-sales", title: "Service, Product, Membership & Package Sold by Staff", subtitle: "What each staff member sold, by item type.", group: "Staff", icon: "list-outline", endpoint: "/api/report/staff-item-sales", filters: ["start_date", "end_date", "item_type", "staff_id"], paginated: true, primaryFields: ["staffName", "itemName", "quantity", "revenue"], emptyMessage: "No staff item sales found" }),
  unavailable({ slug: "commission-report", title: "Commission Report", subtitle: "Commission earned by each staff member for a month.", group: "Staff", icon: "cash-outline", filters: ["start_date", "end_date"], paginated: false, primaryFields: ["staffFirstName", "totalRevenue", "totalEarned", "pendingPayout"], emptyMessage: "No commissions available", statusReason: "Current backend exposes commission under /staff/commissions, not verified as POST /api/report/*." }),
  unavailable({ slug: "attendance-report", title: "Attendance Report", subtitle: "Daily attendance for every staff member.", group: "Staff", icon: "time-outline", filters: ["start_date", "end_date"], paginated: false, primaryFields: ["staffName", "date", "status", "hoursWorked"], emptyMessage: "No attendance records", statusReason: "Current backend exposes attendance under /attendance/range, not verified as POST /api/report/*." }),
  available({ slug: "staff-leave-report", title: "Staff Leave Report", subtitle: "Every staff leave — type, dates, days taken, reason and approval status.", group: "Staff", icon: "calendar-clear-outline", filters: ["start_date", "end_date", "staff_ids", "leave_types", "statuses", "search"], paginated: false, primaryFields: ["staffName", "leaveType", "startDate", "endDate", "days", "reason", "appliedDate", "status"], emptyMessage: "No staff leave records found" }),
  unavailable({ slug: "payroll-history", title: "Payroll History Report", subtitle: "Payroll run history and payouts.", group: "Staff", icon: "card-outline", filters: ["start_date", "end_date"], paginated: true, primaryFields: ["staffName", "period", "netPay", "status"], emptyMessage: "No payroll history found", statusReason: "No backend implementation found." }),
  unavailable({ slug: "rebooking-rate", title: "Rebooking Rate Report", subtitle: "Rebooking performance by staff and period.", group: "Staff", icon: "refresh-outline", filters: ["start_date", "end_date", "staff_id"], paginated: true, primaryFields: ["staffName", "appointments", "rebooked", "rebookingRate"], emptyMessage: "No rebooking data found", statusReason: "No backend implementation found." }),

  available({ slug: "appointment-detail", title: "Detailed Appointment Reports", subtitle: "Every appointment for a period.", group: "Appointments", icon: "calendar-number-outline", endpoint: "/api/report/appointment-detail", filters: ["from", "to", "statuses"], paginated: true, primaryFields: ["clientName", "serviceName", "appointmentDate", "paymentStatus"], emptyMessage: "No appointments found" }),
  available({ slug: "upcoming-appointments", title: "Upcoming Appointments Report", subtitle: "Future appointments still booked.", group: "Appointments", icon: "alarm-outline", endpoint: "/api/report/upcoming-appointments", filters: ["from", "to", "client_ids", "staff_ids", "service_ids", "package_ids", "statuses", "appointment_types", "search"], paginated: true, primaryFields: ["appointmentDate", "time", "clientName", "mobileNumber", "serviceName", "packageName", "staffName", "appointmentStatus", "appointmentType", "description"], emptyMessage: "No upcoming appointments found" }),

  available({ slug: "product-inventory", title: "Product Inventory", subtitle: "Current on-hand stock, reorder levels and stock value.", group: "Inventory", icon: "layers-outline", endpoint: "/api/report/product-inventory", filters: ["start_date", "end_date", "category_id", "search"], paginated: true, primaryFields: ["productName", "currentStock", "salesRevenue", "status"], emptyMessage: "No inventory products found" }),
  available({ slug: "consumable-usage", title: "Consumable Usage", subtitle: "Products used by staff during services — all-time totals.", group: "Inventory", icon: "flask-outline", endpoint: "/inventory/stock-reconciliation", filters: ["search", "category_id"], paginated: false, primaryFields: ["itemName", "categoryName", "actualConsumable", "adjustConsumable", "consumableDifference", "unit", "remark"], emptyMessage: "No consumable usage found" }),
  unavailable({ slug: "supplier-report", title: "Supplier Report", subtitle: "Suppliers, contact details and location.", group: "Inventory", icon: "business-outline", filters: ["search"], paginated: true, primaryFields: ["name", "phone", "email", "city"], emptyMessage: "No suppliers found", statusReason: "Supplier API exists under /inventory/suppliers, not as POST /api/report/*." }),

  available({ slug: "package-sale", title: "Package Sale", subtitle: "Packages purchased by clients.", group: "Package & Membership", icon: "cube-outline", endpoint: "/api/report/package-sale", filters: ["start_date", "end_date", "search"], paginated: true, primaryFields: ["packageName", "clientName", "totalAmount", "paymentStatus"], emptyMessage: "No package sales found" }),
  available({ slug: "package-history", title: "Package History", subtitle: "Session-by-session package usage history.", group: "Package & Membership", icon: "time-outline", endpoint: "/api/report/package-history", filters: ["start_date", "end_date", "search"], paginated: true, primaryFields: ["packageName", "clientName", "serviceName", "status"], emptyMessage: "No package history found" }),
  available({ slug: "member-sale", title: "Membership Sale", subtitle: "Memberships purchased by clients.", group: "Package & Membership", icon: "diamond-outline", endpoint: "/api/report/member-sale", filters: ["start_date", "end_date", "search"], paginated: true, primaryFields: ["membershipName", "clientName", "pricePaid", "status"], emptyMessage: "No membership sales found" }),
  available({ slug: "membership-history", title: "Membership History", subtitle: "Redemption-by-redemption membership usage.", group: "Package & Membership", icon: "reader-outline", endpoint: "/api/report/membership-history", filters: ["start_date", "end_date", "membership_names", "benefit_types", "pricing_types", "statuses", "staff_ids", "search"], paginated: true, primaryFields: ["date", "clientName", "membershipName", "membershipType", "serviceName", "benefitType", "amountDeducted", "remainingBalance", "sessionsConsumed", "staff", "expiryDate", "status"], emptyMessage: "No membership history found" }),

  available({ slug: "wa-marketing-campaign", title: "WA Marketing Campaign", subtitle: "WhatsApp campaign delivery, read rates and engagement.", group: "Marketing", icon: "logo-whatsapp", endpoint: "/api/report/wa-campaign", filters: ["start_date", "end_date", "search", "engagement_bucket"], paginated: true, primaryFields: ["name", "status", "sent", "openRate"], emptyMessage: "No WhatsApp campaigns found" }),
  available({ slug: "marketing-feedback", title: "Marketing Feedback & Ratings", subtitle: "Post-visit WhatsApp feedback ratings and reviews.", group: "Marketing", icon: "chatbox-ellipses-outline", endpoint: "/api/report/client-rating", filters: ["start_date", "end_date", "search", "min_rating"], paginated: true, primaryFields: ["clientName", "rating", "reviewText", "reviewDate"], emptyMessage: "No marketing feedback found" }),
  available({ slug: "open-rate", title: "Open Rate Report", subtitle: "Campaign opens divided by delivered messages.", group: "Marketing", icon: "mail-open-outline", endpoint: "/api/report/open-rate", filters: ["start_date", "end_date", "campaign_id", "search", "include_trend"], paginated: true, primaryFields: ["name", "sent", "delivered", "openRate"], emptyMessage: "No open-rate campaigns found" }),
  available({ slug: "reply-rate", title: "Reply Rate Report", subtitle: "Replies within 24 hours of campaign delivery.", group: "Marketing", icon: "chatbubbles-outline", endpoint: "/api/report/reply-rate", filters: ["start_date", "end_date", "campaign_id", "search"], paginated: true, primaryFields: ["name", "sent", "replied", "replyRate"], emptyMessage: "No reply-rate campaigns found" }),
];

const DATE_FROM_REPORTS = new Set<ReportSlug>(["product-inventory", "wa-marketing-campaign", "open-rate", "reply-rate", "slow-moving-products", "fast-moving-products", "brand-performance", "purchase-vs-sales", "stock-movement", "birthday-campaign", "purchase-history"]);
const NO_DATE_REPORTS = new Set<ReportSlug>(["all-clients", "reward", "supplier-report", "new-client-follow-up", "cancellation-recovery", "birthday-report", "anniversary-report"]);

export const REPORT_CONFIGS: ReportConfig[] = WEB_REPORT_CATALOG.map((web): ReportConfig => {
  const existing = baseReportConfigs.find((config) => config.slug === web.slug);
  const endpoint = "endpoint" in web ? web.endpoint : existing?.endpoint;
  const source = "source" in web ? web.source : undefined;
  const definitions = REPORT_FILTER_FIELDS[web.slug] ?? [];
  const dates: ReportFilterKey[] = NO_DATE_REPORTS.has(web.slug) ? []
    : DATE_FROM_REPORTS.has(web.slug) ? ["date_from", "date_to"]
    // POST /api/report/online-appointment reads from/to, like the other
    // appointment reports. Without this the screen sent start_date/end_date,
    // which that endpoint ignores - so picking a date changed nothing.
    : web.slug === "consumable-analytics" || web.slug === "online-appointment" ? ["from", "to"]
    : web.slug === "membership-opportunity" ? ["last_visit_from", "last_visit_to"]
    : existing?.filters.filter((key) => ["start_date", "end_date", "from", "to", "date"].includes(key)) ?? ["start_date", "end_date"];
  return {
    ...existing,
    slug: web.slug, title: existing?.title ?? web.title, subtitle: web.subtitle, group: web.group,
    icon: existing?.icon ?? ({ Sales: "analytics-outline", Payments: "cash-outline", Customers: "people-outline", Staff: "people-circle-outline", Appointments: "calendar-outline", Inventory: "cube-outline", "Package & Membership": "gift-outline", Marketing: "chatbubbles-outline" } as const)[web.group],
    endpoint: source === "consumables" ? "/inventory/stock-reconciliation" : endpoint,
    source,
    columns: web.slug === "tip-report" ? TIP_REPORT_COLUMNS
      : web.slug === "commission-report" ? COMMISSION_REPORT_COLUMNS
      : web.slug === "attendance-report" ? ATTENDANCE_REPORT_COLUMNS
      : web.slug === "staff-leave-report" ? STAFF_LEAVE_REPORT_COLUMNS
      : web.slug === "product-retail" ? PRODUCT_RETAIL_REPORT_COLUMNS
      : web.columns,
    exactColumns: EXACT_COLUMN_REPORTS.has(web.slug),
    filters: [...dates, "search", ...definitions.map((field) => field.key)],
    paginated: source === "purchases" ? true : source ? false : existing?.paginated ?? true,
    primaryFields: existing?.primaryFields ?? web.columns.map((column) => column.key),
    emptyMessage: existing?.emptyMessage ?? "No records found",
    exportSupported: false, permission: "view_reports", status: "available", statusReason: undefined,
    websiteLayout: true,
  };
});

export const REPORT_GROUPS: ReportGroup[] = [
  "Sales",
  "Payments",
  "Customers",
  "Staff",
  "Appointments",
  "Inventory",
  "Package & Membership",
  "Marketing",
];

export const MOBILE_DAILY_REPORT_SLUGS = [
  "sales-summary",
  "daily-sheet",
  "staff-sales",
  "appointment-detail",
  "service-sale",
  "product-retail",
  "product-inventory",
  "ewallet",
  "consumable-usage",
] as const satisfies readonly ReportSlug[];

export const VISIBLE_REPORT_CONFIGS = REPORT_CONFIGS;

export const VISIBLE_REPORT_GROUPS = REPORT_GROUPS.filter((group) =>
  VISIBLE_REPORT_CONFIGS.some((config) => config.group === group),
);

export const getReportConfig = (slug: string) =>
  REPORT_CONFIGS.find((config) => config.slug === slug);

export const createDefaultReportFilters = (slug: ReportSlug): ReportFilters => {
  const today = new Date();
  // Every dated report opens on the current month, so the picker shows
  // "This month" rather than a rolling 30-day window.
  const { startDate: monthStart, endDate: monthEnd } = getDateRangePreset("this_month", today);
  const date = (value: Date) =>
    `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  if (slug === "lost-customers") return { lost_days: "90", page: 1, limit: 10 };
  if (NO_DATE_REPORTS.has(slug)) return { page: 1, limit: 10 };
  if (DATE_FROM_REPORTS.has(slug)) return { date_from: monthStart, date_to: monthEnd, page: 1, limit: 10 };
  if (slug === "consumable-analytics") return { from: monthStart, to: monthEnd, page: 1, limit: 10 };
  if (slug === "membership-opportunity") return { last_visit_from: monthStart, last_visit_to: monthEnd, page: 1, limit: 10 };
  const base = { start_date: monthStart, end_date: monthEnd, page: 1, limit: 10 };
  if (slug === "staff-performance") {
    return { start_date: monthStart, end_date: monthEnd, page: 1, limit: 10 };
  }
  if (["product-inventory", "wa-marketing-campaign", "open-rate", "reply-rate"].includes(slug)) {
    return { date_from: monthStart, date_to: monthEnd, page: 1, limit: 10 };
  }

  if (slug === "daily-sheet") return { date: date(today), page: 1, limit: 10 };
  if (slug === "appointment-detail" || slug === "upcoming-appointments" || slug === "online-appointment") {
    return { from: monthStart, to: monthEnd, page: 1, limit: 10 };
  }
  if (slug === "ewallet") {
    return { start_date: monthStart, end_date: monthEnd, page: 1, limit: 10 };
  }
  if (slug === "reward" || slug === "supplier-report") {
    return { page: 1, limit: 10 };
  }
  if (slug === "staff-sales") return { ...base, period: "daily" };
  if (slug === "staff-item-sales") return { ...base, item_type: "service" };
  if (slug === "vip-customers") return { ...base, vip_min_spend: "25000", low_max_spend: "2000" };
  return base;
};
