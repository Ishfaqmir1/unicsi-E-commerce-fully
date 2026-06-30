"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export type FraudRtoRiskLevel = "all" | "low" | "medium" | "high" | "critical";
export type FraudRtoAutoAction = "all" | "monitor" | "warn" | "disable_cod" | "block";
export type FraudRtoOverride = "all" | "none" | "whitelist" | "blocklist";
export type FraudRtoSortBy =
  | "name"
  | "total_orders"
  | "risk_score"
  | "rto"
  | "fake_order_rate"
  | "risky_pincodes"
  | "auto_action"
  | "override";

export type FraudRtoThresholds = {
  warnScore: number;
  disableCodScore: number;
  blockScore: number;
  disableCodRto: number;
  blockFakeRate: number;
  restrictPincodeShare: number;
  minVolume: number;
};

export type FraudRtoRiskRow = {
  dropshipperId: string;
  resellerId: string;
  name: string;
  email: string;
  store: string;
  totalOrders: number;
  riskScore: number;
  riskLevel: "Low" | "Medium" | "High" | "Critical";
  rto: number;
  fakeOrderRate: number;
  riskyPincodes: number;
  autoAction: "No action - monitored" | "Warn" | "Disable COD" | "Block account";
  override: "none" | "whitelist" | "blocklist";
};

export type FraudRtoImpactRow = {
  key: "blocked" | "cod_disabled" | "pincode_restricted" | "warned" | "healthy";
  label: string;
  count: number;
  percentage: number;
};

export type FraudRtoPincodeRow = {
  pincode: string;
  city: string;
  totalOrders: number;
  rtoOrders: number;
  rtoRate: number;
};

export type FraudRtoData = {
  generated_at: string;
  range: {
    start_date: string;
    end_date: string;
  };
  thresholds: FraudRtoThresholds;
  summary: {
    total_dropshippers: number;
    avg_risk_score: number;
    auto_blocked: number;
    cod_disabled: number;
    warned: number;
    healthy: number;
  };
  score_distribution: Array<{
    level: "Low" | "Medium" | "High" | "Critical";
    label: string;
    count: number;
    percentage: number;
  }>;
  live_impact: FraudRtoImpactRow[];
  high_risk_pincodes: FraudRtoPincodeRow[];
  risk_register: {
    rows: FraudRtoRiskRow[];
    pagination: {
      page: number;
      limit: number;
      totalItems: number;
      totalPages: number;
    };
    filters: {
      search: string;
      risk_level: FraudRtoRiskLevel;
      auto_action: FraudRtoAutoAction;
      override: FraudRtoOverride;
      min_orders: number;
      sort_by: FraudRtoSortBy;
      sort_order: "asc" | "desc";
    };
    totals: {
      total_rows: number;
      filtered_rows: number;
    };
  };
};

type FraudRtoResponse = {
  success?: boolean;
  message?: string;
  data?: FraudRtoData;
};

export type UseFraudRtoRiskOptions = {
  page?: number;
  limit?: number;
  search?: string;
  riskLevel?: FraudRtoRiskLevel;
  autoAction?: FraudRtoAutoAction;
  override?: FraudRtoOverride;
  minOrders?: number;
  sortBy?: FraudRtoSortBy;
  sortOrder?: "asc" | "desc";
  startDate?: string;
  endDate?: string;
  enabled?: boolean;
};

const toNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const normalizeRiskLevel = (value: unknown): FraudRtoRiskLevel => {
  const candidate = String(value || "").toLowerCase();
  if (candidate === "low" || candidate === "medium" || candidate === "high" || candidate === "critical") {
    return candidate;
  }
  return "all";
};

const normalizeAutoAction = (value: unknown): FraudRtoAutoAction => {
  const candidate = String(value || "").toLowerCase();
  if (candidate === "monitor" || candidate === "warn" || candidate === "disable_cod" || candidate === "block") {
    return candidate;
  }
  return "all";
};

const normalizeOverride = (value: unknown): FraudRtoOverride => {
  const candidate = String(value || "").toLowerCase();
  if (candidate === "none" || candidate === "whitelist" || candidate === "blocklist") {
    return candidate;
  }
  return "all";
};

