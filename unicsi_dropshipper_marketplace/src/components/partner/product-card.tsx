"use client";

import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  PackagePlus,
  Play,
} from "lucide-react";

interface ProductCardProps {
  id: string;
  name: string;
  price: number;
  image: string;
  images?: string[];
  rating?: number;
  reviews?: number;
  inStock?: boolean;
  size?: string;
  stock?: number;
  sku?: string;
  videos?: any[];
  onPushToShopify?: () => void;
  onBulkOrder?: () => void;
}

export default function ProductCard({
  id,
  name,
  price,
  image,
  images,
  inStock = true,
  onPushToShopify,
  stock,
  sku,
  videos,
}: ProductCardProps) {
  const router = useRouter();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasPrefetchedRoutesRef = useRef(false);

  const stockCount = stock ?? 0;
  const isOutOfStock = stockCount <= 0 || !inStock;
  const fallbackImage =
    "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=400&h=400&fit=crop";

  // Only true if at least one video has a real URL.
  const hasVideos =
    Array.isArray(videos) &&
    videos.length > 0 &&
    videos.some((v) => {
      const url = v?.video_url || v;
      return typeof url === "string" && url.trim().length > 0;
    });

  const imageList = useMemo(() => {
    const merged = [...(images ?? []), image];
    const cleaned = merged
      .map((url) => (url ?? "").trim())
      .filter((url) => url.length > 0);
    const uniqueImages = Array.from(new Set(cleaned));
    return uniqueImages.length > 0 ? uniqueImages : [fallbackImage];
  }, [image, images]);

  const hasMultipleImages = imageList.length > 1;

  useEffect(() => {
    setActiveImageIndex(0);
  }, [id, imageList.length]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const handleMouseEnter = () => {
    if (!hasPrefetchedRoutesRef.current && id) {
      hasPrefetchedRoutesRef.current = true;
      router.prefetch(`/marketplace/product/${id}`);
      router.prefetch(`/marketplace/bulk-order/${id}`);
    }

    if (hasVideos) {
      hoverTimerRef.current = setTimeout(() => setShowVideo(true), 400);
    }
  };

  const handleMouseLeave = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setShowVideo(false);
  };

  const handleRedirect = () => {
    if (!id) return;
    router.push(`/marketplace/product/${id}`);
  };

  const handlePushToShopify = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onPushToShopify?.();
  };

  const handleBulkOrder = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    router.push(`/marketplace/bulk-order/${id}`);
  };

  const handlePreviousImage = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!hasMultipleImages) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setShowVideo(false);
    setActiveImageIndex((prev) =>
      prev === 0 ? imageList.length - 1 : prev - 1,
    );
  };

  const handleNextImage = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!hasMultipleImages) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setShowVideo(false);
    setActiveImageIndex((prev) => (prev + 1) % imageList.length);
  };

  return (
    <div className="group flex h-full transform-gpu flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm transition-all duration-300 ease-out hover:-translate-y-2 hover:border-[#0097b2]/35 hover:shadow-[0_18px_45px_rgba(15,23,42,0.14)] focus-within:-translate-y-2 focus-within:border-[#0097b2]/35 focus-within:shadow-[0_18px_45px_rgba(15,23,42,0.14)]">
      <div className="flex-1">
        <div
          onClick={handleRedirect}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          className="relative aspect-square w-full cursor-pointer overflow-hidden bg-white"
        >
          {showVideo && hasVideos ? (
            <video
              src={videos![0]?.video_url || videos![0]}
              autoPlay
              loop
              muted
              playsInline
              className="h-full w-full object-cover"
            />
          ) : (
            <>
              {imageList[activeImageIndex] ? (
                <div className="relative h-full w-full">
                  <img
                    src={imageList[activeImageIndex]}
                    alt={name}
                    className="h-full w-full object-contain object-center p-3 transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = fallbackImage;
                      (e.target as HTMLImageElement).onerror = null;
                    }}
                  />
                  {hasVideos && activeImageIndex === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-[#0097b2] shadow-lg ring-1 ring-white/70 backdrop-blur transition-colors hover:bg-white">
                        <Play className="ml-0.5 h-6 w-6 fill-[#0097b2] text-[#0097b2]" />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                  No image
                </div>
              )}
            </>
          )}

          <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between p-2">
            <span
              className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide shadow-sm backdrop-blur ${
                isOutOfStock
                  ? "bg-red-50/95 text-red-600 ring-1 ring-red-100"
                  : "bg-emerald-50/95 text-emerald-700 ring-1 ring-emerald-100"
              }`}
            >
              {isOutOfStock ? "Out" : "In stock"}
            </span>
            {hasVideos && (
              <span className="rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#0097b2] shadow-sm ring-1 ring-white/70 backdrop-blur">
                Video
              </span>
            )}
          </div>

          {hasMultipleImages && (
            <>
              <button
                type="button"
                onClick={handlePreviousImage}
                aria-label="Previous image"
                className="absolute left-2 top-1/2 z-20 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md ring-1 ring-slate-200/80 backdrop-blur transition-all duration-200 hover:bg-[#0097b2] hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNextImage}
                aria-label="Next image"
                className="absolute right-2 top-1/2 z-20 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-md ring-1 ring-slate-200/80 backdrop-blur transition-all duration-200 hover:bg-[#0097b2] hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </>
          )}
        </div>

        <div className="space-y-3 p-3 sm:p-3.5">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-[13px] font-semibold leading-5 text-slate-950 transition-colors group-hover:text-[#007d96] sm:text-sm">
              {name}
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Price
              </p>
              <span className="mt-1 block text-lg font-extrabold leading-none text-slate-950">
                Rs {price.toLocaleString()}
              </span>
            </div>

            <div className="min-w-0 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Stock
              </p>
              <span
                className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  isOutOfStock
                    ? "bg-red-50 text-red-600"
                    : "bg-[#ebf8e5] text-[#35b700]"
                }`}
              >
                {isOutOfStock ? "Out of stock" : stockCount}
              </span>
            </div>

            <div className="col-span-2 min-w-0 rounded-lg bg-slate-50 px-2.5 py-2 ring-1 ring-slate-100">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                SKU
              </p>
              <p className="mt-1 truncate text-xs font-medium text-slate-700">
                {sku || "-"}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-100 bg-slate-50/70 p-2.5">
        <div className="grid grid-cols-2 gap-2 opacity-100 translate-y-0 pointer-events-auto transition-all duration-300 ease-out sm:opacity-0 sm:translate-y-2 sm:pointer-events-none md:opacity-100 md:translate-y-0 md:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 group-focus-within:pointer-events-auto">
          <Button
            onClick={handlePushToShopify}
            className="h-9 min-w-0 rounded-lg bg-linear-to-r from-[#0097b2] to-[#7ed957] px-2 text-[10px] font-bold text-white shadow-md shadow-[#0097b2]/20 transition-all hover:opacity-95 xl:text-[11px]"
          >
            <span className="whitespace-nowrap">Push to Shopify</span>
          </Button>

          <Button
            onClick={handleBulkOrder}
            className="h-9 min-w-0 cursor-pointer rounded-lg border border-[#0097b2]/25 bg-white px-2 text-[10px] font-bold text-[#007d96] shadow-sm transition-all hover:border-[#0097b2]/50 hover:bg-[#e8fbff] hover:text-[#006b80] xl:text-[11px]"
          >
            <PackagePlus className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 truncate">Bulk Order</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
