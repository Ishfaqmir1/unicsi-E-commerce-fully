"use client";

import { useCallback, useEffect, useState } from "react";
import { apiClient } from "@/lib/api-client";

export interface DropshipperBankDetails {
  bank_name: string | null;
  account_holder_name: string | null;
  account_number: string | null;
  ifsc_code: string | null;
  bank_detail_proof: string | null;
}

export interface DropshipperGstDetails {
  gst_number: string | null;
  gst_name: string | null;
  gst_image: string | null;
  pan_image: string | null;
  pan_number: string | null;
  created_at?: string | null;
}

export type DropshipperKycState =
  | "incomplete"
  | "pending"
  | "verified"
  | "rejected";

export interface DropshipperKycDocument {
  id: string;
  resellerId: string;
  userId: string;
  dropshipperName: string;
  email: string;
  phone: string;
  accountStatus: "active" | "blocked" | string;
  status: DropshipperKycState;
  statusMessage: string;
  rejectionReason?: string | null;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  gstDetails: DropshipperGstDetails | null;
  bankDetails: DropshipperBankDetails | null;
  documentsComplete: boolean;
}

export interface DropshipperKycPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

type UseDropshipperKycOptions = {
  page?: number;
  limit?: number;
  search?: string;
};

const normalizeStatus = (status: unknown): DropshipperKycState => {
  if (status === "verified") return "verified";
  if (status === "pending") return "pending";
  if (status === "rejected") return "rejected";
  return "incomplete";
};

const normalizeIdentityText = (value: unknown) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const buildIdentityKey = (doc: DropshipperKycDocument, index: number) => {
  const email = normalizeIdentityText(doc.email);
  if (email) return `email:${email}`;

  const phone = normalizeIdentityText(doc.phone);
  if (phone) return `phone:${phone}`;

  const userId = normalizeIdentityText(doc.userId);
  if (userId) return `user:${userId}`;

  const resellerId = normalizeIdentityText(doc.resellerId);
  if (resellerId) return `reseller:${resellerId}`;

  return `row:${index}`;
};

const dedupeDocuments = (documents: DropshipperKycDocument[]) => {
  const byKey = new Map<string, DropshipperKycDocument>();

  documents.forEach((doc, index) => {
    const key = buildIdentityKey(doc, index);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, doc);
      return;
    }

    const statusRank = (status: DropshipperKycState) => {
      if (status === "verified") return 4;
      if (status === "pending") return 3;
      if (status === "rejected") return 2;
      return 1;
    };

    if (statusRank(doc.status) > statusRank(existing.status)) {
      byKey.set(key, doc);
      return;
    }

    const docTime = new Date(doc.submittedAt || 0).getTime() || 0;
    const existingTime = new Date(existing.submittedAt || 0).getTime() || 0;
    if (docTime > existingTime) {
      byKey.set(key, doc);
    }
  });

  return Array.from(byKey.values());
};

export function useDropshipperKycVerifications(options: UseDropshipperKycOptions = {}) {
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.max(1, Number(options.limit) || 5);
  const search = String(options.search || "").trim();

  const [documents, setDocuments] = useState<DropshipperKycDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pagination, setPagination] = useState<DropshipperKycPagination>({
    page: 1,
    limit,
    totalItems: 0,
    totalPages: 1,
  });

  const fetchKycData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      if (search) {
        params.set("search", search);
      }

      const response = await apiClient.get(
        `admin/dropshippers/kyc-verifications?${params.toString()}`,
      );
      const rows = Array.isArray(response?.data) ? response.data : [];

      const mappedRows: DropshipperKycDocument[] = rows.map((row: any) => {
        const status = normalizeStatus(row?.kyc_status);
        const user = row?.user || {};
        return {
          id: String(row?.user_id || row?.reseller_id || ""),
          resellerId: String(row?.reseller_id || ""),
          userId: String(row?.user_id || ""),
          dropshipperName: user?.name || "—",
          email: user?.email || "",
          phone: user?.phone_number || "N/A",
          accountStatus: row?.status || "active",
          status,
          statusMessage: row?.kyc_message || "",
          rejectionReason: row?.kyc_rejection_reason || null,
          submittedAt: row?.kyc_submitted_at || null,
          reviewedAt: row?.kyc_reviewed_at || null,
          gstDetails: row?.gst_details || null,
          bankDetails: row?.bank_details || null,
          documentsComplete: Boolean(row?.kyc_documents_complete),
        };
      });

      const uniqueDocuments = dedupeDocuments(mappedRows);
      const totalItems =
        Number(response?.pagination?.totalItems ?? response?.count ?? uniqueDocuments.length) || 0;
      const totalPages = Math.max(
        1,
        Number(response?.pagination?.totalPages) || Math.ceil(totalItems / limit) || 1,
      );
      const currentPage = Math.max(1, Number(response?.pagination?.page ?? page) || 1);
      const currentLimit = Math.max(1, Number(response?.pagination?.limit ?? limit) || limit);

      setDocuments(uniqueDocuments);
      setPagination({
        page: currentPage,
        limit: currentLimit,
        totalItems,
        totalPages,
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to fetch dropshipper KYC documents";
      setError(message);
      console.error("[dropshipper-kyc] fetch error:", message);
      setDocuments([]);
      setPagination({
        page: 1,
        limit,
        totalItems: 0,
        totalPages: 1,
      });
    } finally {
      setLoading(false);
    }
  }, [limit, page, search]);

  useEffect(() => {
    void fetchKycData();
  }, [fetchKycData]);

  const verifyDocument = useCallback(
    async (userId: string) => {
      try {
        await apiClient.post("admin/dropshipper/kyc/verify", {
          user_id: userId,
        });
        await fetchKycData();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to verify dropshipper KYC";
        setError(message);
        throw err;
      }
    },
    [fetchKycData],
  );

  const rejectDocument = useCallback(
    async (userId: string, reason: string) => {
      try {
        await apiClient.post("admin/dropshipper/kyc/reject", {
          user_id: userId,
          rejection_reason: reason,
        });
        await fetchKycData();
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to reject dropshipper KYC";
        setError(message);
        throw err;
      }
    },
    [fetchKycData],
  );

  const stats = {
    incomplete: documents.filter((d) => d.status === "incomplete").length,
    pending: documents.filter((d) => d.status === "pending").length,
    verified: documents.filter((d) => d.status === "verified").length,
    rejected: documents.filter((d) => d.status === "rejected").length,
  };

  return {
    documents,
    loading,
    error,
    stats,
    verifyDocument,
    rejectDocument,
    pagination,
    total: pagination.totalItems,
    refetch: fetchKycData,
  };
}
