import type { ConsumableUsageApiItem, ConsumableUsageRequestItem } from "@/types/consumable";

export type AppointmentStatus =
  | "Upcoming"
  | "Confirmed"
  | "Waiting"
  | "Checked In"
  | "In Service"
  | "In Progress"
  | "Partial"
  | "Completed"
  | "Cancelled"
  | "No Show"
  | "Deleted"
  | "Unknown";

export type AppointmentBackendStatus =
  | "booked"
  | "confirmed"
  | "in_progress"
  | "paid"
  | "partial"
  | "completed"
  | "cancelled"
  | "no-show"
  | "no_show"
  | "deleted";

export type AppointmentApiClient = {
  email?: string | null;
  first_name?: string | null;
  full_name?: string | null;
  id?: string | number | null;
  last_name?: string | null;
  name?: string | null;
  phone?: string | null;
  phone_number?: string | null;
};

export type AppointmentApiService = {
  consumables?: ConsumableUsageApiItem[] | null;
  discount?: number | string | null;
  // Row's own GST, attached by the API once the bill has a linked sale.
  tax_amount?: number | string | null;
  duration?: number | string | null;
  duration_minutes?: number | string | null;
  id?: string | number | null;
  is_package_service?: boolean | null;
  name?: string | null;
  price?: number | string | null;
  quantity?: number | string | null;
  qty?: number | string | null;
  service_id?: string | number | null;
  staff_id?: string | number | null;
  staff_name?: string | null;
  start_time?: string | null;
  time?: string | null;
  title?: string | null;
  total?: number | string | null;
  // Staff handoff workflow — a per-row progress tracker, independent of the
  // appointment's own payment status. Missing/undefined on rows written
  // before this existed or on product rows (handoff doesn't cover those).
  status?: "pending" | "in_progress" | "completed" | null;
  started_at?: string | null;
  completed_at?: string | null;
};

export type AppointmentApiStaff = {
  firstName?: string | null;
  first_name?: string | null;
  id?: string | number | null;
  lastName?: string | null;
  last_name?: string | null;
  name?: string | null;
};

export type AppointmentApiItem = {
  amount?: number | string | null;
  cancelled_at?: string | null;
  cancelledAt?: string | null;
  cancellation_reason?: string | null;
  cancel_reason?: string | null;
  client?: AppointmentApiClient | null;
  client_id?: string | number | null;
  client_name?: string | null;
  client_phone?: string | null;
  completed_at?: string | null;
  completedAt?: string | null;
  created_at?: string | null;
  discount?: number | string | null;
  due_amount?: number | string | null;
  duration?: number | string | null;
  end_time?: string | null;
  id?: string | number | null;
  mobile?: string | null;
  notes?: string | null;
  paid_amount?: number | string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  phone?: string | null;
  price?: number | string | null;
  scheduled_at?: string | null;
  saleId?: string | number | null;
  sale_id?: string | number | null;
  saleID?: string | number | null;
  pending_sale_id?: string | null;
  membership_items?: AppointmentApiService[] | null;
  package_items?: AppointmentApiService[] | null;
  product_items?: AppointmentApiService[] | null;
  service?: AppointmentApiService | string | null;
  service_id?: string | number | null;
  service_name?: string | null;
  services?: AppointmentApiService[] | null;
  staff?: AppointmentApiStaff | null;
  staff_id?: string | number | null;
  staff_name?: string | null;
  start_time?: string | null;
  status?: AppointmentBackendStatus | string | null;
  tax?: number | string | null;
  title?: string | null;
  total?: number | string | null;
  updated_at?: string | null;
  // Home Service (Online Booking "Book Appointment"): the client's saved
  // service address, plus the map pin they confirmed. The API nulls all of
  // these and sets home_service_address_hidden for anyone who is neither a
  // manager nor assigned to the visit.
  is_home_service?: boolean | null;
  home_service_address?: string | null;
  home_service_address_hidden?: boolean | null;
  home_service_travel_minutes?: number | string | null;
  // NUMERIC columns, so these arrive as strings.
  home_service_latitude?: number | string | null;
  home_service_longitude?: number | string | null;
  home_service_location?: Record<string, string> | null;
  home_service_location_confirmed_at?: string | null;
  [key: string]: unknown;
};

