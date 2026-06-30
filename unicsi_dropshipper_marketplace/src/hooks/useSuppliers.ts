"use client"

import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query"
import { apiClient } from "@/lib/api-client"

interface Supplier {
  supplier_id: string
  name: string
  email: string
  // ... other fields
}

type UseSuppliersOptions = {
  page?: number
  limit?: number
  search?: string
  status?: string
  fetchAll?: boolean
}

// Get all suppliers
export const useSuppliers = (options: UseSuppliersOptions = {}) => {
  const page = Number(options.page)
  const limit = Number(options.limit)
  const search = (options.search ?? "").trim()
  const status = (options.status ?? "").trim()
  const safePage = Number.isFinite(page) && page > 0 ? page : 1
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 20
  const fetchAll = options.fetchAll === true

  return useQuery({
    queryKey: ["suppliers", fetchAll ? "all" : safePage, fetchAll ? "all" : safeLimit, search, status],
    placeholderData: keepPreviousData,
    queryFn: () => {
      const params = new URLSearchParams()
      if (!fetchAll) {
        params.set("page", String(safePage))
        params.set("limit", String(safeLimit))
      }
      if (search) {
        params.set("search", search)
      }
      if (status) {
        params.set("status", status)
      }
      return apiClient.get(`admin/get-all-suppliers?${params.toString()}`)
    },
  })
}

export const useKYCVerifications = (options: UseSuppliersOptions = {}) => {
  const page = Number(options.page)
  const limit = Number(options.limit)
  const search = (options.search ?? "").trim()
  const safePage = Number.isFinite(page) && page > 0 ? page : 1
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 20

  return useQuery({
    queryKey: ["kyc-verifications", safePage, safeLimit, search],
    placeholderData: keepPreviousData,
    queryFn: () => {
      const params = new URLSearchParams()
      params.set("page", String(safePage))
      params.set("limit", String(safeLimit))
      if (search) {
        params.set("search", search)
      }
      return apiClient.get(`admin/get-all-kyc-verifications?${params.toString()}`)
    },
  })
}

// Get single supplier
export const useSupplier = (id: string) => {
  return useQuery({
    queryKey: ["supplier", id],
    queryFn: () => apiClient.get(`/admin/get-supplier/${id}`),
    enabled: !!id, // Only run if id exists
  })
}

// Create supplier
export const useCreateSupplier = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: Partial<Supplier>) =>
      apiClient.post("/admin/create-supplier", data),
    onSuccess: () => {
      // Refetch suppliers list
      queryClient.invalidateQueries({ queryKey: ["suppliers"] })
    },
  })
}

// Update supplier
export const useUpdateSupplier = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Supplier> }) =>
      apiClient.put(`/admin/update-supplier/${id}`, data),
    onSuccess: (_, variables) => {
      // Refetch both the list and the specific supplier
      queryClient.invalidateQueries({ queryKey: ["suppliers"] })
      queryClient.invalidateQueries({ queryKey: ["supplier", variables.id] })
    },
  })
}

// Delete supplier
export const useDeleteSupplier = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`admin/suppliers/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] })
    },
  })
}

export const useBlockSupplier = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => apiClient.patch(`admin/suppliers/${id}/block`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["suppliers"] })
    },
  })
}
