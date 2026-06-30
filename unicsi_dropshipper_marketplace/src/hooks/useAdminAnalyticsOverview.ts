'use client'

import { useQuery } from '@tanstack/react-query'
import { API_BASE_URL, apiClient } from '@/lib/api-client'

export type AdminAnalyticsGroupBy = 'day' | 'week' | 'month'
export type AnalyticsExportDataset =
  | 'master'
  | 'sales'
  | 'suppliers'
  | 'rto'
export type AnalyticsExportFormat = 'csv' | 'xlsx'

export interface AdminAnalyticsOverviewFilters {
  start_date?: string
  end_date?: string
  group_by?: AdminAnalyticsGroupBy
}

export interface AdminAnalyticsStateRow {
  state_name: string
  total_orders: number
  gmv: number
  rto_orders: number
  rto_rate: number
}

export interface AdminAnalyticsSupplierRow {
  supplier_id: string
  supplier_name: string
  total_orders: number
  delivered_orders: number
  cancelled_orders: number
  total_revenue: number
  platform_margin: number
  total_rto_charges: number
  delivery_rate: number
  cancellation_rate: number
}

export interface AdminAnalyticsPaymentRow {
  payment_method: string
  order_count: number
  total_revenue: number
}

export interface AdminAnalyticsReasonRow {
  reason: string
  case_count: number
}

export interface AdminFraudCaseRow {
  ndr_id: string
  reason: string
  ndr_status: string
  created_at: string | null
  order_id: string
  shopify_order_name: string
  payment_method: string
  order_status: string
  state_name: string
  order_value: number
}

export interface AdminAnalyticsOverviewPayload {
  range: {
    start_date: string | null
    end_date: string | null
    previous_start_date: string | null
    previous_end_date: string | null
  }
  overview: {
    total_gmv: number
    previous_gmv: number
    gmv_change_pct: number
    top_state: AdminAnalyticsStateRow | null
    best_supplier: AdminAnalyticsSupplierRow | null
    worst_rto_state: AdminAnalyticsStateRow | null
    overall_rto_rate: number
  }
  sales: {
    summary: {
      total_orders: number
      delivered_orders: number
      cancelled_orders: number
      refunded_orders: number
      total_revenue: number
      total_cost: number
      total_platform_margin: number
      total_supplier_payout: number
      total_shipping_charges: number
      total_rto_charges: number
      avg_order_value: number
      net_profit: number
    }
    time_series: Array<{
      period: string
      total_orders: number
      gmv: number
      platform_margin: number
      rto_charges: number
      net_profit: number
    }>
  }
  suppliers: AdminAnalyticsSupplierRow[]
  rto: {
    state_performance: AdminAnalyticsStateRow[]
    top_states: AdminAnalyticsStateRow[]
    returns_by_reason: AdminAnalyticsReasonRow[]
    ndr_by_reason: AdminAnalyticsReasonRow[]
  }
  fraud: {
    summary: {
      flagged_cases: number
      resolved_cases: number
      fraud_rate: number
      detection_rate: number
      at_risk_value: number
      blocked_value: number
    }
    cases: AdminFraudCaseRow[]
  }
  payments: AdminAnalyticsPaymentRow[]
}

const toNumber = (value: unknown) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const toStringSafe = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback

const normalizeStateRow = (row: any): AdminAnalyticsStateRow => ({
  state_name: toStringSafe(row?.state_name, 'Unknown'),
  total_orders: toNumber(row?.total_orders),
  gmv: toNumber(row?.gmv),
  rto_orders: toNumber(row?.rto_orders),
  rto_rate: toNumber(row?.rto_rate),
})

const normalizeSupplierRow = (row: any): AdminAnalyticsSupplierRow => ({
  supplier_id: toStringSafe(row?.supplier_id),
  supplier_name: toStringSafe(row?.supplier_name, 'Unknown supplier'),
  total_orders: toNumber(row?.total_orders),
  delivered_orders: toNumber(row?.delivered_orders),
  cancelled_orders: toNumber(row?.cancelled_orders),
  total_revenue: toNumber(row?.total_revenue),
  platform_margin: toNumber(row?.platform_margin),
  total_rto_charges: toNumber(row?.total_rto_charges),
  delivery_rate: toNumber(row?.delivery_rate),
  cancellation_rate: toNumber(row?.cancellation_rate),
})

const normalizeReasonRow = (row: any): AdminAnalyticsReasonRow => ({
  reason: toStringSafe(row?.reason, 'unknown'),
  case_count: toNumber(row?.case_count),
})

