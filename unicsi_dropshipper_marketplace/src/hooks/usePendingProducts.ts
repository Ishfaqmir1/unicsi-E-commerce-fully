'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiClient } from '@/lib/api-client'

export interface ProductVariant {
  variant_id: string
  product_id: string
  sku: string
  variant_name: string
  variant_price: string
  variant_stock: number
  attributes: {
    size?: string
    color?: string
    [key: string]: string | undefined
  }
  weight_grams: number
  dimensions_cm: {
    h: number
    l: number
    w: number
  }
  hsn_code: string
  is_active: boolean
  createdAt: string
  updatedAt: string
}

export interface ProductImage {
  id: string
  product_id: string
  image_url: string
  sort_order: number
  createdAt: string
  updatedAt: string
}

export interface ProductVideo {
  video_id: string
  product_id: string
  video_url: string
  video_type: string
}

export interface PendingProduct {
  product_id: string
  supplier_id: string
  title: string
  description: string
  category_id: string | null
  brand: string
  /** Supplier trade / transfer price (per unit B2B). */
  transfer_price?: number | null
  /** Supplier bulk order price (per unit). */
  bulk_price?: number | null
  /** Admin-configured per-unit shipping fee. */
  default_shipping_charge?: number | null
  /** Admin-configured per-unit platform fee. */
  platform_fee?: number | null
  /** Reseller-visible base price: TP + shipping + platform fee. */
  base_price?: number | null
  /** RTO policy flag configured by admin at review. */
  rto_enabled?: boolean | null
  /** Admin-configured per-unit RTO amount used in dropshipper calculations. */
  rto_amount?: number | null
  /** Optional RVP policy flag. */
  rvp_enabled?: boolean | null
  approval_status: 'submitted' | 'under_review' | 'approved' | 'rejected'
  lifecycle_status: 'active' | 'inactive'
  approved_by?: string
  approved_at?: string
  createdAt: string
  updatedAt: string
  imageCount: string
  variants: ProductVariant[]
  images: ProductImage[]
  videos?: ProductVideo[]
  /** Denormalized for admin tables; also set from API `supplier.name`. */
  supplierName?: string
  /** Present on raw API responses (Sequelize include). */
  supplier?: { supplier_id?: string; name?: string; email?: string }
}

