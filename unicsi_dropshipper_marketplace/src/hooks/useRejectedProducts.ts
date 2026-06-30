'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiClient } from '@/lib/api-client'

export interface RejectedProduct {
  id: string
  product_id: string
  supplier_id: string
  supplier_name: string
  name: string
  description: string
  category: string
  brand: string
  sku: string
  price: number
  images: string[]
  rejection_reason: string
  rejection_details: string
  rejected_at: string
  resubmit_count: number
  status: 'rejected'
}

export interface RejectionStats {
  total_rejected: number
  resubmitted: number
  avg_rejection_rate: number
  rejection_reasons: {
    [key: string]: number
  }
}

export interface RejectedProductsPagination {
  page: number
  limit: number
  totalItems: number
  totalPages: number
}

export interface UseRejectedProductsOptions {
  search?: string
}

export function useRejectedProducts(
  page = 1,
  limit = 20,
  options: UseRejectedProductsOptions = {},
) {
  const normalizedSearch = String(options.search || '').trim()
  const [products, setProducts] = useState<RejectedProduct[]>([])
  const [stats, setStats] = useState<RejectionStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [total, setTotal] = useState(0)
  const [pagination, setPagination] = useState<RejectedProductsPagination>({
    page: 1,
    limit,
    totalItems: 0,
    totalPages: 1,
  })

  useEffect(() => {
    const fetchRejectedProducts = async () => {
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
          apiClient.get(`admin/products/rejected?${params.toString()}`),
          apiClient.get('admin/products/rejected/stats').catch(() => null),
        ])
        const list = Array.isArray(productsData?.data) ? productsData.data : []
        const totalItems = Number(productsData?.pagination?.totalItems ?? productsData?.total ?? list.length) || 0
        const totalPages = Math.max(
          1,
          Number(productsData?.pagination?.totalPages) || Math.ceil(totalItems / limit) || 1,
        )
        const currentPage = Math.max(1, Number(productsData?.pagination?.page ?? page) || 1)
        const currentLimit = Math.max(1, Number(productsData?.pagination?.limit ?? limit) || limit)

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
        const errorMessage = err instanceof Error ? err.message : 'Failed to fetch rejected products'
        setError(errorMessage)
        console.error('[v0] Rejected products fetch error:', errorMessage)
      } finally {
        setLoading(false)
      }
    }

    fetchRejectedProducts()
  }, [page, limit, normalizedSearch])

  const getProductById = useCallback(async (productId: string) => {
    const json = await apiClient.get(`admin/products/${productId}`)
    return json?.data ?? null
  }, [])

  const updateProduct = useCallback(async (productId: string, updates: Record<string, unknown>) => {
    await apiClient.put('admin/products/update-product', {
      product_id: productId,
      ...updates,
    })
    setProducts((prev) =>
      prev.map((p) => {
        if (p.product_id !== productId && p.id !== productId) return p
        return {
          ...p,
          name: (updates.title as string) ?? p.name,
          description: (updates.description as string) ?? p.description,
          brand: (updates.brand as string) ?? p.brand,
        }
      })
    )
  }, [])

  const deleteRejectedProduct = useCallback(async (productId: string) => {
    try {
      await apiClient.delete(`admin/products/${productId}/rejected`)

      setProducts((prev) => prev.filter((p) => p.id !== productId))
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
      const errorMessage =
        err instanceof Error ? err.message : 'Failed to delete rejected product'
      console.error('[v0] Delete rejected product error:', errorMessage)
    }
  }, [])

  return {
    products,
    stats,
    loading,
    error,
    total,
    pagination,
    getProductById,
    updateProduct,
    deleteRejectedProduct,
  }
}