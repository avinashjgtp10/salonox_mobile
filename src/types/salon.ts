export type SalonApiItem = {
  currency?: string | null;
  language?: string | null;
  _id?: string | number | null;
  address?: string | null;
  business_name?: string | null;
  city?: string | null;
  country?: string | null;
  country_code?: string | null;
  created_at?: string | null;
  email?: string | null;
  gst_number?: string | null;
  id?: string | number | null;
  is_active?: boolean | string | null;
  logo_url?: string | null;
  name?: string | null;
  owner_id?: string | number | null;
  phone?: string | null;
  phone_number?: string | null;
  pincode?: string | number | null;
  postal_code?: string | number | null;
  salon_id?: string | number | null;
  salonId?: string | number | null;
  state?: string | null;
  status?: string | null;
  timezone?: string | null;
  updated_at?: string | null;
  website_url?: string | null;
};

export type SalonApiPagination = {
  has_more?: boolean | null;
  hasMore?: boolean | null;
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

export type SalonListApiData =
  | SalonApiItem[]
  | {
      data?: SalonApiItem[] | null;
      items?: SalonApiItem[] | null;
      pagination?: SalonApiPagination | null;
      rows?: SalonApiItem[] | null;
      salons?: SalonApiItem[] | null;
      total?: number | string | null;
      totalCount?: number | string | null;
      total_count?: number | string | null;
      total_pages?: number | string | null;
    };

export type SalonListItem = {
  currency?: string;
  language?: string;
  address: string;
  businessName: string;
  city: string;
  country: string;
  countryCode: string;
  createdAt: string | null;
  email: string;
  gstin: string;
  id: string;
  isActive: boolean;
  logoUrl: string;
  name: string;
  ownerId: string | null;
  phone: string;
  postalCode: string;
  state: string;
  status: string;
  timezone: string;
  updatedAt: string | null;
  websiteUrl: string;
};

export type SalonSortOrder = "ASC" | "DESC";

export type SalonListQuery = {
  limit: number;
  page: number;
  search: string;
  sort_by: string;
  sort_order: SalonSortOrder;
  status?: string;
};

export type SalonListPagination = {
  hasMore: boolean;
  limit: number;
  nextPage: number;
  page: number;
  totalCount: number;
  totalPages: number | null;
};

export type SalonListResponse = {
  pagination: SalonListPagination;
  query: SalonListQuery;
  salons: SalonListItem[];
  totalCount: number;
};

export type CreateSalonRequest = {
  address?: string;
  business_name?: string;
  city?: string;
  country?: string;
  country_code?: string;
  email?: string;
  name: string;
  owner_id?: string;
  phone?: string;
  phone_number?: string;
  postal_code?: string;
  state?: string;
  status?: string;
  timezone?: string;
  website?: string;
  primary_category_id?: string;
  related_category_ids?: string[];
  team_type?: string;
  team_size?: string;
  referral_source?: string;
  latitude?: number;
  longitude?: number;
  place_id?: string;
};

export type CreateSalonResponse = {
  message?: string;
  salon: SalonListItem;
};

// logo_url: "" removes the logo (owner profile picture), as the web does.
// The salons table stores the PIN code as `pincode` and has no `name` column (only
// `business_name`), so an update must never send `name` or `postal_code`: the API builds its
// UPDATE statement from the keys it is given and fails on a column that doesn't exist.
export type UpdateSalonRequest = Omit<Partial<CreateSalonRequest>, "name" | "postal_code"> & {
  currency?: string;
  language?: string;
  logo_url?: string;
  gst_number?: string;
  pincode?: string;
};

export type UpdateSalonFormFields = {
  currency?: string;
  language?: string;
  gstin?: string;
  address?: string;
  businessName?: string;
  city?: string;
  country?: string;
  countryCode?: string;
  email?: string;
  latitude?: number;
  longitude?: number;
  phone?: string;
  phoneNumber?: string;
  placeId?: string;
  postalCode?: string;
  primaryCategoryId?: string;
  referralSource?: string;
  relatedCategoryIds?: string[];
  state?: string;
  status?: string;
  teamSize?: string;
  teamType?: string;
  timezone?: string;
  website?: string;
};

export type UpdateSalonResponse = {
  message?: string;
  salon: SalonListItem;
};

export type GetSalonResponse = SalonListItem;
