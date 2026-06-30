"use client";

import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export interface GetProductsResponse {
  success: boolean;
  message: string;
  count: number;
  data: Product[];
  pagination?: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  image_url: string;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
  createdAt: string; // or Date
  updatedAt: string; // or Date
}

export interface ProductVideo {
  video_id: string;
  product_id: string;
  video_url: string;
  video_type: string;
}

export interface Product {
  product_id: string;
  supplier_id: string;
  title: string;
  description: string;
  category_id: number | null;
  brand: string;
  approval_status: string;
  lifecycle_status: string;
  approved_by: string;
  approved_at: string;
  createdAt: string;
  updatedAt: string;
  bulk_price: string;
  transfer_price?: string | null;
  default_shipping_charge?: string | null;
  platform_fee?: string | null;
  base_price?: string | null;
  rto_enabled?: boolean | null;
  rto_amount?: string | null;
  bulk_price_refresh_days: number;
  variants: ProductVariant[];
  images: ProductImage[];
  videos: ProductVideo[];
  category?: Category;
  dropshipperSellingPrice: number;
  gst_rate?: string;
  mrp: string;
}

export interface ProductVariant {
  variant_id: string;
  product_id: string;
  sku: string;

  // ✅ Updated fields based on API
  title: string | null;
  price: string;
  compare_at_price: string | null;
  cost_price: string | null;

  inventory_quantity: number;
  inventory_management: string;

  weight_grams: number;

  option1: string | null; // color
  option2: string | null; // size
  option3: string | null;

  shopify_variant_id: string | null;

  attributes: Record<string, any>;

