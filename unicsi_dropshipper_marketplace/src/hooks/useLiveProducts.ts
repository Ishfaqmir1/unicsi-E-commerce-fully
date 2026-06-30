'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiClient } from '@/lib/api-client'

export interface LiveProduct {
  id: string
  product_id: string
  supplier_id: string
  supplier: {
    name: string
  }
  title: string
  description: string
  category: string
  brand: string
  sku: string
  price: number
  transfer_price?: number | null
  bulk_price?: number | null
  default_shipping_charge?: number | null
  platform_fee?: number | null
  base_price?: number | null
  rto_enabled?: boolean | null
  rto_amount?: number | null
  rvp_enabled?: boolean | null
  stock: number
  rating: number
  reviews_count: number
  images: string[]
  videos?: Array<{ video_url: string; video_type?: string }>
  status: 'live' | 'out_of_stock'
  created_at: string
  updated_at: string
  gmv?: number
  variants: {
    id: string
    product_id: string
    sku: string
    category: string
    variant_price: number
    variant_stock: number
    variant_images: string[]
  }[]
  approval_status: string
  lifecycle_status?: 'active' | 'inactive' | 'paused' | 'archived'
}

export interface LiveProductsStats {
  total_active: number
  total_gmv: number
  conversion_rate: number
  new_this_week: number
}

export interface ProductsPagination {
  page: number
  limit: number
  totalItems: number
  totalPages: number
}

export interface UseLiveProductsOptions {
  search?: string
}

const toFiniteNumber = (value: unknown, fallback = 0): number => {
  const num = Number(value)
  return Number.isFinite(num) ? num : fallback
}

