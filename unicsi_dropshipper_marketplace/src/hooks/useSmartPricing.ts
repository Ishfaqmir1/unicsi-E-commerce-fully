"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client";

type SmartPricingResponse = {
  success?: boolean;
  message?: string;
  data?: any;
};

export type SmartPricingCategoryRule = {
  category_id: string;
  category_name: string;
  floor_pct: number;
  ceiling_pct: number;
  product_count: number;
  derived_floor_pct: number;
  derived_ceiling_pct: number;
  has_manual_override: boolean;
};

export type SmartPricingLedgerRow = {
  variant_id: string;
  product_id: string;
  product_name: string;
  variant_title: string | null;
  sku: string | null;
  category_id: string;
  category_name: string;
  transfer_price: number;
  courier_charge: number;
  platform_fee: number;
  base_price: number;
  selling_price: number;
  min_sp_configured: number;
  min_sp_source?: "manual" | "variant_price" | "none";
  min_sp_floor: number;
  min_sp_enforced: number;
  suggested_sp: number;
  margin_pct: number;
  floor_pct: number;
  ceiling_pct: number;
  enforcement?: "hard" | "soft";
  is_locked: boolean;
  below_floor_alert: boolean;
};

export type SmartPricingGuideStep = {
  step: number;
  title: string;
  description: string;
};

export type SmartPricingData = {
  generated_at: string;
  summary: {
    avg_margin_enforced_pct: number;
    min_margin_floor_pct: number;
    locked_products: number;
    below_floor_alerts: number;
    total_products: number;
  };
  settings: {
    default_floor_pct: number;
    default_suggested_markup_pct: number;
  };
  category_rules: SmartPricingCategoryRule[];
  guide: SmartPricingGuideStep[];
  ledger: {
    rows: SmartPricingLedgerRow[];
    pagination: {
      page: number;
      limit: number;
      totalItems: number;
      totalPages: number;
    };
    totals: {
      total_rows: number;
      filtered_rows: number;
    };
  };
};

const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toPositiveInt = (value: unknown, fallback = 1) => {
  return Math.max(1, Math.trunc(toNumber(value, fallback)));
};

