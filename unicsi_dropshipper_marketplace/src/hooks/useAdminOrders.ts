"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { apiClient } from "@/lib/api-client"

export type AdminOrdersStatusFilter =
  | "all"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "rto"
  | "refunded"

export type AdminOrdersSortBy =
  | "created_at"
  | "updated_at"
  | "total_price"
  | "status"
  | "payment_status"
  | "payment_method"
  | "order_name"

export type AdminOrderPaymentMethod = "all" | "COD" | "Prepaid"

export type AdminOrderPaymentStatus =
  | "all"
  | "pending"
  | "cod_collected"
  | "remitted"
  | "settled"
  | "refunded"

export interface AdminOrderListRow {
  order_id: string
  shopify_order_id: string | null
  shopify_order_number: number | null
  shopify_order_name: string | null
  status: string | null
  payment_method: string | null
  payment_status: string | null
  total_price: number
  cost_price: number
  platform_margin: number
  supplier_payout: number
  shipping_charges: number
  cod_charges: number
  rto_charges: number
  tracking_number: string | null
  tracking_carrier: string | null
  awb_code: string | null
  customer_email: string | null
  customer_phone: string | null
  customer_name: string | null
  created_at: string | null
  updated_at: string | null
  item_count: number
  quantity_total: number
  duplicate_order_count: number
  duplicate_orders: Array<{
    order_id: string
    shopify_order_id: string | null
    shopify_order_name: string | null
  }>
  is_duplicate_phone_order: boolean
  needs_duplicate_attention: boolean
  can_cancel: boolean
  supplier: {
    supplier_id: string | null
    name: string | null
    email: string | null
    number: string | null
    account_status: string | null
  }
  dropshipper: {
    user_id: string | null
    reseller_id: string | null
    name: string | null
    email: string | null
    phone_number: string | null
    user_status: string | null
    account_status: string | null
  }
}

export interface AdminOrderSupplierSummaryRow {
  supplier_id: string
  name: string | null
  email: string | null
  number: string | null
  account_status: string | null
  total_orders: number
  delivered_orders: number
  cancelled_orders: number
  processing_orders: number
  shipped_orders: number
  refunded_orders: number
  gmv: number
  supplier_payout: number
  platform_margin: number
  cancellation_rate: number
}

export interface AdminOrderSummary {
  total_orders: number
  processing_orders: number
  shipped_orders: number
  delivered_orders: number
  cancelled_orders: number
  refunded_orders: number
  hold_orders: number
  cod_orders: number
  prepaid_orders: number
  total_gmv: number
  delivered_gmv: number
  cancelled_gmv: number
  avg_order_value: number
  orders_24h: number
  orders_7d: number
  cancellation_rate: number
}

export interface AdminOrderBreakdownRow {
  status?: string
  payment_method?: string
  count: number
  amount?: number
}

export interface AdminOrdersResponseData {
  summary: AdminOrderSummary
  status_breakdown: AdminOrderBreakdownRow[]
  payment_breakdown: AdminOrderBreakdownRow[]
  orders: AdminOrderListRow[]
  supplier_summary: AdminOrderSupplierSummaryRow[]
  filters: {
    status: string
    payment_method: string
    payment_status: string
    search: string
    order_id?: string
    supplier_id: string
    start_date: string
    end_date: string
    sort_by: string
    sort_order: string
  }
  pagination: {
    page: number
    limit: number
    totalItems: number
    totalPages: number
  }
}

interface AdminOrdersApiResponse {
  success?: boolean
  message?: string
  data?: Partial<AdminOrdersResponseData>
}

export interface UseAdminOrdersOptions {
  page?: number
  limit?: number
  search?: string
  orderId?: string
  status?: AdminOrdersStatusFilter
  supplierId?: string
  paymentMethod?: AdminOrderPaymentMethod
  paymentStatus?: AdminOrderPaymentStatus
  startDate?: string
  endDate?: string
  sortBy?: AdminOrdersSortBy
  sortOrder?: "asc" | "desc"
}

