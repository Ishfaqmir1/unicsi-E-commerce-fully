import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

const PROFILE_ENDPOINT = "dropshipper/profile/personalDetails";
const CHANGE_PASSWORD_ENDPOINT = "dropshipper/profile/changePassword";
const BANK_ENDPOINT = "dropshipper/stores/bankAccountDetails";
const GST_ENDPOINT = "dropshipper/stores/gstDetails";
const KYC_SUBMIT_ENDPOINT = "dropshipper/kyc/submit";

/* ---------------- PROFILE ---------------- */

export const useProfile = (options?: { enabled?: boolean; silent?: boolean }) => {
  return useQuery({
    queryKey: ["profile"],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    enabled: options?.enabled ?? true,
    queryFn: () =>
      apiClient.get(PROFILE_ENDPOINT, { silent: options?.silent === true }),
  });
};

export const useUpdateProfile = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: any) => apiClient.put(PROFILE_ENDPOINT, data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["profile"],
      });
      queryClient.invalidateQueries({
        queryKey: ["user"],
      });
    },
  });
};

export const useChangePassword = () => {
  return useMutation({
    mutationFn: (data: {
      currentPassword: string;
      newPassword: string;
      confirmPassword: string;
    }) => apiClient.put(CHANGE_PASSWORD_ENDPOINT, data),
  });
};

/* ---------------- BANK DETAILS ---------------- */

export const useBankDetails = () => {
  return useQuery({
    queryKey: ["bankDetails"],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: () => apiClient.get(BANK_ENDPOINT),
  });
};

export const useCreateBankDetails = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: FormData) => apiClient.postForm(BANK_ENDPOINT, data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["bankDetails"],
      });
      queryClient.invalidateQueries({
        queryKey: ["profile"],
      });
    },
  });
};

export const useUpdateBankDetails = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: FormData) => apiClient.put(BANK_ENDPOINT, data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["bankDetails"],
      });
      queryClient.invalidateQueries({
        queryKey: ["profile"],
      });
    },
  });
};

/* ---------------- GST DETAILS ---------------- */

export const useGstDetails = () => {
  return useQuery({
    queryKey: ["gstDetails"],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: () => apiClient.get(GST_ENDPOINT),
  });
};

export const useCreateGstDetails = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: FormData) => apiClient.postForm(GST_ENDPOINT, data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["gstDetails"],
      });
      queryClient.invalidateQueries({
        queryKey: ["profile"],
      });
    },
  });
};

export const useUpdateGstDetails = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: FormData) => apiClient.put(GST_ENDPOINT, data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["gstDetails"],
      });
      queryClient.invalidateQueries({
        queryKey: ["profile"],
      });
    },
  });
};

/* ---------------- KYC SUBMIT ---------------- */

export const useSubmitDropshipperKyc = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => apiClient.post(KYC_SUBMIT_ENDPOINT, {}),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["profile"],
      });
      queryClient.invalidateQueries({
        queryKey: ["dropshipper-kyc-status"],
      });
      queryClient.invalidateQueries({
        queryKey: ["admin-dropshipper-kyc-verifications"],
      });
      queryClient.invalidateQueries({
        queryKey: ["admin-dropshippers"],
      });
    },
  });
};
