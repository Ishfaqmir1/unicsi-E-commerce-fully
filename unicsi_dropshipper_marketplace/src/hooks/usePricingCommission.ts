"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client";

type ApiResponse = {
  success?: boolean;
  message?: string;
  data?: any;
};

const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toPositiveInt = (value: unknown, fallback = 1) => {
  return Math.max(1, Math.trunc(toNumber(value, fallback)));
};

export type GlobalCommissionOverview = {
  generated_at: string;
  summary: {
    base_commission_pct: number;
    payment_gateway_pct: number;
    logistics_pct: number;
    total_default_rate_pct: number;
    suppliers_covered: number;
    skus_covered: number;
  };
  rates: {
    base_commission_pct: number;
    payment_gateway_pct: number;
    logistics_pct: number;
    total_default_rate_pct: number;
  };
  impact: {
    mtd_gmv: number;
    live_rate_pct: number;
    draft_rate_pct: number;
    live_estimated_revenue: number;
    draft_estimated_revenue: number;
    net_monthly_delta: number;
  };
  blended_take: {
    current_pct: number;
    prior_pct: number;
    delta_pp: number;
    series: Array<{ week_start: string | null; rate_pct: number }>;
  };
  recent_changes: Array<{
    type: string;
    scope: string;
    label: string;
    before: string;
    after: string;
    note: string;
    changed_at: string | null;
    changed_by: string;
  }>;
};

export type CategoryPricingRow = {
  category_id: string;
  category_name: string;
  commission_pct: number;
  gmv_share_pct: number;
  floor_pct: number;
  ceiling_pct: number;
  enforcement: "hard" | "soft";
  skus: number;
  trend_8w: number[];
};

export type CategoryPricingOverview = {
  generated_at: string;
  summary: {
    categories: number;
    avg_commission_pct: number;
    skus_covered: number;
    highest_take_pct: number;
    highest_take_category: string;
  };
  rows: CategoryPricingRow[];
};

export type MarginListing = {
  category_id: string;
  category_name: string;
  product_name: string;
  sku: string;
  dropshipper_name: string;
  actual_margin_pct: number;
  floor_pct: number;
  occurred_at: string;
  enforcement: "hard" | "soft";
};

export type MarginCapsOverview = {
  generated_at: string;
  summary: {
    avg_floor_pct: number;
    avg_ceiling_pct: number;
    hard_enforced: number;
    category_count: number;
    breaches_30d: number;
  };
  rows: Array<CategoryPricingRow & { breaches_30d: number }>;
  top_blocked_listings: MarginListing[];
};

export type SupplierOverrideRow = {
  supplier_id: string;
  supplier_name: string;
  supplier_email: string | null;
  supplier_code?: string;
  primary_category?: string;
  product_count: number;
  sku_count: number;
  monthly_gmv?: number;
  default_commission_pct?: number;
  commission_pct: number;
  delta_pp?: number;
  monthly_impact?: number;
  is_override: boolean;
  status?: "active" | "scheduled" | "expired" | "inactive";
  window_start?: string | null;
  window_end?: string | null;
  is_discounted?: boolean;
  note: string | null;
  updated_at: string | null;
};