export type AppointmentApiPagination = {
  has_more?: boolean | string | null;
  hasMore?: boolean | string | null;
  limit?: number | string | null;
  next_page?: number | string | null;
  nextPage?: number | string | null;
  page?: number | string | null;
  total?: number | string | null;
  totalCount?: number | string | null;
  total_count?: number | string | null;
  total_pages?: number | string | null;
  totalPages?: number | string | null;
};

export type AppointmentListApiData =
  | AppointmentApiItem[]
  | {
      appointments?: AppointmentApiItem[] | null;
      data?: AppointmentApiItem[] | null;
      items?: AppointmentApiItem[] | null;
      pagination?: AppointmentApiPagination | null;
      rows?: AppointmentApiItem[] | null;
      total?: number | string | null;
      totalCount?: number | string | null;
      total_count?: number | string | null;
    };

export type AppointmentDetailApiData =
  | AppointmentApiItem
  | {
      appointment?: AppointmentApiItem | null;
      data?: AppointmentApiItem | null;
      sale?: AppointmentApiItem | string | number | null;
      saleId?: string | number | null;
      sale_id?: string | number | null;
      saleID?: string | number | null;
    };

export type AppointmentListQuery = {
  date?: string;
  /** Owner list endpoint range filter (inclusive YYYY-MM-DD). */
  end_date?: string;
  from_date?: string;
  limit: number;
  page: number;
  search: string;
  sort_by: string;
  sort_order: "ASC" | "DESC";
  staff_id?: string;
  start_date?: string;
  status?: string;
  to_date?: string;
};

export type AppointmentListPagination = {
  hasMore: boolean;
  limit: number;
  nextPage: number;
  page: number;
  totalCount: number;
  totalPages: number | null;
};

// A single billed row on the appointment — service, product, package or
// membership — read straight off the appointment's own services/
// product_items/package_items/membership_items columns (populated at
// checkout), so it shows up without a separate Sale fetch.
export type AppointmentBilledItem = {
  // Server-assigned row id — the join key for the staff handoff endpoints
  // (PATCH/POST .../items/:itemId/*). Absent on plain product rows (no
  // handoff workflow for those) and on rows from older appointments saved
  // before row ids existed.
  id: string | null;
  name: string;
  price: number;
  /** Explicit row total, or unit price multiplied by quantity. */
  totalAmount?: number;
  quantity: number;
  staffId: string | null;
  staffName: string | null;
  // Staff handoff workflow progress — null for product rows and for any
  // appointment where handoff was never used (treat as "pending").
  status: "pending" | "in_progress" | "completed" | null;
  startedAt: string | null;
  completedAt: string | null;
  /** Booked slot for this row ("HH:MM" or an ISO timestamp). */
  time: string | null;
  discount: number;
  /** Row's GST (tax_amount); 0 when the API hasn't attached one. */
  tax: number;
  type: "service" | "product" | "package" | "membership";
};

export type AppointmentListItem = {
  amount: number;
  billedItems: AppointmentBilledItem[];
  cancelledAt: string | null;
  cancellationReason: string;
  clientEmail: string;
  /** Salon-scoped client code (web: client_code); shown to staff in place of the invoice number. */
  clientCode: string | null;
  clientId: string;
  clientName: string;
  createdAt: string | null;
  discount: number;
  // Server's remaining balance (due_amount, e.g. "394.00"); null when the API
  // did not return it, so callers can fall back to total - paid.
  dueAmount: number | null;
  durationLabel: string;
  durationMinutes: number | null;
  endTime: string | null;
  id: string;
  notes: string;
  paidAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  phone: string;
  raw: AppointmentApiItem;
  saleId: string;
  // Draft sale saved with this appointment from the staff Calendar Quick Sale ("Save pending").
  pendingSaleId: string;
  scheduledAt: string | null;
  serviceId: string;
  serviceName: string;
  staffId: string;
  staffName: string;
  startTime: string | null;
  status: AppointmentStatus;
  tax: number;
  title: string;
  total: number;
  updatedAt: string | null;
};

