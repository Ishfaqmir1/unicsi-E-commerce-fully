"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export type AdminSupportTicketStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED";

export type AdminSupportTicketPriority = "LOW" | "MEDIUM" | "HIGH";

export type AdminSupportTicket = {
  ticket_id: string;
  ticket_number: string;
  supplier_id: string;
  requester_email: string;
  cc_email: string | null;
  subject: string;
  issue_type: string;
  description: string;
  attachments: Array<{
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
    url?: string;
  }>;
  status: AdminSupportTicketStatus;
  priority: AdminSupportTicketPriority;
  admin_notes: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  supplierName?: string | null;
  supplierEmail?: string | null;
  supplierPhone?: string | null;
};

type AdminSupportTicketStats = {
  OPEN: number;
  IN_PROGRESS: number;
  RESOLVED: number;
  CLOSED: number;
  total: number;
};

type AdminSupportTicketsResponse = {
  success?: boolean;
  error?: string;
  data?: AdminSupportTicket[];
  count?: number;
  stats?: Partial<AdminSupportTicketStats>;
  pagination?: {
    page?: number;
    limit?: number;
    totalItems?: number;
    totalPages?: number;
  };
};

type UseAdminSupportTicketsOptions = {
  page: number;
  limit: number;
  search?: string;
  status?: "ALL" | AdminSupportTicketStatus;
  priority?: "ALL" | AdminSupportTicketPriority;
};

export function useAdminSupportTickets(options: UseAdminSupportTicketsOptions) {
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.max(1, Number(options.limit) || 5);
  const search = String(options.search || "").trim();
  const status = options.status;
  const priority = options.priority;

  return useQuery({
    queryKey: [
      "admin-support-tickets",
      page,
      limit,
      search,
      status || "ALL",
      priority || "ALL",
    ],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", String(limit));
      if (search) {
        params.set("search", search);
      }
      if (status && status !== "ALL") {
        params.set("status", status);
      }
      if (priority && priority !== "ALL") {
        params.set("priority", priority);
      }

      const response = (await apiClient.get(
        `admin/support/tickets?${params.toString()}`,
      )) as AdminSupportTicketsResponse;

      if (response?.success === false) {
        throw new Error(response.error || "Failed to fetch support tickets");
      }

      const rows = Array.isArray(response?.data) ? response.data : [];
      const totalItems =
        Number(response?.pagination?.totalItems ?? response?.count ?? rows.length) ||
        0;
      const totalPages = Math.max(
        1,
        Number(response?.pagination?.totalPages) ||
          Math.ceil(totalItems / limit) ||
          1,
      );

      const stats = {
        OPEN: Number(response?.stats?.OPEN) || 0,
        IN_PROGRESS: Number(response?.stats?.IN_PROGRESS) || 0,
        RESOLVED: Number(response?.stats?.RESOLVED) || 0,
        CLOSED: Number(response?.stats?.CLOSED) || 0,
        total:
          Number(response?.stats?.total) ||
          (Number(response?.stats?.OPEN) || 0) +
            (Number(response?.stats?.IN_PROGRESS) || 0) +
            (Number(response?.stats?.RESOLVED) || 0) +
            (Number(response?.stats?.CLOSED) || 0),
      } as AdminSupportTicketStats;

      return {
        rows,
        stats,
        pagination: {
          page: Math.max(1, Number(response?.pagination?.page ?? page) || 1),
          limit: Math.max(
            1,
            Number(response?.pagination?.limit ?? limit) || limit,
          ),
          totalItems,
          totalPages,
        },
      };
    },
  });
}

type UpdateSupportTicketPayload = {
  ticketId: string;
  status?: AdminSupportTicketStatus;
  priority?: AdminSupportTicketPriority;
  adminNotes?: string;
};

export function useUpdateAdminSupportTicket() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (payload: UpdateSupportTicketPayload) => {
      const body: Record<string, string> = {};
      if (payload.status) {
        body.status = payload.status;
      }
      if (payload.priority) {
        body.priority = payload.priority;
      }
      if (payload.adminNotes !== undefined) {
        body.admin_notes = payload.adminNotes;
      }
      return apiClient.patch(`admin/support/tickets/${payload.ticketId}`, body);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-support-tickets"] });
    },
  });
}