export type SupplierOverrideOverview = {
  generated_at: string;
  summary: {
    total_overrides?: number;
    active_overrides: number;
    scheduled_overrides?: number;
    expired_overrides?: number;
    discounted_overrides?: number;
    premium_overrides?: number;
    net_monthly_impact?: number;
    override_range: {
      min_pct: number;
      max_pct: number;
    };
    suppliers_covered: number;
    default_commission_pct?: number;
  };
  rows: SupplierOverrideRow[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
};

const normalizeGlobalOverview = (payload: any): GlobalCommissionOverview => ({
  generated_at: String(payload?.generated_at || ""),
  summary: {
    base_commission_pct: toNumber(payload?.summary?.base_commission_pct),
    payment_gateway_pct: toNumber(payload?.summary?.payment_gateway_pct),
    logistics_pct: toNumber(payload?.summary?.logistics_pct),
    total_default_rate_pct: toNumber(payload?.summary?.total_default_rate_pct),
    suppliers_covered: Math.max(0, Math.trunc(toNumber(payload?.summary?.suppliers_covered))),
    skus_covered: Math.max(0, Math.trunc(toNumber(payload?.summary?.skus_covered))),
  },
  rates: {
    base_commission_pct: toNumber(payload?.rates?.base_commission_pct),
    payment_gateway_pct: toNumber(payload?.rates?.payment_gateway_pct),
    logistics_pct: toNumber(payload?.rates?.logistics_pct),
    total_default_rate_pct: toNumber(payload?.rates?.total_default_rate_pct),
  },
  impact: {
    mtd_gmv: toNumber(payload?.impact?.mtd_gmv),
    live_rate_pct: toNumber(payload?.impact?.live_rate_pct),
    draft_rate_pct: toNumber(payload?.impact?.draft_rate_pct),
    live_estimated_revenue: toNumber(payload?.impact?.live_estimated_revenue),
    draft_estimated_revenue: toNumber(payload?.impact?.draft_estimated_revenue),
    net_monthly_delta: toNumber(payload?.impact?.net_monthly_delta),
  },
  blended_take: {
    current_pct: toNumber(payload?.blended_take?.current_pct),
    prior_pct: toNumber(payload?.blended_take?.prior_pct),
    delta_pp: toNumber(payload?.blended_take?.delta_pp),
    series: Array.isArray(payload?.blended_take?.series)
      ? payload.blended_take.series.map((row: any) => ({
          week_start: row?.week_start ? String(row.week_start) : null,
          rate_pct: toNumber(row?.rate_pct),
        }))
      : [],
  },
  recent_changes: Array.isArray(payload?.recent_changes)
    ? payload.recent_changes.map((row: any) => ({
        type: String(row?.type || ""),
        scope: String(row?.scope || ""),
        label: String(row?.label || ""),
        before: String(row?.before || "-"),
        after: String(row?.after || "-"),
        note: String(row?.note || ""),
        changed_at: row?.changed_at ? String(row.changed_at) : null,
        changed_by: String(row?.changed_by || "System"),
      }))
    : [],
});

const normalizeCategoryRow = (row: any): CategoryPricingRow => ({
  category_id: String(row?.category_id || "uncategorized"),
  category_name: String(row?.category_name || "Uncategorized"),
  commission_pct: toNumber(row?.commission_pct),
  gmv_share_pct: toNumber(row?.gmv_share_pct),
  floor_pct: toNumber(row?.floor_pct),
  ceiling_pct: toNumber(row?.ceiling_pct),
  enforcement: String(row?.enforcement || "").toLowerCase() === "soft" ? "soft" : "hard",
  skus: Math.max(0, Math.trunc(toNumber(row?.skus))),
  trend_8w: Array.isArray(row?.trend_8w)
    ? row.trend_8w.map((value: unknown) => toNumber(value))
    : [],
});

const normalizeCategoryOverview = (payload: any): CategoryPricingOverview => ({
  generated_at: String(payload?.generated_at || ""),
  summary: {
    categories: Math.max(0, Math.trunc(toNumber(payload?.summary?.categories))),
    avg_commission_pct: toNumber(payload?.summary?.avg_commission_pct),
    skus_covered: Math.max(0, Math.trunc(toNumber(payload?.summary?.skus_covered))),
    highest_take_pct: toNumber(payload?.summary?.highest_take_pct),
    highest_take_category: String(payload?.summary?.highest_take_category || "-"),
  },
  rows: Array.isArray(payload?.rows) ? payload.rows.map(normalizeCategoryRow) : [],
});

const normalizeMarginsOverview = (payload: any): MarginCapsOverview => ({
  generated_at: String(payload?.generated_at || ""),
  summary: {
    avg_floor_pct: toNumber(payload?.summary?.avg_floor_pct),
    avg_ceiling_pct: toNumber(payload?.summary?.avg_ceiling_pct),
    hard_enforced: Math.max(0, Math.trunc(toNumber(payload?.summary?.hard_enforced))),
    category_count: Math.max(0, Math.trunc(toNumber(payload?.summary?.category_count))),
    breaches_30d: Math.max(0, Math.trunc(toNumber(payload?.summary?.breaches_30d))),
  },
  rows: Array.isArray(payload?.rows)
    ? payload.rows.map((row: any) => ({
        ...normalizeCategoryRow(row),
        breaches_30d: Math.max(0, Math.trunc(toNumber(row?.breaches_30d))),
      }))
    : [],
  top_blocked_listings: Array.isArray(payload?.top_blocked_listings)
    ? payload.top_blocked_listings.map((row: any) => ({
        category_id: String(row?.category_id || "uncategorized"),
        category_name: String(row?.category_name || "Uncategorized"),
        product_name: String(row?.product_name || "Untitled product"),
        sku: String(row?.sku || "-"),
        dropshipper_name: String(row?.dropshipper_name || "Unknown dropshipper"),
        actual_margin_pct: toNumber(row?.actual_margin_pct),
        floor_pct: toNumber(row?.floor_pct),
        occurred_at: String(row?.occurred_at || ""),
        enforcement:
          String(row?.enforcement || "").toLowerCase() === "soft" ? "soft" : "hard",
      }))
    : [],
});

const normalizeOverridesOverview = (payload: any): SupplierOverrideOverview => ({
  generated_at: String(payload?.generated_at || ""),
  summary: {
    total_overrides: Math.max(0, Math.trunc(toNumber(payload?.summary?.total_overrides))),
    active_overrides: Math.max(0, Math.trunc(toNumber(payload?.summary?.active_overrides))),
    scheduled_overrides: Math.max(0, Math.trunc(toNumber(payload?.summary?.scheduled_overrides))),
    expired_overrides: Math.max(0, Math.trunc(toNumber(payload?.summary?.expired_overrides))),
    discounted_overrides: Math.max(0, Math.trunc(toNumber(payload?.summary?.discounted_overrides))),
    premium_overrides: Math.max(0, Math.trunc(toNumber(payload?.summary?.premium_overrides))),
    net_monthly_impact: toNumber(payload?.summary?.net_monthly_impact),
    override_range: {
      min_pct: toNumber(payload?.summary?.override_range?.min_pct),
      max_pct: toNumber(payload?.summary?.override_range?.max_pct),
    },
    suppliers_covered: Math.max(0, Math.trunc(toNumber(payload?.summary?.suppliers_covered))),
    default_commission_pct: toNumber(payload?.summary?.default_commission_pct),
  },
  rows: Array.isArray(payload?.rows)
    ? payload.rows.map((row: any) => ({
        supplier_id: String(row?.supplier_id || ""),
        supplier_name: String(row?.supplier_name || "Unnamed supplier"),
        supplier_email: row?.supplier_email ? String(row.supplier_email) : null,
        supplier_code: row?.supplier_code ? String(row.supplier_code) : undefined,
        primary_category: row?.primary_category ? String(row.primary_category) : undefined,
        product_count: Math.max(0, Math.trunc(toNumber(row?.product_count))),
        sku_count: Math.max(0, Math.trunc(toNumber(row?.sku_count))),
        monthly_gmv: toNumber(row?.monthly_gmv),
        default_commission_pct: toNumber(row?.default_commission_pct),
        commission_pct: toNumber(row?.commission_pct),
        delta_pp: toNumber(row?.delta_pp),
        monthly_impact: toNumber(row?.monthly_impact),
        is_override: Boolean(row?.is_override),
        status:
          String(row?.status || "").toLowerCase() === "scheduled"
            ? "scheduled"
            : String(row?.status || "").toLowerCase() === "expired"
              ? "expired"
              : String(row?.status || "").toLowerCase() === "inactive"
                ? "inactive"
                : "active",
        window_start: row?.window_start ? String(row.window_start) : null,
        window_end: row?.window_end ? String(row.window_end) : null,
        is_discounted: Boolean(row?.is_discounted),
        note: row?.note ? String(row.note) : null,
        updated_at: row?.updated_at ? String(row.updated_at) : null,
      }))
    : [],
  pagination: {
    page: toPositiveInt(payload?.pagination?.page, 1),
    limit: toPositiveInt(payload?.pagination?.limit, 20),
    totalItems: Math.max(0, Math.trunc(toNumber(payload?.pagination?.totalItems))),
    totalPages: Math.max(1, Math.trunc(toNumber(payload?.pagination?.totalPages, 1))),
  },
});

export function useGlobalCommissionOverview() {
  return useQuery({
    queryKey: ["pricing-global-overview"],
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const response = (await apiClient.get("admin/analytics/pricing/global")) as ApiResponse;
      if (response?.success === false) {
        throw new Error(response?.message || "Failed to fetch global commission overview");
      }
      return normalizeGlobalOverview(response?.data || {});
    },
  });
}

