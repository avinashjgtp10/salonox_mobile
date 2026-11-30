import { api } from "@/services/api";
import type { ReportConfig } from "./report-config";
import type { GenericReportRequest, GenericReportResponse } from "@/services/report.service";

type Row = Record<string, unknown>;
const record = (value: unknown): Row => value && typeof value === "object" && !Array.isArray(value) ? value as Row : {};
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.map(record) : [];
const camel = (row: Row): Row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]));
const number = (value: unknown) => Number(value) || 0;
const selected = (value: unknown): string[] => Array.isArray(value) ? value.map(String) : value ? [String(value)] : [];
const matches = (value: unknown, selection: unknown) => !selected(selection).length || selected(selection).includes(String(value));
// The commission/tip APIs return raw category keys; the web reports show them
// in singular title case, so the Item column reads the same in both.
const toText = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
// The schedule saves a day off as "dayoff" and time off as "timeoff"; both
// reports show them as words, as the web's Staff Leave Report does.
const LEAVE_TYPE_LABELS: Record<string, string> = { dayoff: "Day Off", timeoff: "Time Off" };
const titleCase = (value: unknown) =>
  toText(value).replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const CATEGORY_LABELS: Record<string, string> = {
  services: "Service",
  products: "Product",
  memberships: "Membership",
  packages: "Package",
  gift_cards: "Gift Card",
  cancellation: "Cancellation",
};

