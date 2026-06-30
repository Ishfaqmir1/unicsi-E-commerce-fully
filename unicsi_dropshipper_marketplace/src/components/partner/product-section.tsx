"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Package } from "lucide-react";
import { useRouter } from "next/navigation";
import ProductCard from "./product-card";
import CartDrawer from "./cart-drawer";
import { Product, useGetAllProducts } from "@/hooks/marketplace/useProduct";
import { apiClient } from "@/lib/api-client";
import { resolveFinalProductPrice } from "@/lib/product-pricing";
import {
  PushToShopifyResponse,
  usePushToShopify,
} from "@/hooks/usePushToShopify";

type UIProduct = {
  id: string;
  name: string;
  price: number;
  image: string;
  images?: string[];
  weightGrams?: number;
  stock?: number;
  color?: string;
  size?: string;
  inStock?: boolean;
  sku: string;
  videos?: string[];
};

const transformProducts = (products: Product[]): UIProduct[] => {
  return products.map((product) => {
    const firstVariant = product.variants?.[0];
    const image = product.images?.[0];
    const allImages = (product.images ?? [])
      .map((img) => String(img?.image_url ?? "").trim())
      .filter((url) => Boolean(url));

    return {
      id: product.product_id,
      name: product.title,
      price: resolveFinalProductPrice(product),
      image: image?.image_url || "/placeholder.png",
      images: allImages,
      weightGrams: Number(firstVariant?.weight_grams ?? 0),
      stock: firstVariant?.inventory_quantity ?? 0,
      color: firstVariant?.option1 ?? "",
      size: firstVariant?.option2 ?? "",
      sku: firstVariant?.sku ?? "",
      videos: product.videos?.map((video) => video.video_url) ?? [],
      inStock: (firstVariant?.inventory_quantity ?? 0) > 0,
    };
  });
};

type ProductsBlockProps = {
  title: string;
  bgColor?: string;
  showTabs?: boolean;
  products: UIProduct[];
};

function ProductsBlock({
  title,
  bgColor = "bg-white",
  products,
}: ProductsBlockProps) {
  const router = useRouter();
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<UIProduct | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { pushProductToShopify } = usePushToShopify();

  const handleScroll = (direction: "left" | "right") => {
    scrollRef.current?.scrollBy({
      left: direction === "left" ? -300 : 300,
      behavior: "smooth",
    });
  };

  const handlePushToShopify = (product: UIProduct) => {
    setSelectedProduct(product);
    setIsCartOpen(true);
  };

  const resolvedResponse: PushToShopifyResponse | null = (() => {
    const raw = pushProductToShopify.data as
      | PushToShopifyResponse
      | { data?: PushToShopifyResponse }
      | undefined;

    if (!raw) return null;
    if ("data" in raw && raw.data) return raw.data;
    return raw as PushToShopifyResponse;
  })();

  return (
    <div className="mb-6 md:mb-8">
      <div className="relative mb-4 flex items-center justify-center gap-3 sm:mb-6">
        <h2 className="text-center text-xl font-bold text-slate-900 sm:text-2xl">{title}</h2>

        <div className="absolute right-0 flex gap-2">
          <button
            onClick={() => handleScroll("left")}
            className="rounded-full p-2 hover:bg-slate-100"
          >
            <ChevronLeft className="h-5 w-5 text-slate-600" />
          </button>
          <button
            onClick={() => handleScroll("right")}
            className="rounded-full p-2 hover:bg-slate-100"
          >
            <ChevronRight className="h-5 w-5 text-slate-600" />
          </button>
        </div>
      </div>

      <div className={`${bgColor} rounded-2xl border border-slate-200 p-3 sm:p-4 md:p-8`}>
        <div
          ref={scrollRef}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4"
        >
          {products.map((product) => (
            <ProductCard
              key={product.id}
              {...product}
              onPushToShopify={() => handlePushToShopify(product)}
            />
          ))}
        </div>
      </div>

      {isCartOpen && (
        <CartDrawer
          onClose={() => setIsCartOpen(false)}
          selectedProduct={selectedProduct}
          response={resolvedResponse}
          isLoading={pushProductToShopify.isPending}
          error={pushProductToShopify.error?.message ?? null}
          onRetry={() => {
            if (!selectedProduct) return;
          }}
        />
      )}
    </div>
  );
}

