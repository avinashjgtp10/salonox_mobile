import type {
  ConsumableRecipeApiItem,
  ConsumableRecipeItem,
  ConsumableRecipeRequestItem,
} from "@/types/consumable";

export type ServiceSortOrder = "asc" | "desc";

export type ServiceListQuery = {
  category?: string;
  categoryId?: string;
  isActive?: boolean;
  limit: number;
  offset: number;
  search: string;
  sort_by: string;
  sort_order: ServiceSortOrder;
};

export type ServiceApiItem = {
  active?: boolean | null;
  amount?: number | string | null;
  category?: ServiceApiCategory | string | null;
  categoryId?: string | number | null;
  category_id?: string | number | null;
  category_name?: string | null;
  consumables_used?: ConsumableRecipeApiItem[] | null;
  created_at?: string | null;
  duration?: number | string | null;
  duration_minutes?: number | string | null;
  discount?: number | string | null;
  discount_amount?: number | string | null;
  discount_percent?: number | string | null;
  // Home Service: a service the salon will travel for, its home price and how
  // long the trip takes. Set in Settings > Services on the web.
  home_service_enabled?: boolean | null;
  home_service_price?: number | string | null;
  home_service_travel_minutes?: number | string | null;
  id?: string | number | null;
  is_active?: boolean | null;
  is_online_booking?: boolean | null;
  item_type?: string | null;
  name?: string | null;
  price?: number | string | null;
  tax?: number | string | null;
  tax_amount?: number | string | null;
  tax_rate?: number | string | null;
  parent_category?: ServiceApiCategory | string | null;
  parent_category_id?: string | number | null;
  parent_category_name?: string | null;
  service_name?: string | null;
  status?: string | null;
  title?: string | null;
  [key: string]: unknown;
};

export type ServiceApiCategory = {
  _id?: string | number | null;
  display_name?: string | null;
  category_id?: string | number | null;
  category_name?: string | null;
  label?: string | null;
  service_category_id?: string | number | null;
  service_category_name?: string | null;
  uuid?: string | number | null;
  id?: string | number | null;
  name?: string | null;
  parent?: ServiceApiCategory | string | null;
  parent_category?: ServiceApiCategory | string | null;
  parent_category_id?: string | number | null;
  parent_category_name?: string | null;
  title?: string | null;
  type?: string | null;
};

export type ServiceApiPagination = {
  has_more?: boolean | null;
  limit?: number | null;
  next_offset?: number | null;
  offset?: number | null;
  page?: number | null;
  total?: number | null;
  totalCount?: number | null;
  total_count?: number | null;
  total_pages?: number | null;
};

export type ServiceListApiData =
  | ServiceApiItem[]
  | {
      count?: number | null;
      data?: ServiceApiItem[] | null;
      items?: ServiceApiItem[] | null;
      pagination?: ServiceApiPagination | null;
      rows?: ServiceApiItem[] | null;
      services?: ServiceApiItem[] | null;
      total?: number | null;
      totalCount?: number | null;
      total_count?: number | null;
    };

export type ServiceListItem = {
  category: string | null;
  categoryId: string | null;
  consumablesUsed?: ConsumableRecipeItem[];
  createdAt: string | null;
  durationMinutes: number | null;
  discountAmount?: number;
  discountPercent?: number;
  id: string;
  isActive: boolean;
  isOnlineBooking?: boolean | null;
  itemType?: string | null;
  name: string;
  price: number;
  /** Offered as a Home Service, with its own price charged in place of `price`. */
  homeServiceEnabled?: boolean;
  homeServicePrice?: number;
  /** The trip this service implies; the first one booked sets the travel time. */
  homeTravelMinutes?: number;
  taxAmount?: number;
  taxRate?: number;
};

export type ServiceListPagination = {
  hasMore: boolean;
  limit: number;
  nextOffset: number;
  offset: number;
};

export type ServiceListResponse = {
  pagination: ServiceListPagination;
  query: ServiceListQuery;
  services: ServiceListItem[];
  totalCount: number;
};

export type ServiceCategoryItem = {
  id: string;
  name: string;
  /**
   * Which side(s) of the catalog the category itself belongs to. `service_categories`
   * is one shared table for service and product categories, distinguished only by
   * this column, and a category tagged "both" is a valid pick on either side.
   * Missing on older cached entries saved before the column existed — treat that
   * as unknown rather than excluded from either side.
   */
  type?: CategoryScope;
};

export type CategoryType = "service" | "product";

/** A category's own `type` column, which — unlike CategoryType — can be "both". */
export type CategoryScope = "both" | "product" | "service";

export type CreateServiceRequest = {
  category?: string;
  category_id?: string;
  consumables_used?: ConsumableRecipeRequestItem[];
  description?: string;
  duration_minutes?: number;
  is_active?: boolean;
  is_online_booking?: boolean;
  name: string;
  price: number;
  salon_id?: string;
  service_reminder_days?: number;
};

export type CreateServiceResponse = {
  message?: string;
  service: ServiceListItem;
};

export type UpdateServiceRequest = {
  category?: string;
  category_id?: string;
  consumables_used?: ConsumableRecipeRequestItem[];
  duration_minutes?: number;
  is_active?: boolean;
  name?: string;
  price?: number;
  salon_id?: string;
};

export type UpdateServiceResponse = {
  message?: string;
  service: ServiceListItem;
};

export type DeleteServiceResponse = {
  message?: string;
  serviceId: string;
};
