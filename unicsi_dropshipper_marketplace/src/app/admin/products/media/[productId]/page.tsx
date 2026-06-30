"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink, PlayCircle } from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type ProductMediaItem = {
  type: "image" | "video";
  url: string;
};

type ProductDetail = {
  product_id: string;
  title: string;
  supplier?: { name?: string };
  images?: Array<{ image_url?: string }>;
  videos?: Array<{ video_url?: string }>;
};

const VIDEO_URL_REGEX = /\.(mp4|webm|ogg|mov|m4v|avi|mkv)(\?.*)?$/i;

function isVideoUrl(url: string): boolean {
  const clean = String(url || "").trim().toLowerCase();
  if (!clean) return false;
  if (clean.includes("resource_type=video")) return true;
  if (clean.includes("/video/upload/")) return true;
  return VIDEO_URL_REGEX.test(clean);
}

function clampIndex(index: number, max: number): number {
  if (max <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  if (index < 0) return 0;
  if (index >= max) return max - 1;
  return index;
}

export default function AdminProductMediaViewerPage() {
  const params = useParams<{ productId?: string }>();
  const searchParams = useSearchParams();
  const productId = String(params?.productId || "").trim();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!productId) {
      setError("Invalid product id.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    const fetchProduct = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await apiClient.get(`admin/products/${productId}`, {
          cache: false,
        });
        const detail = (response?.data ?? null) as ProductDetail | null;
        if (!cancelled) {
          setProduct(detail);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to load product media.";
        if (!cancelled) {
          setError(message);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchProduct();
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const mediaItems = useMemo<ProductMediaItem[]>(() => {
    const merged: ProductMediaItem[] = [];
    const seen = new Set<string>();

    (product?.images || []).forEach((img) => {
      const url = String(img?.image_url || "").trim();
      if (!url || seen.has(url)) return;
      seen.add(url);
      merged.push({ type: isVideoUrl(url) ? "video" : "image", url });
    });

    (product?.videos || []).forEach((video) => {
      const url = String(video?.video_url || "").trim();
      if (!url || seen.has(url)) return;
      seen.add(url);
      merged.push({ type: "video", url });
    });

    return merged;
  }, [product]);

  useEffect(() => {
    const requested = Number.parseInt(searchParams.get("index") || "0", 10);
    setActiveIndex(clampIndex(requested, mediaItems.length));
  }, [searchParams, mediaItems.length, productId]);

  const safeIndex = clampIndex(activeIndex, mediaItems.length);
  const currentMedia = mediaItems[safeIndex];

  const goPrevious = () => {
    if (mediaItems.length <= 1) return;
    setActiveIndex((prev) => (prev > 0 ? prev - 1 : mediaItems.length - 1));
  };

  const goNext = () => {
    if (mediaItems.length <= 1) return;
    setActiveIndex((prev) => (prev < mediaItems.length - 1 ? prev + 1 : 0));
  };

  if (loading) {
    return (
      <div className="space-y-4 p-4 md:p-6">
        <Card>
          <CardContent className="pt-6">
            <div className="h-6 w-56 animate-pulse rounded bg-muted" />
            <div className="mt-3 h-4 w-72 animate-pulse rounded bg-muted" />
          </CardContent>
        </Card>
        <div className="h-[60vh] animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div className="space-y-1">
            <CardTitle>Product Media Viewer</CardTitle>
            <p className="text-sm text-muted-foreground">
              {product?.title || "Unknown product"} | Supplier:{" "}
              {product?.supplier?.name || "Unknown"}
            </p>
          </div>
          <Badge variant="secondary">
            {mediaItems.length} media item{mediaItems.length === 1 ? "" : "s"}
          </Badge>
        </CardHeader>
      </Card>

      {error ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6 text-sm text-red-700">{error}</CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="space-y-4 pt-6">
          <div className="relative overflow-hidden rounded-xl border bg-black/5">
            <div className="aspect-video w-full">
              {currentMedia ? (
                currentMedia.type === "video" ? (
                  <video
                    key={currentMedia.url}
                    src={currentMedia.url}
                    className="h-full w-full object-contain bg-black"
                    controls
                    preload="metadata"
                  />
                ) : (
                  <img
                    src={currentMedia.url}
                    alt={`Product media ${safeIndex + 1}`}
                    className="h-full w-full object-contain bg-black/5"
                  />
                )
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  No image or video found for this product.
                </div>
              )}
            </div>
            {currentMedia?.type === "video" ? (
              <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-1 text-xs font-medium text-white">
                <PlayCircle className="h-3.5 w-3.5" />
                Video
              </span>
            ) : null}
          </div>

          {mediaItems.length > 1 ? (
            <div className="flex items-center justify-between gap-3">
              <Button variant="outline" size="sm" onClick={goPrevious} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Previous
              </Button>
              <p className="text-sm text-muted-foreground">
                {safeIndex + 1} of {mediaItems.length}
              </p>
              <Button variant="outline" size="sm" onClick={goNext} className="gap-2">
                Next
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          ) : null}

          {currentMedia?.url ? (
            <div className="flex justify-end">
              <Button asChild variant="outline" size="sm" className="gap-2">
                <a href={currentMedia.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" />
                  Open Media URL
                </a>
              </Button>
            </div>
          ) : null}

          {mediaItems.length > 1 ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
              {mediaItems.map((item, index) => (
                <button
                  key={`${item.url}-${index}`}
                  type="button"
                  onClick={() => setActiveIndex(index)}
                  className={`relative overflow-hidden rounded-md border ${
                    index === safeIndex
                      ? "border-primary ring-2 ring-primary/30"
                      : "border-border"
                  }`}
                >
                  <div className="aspect-video w-full bg-black/5">
                    {item.type === "video" ? (
                      <div className="relative h-full w-full">
                        <video
                          src={item.url}
                          className="h-full w-full object-cover"
                          muted
                          preload="metadata"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                          <PlayCircle className="h-5 w-5 text-white" />
                        </span>
                      </div>
                    ) : (
                      <img
                        src={item.url}
                        alt={`Thumbnail ${index + 1}`}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                </button>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}