const normalizePaymentRow = (row: any): AdminAnalyticsPaymentRow => ({
  payment_method: toStringSafe(row?.payment_method, 'Unknown'),
  order_count: toNumber(row?.order_count),
  total_revenue: toNumber(row?.total_revenue),
})

const normalizeFraudCaseRow = (row: any): AdminFraudCaseRow => ({
  ndr_id: toStringSafe(row?.ndr_id),
  reason: toStringSafe(row?.reason),
  ndr_status: toStringSafe(row?.ndr_status),
  created_at: row?.created_at ? String(row.created_at) : null,
  order_id: toStringSafe(row?.order_id),
  shopify_order_name: toStringSafe(row?.shopify_order_name),
  payment_method: toStringSafe(row?.payment_method, 'Unknown'),
  order_status: toStringSafe(row?.order_status),
  state_name: toStringSafe(row?.state_name, 'Unknown'),
  order_value: toNumber(row?.order_value),
})

const emptyAnalyticsPayload = (): AdminAnalyticsOverviewPayload => ({
  range: {
    start_date: null,
    end_date: null,
    previous_start_date: null,
    previous_end_date: null,
  },
  overview: {
    total_gmv: 0,
    previous_gmv: 0,
    gmv_change_pct: 0,
    top_state: null,
    best_supplier: null,
    worst_rto_state: null,
    overall_rto_rate: 0,
  },
  sales: {
    summary: {
      total_orders: 0,
      delivered_orders: 0,
      cancelled_orders: 0,
      refunded_orders: 0,
      total_revenue: 0,
      total_cost: 0,
      total_platform_margin: 0,
      total_supplier_payout: 0,
      total_shipping_charges: 0,
      total_rto_charges: 0,
      avg_order_value: 0,
      net_profit: 0,
    },
    time_series: [],
  },
  suppliers: [],
  rto: {
    state_performance: [],
    top_states: [],
    returns_by_reason: [],
    ndr_by_reason: [],
  },
  fraud: {
    summary: {
      flagged_cases: 0,
      resolved_cases: 0,
      fraud_rate: 0,
      detection_rate: 0,
      at_risk_value: 0,
      blocked_value: 0,
    },
    cases: [],
  },
  payments: [],
})

const normalizeOverviewPayload = (raw: any): AdminAnalyticsOverviewPayload => {
  const payload = raw && typeof raw === 'object' ? raw : {}
  const base = emptyAnalyticsPayload()

  const topState = payload?.overview?.top_state
  const bestSupplier = payload?.overview?.best_supplier
  const worstRtoState = payload?.overview?.worst_rto_state

  return {
    range: {
      start_date: payload?.range?.start_date ? String(payload.range.start_date) : null,
      end_date: payload?.range?.end_date ? String(payload.range.end_date) : null,
      previous_start_date: payload?.range?.previous_start_date
        ? String(payload.range.previous_start_date)
        : null,
      previous_end_date: payload?.range?.previous_end_date
        ? String(payload.range.previous_end_date)
        : null,
    },
    overview: {
      total_gmv: toNumber(payload?.overview?.total_gmv),
      previous_gmv: toNumber(payload?.overview?.previous_gmv),
      gmv_change_pct: toNumber(payload?.overview?.gmv_change_pct),
      top_state: topState ? normalizeStateRow(topState) : null,
      best_supplier: bestSupplier ? normalizeSupplierRow(bestSupplier) : null,
      worst_rto_state: worstRtoState ? normalizeStateRow(worstRtoState) : null,
      overall_rto_rate: toNumber(payload?.overview?.overall_rto_rate),
    },
    sales: {
      summary: {
        total_orders: toNumber(payload?.sales?.summary?.total_orders),
        delivered_orders: toNumber(payload?.sales?.summary?.delivered_orders),
        cancelled_orders: toNumber(payload?.sales?.summary?.cancelled_orders),
        refunded_orders: toNumber(payload?.sales?.summary?.refunded_orders),
        total_revenue: toNumber(payload?.sales?.summary?.total_revenue),
        total_cost: toNumber(payload?.sales?.summary?.total_cost),
        total_platform_margin: toNumber(payload?.sales?.summary?.total_platform_margin),
        total_supplier_payout: toNumber(payload?.sales?.summary?.total_supplier_payout),
        total_shipping_charges: toNumber(payload?.sales?.summary?.total_shipping_charges),
        total_rto_charges: toNumber(payload?.sales?.summary?.total_rto_charges),
        avg_order_value: toNumber(payload?.sales?.summary?.avg_order_value),
        net_profit: toNumber(payload?.sales?.summary?.net_profit),
      },
      time_series: Array.isArray(payload?.sales?.time_series)
        ? payload.sales.time_series.map((row: any) => ({
            period: toStringSafe(row?.period, ''),
            total_orders: toNumber(row?.total_orders),
            gmv: toNumber(row?.gmv),
            platform_margin: toNumber(row?.platform_margin),
            rto_charges: toNumber(row?.rto_charges),
            net_profit: toNumber(row?.net_profit),
          }))
        : base.sales.time_series,
    },
    suppliers: Array.isArray(payload?.suppliers)
      ? payload.suppliers.map(normalizeSupplierRow)
      : base.suppliers,
    rto: {
      state_performance: Array.isArray(payload?.rto?.state_performance)
        ? payload.rto.state_performance.map(normalizeStateRow)
        : base.rto.state_performance,
      top_states: Array.isArray(payload?.rto?.top_states)
        ? payload.rto.top_states.map(normalizeStateRow)
        : base.rto.top_states,
      returns_by_reason: Array.isArray(payload?.rto?.returns_by_reason)
        ? payload.rto.returns_by_reason.map(normalizeReasonRow)
        : base.rto.returns_by_reason,
      ndr_by_reason: Array.isArray(payload?.rto?.ndr_by_reason)
        ? payload.rto.ndr_by_reason.map(normalizeReasonRow)
        : base.rto.ndr_by_reason,
    },
    fraud: {
      summary: {
        flagged_cases: toNumber(payload?.fraud?.summary?.flagged_cases),
        resolved_cases: toNumber(payload?.fraud?.summary?.resolved_cases),
        fraud_rate: toNumber(payload?.fraud?.summary?.fraud_rate),
        detection_rate: toNumber(payload?.fraud?.summary?.detection_rate),
        at_risk_value: toNumber(payload?.fraud?.summary?.at_risk_value),
        blocked_value: toNumber(payload?.fraud?.summary?.blocked_value),
      },
      cases: Array.isArray(payload?.fraud?.cases)
        ? payload.fraud.cases.map(normalizeFraudCaseRow)
        : base.fraud.cases,
    },
    payments: Array.isArray(payload?.payments)
      ? payload.payments.map(normalizePaymentRow)
      : base.payments,
  }
}