export function useCategoryPricingOverview(search = "") {
  const normalizedSearch = String(search || "").trim();
  return useQuery({
    queryKey: ["pricing-category-overview", normalizedSearch],
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const params = new URLSearchParams();
      if (normalizedSearch) params.set("search", normalizedSearch);
      const endpoint = params.size
        ? `admin/analytics/pricing/category?${params.toString()}`
        : "admin/analytics/pricing/category";
      const response = (await apiClient.get(endpoint)) as ApiResponse;
      if (response?.success === false) {
        throw new Error(response?.message || "Failed to fetch category pricing overview");
      }
      return normalizeCategoryOverview(response?.data || {});
    },
    placeholderData: keepPreviousData,
  });
}

export function useMarginCapsOverview() {
  return useQuery({
    queryKey: ["pricing-margin-overview"],
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const response = (await apiClient.get("admin/analytics/pricing/margins")) as ApiResponse;
      if (response?.success === false) {
        throw new Error(response?.message || "Failed to fetch margin caps overview");
      }
      return normalizeMarginsOverview(response?.data || {});
    },
  });
}

export function useSupplierOverridesOverview(options: {
  search?: string;
  page?: number;
  limit?: number;
}) {
  const page = toPositiveInt(options?.page, 1);
  const limit = Math.min(200, Math.max(1, toPositiveInt(options?.limit, 20)));
  const search = String(options?.search || "").trim();

  return useQuery({
    queryKey: ["pricing-overrides-overview", search, page, limit],
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      if (search) params.set("search", search);
      const response = (await apiClient.get(
        `admin/analytics/pricing/overrides?${params.toString()}`,
      )) as ApiResponse;
      if (response?.success === false) {
        throw new Error(response?.message || "Failed to fetch supplier overrides");
      }
      return normalizeOverridesOverview(response?.data || {});
    },
  });
}