const normalizeSortBy = (value: unknown): FraudRtoSortBy => {
  const candidate = String(value || "").toLowerCase();
  if (
    candidate === "name" ||
    candidate === "total_orders" ||
    candidate === "risk_score" ||
    candidate === "rto" ||
    candidate === "fake_order_rate" ||
    candidate === "risky_pincodes" ||
    candidate === "auto_action" ||
    candidate === "override"
  ) {
    return candidate;
  }
  return "risk_score";
};

const normalizeSortOrder = (value: unknown): "asc" | "desc" => {
  return String(value || "").toLowerCase() === "asc" ? "asc" : "desc";
};

const normalizeThresholds = (value: any): FraudRtoThresholds => ({
  warnScore: toNumber(value?.warnScore),
  disableCodScore: toNumber(value?.disableCodScore),
  blockScore: toNumber(value?.blockScore),
  disableCodRto: toNumber(value?.disableCodRto),
  blockFakeRate: toNumber(value?.blockFakeRate),
  restrictPincodeShare: toNumber(value?.restrictPincodeShare),
  minVolume: toNumber(value?.minVolume),
});

const normalizeRiskRow = (row: any): FraudRtoRiskRow => ({
  dropshipperId: String(row?.dropshipperId || ""),
  resellerId: String(row?.resellerId || ""),
  name: String(row?.name || "Unknown"),
  email: String(row?.email || ""),
  store: String(row?.store || "Unlinked"),
  totalOrders: Math.max(0, Math.trunc(toNumber(row?.totalOrders))),
  riskScore: Math.max(0, Math.trunc(toNumber(row?.riskScore))),
  riskLevel: ["Low", "Medium", "High", "Critical"].includes(String(row?.riskLevel))
    ? row.riskLevel
    : "Low",
  rto: toNumber(row?.rto),
  fakeOrderRate: toNumber(row?.fakeOrderRate),
  riskyPincodes: toNumber(row?.riskyPincodes),
  autoAction:
    row?.autoAction === "Warn" ||
    row?.autoAction === "Disable COD" ||
    row?.autoAction === "Block account"
      ? row.autoAction
      : "No action - monitored",
  override:
    row?.override === "whitelist" || row?.override === "blocklist"
      ? row.override
      : "none",
});

const normalizeFraudRtoData = (data: any): FraudRtoData => {
  const rows = Array.isArray(data?.risk_register?.rows)
    ? data.risk_register.rows.map(normalizeRiskRow)
    : [];

  const summary = data?.summary || {};
  const pagination = data?.risk_register?.pagination || {};
  const filters = data?.risk_register?.filters || {};

  return {
    generated_at: String(data?.generated_at || ""),
    range: {
      start_date: String(data?.range?.start_date || ""),
      end_date: String(data?.range?.end_date || ""),
    },
    thresholds: normalizeThresholds(data?.thresholds || {}),
    summary: {
      total_dropshippers: Math.max(0, Math.trunc(toNumber(summary.total_dropshippers))),
      avg_risk_score: toNumber(summary.avg_risk_score),
      auto_blocked: Math.max(0, Math.trunc(toNumber(summary.auto_blocked))),
      cod_disabled: Math.max(0, Math.trunc(toNumber(summary.cod_disabled))),
      warned: Math.max(0, Math.trunc(toNumber(summary.warned))),
      healthy: Math.max(0, Math.trunc(toNumber(summary.healthy))),
    },
    score_distribution: Array.isArray(data?.score_distribution)
      ? data.score_distribution.map((row: any) => ({
          level: ["Low", "Medium", "High", "Critical"].includes(String(row?.level))
            ? row.level
            : "Low",
          label: String(row?.label || ""),
          count: Math.max(0, Math.trunc(toNumber(row?.count))),
          percentage: toNumber(row?.percentage),
        }))
      : [],
    live_impact: Array.isArray(data?.live_impact)
      ? data.live_impact.map((row: any) => ({
          key:
            row?.key === "blocked" ||
            row?.key === "cod_disabled" ||
            row?.key === "pincode_restricted" ||
            row?.key === "warned" ||
            row?.key === "healthy"
              ? row.key
              : "healthy",
          label: String(row?.label || ""),
          count: Math.max(0, Math.trunc(toNumber(row?.count))),
          percentage: toNumber(row?.percentage),
        }))
      : [],
    high_risk_pincodes: Array.isArray(data?.high_risk_pincodes)
      ? data.high_risk_pincodes.map((row: any) => ({
          pincode: String(row?.pincode || ""),
          city: String(row?.city || "Unknown"),
          totalOrders: Math.max(0, Math.trunc(toNumber(row?.totalOrders))),
          rtoOrders: Math.max(0, Math.trunc(toNumber(row?.rtoOrders))),
          rtoRate: toNumber(row?.rtoRate),
        }))
      : [],
    risk_register: {
      rows,
      pagination: {
        page: Math.max(1, Math.trunc(toNumber(pagination.page) || 1)),
        limit: Math.max(1, Math.trunc(toNumber(pagination.limit) || 20)),
        totalItems: Math.max(0, Math.trunc(toNumber(pagination.totalItems) || rows.length)),
        totalPages: Math.max(1, Math.trunc(toNumber(pagination.totalPages) || 1)),
      },
      filters: {
        search: String(filters.search || ""),
        risk_level: normalizeRiskLevel(filters.risk_level),
        auto_action: normalizeAutoAction(filters.auto_action),
        override: normalizeOverride(filters.override),
        min_orders: Math.max(0, Math.trunc(toNumber(filters.min_orders) || 0)),
        sort_by: normalizeSortBy(filters.sort_by),
        sort_order: normalizeSortOrder(filters.sort_order),
      },
      totals: {
        total_rows: Math.max(0, Math.trunc(toNumber(data?.risk_register?.totals?.total_rows) || rows.length)),
        filtered_rows: Math.max(
          0,
          Math.trunc(toNumber(data?.risk_register?.totals?.filtered_rows) || rows.length),
        ),
      },
    },
  };
};