const buildFiltersQuery = (filters: AdminAnalyticsOverviewFilters = {}) => {
  const params = new URLSearchParams()
  if (filters.start_date) params.set('start_date', filters.start_date)
  if (filters.end_date) params.set('end_date', filters.end_date)
  if (filters.group_by) params.set('group_by', filters.group_by)
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export function useAdminAnalyticsOverview(
  filters: AdminAnalyticsOverviewFilters = {},
) {
  return useQuery({
    queryKey: ['admin-analytics-overview', filters],
    queryFn: async () => {
      const response = await apiClient.get(
        `admin/reports/analytics/overview${buildFiltersQuery(filters)}`,
        { cache: false, force: true, silent: true },
      )
      if (response?.success === false) {
        throw new Error(
          typeof response?.message === 'string'
            ? response.message
            : 'Failed to fetch analytics overview',
        )
      }
      const payload = response?.data ?? response
      return normalizeOverviewPayload(payload)
    },
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  })
}

const parseContentDispositionFilename = (
  value: string | null,
  fallback: string,
) => {
  if (!value) return fallback
  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1])
  }
  const asciiMatch = value.match(/filename="?([^";]+)"?/i)
  if (asciiMatch?.[1]) {
    return asciiMatch[1]
  }
  return fallback
}

export async function downloadAdminAnalyticsExport(params: {
  dataset: AnalyticsExportDataset
  format: AnalyticsExportFormat
  start_date?: string
  end_date?: string
  group_by?: AdminAnalyticsGroupBy
}) {
  const searchParams = new URLSearchParams({
    dataset: params.dataset,
    format: params.format,
  })
  if (params.start_date) searchParams.set('start_date', params.start_date)
  if (params.end_date) searchParams.set('end_date', params.end_date)
  if (params.group_by) searchParams.set('group_by', params.group_by)

  const response = await fetch(
    `${API_BASE_URL}admin/reports/export/analytics?${searchParams.toString()}`,
    {
      method: 'GET',
      credentials: 'include',
    },
  )

  if (!response.ok) {
    let message = 'Failed to export analytics report'
    try {
      const data = (await response.json()) as { message?: string; error?: string }
      message = data?.message || data?.error || message
    } catch {
      // ignore non-json body
    }
    throw new Error(message)
  }

  const fallbackName = `analytics-${params.dataset}.${params.format}`
  const filename = parseContentDispositionFilename(
    response.headers.get('content-disposition'),
    fallbackName,
  )
  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(objectUrl)
}