export type AppointmentListResponse = {
  appointments: AppointmentListItem[];
  pagination: AppointmentListPagination;
  query: AppointmentListQuery;
  totalCount: number;
};

export type AppointmentDetailResponse = {
  appointment: AppointmentListItem;
  message?: string;
};

export type CreateAppointmentRequest = {
  apply_membership_wallet?: boolean;
  // Home Service, exactly as the web's booking window and Quick Sale send it.
  // Set at booking time and never switched afterwards.
  is_home_service?: boolean;
  home_service_address?: string;
  /** null when billed on the spot: there is no trip left to plan. */
  home_service_travel_minutes?: number | null;
  branch_id?: string;
  client_id?: string;
  discount?: number;
  discount_type?: "flat" | "percentage";
  discount_applies_to?: import("@/types/pricing").DiscountScope[];
  discount_value?: number;
  duration_minutes: number;
  end_time: string;
  ex_charges?: number;
  gst_percent?: number;
  membership_items?: {
    membership_id?: string | null;
    name: string;
    price: number;
    quantity: number;
    staff_id?: string | null;
    staff_name?: string | null;
    start_time?: string | null;
    total?: number;
  }[];
  notes?: string;
  package_items?: {
    is_package_service?: boolean;
    name: string;
    package_id: string;
    price: number;
    quantity: number;
    staff_id?: string | null;
    staff_name?: string | null;
    start_time?: string | null;
    total?: number;
  }[];
  payment_method?: string;
  price?: number;
  /**
   * Where the booking came from. "quick_sale" tells the backend this was
   * booked and checked out in one step, so it suppresses its "New Appointment
   * Booked" push and only the checkout's "Payment Complete" one is sent —
   * same as the web app.
   */
  source?: "calendar" | "quick_sale";
  product_items?: {
    category_id?: string;
    name: string;
    price: number;
    product_id?: string | null;
    quantity: number;
    staff_id?: string | null;
    staff_name?: string | null;
    start_time?: string | null;
    total?: number;
  }[];
  salon_id?: string;
  scheduled_at?: string;
  service_id?: string;
  service_name?: string;
  services?: {
    category_id?: string;
    consumables?: ConsumableUsageRequestItem[];
    discount?: number;
    duration?: number;
    is_package_service?: boolean;
    name: string;
    price: number;
    quantity: number;
    service_id: string;
    staff_id?: string | null;
    staff_name?: string | null;
    // The row's own start, in the two shapes every other item kind uses and the
    // web app writes: `time` is a bare "HH:MM" wall clock, `start_time` the full
    // ISO instant. Never put an ISO in `time` — the web calendar positions a
    // chip with min(services[].time) split on ":", so an ISO there makes it
    // NaN and the appointment lands in an unrelated slot (scrum: app-created
    // appointments in the wrong Web Calendar slot).
    start_time?: string | null;
    time?: string | null;
    total?: number;
  }[];
  staff_id?: string;
  staff_alert?: string;
  start_time: string;
  status: string;
  tip_amount?: number;
};

export type UpdateAppointmentRequest = Partial<CreateAppointmentRequest>;

export type CancelAppointmentRequest = {
  cancellation_reason?: string;
};

export type RescheduleAppointmentRequest = {
  duration?: number;
  end_time: string;
  notes?: string;
  scheduled_at?: string;
  start_time: string;
  staff_id?: string;
};

export type AppointmentMutationResponse = {
  appointment: AppointmentListItem;
  message?: string;
  saleId?: string;
};

export type AppointmentHistoryResponse = {
  appointments: AppointmentListItem[];
  clientId?: string;
};