export function useFraudRtoRisk(options: UseFraudRtoRiskOptions = {}) {
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.max(1, Number(options.limit) || 20);
  const search = String(options.search || "").trim();
  const riskLevel = options.riskLevel || "all";
  const autoAction = options.autoAction || "all";
  const override = options.override || "all";
  const minOrders = Math.max(0, Math.trunc(Number(options.minOrders) || 0));
  const sortBy = options.sortBy || "risk_score";
  const sortOrder = options.sortOrder || "desc";
  const startDate = String(options.startDate || "").trim();
  const endDate = String(options.endDate || "").trim();
  const enabled = options.enabled ?? true;

  return useQuery({
    queryKey: [
      "fraud-rto-risk",
      page,
      limit,
      search,
      riskLevel,
      autoAction,
      override,
      minOrders,
      sortBy,
      sortOrder,
      startDate,
      endDate,
    ],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      params.set("sort_by", sortBy);
      params.set("sort_order", sortOrder);
      if (search) params.set("search", search);
      if (riskLevel !== "all") params.set("risk_level", riskLevel);
      if (autoAction !== "all") params.set("auto_action", autoAction);
      if (override !== "all") params.set("override", override);
      if (minOrders > 0) params.set("min_orders", String(minOrders));
      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);

      const response = (await apiClient.get(
        `admin/analytics/fraud-rto-risk?${params.toString()}`,
      )) as FraudRtoResponse;

      if (response?.success === false) {
        throw new Error(response?.message || "Failed to load Fraud & RTO risk data");
      }
      if (!response?.data) {
        throw new Error("Invalid Fraud & RTO risk response");
      }

      return normalizeFraudRtoData(response.data);
    },
  });
}

export function useUpdateFraudRtoRiskThresholds() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (thresholds: FraudRtoThresholds) => {
      const response = await apiClient.put(
        "admin/analytics/fraud-rto-risk/thresholds",
        thresholds,
      );
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fraud-rto-risk"] });
    },
  });
}

export function useUpdateFraudRtoRiskOverride() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      dropshipper_id?: string;
      reseller_id?: string;
      mode: "none" | "whitelist" | "blocklist";
    }) => {
      const response = await apiClient.put(
        "admin/analytics/fraud-rto-risk/override",
        payload,
      );
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["fraud-rto-risk"] });
    },
  });
}