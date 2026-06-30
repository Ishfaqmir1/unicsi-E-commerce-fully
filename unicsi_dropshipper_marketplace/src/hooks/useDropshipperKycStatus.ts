import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export type DropshipperKycState =
  | "incomplete"
  | "pending"
  | "verified"
  | "rejected";

export interface DropshipperKycStatus {
  status: DropshipperKycState;
  canAccessRestrictedFeatures: boolean;
  message: string;
  rejectionReason: string | null;
  completedDocuments: {
    bank: boolean;
    gst: boolean;
  };
  submittedAt: string | null;
  reviewedAt: string | null;
}

const FALLBACK_STATUS: DropshipperKycStatus = {
  status: "incomplete",
  canAccessRestrictedFeatures: false,
  message: "KYC not complete.",
  rejectionReason: null,
  completedDocuments: {
    bank: false,
    gst: false,
  },
  submittedAt: null,
  reviewedAt: null,
};

type KycStatusResponse = {
  success?: boolean;
  data?: Partial<DropshipperKycStatus>;
};

export const useDropshipperKycStatus = (enabled = true) =>
  useQuery({
    queryKey: ["dropshipper-kyc-status"],
    enabled,
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
    queryFn: async (): Promise<DropshipperKycStatus> => {
      const response = (await apiClient.get(
        "dropshipper/kyc/status",
      )) as KycStatusResponse;
      const raw = response?.data || {};

      return {
        ...FALLBACK_STATUS,
        ...raw,
        completedDocuments: {
          ...FALLBACK_STATUS.completedDocuments,
          ...(raw.completedDocuments || {}),
        },
      };
    },
  });