type MarketplaceProduct = {
  product_id: string;
  title: string;
  base_price?: string | number | null;
  transfer_price?: string | number | null;
  default_shipping_charge?: string | number | null;
  platform_fee?: string | number | null;
  images?: { image_url?: string }[];
  variants?: { price?: string | number; variant_price?: string | number }[];
};

export default function ProductsSection({ categoryId }: { categoryId?: string }) {
  const [productPage, setProductPage] = useState(1);
  const pageSize = 20;
  const { data } = useGetAllProducts(productPage, pageSize);

  const rawProducts: Product[] = Array.isArray((data as any)?.data)
    ? (data as any).data
    : [];

  const products = useMemo(() => transformProducts(rawProducts), [rawProducts]);
  const pagination =
    (data as any)?.pagination ||
    ({ page: 1, totalPages: 1, totalItems: 0 } as {
      page: number;
      totalPages: number;
      totalItems: number;
    });

  const { data: categoryProducts = [], isLoading: categoryLoading } = useQuery({
    queryKey: ["marketplace-category-products", categoryId],
    enabled: Boolean(categoryId),
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const response = await apiClient.get(
        `marketplace/products?categoryId=${encodeURIComponent(String(categoryId))}&limit=24`,
      );
      const rows = response?.rows ?? response?.data ?? [];
      return Array.isArray(rows) ? (rows as MarketplaceProduct[]) : [];
    },
  });

  useEffect(() => {
    if (pagination.totalPages <= 1) return;

    if (productPage < pagination.totalPages) {
      void apiClient.get(`dropshipper/products?page=${productPage + 1}&limit=${pageSize}`, {
        cache: true,
        cacheTtlMs: 2 * 60 * 1000,
        silent: true,
      });
    }

    if (productPage > 1) {
      void apiClient.get(`dropshipper/products?page=${productPage - 1}&limit=${pageSize}`, {
        cache: true,
        cacheTtlMs: 2 * 60 * 1000,
        silent: true,
      });
    }
  }, [pageSize, pagination.totalPages, productPage]);

  return (
    <div className="w-full pl-6 pr-4 sm:pl-8 sm:pr-6 md:mx-auto">
      {categoryId && (
        <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 md:mb-8 md:p-8">
          <h2 className="mb-4 text-xl font-bold sm:mb-6 sm:text-2xl">Products in this category</h2>

          {categoryLoading && categoryProducts.length === 0 ? null : categoryProducts.length === 0 ? (
            <div className="py-12 text-center">
              <Package className="mx-auto mb-3 h-12 w-12 text-slate-300" />
              <p>No products found</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
              {categoryProducts.map((p) => (
                <ProductCard
                  key={p.product_id}
                  id={p.product_id}
                  name={p.title}
                  price={resolveFinalProductPrice(p)}
                  image={p.images?.[0]?.image_url ?? ""}
                  images={(p.images ?? [])
                    .map((img) => String(img?.image_url ?? "").trim())
                    .filter((url) => Boolean(url))}
                  onPushToShopify={() => {}}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <ProductsBlock title="All Products" products={products} showTabs />

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 py-6">
          <button
            onClick={() => setProductPage((p) => Math.max(p - 1, 1))}
            disabled={productPage <= 1}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-sm text-slate-600">
            Page {productPage} of {pagination.totalPages}
          </span>
          <button
            onClick={() => setProductPage((p) => Math.min(p + 1, pagination.totalPages))}
            disabled={productPage >= pagination.totalPages}
            className="cursor-pointer rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