  is_active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VariantAttributes {
  size: string;
  color: string;
}

export interface VariantDimensions {
  h: number;
  l: number;
  w: number;
}

export interface ProductImage {
  id: string;
  product_id: string;
  variant_id: string | null;
  image_url: string;
  shopify_image_id: string | null;
  alt_text: string | null;
  sort_order: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApiProductVariant {
  id: number;
  product_id: number;
  title: string;
  price: string;
  compare_at_price?: string | null;
  sku: string;
  inventory_quantity: number;
  option1: string | null;
  option2: string | null;
  option3: string | null;
}

export interface ApiProductImage {
  id: number;
  src: string;
  position: number;
  width: number;
  height: number;
  alt: string | null;
  variant_ids: number[];
}

export interface ApiProduct {
  shopify_product_id: string;
  title: string;
  body_html: string;
  vendor: string;
  product_type: string;
  handle: string;
  status: string;
  variants: ApiProductVariant[];
  options: { id: number; name: string; position: number; values: string[] }[];
  images: ApiProductImage[];
  image: ApiProductImage;
  shopify_created_at: string;
  shopify_updated_at: string;
}

export interface ApiProductVariant {
  id: number;
  product_id: number;
  title: string;
  price: string;
  compare_at_price?: string | null;
  sku: string;
  inventory_quantity: number;
  option1: string | null;
  option2: string | null;
  option3: string | null;
}

export interface ApiProductImage {
  id: number;
  src: string;
  position: number;
  width: number;
  height: number;
  alt: string | null;
  variant_ids: number[];
}

export interface ApiProduct {
  shopify_product_id: string;
  title: string;
  body_html: string;
  vendor: string;
  product_type: string;
  handle: string;
  status: string;
  variants: ApiProductVariant[];
  options: { id: number; name: string; position: number; values: string[] }[];
  images: ApiProductImage[];
  image: ApiProductImage;
  shopify_created_at: string;
  shopify_updated_at: string;
}

export interface GetProductHistoryResponse {
  success: boolean;
  message: string;
  data: {
    data: ApiProduct[];
  };
}

export interface Address {
  zip: string;
  city: string;
  name: string;
  phone: string | null;
  company: string | null;
  country: string;
  address1: string;
  address2: string | null;
  latitude: number;
  province: string;
  last_name: string;
  longitude: number;
  first_name: string;
  country_code: string;
  province_code: string;
}

export interface OrderItem {
  sku: string;
  price: string;
  title: string;
  quantity: number;
  productId: string;
  supplierId: string;
  variantTitle: string;
  shopifyVariantId: string;
  shopifyLineItemId: string;
}

export interface Order {
  order_id: string;
  shopify_order_id: string;
  shopify_order_number: number;
  shopify_order_name: string;
  shopify_fulfillment_id: string | null;
  shopify_fulfillment_order_id: string | null;
  dropshipper_id: string;
  supplier_id: string;
  customer_shopify_id: string;
  customer_email: string;
  customer_phone: string | null;
  customer_first_name: string;
  customer_last_name: string;
  shipping_address: Address;
  billing_address: Address;
  shipping_method: string;
  tracking_number: string | null;
  tracking_carrier: string | null;
  tracking_url: string | null;
  velocity_order_id: string | null;
  shipment_id: string | null;
  courier_company_id: string | null;
  assigned_date_time: string | null;
  applied_weight: number | null;
  shipping_charges: number | null;
  cod_charges: number | null;
  rto_charges: number | null;
  label_url: string | null;
  manifest_url: string | null;
  routing_code: string | null;
  rto_routing_code: string | null;
  pickup_token_number: string | null;
  total_price: string;
  currency: string;
  items_json: OrderItem[];
  note: string;
  dropshipper_order_status: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface GetOrdersResponse {
  success: boolean;
  message: string;
  data: {
    success: boolean;
    data: Order[];
    pagination?: {
      page: number;
      limit: number;
      totalItems: number;
      totalPages: number;
    };
  };
}

export type ShopifyAccessTokenItem = {
  store_url?: string | null;
  shop?: string | null;
  access_token?: string | null;
};

type GetProductResponse = {
  data: Product;
};

export const useProducts = () => {
  return useQuery<
    GetProductsResponse,
    Error,
    GetProductsResponse,
    readonly unknown[]
  >({
    queryKey: ["products"],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () =>
      await apiClient.get("dropshipper/shopify/get-products"),
  });
};

export const useGetAllProducts = (page: number = 1, limit: number = 20) => {
  return useQuery<
    GetProductsResponse,
    Error,
    GetProductsResponse,
    readonly unknown[]
  >({
    queryKey: ["getAllProducts", page, limit],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => await apiClient.get(`dropshipper/products?page=${page}&limit=${limit}`),
    placeholderData: (prev) => prev,
  });
};

export const useGetProductById = (productId: string) => {
  console.log("Fetching product with ID:", productId);
  return useQuery<GetProductResponse>({
    queryKey: ["product", productId],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () =>
      await apiClient.get(`dropshipper/products/${productId}`),
    enabled: !!productId,
  });
};

export const usegetProductHistory = () => {
  return useQuery({
    queryKey: ["getProductHistory"],
    staleTime: 10 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () =>
      await apiClient.get("dropshipper/shopify/product-history", {
        cache: true,
        cacheTtlMs: 10 * 60 * 1000,
      }),
  });
};

export const usegetAllShopifyOrders = (page: number = 1, limit: number = 20) => {
  return useQuery<
    GetOrdersResponse,
    Error,
    GetOrdersResponse,
    readonly unknown[]
  >({
    queryKey: ["getAllShopifyOrders", page, limit],
    staleTime: 5 * 60 * 1000,
    queryFn: async () =>
      await apiClient.get(
        `dropshipper/shopify/orders?page=${page}&limit=${limit}`,
      ),
    placeholderData: (prev) => prev,
  });
};

export const useShopifyAccessToken = () => {
  return useQuery({
    queryKey: ["shopifyAccessToken"],
    staleTime: 10 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () =>
      await apiClient.get("dropshipper/shopify/access-token", {
        cache: true,
        cacheTtlMs: 5 * 60 * 1000,
      }),
  });
};

export const useConfirmShopifyOrder = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (orderId: string) =>
      await apiClient.put(`dropshipper/shopify/orders/${orderId}/confirm`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["getAllShopifyOrders"] });
    },
    retry: (failureCount, error: any) => {
      if (error?.status === 429 && failureCount < 2) return true;
      return false;
    },
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 5000),
  });
};

export const useSyncConfirmedOrders = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () =>
      await apiClient.post("dropshipper/shopify/orders/sync-confirmed", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["getAllShopifyOrders"] });
    },
  });
};
