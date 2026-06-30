import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export const useNdrCases = () => {
  return useQuery({
    queryKey: ["ndr-cases"],
    queryFn: () => apiClient.get("dropshipper/ndr"),
  });
};

export const useRespondToNdr = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      ndrId,
      action,
      remarks,
      updated_phone,
      updated_address,
    }: {
      ndrId: string;
      action: "reattempt" | "rto";
      remarks?: string;
      updated_phone?: string;
      updated_address?: string;
    }) =>
      await apiClient.put(`dropshipper/ndr/${ndrId}/respond`, {
        action,
        remarks,
        updated_phone,
        updated_address,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ndr-cases"] });
    },
  });
};
