"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client";

export type RtoPenaltyStatus = "all" | "auto_applied" | "upheld" | "disputed" | "reversed";
export type RtoPenaltyRuleKey = "late_dispatch_penalty";

export type LateDispatchPenaltyRuleConfig = {
  status: "active" | "paused";
  penalty_amount: number;
  dispatch_delay_hours: number;
};

export type RtoPenaltyRule = {
  key: RtoPenaltyRuleKey;
  title: string;
  status: "active" | "paused";
  description: string;
  config: LateDispatchPenaltyRuleConfig;
};

export type RtoPenaltyRow = {
  penalty_id: string;
  ledger_id: string;
  penalty_type?: string | null;
  order_id: string | null;
  order_name: string | null;
  dropshipper_id: string | null;
  supplier_id?: string | null;
  reseller_id: string | null;
  party_name: string;
  party_email: string | null;
  reason: string;
  amount: number;
  amount_text: string;
  date: string;
  status: Exclude<RtoPenaltyStatus, "all">;
  raw_description: string | null;
  payment_method: string | null;
  order_status: string | null;
  is_verified_rto_order: boolean;
  has_ndr_rto_case: boolean;
  has_rto_history_event: boolean;
  reversed_at: string | null;
  reversal_ledger_id: string | null;
  review_note: string | null;
};

