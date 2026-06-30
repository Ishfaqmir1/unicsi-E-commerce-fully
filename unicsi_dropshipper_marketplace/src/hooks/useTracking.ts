import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export const useTrackOrder = (orderId: string | null) => {
  return useQuery({
    queryKey: ["tracking", orderId],
    queryFn: () => apiClient.get(`dropshipper/shopify/orders/${orderId}/track`),
    enabled: !!orderId,
  });
};