function parseOptionalProductNumber(v: unknown): number | null {
  if (v === undefined || v === null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

function parseOptionalProductBoolean(v: unknown): boolean | null {
  if (v === undefined || v === null || v === '') return null
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v !== 0
  if (typeof v === 'string') {
    const normalized = v.trim().toLowerCase()
    if (normalized === 'true' || normalized === '1') return true
    if (normalized === 'false' || normalized === '0') return false
  }
  return null
}

/** Map Sequelize variant fields to the shape used by admin UI / ProductReviewModal. */
function normalizeVariantFromApi(v: Record<string, unknown>): ProductVariant {
  const price = v.price ?? v.variant_price
  const stock = v.inventory_quantity ?? v.variant_stock
  const dimRaw = v.dimension_cm ?? v.dimensions_cm
  const dim =
    dimRaw && typeof dimRaw === 'object' && !Array.isArray(dimRaw)
      ? (dimRaw as Record<string, unknown>)
      : null
  return {
    variant_id: String(v.variant_id ?? ''),
    product_id: String(v.product_id ?? ''),
    sku: String(v.sku ?? ''),
    variant_name: String(v.variant_name ?? v.title ?? ''),
    variant_price:
      price !== undefined && price !== null && price !== '' ? String(price) : '',
    variant_stock: Number(stock ?? 0),
    attributes: (v.attributes as ProductVariant['attributes']) ?? {},
    weight_grams: Number(v.weight_grams ?? 0),
    dimensions_cm: {
      h: Number(dim?.h ?? dim?.height ?? 0) || 0,
      l: Number(dim?.l ?? dim?.length ?? 0) || 0,
      w: Number(dim?.w ?? dim?.width ?? 0) || 0,
    },
    hsn_code: String(v.hsn_code ?? ''),
    is_active: Boolean(v.is_active ?? true),
    createdAt: String(v.createdAt ?? ''),
    updatedAt: String(v.updatedAt ?? ''),
  }
}

/** Map GET /admin/products/get-pending-products rows to PendingProduct. */
export function normalizePendingProductFromApi(raw: Record<string, unknown>): PendingProduct {
  const supplier = raw.supplier as PendingProduct['supplier'] | undefined
  const variants = ((raw.variants as Record<string, unknown>[]) || []).map(normalizeVariantFromApi)
  const images = ((raw.images as Record<string, unknown>[]) || []).map((img, i) => ({
    id: String(img.id ?? ''),
    product_id: String(raw.product_id ?? ''),
    image_url: String(img.image_url ?? ''),
    sort_order: Number(img.sort_order ?? i),
    createdAt: String(img.createdAt ?? ''),
    updatedAt: String(img.updatedAt ?? ''),
  }))
  const videos = ((raw.videos as Record<string, unknown>[]) || []).map((video) => ({
    video_id: String(video.video_id ?? ''),
    product_id: String(video.product_id ?? raw.product_id ?? ''),
    video_url: String(video.video_url ?? ''),
    video_type: String(video.video_type ?? ''),
  }))
  const nameFromSupplier =
    (typeof supplier?.name === 'string' && supplier.name.trim()) ||
    (typeof raw.supplierName === 'string' && raw.supplierName.trim()) ||
    ''

  return {
    product_id: String(raw.product_id ?? ''),
    supplier_id: String(raw.supplier_id ?? ''),
    title: String(raw.title ?? ''),
    description: String(raw.description ?? ''),
    category_id: (raw.category_id as string | null) ?? null,
    brand: String(raw.brand ?? ''),
    transfer_price: parseOptionalProductNumber(raw.transfer_price),
    bulk_price: parseOptionalProductNumber(raw.bulk_price),
    default_shipping_charge: parseOptionalProductNumber(raw.default_shipping_charge),
    platform_fee: parseOptionalProductNumber(raw.platform_fee),
    base_price: parseOptionalProductNumber(raw.base_price),
    rto_enabled: parseOptionalProductBoolean(raw.rto_enabled),
    rto_amount: parseOptionalProductNumber(raw.rto_amount),
    rvp_enabled: parseOptionalProductBoolean(raw.rvp_enabled),
    approval_status: raw.approval_status as PendingProduct['approval_status'],
    lifecycle_status: raw.lifecycle_status as PendingProduct['lifecycle_status'],
    approved_by: raw.approved_by as string | undefined,
    approved_at: raw.approved_at as string | undefined,
    createdAt: String(raw.createdAt ?? ''),
    updatedAt: String(raw.updatedAt ?? ''),
    imageCount: String(raw.imageCount ?? images.length),
    variants,
    images,
    videos,
    supplierName: nameFromSupplier || undefined,
    supplier,
  }
}

export interface PendingProductsStats {
  total: number
  awaiting_review: number
  needs_revision: number
  approved?: number
  avg_review_time: number
}

export interface PendingProductsPagination {
  page: number
  limit: number
  totalItems: number
  totalPages: number
}

export interface UsePendingProductsOptions {
  search?: string
  status?: 'all' | PendingProduct['approval_status'] | 'under_review'
}

export function usePendingProducts(
  page = 1,
  limit = 20,
  options: UsePendingProductsOptions = {},
) {
  const normalizedSearch = String(options.search || '').trim()
  const normalizedStatus = String(options.status || '').trim().toLowerCase()
  const [products, setProducts] = useState<PendingProduct[]>([])
  const [statsFromApi, setStatsFromApi] = useState<PendingProductsStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [pagination, setPagination] = useState<PendingProductsPagination>({
    page: 1,
    limit,
    totalItems: 0,
    totalPages: 1,
  })

  useEffect(() => {
    const fetchPendingProducts = async () => {
      try {
        setLoading(true)
        setError(null)
        const params = new URLSearchParams()
        params.set('page', String(page))
        params.set('limit', String(limit))
        if (normalizedSearch) {
          params.set('search', normalizedSearch)
        }
        if (normalizedStatus) {
          params.set('status', normalizedStatus)
        }

        const [data, statsData] = await Promise.all([
          apiClient.get(`admin/products/get-pending-products?${params.toString()}`),
          apiClient.get('admin/products/pending/stats').catch(() => null),
        ])
        const rows = data?.data
        const list = Array.isArray(rows)
          ? rows.map((p) => normalizePendingProductFromApi(p as Record<string, unknown>))
          : []
        const totalItems = Number(data?.pagination?.totalItems ?? data?.count ?? list.length) || 0
        const totalPages = Math.max(
          1,
          Number(data?.pagination?.totalPages) || Math.ceil(totalItems / limit) || 1,
        )
        const currentPage = Math.max(1, Number(data?.pagination?.page ?? page) || 1)
        const currentLimit = Math.max(1, Number(data?.pagination?.limit ?? limit) || limit)

        setProducts(list)
        setTotal(totalItems)
        setPagination({
          page: currentPage,
          limit: currentLimit,
          totalItems,
          totalPages,
        })

        if (statsData) {
          const s = statsData?.data ?? statsData
          if (s && typeof s.awaiting_review === 'number') {
            setStatsFromApi({
              total: s.total ?? 0,
              awaiting_review: s.awaiting_review,
              needs_revision: s.needs_revision ?? 0,
              approved: s.approved ?? 0,
              avg_review_time: Number.isFinite(Number(s.avg_review_time))
                ? Number(s.avg_review_time)
                : 0,
            })
          }
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to fetch pending products'
        setError(errorMessage)
        console.error('[v0] Pending products fetch error:', errorMessage)
        setProducts([])
        setTotal(0)
        setPagination({
          page: 1,
          limit,
          totalItems: 0,
          totalPages: 1,
        })
      } finally {
        setLoading(false)
      }
    }

    fetchPendingProducts()
  }, [page, limit, normalizedSearch, normalizedStatus])

  const refetchStats = useCallback(async () => {
    try {
      const d = await apiClient.get('admin/products/pending/stats')
      const s = d?.data ?? d
      if (s && typeof s.awaiting_review === 'number') {
        setStatsFromApi({
          total: s.total ?? 0,
          awaiting_review: s.awaiting_review,
          needs_revision: s.needs_revision ?? 0,
          approved: s.approved ?? 0,
          avg_review_time: Number.isFinite(Number(s.avg_review_time))
            ? Number(s.avg_review_time)
            : 0,
        })
      }
    } catch (_) {}
  }, [])

  const approveProduct = useCallback(async (productId: string) => {
    try {
      await apiClient.post(`admin/products/${productId}/approve`, {})

      setProducts((prev) =>
        prev.map((product) =>
          product.product_id === productId
            ? { ...product, approval_status: 'approved', lifecycle_status: 'active' }
            : product,
        ),
      )
      await refetchStats()
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to approve product'
      console.error('[v0] Approval error:', errorMessage)
      throw err
    }
  }, [refetchStats])

  const rejectProduct = useCallback(async (productId: string, reason: string) => {
    try {
      await apiClient.post(`admin/products/${productId}/reject`, {
        rejection_reason: reason,
      })

      setProducts((prev) =>
        prev.map((product) =>
          product.product_id === productId
            ? { ...product, approval_status: 'rejected', lifecycle_status: 'inactive' }
            : product,
        ),
      )
      await refetchStats()
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to reject product'
      console.error('[v0] Rejection error:', errorMessage)
      throw err
    }
  }, [refetchStats])

  const updateProduct = useCallback(async (productId: string, updates: Partial<PendingProduct>) => {
    try {
      await apiClient.put('admin/products/update-product', {
        product_id: productId,
        ...updates,
      })

      setProducts((prev) =>
        prev.map((product) =>
          product.product_id === productId ? { ...product, ...updates } : product,
        ),
      )
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to update product'
      console.error('[v0] Update error:', errorMessage)
      throw err
    }
  }, [])

  const getStats = useCallback((): PendingProductsStats => {
    if (statsFromApi) return statsFromApi
    return {
      total: products.length,
      awaiting_review: products.filter((p) => p.approval_status === 'submitted').length,
      needs_revision: products.filter((p) => p.approval_status === 'rejected').length,
      approved: products.filter((p) => p.approval_status === 'approved').length,
      avg_review_time: 0,
    }
  }, [products, statsFromApi])

  return {
    products,
    loading,
    error,
    stats: getStats(),
    total,
    pagination,
    approveProduct,
    rejectProduct,
    updateProduct,
  }
}