const toNumber = (value: unknown) => {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

const normalizeOrder = (row: any): AdminOrderListRow => ({
  order_id: String(row?.order_id || ""),
  shopify_order_id: row?.shopify_order_id ?? null,
  shopify_order_number: row?.shopify_order_number ?? null,
  shopify_order_name: row?.shopify_order_name ?? null,
  status: row?.status ?? null,
  payment_method: row?.payment_method ?? null,
  payment_status: row?.payment_status ?? null,
  total_price: toNumber(row?.total_price),
  cost_price: toNumber(row?.cost_price),
  platform_margin: toNumber(row?.platform_margin),
  supplier_payout: toNumber(row?.supplier_payout),
  shipping_charges: toNumber(row?.shipping_charges),
  cod_charges: toNumber(row?.cod_charges),
  rto_charges: toNumber(row?.rto_charges),
  tracking_number: row?.tracking_number ?? null,
  tracking_carrier: row?.tracking_carrier ?? null,
  awb_code: row?.awb_code ?? null,
  customer_email: row?.customer_email ?? null,
  customer_phone: row?.customer_phone ?? null,
  customer_name: row?.customer_name ?? null,
  created_at: row?.created_at ?? null,
  updated_at: row?.updated_at ?? null,
  item_count: toNumber(row?.item_count),
  quantity_total: toNumber(row?.quantity_total),
  duplicate_order_count: toNumber(row?.duplicate_order_count),
  duplicate_orders: Array.isArray(row?.duplicate_orders)
    ? row.duplicate_orders
        .map((item: any) => ({
          order_id: String(item?.order_id || "").trim(),
          shopify_order_id: item?.shopify_order_id ? String(item.shopify_order_id) : null,
          shopify_order_name: item?.shopify_order_name ? String(item.shopify_order_name) : null,
        }))
        .filter((item: { order_id: string }) => item.order_id.length > 0)
    : [],
  is_duplicate_phone_order: Boolean(row?.is_duplicate_phone_order),
  needs_duplicate_attention: Boolean(row?.needs_duplicate_attention),
  can_cancel: Boolean(row?.can_cancel),
  supplier: {
    supplier_id: row?.supplier?.supplier_id ?? null,
    name: row?.supplier?.name ?? null,
    email: row?.supplier?.email ?? null,
    number: row?.supplier?.number ?? null,
    account_status: row?.supplier?.account_status ?? null,
  },
  dropshipper: {
    user_id: row?.dropshipper?.user_id ?? null,
    reseller_id: row?.dropshipper?.reseller_id ?? null,
    name: row?.dropshipper?.name ?? null,
    email: row?.dropshipper?.email ?? null,
    phone_number: row?.dropshipper?.phone_number ?? null,
    user_status: row?.dropshipper?.user_status ?? null,
    account_status: row?.dropshipper?.account_status ?? null,
  },
})

const normalizeSupplierSummaryRow = (row: any): AdminOrderSupplierSummaryRow => ({
  supplier_id: String(row?.supplier_id || ""),
  name: row?.name ?? null,
  email: row?.email ?? null,
  number: row?.number ?? null,
  account_status: row?.account_status ?? null,
  total_orders: toNumber(row?.total_orders),
  delivered_orders: toNumber(row?.delivered_orders),
  cancelled_orders: toNumber(row?.cancelled_orders),
  processing_orders: toNumber(row?.processing_orders),
  shipped_orders: toNumber(row?.shipped_orders),
  refunded_orders: toNumber(row?.refunded_orders),
  gmv: toNumber(row?.gmv),
  supplier_payout: toNumber(row?.supplier_payout),
  platform_margin: toNumber(row?.platform_margin),
  cancellation_rate: toNumber(row?.cancellation_rate),
})

const normalizeSummary = (summary: any): AdminOrderSummary => ({
  total_orders: toNumber(summary?.total_orders),
  processing_orders: toNumber(summary?.processing_orders),
  shipped_orders: toNumber(summary?.shipped_orders),
  delivered_orders: toNumber(summary?.delivered_orders),
  cancelled_orders: toNumber(summary?.cancelled_orders),
  refunded_orders: toNumber(summary?.refunded_orders),
  hold_orders: toNumber(summary?.hold_orders),
  cod_orders: toNumber(summary?.cod_orders),
  prepaid_orders: toNumber(summary?.prepaid_orders),
  total_gmv: toNumber(summary?.total_gmv),
  delivered_gmv: toNumber(summary?.delivered_gmv),
  cancelled_gmv: toNumber(summary?.cancelled_gmv),
  avg_order_value: toNumber(summary?.avg_order_value),
  orders_24h: toNumber(summary?.orders_24h),
  orders_7d: toNumber(summary?.orders_7d),
  cancellation_rate: toNumber(summary?.cancellation_rate),
})

const defaultSummary = normalizeSummary({})

const normalizeBreakdownRow = (row: any): AdminOrderBreakdownRow => ({
  status: row?.status,
  payment_method: row?.payment_method,
  count: toNumber(row?.count),
  amount: toNumber(row?.amount),
})

export function useAdminOrders(options: UseAdminOrdersOptions = {}) {
  const page = Math.max(1, Number(options.page) || 1)
  const limit = Math.max(1, Number(options.limit) || 10)
  const search = String(options.search || "").trim()
  const orderId = String(options.orderId || "").trim()
  const status: AdminOrdersStatusFilter = options.status || "all"
  const supplierId = String(options.supplierId || "").trim()
  const paymentMethod: AdminOrderPaymentMethod = options.paymentMethod || "all"
  const paymentStatus: AdminOrderPaymentStatus = options.paymentStatus || "all"
  const startDate = String(options.startDate || "").trim()
  const endDate = String(options.endDate || "").trim()
  const sortBy: AdminOrdersSortBy = options.sortBy || "created_at"
  const sortOrder = options.sortOrder || "desc"

  return useQuery({
    queryKey: [
      "admin-orders",
      page,
      limit,
      search,
      orderId,
      status,
      supplierId,
      paymentMethod,
      paymentStatus,
      startDate,
      endDate,
      sortBy,
      sortOrder,
    ],
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<AdminOrdersResponseData> => {
      const params = new URLSearchParams()
      params.set("page", String(page))
      params.set("limit", String(limit))
      params.set("sort_by", sortBy)
      params.set("sort_order", sortOrder)
      if (search) params.set("search", search)
      if (orderId) params.set("order_id", orderId)
      if (status !== "all") params.set("status", status)
      if (supplierId) params.set("supplier_id", supplierId)
      if (paymentMethod !== "all") params.set("payment_method", paymentMethod)
      if (paymentStatus !== "all") params.set("payment_status", paymentStatus)
      if (startDate) params.set("start_date", startDate)
      if (endDate) params.set("end_date", endDate)

      const response = (await apiClient.get(
        `admin/orders?${params.toString()}`,
        { silent: true },
      )) as AdminOrdersApiResponse

      if (response?.success === false) {
        throw new Error(response?.message || "Failed to fetch admin orders")
      }
      if (!response?.data) {
        throw new Error("Invalid admin orders response")
      }

      const summary = normalizeSummary(response.data.summary)
      const orders = Array.isArray(response.data.orders)
        ? response.data.orders.map(normalizeOrder)
        : []
      const supplierSummary = Array.isArray(response.data.supplier_summary)
        ? response.data.supplier_summary.map(normalizeSupplierSummaryRow)
        : []
      const statusBreakdown = Array.isArray(response.data.status_breakdown)
        ? response.data.status_breakdown.map(normalizeBreakdownRow)
        : []
      const paymentBreakdown = Array.isArray(response.data.payment_breakdown)
        ? response.data.payment_breakdown.map(normalizeBreakdownRow)
        : []

      return {
        summary,
        orders,
        supplier_summary: supplierSummary,
        status_breakdown: statusBreakdown,
        payment_breakdown: paymentBreakdown,
        filters: {
          status: String(response.data?.filters?.status || status),
          payment_method: String(
            response.data?.filters?.payment_method || paymentMethod,
          ),
          payment_status: String(
            response.data?.filters?.payment_status || paymentStatus,
          ),
          search: String(response.data?.filters?.search || search),
          supplier_id: String(response.data?.filters?.supplier_id || supplierId),
          start_date: String(response.data?.filters?.start_date || startDate),
          end_date: String(response.data?.filters?.end_date || endDate),
          sort_by: String(response.data?.filters?.sort_by || sortBy),
          sort_order: String(response.data?.filters?.sort_order || sortOrder),
        },
        pagination: {
          page: Math.max(1, toNumber(response.data?.pagination?.page) || page),
          limit: Math.max(1, toNumber(response.data?.pagination?.limit) || limit),
          totalItems: Math.max(
            0,
            toNumber(response.data?.pagination?.totalItems) || orders.length,
          ),
          totalPages: Math.max(
            1,
            toNumber(response.data?.pagination?.totalPages) ||
              Math.ceil(
                Math.max(
                  1,
                  toNumber(response.data?.pagination?.totalItems) || orders.length,
                ) / limit,
              ),
          ),
        },
      }
    },
  })
}

export const emptyAdminOrdersData: AdminOrdersResponseData = {
  summary: defaultSummary,
  status_breakdown: [],
  payment_breakdown: [],
  orders: [],
  supplier_summary: [],
  filters: {
    status: "all",
    payment_method: "all",
    payment_status: "all",
    search: "",
    supplier_id: "",
    start_date: "",
    end_date: "",
    sort_by: "created_at",
    sort_order: "desc",
  },
  pagination: {
    page: 1,
    limit: 10,
    totalItems: 0,
    totalPages: 1,
  },
}