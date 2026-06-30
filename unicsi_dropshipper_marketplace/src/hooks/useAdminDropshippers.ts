"use client"

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiClient } from "@/lib/api-client"

export type AdminDropshipperRow = {
  reseller_id: string
  user_id: string | null
  status: "active" | "blocked"
  rto_score?: number
  kyc_status?: "incomplete" | "pending" | "verified" | "rejected"
  kyc_message?: string | null
  kyc_rejection_reason?: string | null
  kyc_submitted_at?: string | null
  kyc_documents_complete?: boolean
  user?: {
    user_id: string
    name: string
    email: string
    phone_number?: string | null
    role: string
    status: string
  } | null
}

type GetAllResellersResponse = {
  success?: boolean
  message?: string
  data?: AdminDropshipperRow[]
  count?: number
  pagination?: {
    page?: number
    limit?: number
    totalItems?: number
    totalPages?: number
  }
}

const normalizedIdentityText = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : ""

const buildIdentityKey = (row: AdminDropshipperRow, index: number) => {
  const email = normalizedIdentityText(row.user?.email)
  if (email) return `email:${email}`

  const phone = normalizedIdentityText(row.user?.phone_number)
  if (phone) return `phone:${phone}`

  const userId = normalizedIdentityText(row.user_id)
  if (userId) return `user:${userId}`

  const resellerId = normalizedIdentityText(row.reseller_id)
  if (resellerId) return `reseller:${resellerId}`

  return `row:${index}`
}

const preferRow = (incoming: AdminDropshipperRow, existing: AdminDropshipperRow) => {
  const incomingHasRealResellerId = Boolean(incoming.reseller_id) && incoming.reseller_id !== incoming.user_id
  const existingHasRealResellerId = Boolean(existing.reseller_id) && existing.reseller_id !== existing.user_id

  if (incomingHasRealResellerId !== existingHasRealResellerId) {
    return incomingHasRealResellerId
  }

  const statusRank = (value?: AdminDropshipperRow["kyc_status"]) => {
    if (value === "verified") return 4
    if (value === "pending") return 3
    if (value === "rejected") return 2
    return 1
  }

  return statusRank(incoming.kyc_status) > statusRank(existing.kyc_status)
}

const dedupeDropshippers = (rows: AdminDropshipperRow[]) => {
  const byKey = new Map<string, AdminDropshipperRow>()

  rows.forEach((row, index) => {
    const key = buildIdentityKey(row, index)
    const existing = byKey.get(key)
    if (!existing || preferRow(row, existing)) {
      byKey.set(key, row)
    }
  })

  return Array.from(byKey.values())
}

type UseAdminDropshippersOptions = {
  page?: number
  limit?: number
  search?: string
}

export function useAdminDropshippers(options: UseAdminDropshippersOptions = {}) {
  const page = Math.max(1, Number(options.page) || 1)
  const limit = Math.max(1, Number(options.limit) || 5)
  const search = (options.search ?? "").trim()

  return useQuery({
    queryKey: ["admin-dropshippers", page, limit, search],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams()
      params.set("page", String(page))
      params.set("limit", String(limit))
      if (search) {
        params.set("search", search)
      }

      const res = (await apiClient.get(
        `admin/get-all-resellers?${params.toString()}`,
      )) as GetAllResellersResponse
      if (res.success === false) {
        throw new Error(
          typeof res.message === "string"
            ? res.message
            : "Failed to load dropshippers",
        )
      }
      if (!Array.isArray(res.data)) {
        throw new Error("Invalid response from server")
      }
      const uniqueRows = dedupeDropshippers(res.data)
      const totalItems = Number(
        res.pagination?.totalItems ?? res.count ?? uniqueRows.length,
      ) || 0
      const totalPages = Math.max(
        1,
        Number(res.pagination?.totalPages) || Math.ceil(totalItems / limit) || 1,
      )
      const currentPage = Math.max(
        1,
        Number(res.pagination?.page ?? page) || 1,
      )
      const currentLimit = Math.max(
        1,
        Number(res.pagination?.limit ?? limit) || limit,
      )

      return {
        ...res,
        data: uniqueRows,
        count: totalItems,
        pagination: {
          page: currentPage,
          limit: currentLimit,
          totalItems,
          totalPages,
        },
      }
    },
  })
}

export function useUpdateDropshipperStatus() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      resellerId,
      status,
    }: {
      resellerId: string
      status: "active" | "blocked"
    }) =>
      apiClient.patch(`admin/resellers/${resellerId}/status`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-dropshippers"] })
    },
  })
}