const parseOptionalNumber = (value: unknown): number | null => {
  if (value === undefined || value === null || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

const parseOptionalBoolean = (value: unknown): boolean | null => {
  if (value === undefined || value === null || value === '') return null
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase()
    if (normalized === 'true' || normalized === '1') return true
    if (normalized === 'false' || normalized === '0') return false
  }
  return null
}

const normalizeVariantFromApi = (variant: any) => {
  const variantPrice = toFiniteNumber(
    variant?.variant_price ?? variant?.price ?? variant?.transfer_price,
    0,
  )
  const variantStock = toFiniteNumber(
    variant?.variant_stock ?? variant?.inventory_quantity,
    0,
  )

  return {
    id: String(variant?.variant_id ?? variant?.id ?? ''),
    product_id: String(variant?.product_id ?? ''),
    sku: String(variant?.sku ?? ''),
    category: String(variant?.category ?? ''),
    variant_price: variantPrice,
    variant_stock: variantStock,
    variant_images: Array.isArray(variant?.variant_images)
      ? variant.variant_images
      : [],
  }
}

const normalizeLiveProductFromApi = (raw: any): LiveProduct => {
  const variants = Array.isArray(raw?.variants)
    ? raw.variants.map(normalizeVariantFromApi)
    : []
  const images = Array.isArray(raw?.images)
    ? raw.images
        .map((img: any) => (typeof img === 'string' ? img : String(img?.image_url ?? '')))
        .filter(Boolean)
    : []
  const videos = Array.isArray(raw?.videos)
    ? raw.videos
        .map((video: any) => {
          const url = typeof video === 'string' ? video : String(video?.video_url ?? '')
          return url ? { video_url: url, video_type: String(video?.video_type ?? '') } : null
        })
        .filter(Boolean)
    : []
  const totalVariantStock = variants.reduce(
    (sum: number, variant: { variant_stock: number }) => sum + toFiniteNumber(variant.variant_stock, 0),
    0,
  )
  const firstVariant = variants[0]
  const lifecycleStatus = raw?.lifecycle_status as LiveProduct['lifecycle_status']
  const transferPrice = parseOptionalNumber(raw?.transfer_price)
  const bulkPrice = parseOptionalNumber(raw?.bulk_price)
  const shippingFee = parseOptionalNumber(raw?.default_shipping_charge)
  const platformFee = parseOptionalNumber(raw?.platform_fee)
  const basePrice = parseOptionalNumber(raw?.base_price)
  const rtoEnabled = parseOptionalBoolean(raw?.rto_enabled)
  const rtoAmount = parseOptionalNumber(raw?.rto_amount)
  const rvpEnabled = parseOptionalBoolean(raw?.rvp_enabled)

  return {
    id: String(raw?.product_id ?? raw?.id ?? ''),
    product_id: String(raw?.product_id ?? raw?.id ?? ''),
    supplier_id: String(raw?.supplier_id ?? ''),
    supplier: {
      name: String(raw?.supplier?.name ?? ''),
    },
    title: String(raw?.title ?? ''),
    description: String(raw?.description ?? ''),
    category: String(raw?.category ?? ''),
    brand: String(raw?.brand ?? ''),
    sku: String(firstVariant?.sku ?? ''),
    price: toFiniteNumber(
      basePrice ??
        firstVariant?.variant_price ??
        raw?.price ??
        raw?.transfer_price ??
        raw?.bulk_price,
      0,
    ),
    transfer_price: transferPrice,
    bulk_price: bulkPrice,
    default_shipping_charge: shippingFee,
    platform_fee: platformFee,
    base_price: basePrice,
    rto_enabled: rtoEnabled,
    rto_amount: rtoAmount,
    rvp_enabled: rvpEnabled,
    stock: toFiniteNumber(raw?.stock, totalVariantStock),
    rating: toFiniteNumber(raw?.rating, 0),
    reviews_count: toFiniteNumber(raw?.reviews_count, 0),
    images,
    videos: videos as Array<{ video_url: string; video_type?: string }>,
    status: lifecycleStatus === 'paused' ? 'out_of_stock' : 'live',
    created_at: String(raw?.created_at ?? raw?.createdAt ?? ''),
    updated_at: String(raw?.updated_at ?? raw?.updatedAt ?? ''),
    gmv: raw?.gmv != null ? toFiniteNumber(raw.gmv, 0) : undefined,
    variants,
    approval_status: String(raw?.approval_status ?? ''),
    lifecycle_status: lifecycleStatus,
  }
}

export function useLiveProducts(page = 1, limit = 20, options: UseLiveProductsOptions = {}) {
  const normalizedSearch = String(options.search || '').trim()
  const [products, setProducts] = useState<LiveProduct[]>([])
  const [stats, setStats] = useState<LiveProductsStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [pagination, setPagination] = useState<ProductsPagination>({
    page: 1,
    limit,
    totalItems: 0,
    totalPages: 1,
  })

  useEffect(() => {
    const fetchLiveProducts = async () => {
      try {
        setLoading(true)
        setError(null)
        const params = new URLSearchParams()
        params.set('page', String(page))
        params.set('limit', String(limit))
        if (normalizedSearch) {
          params.set('search', normalizedSearch)
        }
        const [productsData, statsData] = await Promise.all([
          apiClient.get(`admin/products/get-live-products?${params.toString()}`),
          apiClient.get('admin/products/live/stats').catch(() => null),
        ])
        const list = Array.isArray(productsData?.data)
          ? productsData.data.map(normalizeLiveProductFromApi)
          : []
        const totalItems = toFiniteNumber(
          productsData?.pagination?.totalItems ?? productsData?.count,
          list.length,
        )
        const totalPages = Math.max(
          1,
          toFiniteNumber(productsData?.pagination?.totalPages, Math.ceil(totalItems / limit)),
        )
        const currentPage = Math.max(1, toFiniteNumber(productsData?.pagination?.page, page))
        const currentLimit = Math.max(1, toFiniteNumber(productsData?.pagination?.limit, limit))

        setProducts(list)
        setTotal(totalItems)
        setPagination({
          page: currentPage,
          limit: currentLimit,
          totalItems,
          totalPages,
        })

        if (statsData) {
          setStats(statsData.data ?? statsData)
        }
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to fetch live products'
        setError(errorMessage)
        console.error('[v0] Live products fetch error:', errorMessage)
      } finally {
        setLoading(false)
      }
    }

    fetchLiveProducts()
  }, [page, limit, normalizedSearch])

  const deleteProduct = useCallback(async (productId: string) => {
    try {
      await apiClient.delete(`admin/products/${productId}`)

      setProducts((prev) => prev.filter((p) => (p.id ?? p.product_id) !== productId))
      setTotal((prev) => Math.max(0, prev - 1))
      setPagination((prev) => {
        const totalItems = Math.max(0, prev.totalItems - 1)
        const totalPages = Math.max(1, Math.ceil(totalItems / prev.limit))
        return {
          ...prev,
          totalItems,
          totalPages,
          page: Math.min(prev.page, totalPages),
        }
      })
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete product'
      console.error('[v0] Delete product error:', errorMessage)
    }
  }, [])

  const updateProductStatus = useCallback(
    async (productId: string, status: 'live' | 'out_of_stock') => {
      try {
        await apiClient.put(`admin/products/${productId}/status`, { status })

        const nextLifecycle = status === 'live' ? 'active' : 'paused'
        setProducts((prev) =>
          prev.map((p) =>
            (p.id ?? p.product_id) === productId
              ? { ...p, status, lifecycle_status: nextLifecycle }
              : p
          ),
        )
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to update product status'
        console.error('[v0] Update product status error:', errorMessage)
      }
    },
    [],
  )

  const updateProduct = useCallback(
    async (productId: string, updates: Partial<LiveProduct>) => {
      await apiClient.put('admin/products/update-product', {
        product_id: productId,
        ...updates,
      })
      setProducts((prev) =>
        prev.map((p) =>
          (p.id ?? p.product_id) === productId ? { ...p, ...updates } : p
        ),
      )
    },
    [],
  )

  return {
    products,
    stats,
    loading,
    error,
    total,
    pagination,
    deleteProduct,
    updateProductStatus,
    updateProduct,
  }
}