const normalizeData = (payload: any): SmartPricingData => {
  const rows = Array.isArray(payload?.ledger?.rows)
    ? payload.ledger.rows.map((row: any) => ({
        variant_id: String(row?.variant_id || ""),
        product_id: String(row?.product_id || ""),
        product_name: String(row?.product_name || "Untitled product"),
        variant_title: row?.variant_title ? String(row.variant_title) : null,
        sku: row?.sku ? String(row.sku) : null,
        category_id: String(row?.category_id || "uncategorized"),
        category_name: String(row?.category_name || "Uncategorized"),
        transfer_price: toNumber(row?.transfer_price),
        courier_charge: toNumber(row?.courier_charge),
        platform_fee: toNumber(row?.platform_fee),
        base_price: toNumber(row?.base_price),
        selling_price: toNumber(row?.selling_price, toNumber(row?.min_sp_enforced)),
        min_sp_configured: toNumber(row?.min_sp_configured),
        min_sp_source:
          String(row?.min_sp_source || "").toLowerCase() === "variant_price"
            ? "variant_price"
            : String(row?.min_sp_source || "").toLowerCase() === "none"
              ? "none"
              : "manual",
        min_sp_floor: toNumber(row?.min_sp_floor),
        min_sp_enforced: toNumber(row?.min_sp_enforced),
        suggested_sp: toNumber(row?.suggested_sp),
        margin_pct: toNumber(row?.margin_pct),
        floor_pct: toNumber(row?.floor_pct),
        ceiling_pct: toNumber(row?.ceiling_pct),
        enforcement:
          String(row?.enforcement || "").toLowerCase() === "soft" ? "soft" : "hard",
        is_locked: Boolean(row?.is_locked),
        below_floor_alert: Boolean(row?.below_floor_alert),
      }))
    : [];

  const categoryRules = Array.isArray(payload?.category_rules)
    ? payload.category_rules.map((rule: any) => ({
        category_id: String(rule?.category_id || "uncategorized"),
        category_name: String(rule?.category_name || "Uncategorized"),
        floor_pct: toNumber(rule?.floor_pct),
        ceiling_pct: toNumber(rule?.ceiling_pct),
        product_count: Math.max(0, Math.trunc(toNumber(rule?.product_count))),
        derived_floor_pct: toNumber(rule?.derived_floor_pct),
        derived_ceiling_pct: toNumber(rule?.derived_ceiling_pct),
        has_manual_override: Boolean(rule?.has_manual_override),
      }))
    : [];

  const guide = Array.isArray(payload?.guide)
    ? payload.guide.map((step: any, index: number) => ({
        step: toPositiveInt(step?.step, index + 1),
        title: String(step?.title || ""),
        description: String(step?.description || ""),
      }))
    : [];

  const pagination = payload?.ledger?.pagination || {};
  const totals = payload?.ledger?.totals || {};

  return {
    generated_at: String(payload?.generated_at || ""),
    summary: {
      avg_margin_enforced_pct: toNumber(payload?.summary?.avg_margin_enforced_pct),
      min_margin_floor_pct: toNumber(payload?.summary?.min_margin_floor_pct),
      locked_products: Math.max(0, Math.trunc(toNumber(payload?.summary?.locked_products))),
      below_floor_alerts: Math.max(0, Math.trunc(toNumber(payload?.summary?.below_floor_alerts))),
      total_products: Math.max(0, Math.trunc(toNumber(payload?.summary?.total_products))),
    },
    settings: {
      default_floor_pct: toNumber(payload?.settings?.default_floor_pct, 18),
      default_suggested_markup_pct: toNumber(
        payload?.settings?.default_suggested_markup_pct,
        28,
      ),
    },
    category_rules: categoryRules,
    guide,
    ledger: {
      rows,
      pagination: {
        page: toPositiveInt(pagination?.page, 1),
        limit: toPositiveInt(pagination?.limit, rows.length || 20),
        totalItems: Math.max(0, Math.trunc(toNumber(pagination?.totalItems, rows.length))),
        totalPages: Math.max(1, Math.trunc(toNumber(pagination?.totalPages, 1))),
      },
      totals: {
        total_rows: Math.max(0, Math.trunc(toNumber(totals?.total_rows, rows.length))),
        filtered_rows: Math.max(0, Math.trunc(toNumber(totals?.filtered_rows, rows.length))),
      },
    },
  };
};

export type UseSmartPricingOptions = {
  page?: number;
  limit?: number;
  search?: string;
};

export function useSmartPricing(options: UseSmartPricingOptions = {}) {
  const page = toPositiveInt(options.page, 1);
  const limit = Math.min(200, Math.max(1, toPositiveInt(options.limit, 20)));
  const search = String(options.search || "").trim();

  return useQuery({
    queryKey: ["smart-pricing", page, limit, search],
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
        `admin/analytics/smart-pricing?${params.toString()}`,
        { silent: true },
      )) as SmartPricingResponse;

      if (response?.success === false) {
        throw new Error(response?.message || "Failed to fetch smart pricing");
      }
      if (!response?.data) {
        throw new Error("Invalid smart pricing response");
      }

      return normalizeData(response.data);
    },
  });
}

export function useUpdateSmartPricingSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      default_floor_pct?: number;
      default_suggested_markup_pct?: number;
    }) => {
      return apiClient.patch("admin/analytics/smart-pricing/settings", payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["smart-pricing"] });
    },
  });
}

export function useUpdateSmartPricingCategoryRule() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      category_id: string;
      floor_pct?: number;
      ceiling_pct?: number;
      remove?: boolean;
    }) => {
      const { category_id, ...body } = payload;
      return apiClient.patch(
        `admin/analytics/smart-pricing/categories/${category_id}`,
        body,
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["smart-pricing"] });
    },
  });
}

export function useUpdateSmartPricingProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: {
      variant_id: string;
      selling_price?: number;
      is_locked?: boolean;
      transfer_price?: number;
      courier_charge?: number;
      platform_fee?: number;
    }) => {
      const { variant_id, ...body } = payload;
      return apiClient.patch(
        `admin/analytics/smart-pricing/products/${variant_id}`,
        body,
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["smart-pricing"] });
    },
  });
}