export function useUpdateGlobalCommissionRates() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      base_commission_pct?: number;
      payment_gateway_pct?: number;
      logistics_pct?: number;
      note?: string;
    }) => {
      return apiClient.patch("admin/analytics/pricing/global", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pricing-global-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-category-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-margin-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-overrides-overview"] });
    },
  });
}

export function useUpdateCategoryPricingRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      category_id: string;
      commission_pct?: number;
      floor_pct?: number;
      ceiling_pct?: number;
      enforcement?: "hard" | "soft";
      note?: string;
    }) => {
      const { category_id, ...body } = payload;
      return apiClient.patch(`admin/analytics/pricing/category/${category_id}`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pricing-category-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-margin-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-global-overview"] });
      queryClient.invalidateQueries({ queryKey: ["smart-pricing"] });
    },
  });
}

export function useUpdateMarginCapRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      category_id: string;
      floor_pct?: number;
      ceiling_pct?: number;
      enforcement?: "hard" | "soft";
      note?: string;
    }) => {
      const { category_id, ...body } = payload;
      return apiClient.patch(`admin/analytics/pricing/margins/${category_id}`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pricing-margin-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-category-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-global-overview"] });
      queryClient.invalidateQueries({ queryKey: ["smart-pricing"] });
    },
  });
}

export function useUpdateSupplierOverride() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      supplier_id: string;
      commission_pct?: number;
      active?: boolean;
      note?: string;
      start_date?: string | null;
      end_date?: string | null;
      remove?: boolean;
    }) => {
      const { supplier_id, ...body } = payload;
      return apiClient.patch(`admin/analytics/pricing/overrides/${supplier_id}`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["pricing-overrides-overview"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-global-overview"] });
    },
  });
}