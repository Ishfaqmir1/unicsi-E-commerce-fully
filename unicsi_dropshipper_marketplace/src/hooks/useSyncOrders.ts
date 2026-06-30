"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

const SYNC_ORDERS_ENDPOINT = "dropshipper/shopify/sync/orders";

export const useSyncOrders = () => {
  const queryClient = useQueryClient();

  const syncOrders = useMutation({
    mutationFn: async () => apiClient.get(SYNC_ORDERS_ENDPOINT),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["getAllShopifyOrders"] });
    },
  });

  return {
    syncOrders,
  };
};

