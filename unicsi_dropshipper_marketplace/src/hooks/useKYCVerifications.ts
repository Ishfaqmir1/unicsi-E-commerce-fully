'use client'

import { useState, useEffect, useCallback } from 'react'
import { apiClient } from '@/lib/api-client'

export interface GSTDetails {
    supplier_gst_info_id: string
    supplier_id: string
    gst_number: string
    gst_name: string
    gst_validity: string
    gst_status: boolean
    gst_image: string
    pan_image: string
    pan_number: string
    andhar_number: string
    andhar_image: string
    created_at: string
    updated_at: string
}

export interface KYCDocument {
    id: string
    supplierId: string
    supplierName: string
    email: string
    phone: string
    accountStatus: 'pending' | 'active' | 'suspended'
    documentType: string
    gstDetails: GSTDetails | null
    submittedAt: string
    status: 'pending' | 'verified' | 'rejected' | 'expired'
    verifiedAt?: string
    rejectionReason?: string
}

export interface KYCVerification {
    pending: number
    verified: number
    rejected: number
    expired: number
}

export interface KycPagination {
    page: number
    limit: number
    totalItems: number
    totalPages: number
}

type UseKycVerificationOptions = {
    page?: number
    limit?: number
    search?: string
}

const toIsoOrFallback = (value: unknown) => {
    if (!value) return new Date(0).toISOString()
    const ms = new Date(String(value)).getTime()
    if (!Number.isFinite(ms)) return new Date(0).toISOString()
    return new Date(ms).toISOString()
}

const normalizeGstDetails = (raw: any): GSTDetails | null => {
    if (!raw) return null

    return {
        supplier_gst_info_id: String(raw.supplier_gst_info_id || raw.id || ""),
        supplier_id: String(raw.supplier_id || ""),
        gst_number: String(raw.gst_number || ""),
        gst_name: String(raw.gst_name || ""),
        gst_validity: toIsoOrFallback(raw.gst_validity || raw.gstValidity || raw.updated_at || raw.updatedAt),
        gst_status: Boolean(raw.gst_status),
        gst_image: String(raw.gst_image || ""),
        pan_image: String(raw.pan_image || raw.pan_front_image || raw.pan_back_image || ""),
        pan_number: String(raw.pan_number || ""),
        andhar_number: String(raw.andhar_number || ""),
        andhar_image: String(raw.andhar_image || raw.andhar_front_image || raw.andhar_back_image || ""),
        created_at: toIsoOrFallback(raw.created_at || raw.createdAt),
        updated_at: toIsoOrFallback(raw.updated_at || raw.updatedAt),
    }
}

export function useKYCVerifications(options: UseKycVerificationOptions = {}) {
    const page = Math.max(1, Number(options.page) || 1)
    const limit = Math.max(1, Number(options.limit) || 5)
    const search = String(options.search || "").trim()

    const [documents, setDocuments] = useState<KYCDocument[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [pagination, setPagination] = useState<KycPagination>({
        page: 1,
        limit,
        totalItems: 0,
        totalPages: 1,
    })

    useEffect(() => {
        const fetchKYCData = async () => {
            try {
                setLoading(true)
                setError(null)
                const params = new URLSearchParams()
                params.set("page", String(page))
                params.set("limit", String(limit))
                if (search) {
                    params.set("search", search)
                }
                const data = await apiClient.get(`admin/get-all-kyc-verifications?${params.toString()}`)

                const rows = Array.isArray(data?.data) ? data.data : []

                // Dedupe by supplier_id — API can return duplicate rows (e.g. join quirks), which breaks React keys.
                const bySupplierId = new Map<string, KYCDocument>()
                for (const supplier of rows) {
                    const sid = supplier?.supplier_id
                    if (!sid || bySupplierId.has(sid)) continue

                    const kyc = supplier.kyc_details
                    const normalizedGst = normalizeGstDetails(supplier?.gst_details)
                    const rawStatus = kyc?.status
                    const status: KYCDocument['status'] =
                        rawStatus === 'verified' ||
                        rawStatus === 'rejected' ||
                        rawStatus === 'expired' ||
                        rawStatus === 'pending'
                            ? rawStatus
                            : 'pending'

                    bySupplierId.set(sid, {
                        id: sid,
                        supplierId: sid,
                        supplierName: supplier.name ?? '—',
                        email: supplier.email ?? '',
                        phone: supplier.number || 'N/A',
                        accountStatus: supplier.account_status ?? 'pending',
                        documentType: 'KYC_VERIFICATION',
                        gstDetails: normalizedGst,
                        submittedAt:
                            kyc?.createdAt ??
                            kyc?.created_at ??
                            supplier.createdAt ??
                            supplier.created_at ??
                            new Date(0).toISOString(),
                        status,
                        verifiedAt: undefined,
                        rejectionReason: kyc?.reason || undefined,
                    })
                }

                const uniqueDocuments = Array.from(bySupplierId.values())
                const totalItems =
                    Number(data?.pagination?.totalItems ?? data?.count ?? uniqueDocuments.length) || 0
                const totalPages = Math.max(
                    1,
                    Number(data?.pagination?.totalPages) || Math.ceil(totalItems / limit) || 1,
                )
                const currentPage = Math.max(1, Number(data?.pagination?.page ?? page) || 1)
                const currentLimit = Math.max(1, Number(data?.pagination?.limit ?? limit) || limit)

                setDocuments(uniqueDocuments)
                setPagination({
                    page: currentPage,
                    limit: currentLimit,
                    totalItems,
                    totalPages,
                })
            } catch (err) {
                const errorMessage = err instanceof Error ? err.message : 'Failed to fetch KYC data'
                setError(errorMessage)
                console.error('[v0] KYC fetch error:', errorMessage)
                setDocuments([])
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

        fetchKYCData()
    }, [limit, page, search])

    const verifyDocument = useCallback(async (documentId: string) => {
        setLoading(true)
        try {
            // Call backend verification API
            await apiClient.post('admin/supplier-verify', {
                supplier_id: documentId,
                status: 'verified',
            })

            setDocuments((prev) =>
                prev.map((doc) =>
                    doc.id === documentId
                        ? {
                            ...doc,
                            status: 'verified' as const,
                            verifiedAt: new Date().toISOString(),
                        }
                        : doc,
                ),
            )
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Failed to verify document'
            console.error('[v0] Verification error:', errorMessage)
        } finally {
            setLoading(false)
        }
    }, [])

    const rejectDocument = useCallback(async (documentId: string, reason: string) => {
        setLoading(true)
        try {
            // Call backend rejection API
            await apiClient.post('admin/supplier/kyc/reject', {
                supplier_id: documentId,
                status: 'rejected',
                rejection_reason: reason,
            })

            setDocuments((prev) =>
                prev.map((doc) =>
                    doc.id === documentId
                        ? {
                            ...doc,
                            status: 'rejected' as const,
                            rejectionReason: reason,
                        }
                        : doc,
                ),
            )
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Failed to reject document'
            console.error('[v0] Rejection error:', errorMessage)
        } finally {
            setLoading(false)
        }
    }, [])

    const getStats = useCallback(() => {
        return {
            verified: documents.filter((d) => d.status === 'verified').length,
            pending: documents.filter((d) => d.status === 'pending').length,
            rejected: documents.filter((d) => d.status === 'rejected').length,
            expired: documents.filter((d) => d.status === 'expired').length,
        }
    }, [documents])

    return {
        documents,
        loading,
        error,
        stats: getStats(),
        verifyDocument,
        rejectDocument,
        pagination,
        total: pagination.totalItems,
    }
}
