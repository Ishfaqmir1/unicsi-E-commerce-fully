"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/lib/api-client"

export type AdminShopifyStoreStatusFilter = "all" | "active" | "inactive"

export type AdminShopifyStoreRow = {
  store_id: string
  store_name: string | null
  store_url: string | null
  store_domain: string | null
  is_active: boolean
  status: "active" | "inactive"
  connected_at: string | null
  total_stores_for_dropshipper: number
  total_active_stores_for_dropshipper?: number
  active_store_id?: string | null
  active_store_name?: string | null
  active_store_url?: string | null
  admin_shopify_disabled?: boolean
  total_products: number
  total_orders: number
  today_orders: number
  orders_7d: number
  revenue: number
  dropshipper: {
    user_id: string
    name: string | null
    email: string | null
    phone_number: string | null
    user_status: string | null
    account_status: string | null
  } | null
}

export type AdminShopifyStoresSummary = {
  stores: number
  active: number
  inactive: number
  dropshippers?: number
  active_dropshippers?: number
  inactive_dropshippers?: number
  products_listed: number
  orders_all_time: number
  orders_7d: number
  orders_today: number
  revenue: number
}

export type AdminShopifyStoreDetail = {
  store: {
    store_id: string
    store_name: string | null
    store_url: string | null
    store_domain: string | null
    is_active: boolean
    connected_at: string | null
  }
  dropshipper: {
    user_id: string
    name: string | null
    email: string | null
    phone_number: string | null
    user_status: string | null
    account_status: string | null
    active_store_id: string | null
    admin_shopify_disabled?: boolean
  }
  overview: {
    total_products: number
    total_orders: number
    today_orders: number
    orders_7d: number
    revenue: number
    trend_14d: Array<{
      date: string
      day_key: string
      orders: number
      revenue: number
    }>
  }
  products: {
    total: number
    rows: Array<{
      product_id: string
      title: string
      supplier_id: string | null
      supplier_name: string | null
      supplier_email: string | null
      supplier_phone: string | null
      lifecycle_status: string | null
      approval_status: string | null
      shopify_product_id: string | null
      pushed_at: string | null
      order_count: number
      quantity_sold: number
      revenue: number
    }>
  }
  orders: {
    total: number
    rows: Array<{
      order_id: string
      order_name: string | null
      status: string | null
      payment_method: string | null
      total_price: number
      created_at: string | null
      item_count: number
      quantity_total: number
      products: string[]
      suppliers: string[]
    }>
    by_product: Array<{
      product_id: string
      title: string
      supplier_id: string | null
      supplier_name: string | null
      order_count: number
      quantity_sold: number
      revenue: number
    }>
  }
  stores_for_dropshipper: Array<{
    store_id: string
    store_name: string | null
    store_url: string | null
    store_domain: string | null
    is_active: boolean
    is_selected?: boolean
    connected_at: string | null
    total_products: number
    total_orders: number
    revenue: number
  }>
}

type AdminShopifyStoresResponse = {
  success?: boolean
  message?: string
  data?: AdminShopifyStoreRow[]
  count?: number
  summary?: Partial<AdminShopifyStoresSummary>
  pagination?: {
    page?: number
    limit?: number
    totalItems?: number
    totalPages?: number
  }
}

type AdminShopifyStoreDetailResponse = {
  success?: boolean
  message?: string
  data?: AdminShopifyStoreDetail
}

const toNumber = (value: unknown) => {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

type UseAdminShopifyStoresOptions = {
  page?: number
  limit?: number
  search?: string
  status?: AdminShopifyStoreStatusFilter
}

export const adminShopifyStoreDetailQueryKey = (storeId: string | null) =>
  ["admin-shopify-store-detail", storeId] as const

export async function fetchAdminShopifyStoreDetail(storeId: string) {
  if (!storeId) {
    throw new Error("Missing store id")
  }

  const response = (await apiClient.get(
    `admin/dropshippers/shopify-stores/${storeId}`,
  )) as AdminShopifyStoreDetailResponse

  if (response?.success === false) {
    throw new Error(response.message || "Failed to fetch Shopify store detail")
  }
  if (!response?.data) {
    throw new Error("Invalid Shopify store detail response")
  }

  return response.data
}

export function useAdminShopifyStores(options: UseAdminShopifyStoresOptions = {}) {
  const page = Math.max(1, Number(options.page) || 1)
  const limit = Math.max(1, Number(options.limit) || 10)
  const search = (options.search ?? "").trim()
  const status = options.status ?? "all"

  return useQuery({
    queryKey: ["admin-shopify-stores", page, limit, search, status],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams()
      params.set("page", String(page))
      params.set("limit", String(limit))
      if (search) params.set("search", search)
      if (status !== "all") params.set("status", status)

      const response = (await apiClient.get(
        `admin/dropshippers/shopify-stores?${params.toString()}`,
      )) as AdminShopifyStoresResponse

      if (response?.success === false) {
        throw new Error(response.message || "Failed to fetch Shopify stores")
      }
      if (!Array.isArray(response?.data)) {
        throw new Error("Invalid Shopify stores response")
      }

      const totalItems = toNumber(
        response?.pagination?.totalItems ?? response?.count ?? response.data.length,
      )
      const totalPages = Math.max(
        1,
        toNumber(response?.pagination?.totalPages) ||
          Math.ceil(Math.max(1, totalItems) / limit),
      )
      const normalizedSummary: AdminShopifyStoresSummary = {
        stores: toNumber(response?.summary?.stores),
        active: toNumber(response?.summary?.active),
        inactive: toNumber(response?.summary?.inactive),
        dropshippers: toNumber(response?.summary?.dropshippers),
        active_dropshippers: toNumber(response?.summary?.active_dropshippers),
        inactive_dropshippers: toNumber(response?.summary?.inactive_dropshippers),
        products_listed: toNumber(response?.summary?.products_listed),
        orders_all_time: toNumber(response?.summary?.orders_all_time),
        orders_7d: toNumber(response?.summary?.orders_7d),
        orders_today: toNumber(response?.summary?.orders_today),
        revenue: toNumber(response?.summary?.revenue),
      }

      return {
        ...response,
        data: response.data,
        summary: normalizedSummary,
        count: totalItems,
        pagination: {
          page: Math.max(1, toNumber(response?.pagination?.page) || page),
          limit: Math.max(1, toNumber(response?.pagination?.limit) || limit),
          totalItems,
          totalPages,
        },
      }
    },
  })
}

export function useAdminShopifyStoreDetail(storeId: string | null, enabled = true) {
  return useQuery({
    queryKey: adminShopifyStoreDetailQueryKey(storeId),
    enabled: Boolean(storeId) && enabled,
    queryFn: () => fetchAdminShopifyStoreDetail(String(storeId || "")),
  })
}

export function useUpdateAdminShopifyStoreStatus() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      storeId,
      isActive,
      reason,
    }: {
      storeId: string
      isActive: boolean
      reason?: string
    }) => {
      const payload: { is_active: boolean; reason?: string } = {
        is_active: isActive,
      }
      const normalizedReason = String(reason ?? "").trim()
      if (normalizedReason) {
        payload.reason = normalizedReason
      }
      return apiClient.patch(`admin/dropshippers/shopify-stores/${storeId}/status`, payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-shopify-stores"] })
      queryClient.invalidateQueries({ queryKey: ["admin-shopify-store-detail"] })
    },
  })
}