/** Read-only adapters for web reports backed by existing operational APIs. */
export async function getOperationalReport(source: NonNullable<ReportConfig["source"]>, request: GenericReportRequest): Promise<GenericReportResponse> {
  let all: Row[] = [];
  let stats: Row = {};
  let filtersAvailable: Row = {};
  const params: Row = Object.fromEntries(Object.entries({ start_date: request.start_date, end_date: request.end_date }).filter(([, value]) => value));

  if (source === "commissions" || source === "tips") {
    const staffIds = selected(request.staff_ids);
    if (staffIds.length) params.staff_ids = staffIds.join(",");
    if (request.category) params.category = request.category;
    const base = source === "commissions" ? "/staff/commissions" : "/staff/tips";
    const [earned, summary] = await Promise.all([
      api.get(`${base}/earned`, { params: { ...params, ...(request.status ? { status: request.status } : {}) } }),
      api.get(`${base}/summary`, { params }),
    ]);
    all = rows(earned.data.data).map((raw) => ({
      ...camel(raw), staffName: [raw.staff_first_name, raw.staff_last_name].filter(Boolean).join(" ") || "—",
      items: (Array.isArray(raw.categories) ? raw.categories : []).map((category) => CATEGORY_LABELS[String(category)] ?? String(category)),
      transactions: number(raw.transaction_count),
      revenue: number(raw.total_revenue), earned: number(source === "commissions" ? raw.total_earned : raw.total_tips),
      pending: number(raw.pending_payout), paid: number(raw.paid_out),
    }));
    // Payouts carry no status of their own, so both reports derive one per
    // staff member exactly as their web counterparts do: pending and paid in
    // the range is Partial, pending alone Unpaid, paid alone Paid.
    all = all.map((row) => ({
      ...row,
      status: number(row.pending) > 0 && number(row.paid) > 0 ? "Partial"
        : number(row.pending) > 0 ? "Unpaid"
        : number(row.paid) > 0 ? "Paid" : "—",
    }));
    stats = camel(record(summary.data.data));
  } else if (source === "attendance") {
    const response = await api.get("/attendance/range", { params });
    const data = record(response.data.data);
    filtersAvailable.staff = rows(data.staff).map((staff) => ({ id: String(staff.id), label: staff.full_name }));
    all = rows(data.records).map<Row>((raw) => ({
      ...camel(raw), date: raw.date ?? raw.attendance_date,
      // An approved leave day reads "On Leave" in both columns rather than a
      // zero duration, and a day with no break shows a dash - as on the web.
      breakSeconds: raw.on_approved_leave || number(raw.total_break_seconds) <= 0 ? "—" : number(raw.total_break_seconds),
      hoursWorked: raw.on_approved_leave ? "On Leave" : number(raw.hours_worked),
    }))
      .filter((row) => matches(row.staffId, request.staff_ids) && matches(row.status, request.statuses))
      // Latest day first, so the table opens on the most recent attendance.
      .sort((left, right) => String(right.date ?? "").localeCompare(String(left.date ?? "")));
    const counted = (status: string) => all.filter((row) => row.status === status).length;
    stats = { totalRecords: all.length, present: counted("present"), absent: counted("absent"), halfDay: counted("half_day") };
  } else if (source === "leaves") {
    // Same endpoint the web Staff Leave Report reads; it already returns rows
    // newest-first (ORDER BY start_date DESC), and `days` is computed by the
    // query, so neither is recalculated here. Unlike the web, the status and
    // created_at it returns are kept and reported.
    const response = await api.get("/staff/leaves/report", { params });
    all = rows(response.data.data).map<Row>((raw) => ({
      ...camel(raw),
      staffName: toText(raw.staff_name) || "—",
      leaveType: LEAVE_TYPE_LABELS[String(raw.leave_type ?? "").toLowerCase()] ?? titleCase(raw.leave_type),
      startDate: toText(raw.start_date).slice(0, 10),
      endDate: toText(raw.end_date).slice(0, 10),
      days: number(raw.days),
      reason: toText(raw.reason) || "—",
      appliedDate: toText(raw.created_at).slice(0, 10) || "—",
      status: titleCase(raw.status) || "—",
    }));
    filtersAvailable.staff = [...new Map(all.map((row) => [String(row.staffId), { id: String(row.staffId), label: String(row.staffName) }])).values()];
    filtersAvailable.leaveTypes = [...new Set(all.map((row) => String(row.leaveType)).filter(Boolean))].sort();
    const search = toText(request.search).trim().toLowerCase();
    all = all.filter((row) =>
      matches(row.staffId, request.staff_ids)
      && matches(row.leaveType, request.leave_types)
      && matches(row.status, request.statuses)
      // Same fields the web report searches: staff member, role and reason.
      && (!search || [row.staffName, row.staffRole, row.reason].some((value) => toText(value).toLowerCase().includes(search))));
    const counted = (status: string) => all.filter((row) => String(row.status).toLowerCase() === status).length;
    stats = {
      totalLeave: all.length,
      approvedLeave: counted("approved"),
      pendingLeave: counted("pending"),
      rejectedLeave: counted("rejected"),
      cancelledLeave: counted("cancelled"),
    };
  } else if (source === "suppliers") {
    const response = await api.get("/inventory/suppliers");
    all = rows(response.data.data).map((raw) => ({ ...camel(raw), name: raw.name, contactPerson: [raw.first_name, raw.last_name].filter(Boolean).join(" ") || "—", phone: raw.mobile_number || raw.telephone_number || "—" }));
    filtersAvailable = {
      cities: [...new Set(all.map((row) => row.city).filter(Boolean))],
      countries: [...new Set(all.map((row) => row.country).filter(Boolean))],
    };
    all = all.filter((row) => matches(row.city, request.city) && matches(row.country, request.country));
    stats = { totalSuppliers: all.length };
  } else if (source === "purchases") {
    const page = Math.max(1, Number(request.page) || 1);
    const limit = Math.max(1, Number(request.limit) || 10);
    // date_from/date_to are what this endpoint reads for the purchase date;
    // without them the Date Range filter would be collected and then dropped.
    const response = await api.get("/inventory/product-inventory/purchases", {
      params: {
        page, limit,
        search: request.search || undefined,
        supplier_id: request.supplier_id || undefined,
        date_from: request.date_from || undefined,
        date_to: request.date_to || undefined,
      },
    });
    const data = record(response.data.data);
    const total = number(data.total);
    return { rows: rows(data.data).map(camel), pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }, stats: { totalPurchases: total } };
  }

  const search = String(request.search ?? "").trim().toLowerCase();
  if (search) all = all.filter((row) => Object.values(row).some((value) => String(value ?? "").toLowerCase().includes(search)));
  return { rows: all, stats, filtersAvailable, pagination: { page: 1, limit: all.length || 10, total: all.length, totalPages: 1 } };
}