export type RtoPenaltyData = {
  generated_at: string;
  filters: {
    range_days: number;
    search: string;
    reseller_search?: string;
    supplier_search?: string;
    status: RtoPenaltyStatus;
  };
  summary: {
    penalties_7d: number;
    auto_applied: number;
    disputed: number;
    reversed: number;
    blacklisted_users: number;
    total_penalty_amount: number;
  };
  rules: RtoPenaltyRule[];
  penalties: {
    rows: RtoPenaltyRow[];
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
  reseller_penalties: {
    rows: RtoPenaltyRow[];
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
  supplier_penalties: {
    rows: RtoPenaltyRow[];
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

type RtoPenaltyResponse = {
  success?: boolean;
  message?: string;
  data?: any;
};

const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const toPositiveInt = (value: unknown, fallback: number) => {
  return Math.max(1, Math.trunc(toNumber(value, fallback)));
};

const normalizeStatus = (value: unknown): RtoPenaltyStatus => {
  const status = String(value || "").trim().toLowerCase();
  if (
    status === "all" ||
    status === "auto_applied" ||
    status === "upheld" ||
    status === "disputed" ||
    status === "reversed"
  ) {
    return status;
  }
  return "all";
};

const normalizeRowStatus = (value: unknown): Exclude<RtoPenaltyStatus, "all"> => {
  const status = normalizeStatus(value);
  if (status === "upheld" || status === "disputed" || status === "reversed") {
    return status;
  }
  return "auto_applied";
};

const normalizeRuleStatus = (value: unknown): "active" | "paused" => {
  return String(value || "").trim().toLowerCase() === "paused" ? "paused" : "active";
};

const normalizeRuleKey = (_value: unknown): RtoPenaltyRuleKey => "late_dispatch_penalty";

const normalizeRuleConfig = (
  _key: RtoPenaltyRuleKey,
  value: any,
  status: "active" | "paused",
) => {
  const raw = value && typeof value === "object" ? value : {};
  const delayHours = Math.max(0.01, toNumber(raw.dispatch_delay_hours, 48));
  return {
    status,
    penalty_amount: toNumber(raw.penalty_amount, 120),
    dispatch_delay_hours: Math.round(delayHours * 10000) / 10000,
  } satisfies LateDispatchPenaltyRuleConfig;
};

const normalizePenaltyRows = (value: any): RtoPenaltyRow[] => {
  if (!Array.isArray(value)) return [];

  return value.map((row: any) => ({
    penalty_id: String(row?.penalty_id || ""),
    ledger_id: String(row?.ledger_id || ""),
    penalty_type: row?.penalty_type ? String(row.penalty_type) : null,
    order_id: row?.order_id ? String(row.order_id) : null,
    order_name: row?.order_name ? String(row.order_name) : null,
    dropshipper_id: row?.dropshipper_id ? String(row.dropshipper_id) : null,
    supplier_id: row?.supplier_id ? String(row.supplier_id) : null,
    reseller_id: row?.reseller_id ? String(row.reseller_id) : null,
    party_name: String(row?.party_name || "Unknown"),
    party_email: row?.party_email ? String(row.party_email) : null,
    reason: String(row?.reason || "RTO penalty"),
    amount: toNumber(row?.amount),
    amount_text: String(row?.amount_text || ""),
    date: String(row?.date || ""),
    status: normalizeRowStatus(row?.status),
    raw_description: row?.raw_description ? String(row.raw_description) : null,
    payment_method: row?.payment_method ? String(row.payment_method) : null,
    order_status: row?.order_status ? String(row.order_status) : null,
    is_verified_rto_order: Boolean(row?.is_verified_rto_order),
    has_ndr_rto_case: Boolean(row?.has_ndr_rto_case),
    has_rto_history_event: Boolean(row?.has_rto_history_event),
    reversed_at: row?.reversed_at ? String(row.reversed_at) : null,
    reversal_ledger_id: row?.reversal_ledger_id ? String(row.reversal_ledger_id) : null,
    review_note: row?.review_note ? String(row.review_note) : null,
  }));
};

const normalizePenaltyCollection = (value: any, fallbackRows: RtoPenaltyRow[] = []) => {
  const hasRowsArray = Array.isArray(value?.rows);
  const effectiveRows = hasRowsArray ? normalizePenaltyRows(value?.rows) : fallbackRows;
  const pagination = value?.pagination || {};

  return {
    rows: effectiveRows,
    pagination: {
      page: toPositiveInt(pagination?.page, 1),
      limit: toPositiveInt(pagination?.limit, Math.max(1, effectiveRows.length || 20)),
      totalItems: Math.max(0, Math.trunc(toNumber(pagination?.totalItems, effectiveRows.length))),
      totalPages: Math.max(1, Math.trunc(toNumber(pagination?.totalPages, 1))),
    },
    totals: {
      total_rows: Math.max(
        0,
        Math.trunc(toNumber(value?.totals?.total_rows, effectiveRows.length)),
      ),
      filtered_rows: Math.max(
        0,
        Math.trunc(toNumber(value?.totals?.filtered_rows, effectiveRows.length)),
      ),
    },
  };
};

const normalizeData = (payload: any): RtoPenaltyData => {
  const penalties = normalizePenaltyCollection(payload?.penalties);
  const derivedResellerRows = penalties.rows.filter(
    (row) => row.penalty_type !== "late_dispatch_penalty",
  );
  const derivedSupplierRows = penalties.rows.filter(
    (row) => row.penalty_type === "late_dispatch_penalty",
  );
  const resellerPenalties = normalizePenaltyCollection(
    payload?.reseller_penalties,
    derivedResellerRows,
  );
  const supplierPenalties = normalizePenaltyCollection(
    payload?.supplier_penalties,
    derivedSupplierRows,
  );
  const summary = payload?.summary || {};

  return {
    generated_at: String(payload?.generated_at || ""),
    filters: {
      range_days: toPositiveInt(payload?.filters?.range_days, 30),
      search: String(payload?.filters?.search || ""),
      reseller_search: String(payload?.filters?.reseller_search || ""),
      supplier_search: String(payload?.filters?.supplier_search || ""),
      status: normalizeStatus(payload?.filters?.status),
    },
    summary: {
      penalties_7d: Math.max(0, Math.trunc(toNumber(summary?.penalties_7d))),
      auto_applied: Math.max(0, Math.trunc(toNumber(summary?.auto_applied))),
      disputed: Math.max(0, Math.trunc(toNumber(summary?.disputed))),
      reversed: Math.max(0, Math.trunc(toNumber(summary?.reversed))),
      blacklisted_users: Math.max(0, Math.trunc(toNumber(summary?.blacklisted_users))),
      total_penalty_amount: toNumber(summary?.total_penalty_amount),
    },
    rules: Array.isArray(payload?.rules)
      ? payload.rules.map((rule: any) => {
          const key = normalizeRuleKey(rule?.key);
          const status = normalizeRuleStatus(rule?.status);
          return {
            key,
            title: String(rule?.title || "Rule"),
            status,
            description: String(rule?.description || ""),
            config: normalizeRuleConfig(key, rule?.config, status),
          };
        })
      : [],
    penalties,
    reseller_penalties: resellerPenalties,
    supplier_penalties: supplierPenalties,
  };
};

export type UseRtoPenaltiesOptions = {
  rangeDays?: number;
  page?: number;
  limit?: number;
  search?: string;
  status?: RtoPenaltyStatus;
  resellerSearch?: string;
  supplierSearch?: string;
  resellerPage?: number;
  supplierPage?: number;
  resellerLimit?: number;
  supplierLimit?: number;
};

export function useRtoPenalties(options: UseRtoPenaltiesOptions = {}) {
  const rangeDays = Math.min(120, Math.max(1, toPositiveInt(options.rangeDays, 30)));
  const page = toPositiveInt(options.page, 1);
  const limit = Math.min(200, Math.max(1, toPositiveInt(options.limit, 20)));
  const search = String(options.search || "").trim();
  const status = options.status || "all";
  const resellerSearch = String(options.resellerSearch || "").trim();
  const supplierSearch = String(options.supplierSearch || "").trim();
  const resellerPage = toPositiveInt(options.resellerPage, page);
  const supplierPage = toPositiveInt(options.supplierPage, page);
  const resellerLimit = Math.min(200, Math.max(1, toPositiveInt(options.resellerLimit, limit)));
  const supplierLimit = Math.min(200, Math.max(1, toPositiveInt(options.supplierLimit, limit)));

  return useQuery({
    queryKey: [
      "rto-penalties",
      rangeDays,
      page,
      limit,
      search,
      status,
      resellerSearch,
      supplierSearch,
      resellerPage,
      supplierPage,
      resellerLimit,
      supplierLimit,
    ],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("range_days", String(rangeDays));
      params.set("page", String(page));
      params.set("limit", String(limit));
      if (search) params.set("search", search);
      if (status !== "all") params.set("status", status);
      if (resellerSearch) params.set("reseller_search", resellerSearch);
      if (supplierSearch) params.set("supplier_search", supplierSearch);
      params.set("reseller_page", String(resellerPage));
      params.set("supplier_page", String(supplierPage));
      params.set("reseller_limit", String(resellerLimit));
      params.set("supplier_limit", String(supplierLimit));

      const response = (await apiClient.get(
        `admin/analytics/rto-penalties?${params.toString()}`,
      )) as RtoPenaltyResponse;

      if (response?.success === false) {
        throw new Error(response?.message || "Failed to fetch RTO penalties data");
      }
      if (!response?.data) {
        throw new Error("Invalid RTO penalties response");
      }

      return normalizeData(response.data);
    },
  });
}

export type UpdateRtoPenaltyRulePayload =
  {
    ruleKey: "late_dispatch_penalty";
    status?: "active" | "paused";
    penalty_amount?: number;
    dispatch_delay_hours?: number;
  };

export function useUpdateRtoPenaltyRule() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: UpdateRtoPenaltyRulePayload) => {
      const { ruleKey, ...body } = payload as UpdateRtoPenaltyRulePayload & Record<string, unknown>;
      const response = await apiClient.patch(
        `admin/analytics/rto-penalties/rules/${ruleKey}`,
        body,
      );
      return response;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["rto-penalties"] });
      queryClient.invalidateQueries({ queryKey: ["fraud-rto-risk"] });
    },
  });
}