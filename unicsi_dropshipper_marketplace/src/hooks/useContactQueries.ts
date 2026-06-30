"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export type ContactQueryStatus = "NEW" | "CONTACTED" | "CLOSED";

export type ContactQuery = {
  query_id: string;
  first_name: string;
  last_name: string | null;
  mobile: string;
  email: string;
  message: string;
  status: ContactQueryStatus;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
};

export const NEWSLETTER_SUBSCRIPTION_MESSAGE =
  "Newsletter subscription from website footer.";

type ContactQueriesResponse = {
  success?: boolean;
  message?: string;
  data?: ContactQuery[];
  count?: number;
  stats?: Partial<Record<ContactQueryStatus, number>> & { total?: number };
  pagination?: {
    page?: number;
    limit?: number;
    totalItems?: number;
    totalPages?: number;
  };
};

export function useContactQueries({
  page,
  limit,
  search,
  status,
  type,
}: {
  page: number;
  limit: number;
  search?: string;
  status?: "ALL" | ContactQueryStatus;
  type?: "all" | "contact" | "subscription";
}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Number(limit) || 10);
  const safeSearch = String(search || "").trim();

  return useQuery({
    queryKey: [
      "admin-contact-queries",
      safePage,
      safeLimit,
      safeSearch,
      status || "ALL",
      type || "all",
    ],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(safePage));
      params.set("limit", String(safeLimit));
      if (safeSearch) params.set("search", safeSearch);
      if (status && status !== "ALL") params.set("status", status);
      if (type && type !== "all") params.set("type", type);

      const response = (await apiClient.get(
        `admin/contact-queries?${params.toString()}`,
      )) as ContactQueriesResponse;

      if (response?.success === false) {
        throw new Error(response.message || "Failed to fetch contact queries");
      }

      const rows = Array.isArray(response?.data) ? response.data : [];
      const totalItems =
        Number(response?.pagination?.totalItems ?? response?.count ?? rows.length) ||
        0;

      return {
        rows,
        stats: {
          NEW: Number(response?.stats?.NEW) || 0,
          CONTACTED: Number(response?.stats?.CONTACTED) || 0,
          CLOSED: Number(response?.stats?.CLOSED) || 0,
          total: Number(response?.stats?.total) || totalItems,
        },
        pagination: {
          page: Number(response?.pagination?.page ?? safePage) || safePage,
          limit: Number(response?.pagination?.limit ?? safeLimit) || safeLimit,
          totalItems,
          totalPages: Math.max(
            1,
            Number(response?.pagination?.totalPages) ||
              Math.ceil(totalItems / safeLimit) ||
              1,
          ),
        },
      };
    },
  });
}

export function useCreateContactQuery() {
  return useMutation({
    mutationFn: async (payload: {
      firstName: string;
      lastName?: string;
      mobile: string;
      email: string;
      message: string;
    }) => apiClient.post("contact", payload),
  });
}

export function useUpdateContactQuery() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: {
      queryId: string;
      status?: ContactQueryStatus;
      adminNotes?: string;
    }) =>
      apiClient.patch(`admin/contact-queries/${payload.queryId}`, {
        status: payload.status,
        admin_notes: payload.adminNotes,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-contact-queries"] });
    },
  });
}
