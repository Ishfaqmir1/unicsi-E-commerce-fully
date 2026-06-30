"use client";

import { type ReactNode, use, useState, useRef } from "react";
import {
  ArrowUpRight,
  Boxes,
  CopyIcon,
  ImageIcon,
  Info,
  Layers,
  Package,
  Play,
  RotateCcw,
  Ruler,
  ShieldCheck,
  Tag,
  Truck,
  Weight,
} from "lucide-react";
import DownloadMediaDropdown from "@/components/partner/download-media-dropdown";
import CartDrawer from "@/components/partner/cart-drawer";
import { useGetProductById } from "@/hooks/marketplace/useProduct";
import { resolveFinalProductPrice } from "@/lib/product-pricing";

type ProductDetailPageProps = {
  params: Promise<{
    productId: string;
  }>;
};

type DrawerProduct = {
  id: string;
  name: string;
  image: string;
  price: number;
  weightGrams?: number;
  ourPrice: number;
};

// Unified media item type
type MediaItem =
  | { type: "image"; url: string }
  | { type: "video"; url: string; thumbnailUrl?: string };

function Badge({
  label,
  variant = "default",
}: {
  label: string;
  variant?: "default" | "success" | "warning" | "danger";
}) {
  const colors = {
    default: "bg-slate-100 text-slate-600",
    success: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    warning: "bg-amber-50 text-amber-700 border border-amber-200",
    danger: "bg-red-50 text-red-700 border border-red-200",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${colors[variant]}`}
    >
      {label}
    </span>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
}: {
  icon: any;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 border-b border-slate-100 py-2.5 last:border-0">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
      <span className="w-24 shrink-0 text-xs text-slate-500 sm:w-36">
        {label}
      </span>
      <span className="min-w-0 break-all text-xs font-medium text-slate-800">
        {value}
      </span>
    </div>
  );
}

function AssuranceSection() {
  const items = [
    {
      label: "Quality Assured Products",
      icon: (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="h-10 w-10"
          stroke="#3d4a6b"
          strokeWidth="1.8"
        >
          <circle cx="24" cy="22" r="14" />
          <path
            d="M18 22l4 4 8-8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M24 36v6M18 40h12" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      label: "Free Shipping",
      icon: (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="h-10 w-10"
          stroke="#3d4a6b"
          strokeWidth="1.8"
        >
          <rect x="4" y="18" width="28" height="16" rx="2" />
          <path d="M32 24h6l4 6v4h-10V24z" />
          <circle cx="13" cy="36" r="3" />
          <circle cx="35" cy="36" r="3" />
          <path d="M10 18v-4a2 2 0 012-2h16" strokeLinecap="round" />
          <path d="M14 14h8" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      label: "Cash On Delivery",
      icon: (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="h-10 w-10"
          stroke="#3d4a6b"
          strokeWidth="1.8"
        >
          <rect x="6" y="14" width="36" height="22" rx="3" />
          <path d="M6 20h36" />
          <circle cx="24" cy="29" r="4" />
          <path d="M22 29h4M24 27v4" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      label: "Easy Returns",
      icon: (
        <svg
          viewBox="0 0 48 48"
          fill="none"
          className="h-10 w-10"
          stroke="#3d4a6b"
          strokeWidth="1.8"
        >
          <path
            d="M8 24C8 15.163 15.163 8 24 8c5.5 0 10.37 2.74 13.28 6.93"
            strokeLinecap="round"
          />
          <path d="M37 6v9h-9" strokeLinecap="round" strokeLinejoin="round" />
          <path
            d="M40 24c0 8.837-7.163 16-16 16-5.5 0-10.37-2.74-13.28-6.93"
            strokeLinecap="round"
          />
          <path d="M11 42v-9h9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
  ];

  return (
    <div className="rounded-xl border bg-white p-4 sm:p-6">
      <h2 className="mb-6 text-base font-semibold text-slate-800">
        Our Assurance
      </h2>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        {items.map(({ icon, label }) => (
          <div
            key={label}
            className="flex flex-col items-center gap-3 text-center"
          >
            <div className="flex h-16 w-16 items-center justify-center">
              {icon}
            </div>
            <p className="text-xs font-semibold text-[#3d4a6b] sm:text-sm">
              {label}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Thumbnail strip item — handles both image and video */
function MediaThumbnail({
  item,
  isActive,
  index,
  onClick,
}: {
  item: MediaItem;
  isActive: boolean;
  index: number;
  onClick: () => void;
}) {
  return (
    <div
      onClick={onClick}
      className={`relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded border transition-all sm:h-20 sm:w-20 ${
        isActive
          ? "border-2 border-black"
          : "border-gray-200 hover:border-gray-400"
      }`}
    >
      {item.type === "image" ? (
        <div className="flex h-full w-full items-center justify-center bg-white p-1">
          <img
            src={item.url}
            alt={`Thumbnail ${index + 1}`}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      ) : (
        /* Video thumbnail: slate bg + centered play circle + "VIDEO" label */
        <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-700">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white shadow">
            <Play className="h-3.5 w-3.5 translate-x-0.5 fill-slate-800 text-slate-800" />
          </div>
          <span className="text-[9px] font-bold uppercase tracking-widest text-white/80">
            Video
          </span>
        </div>
      )}
    </div>
  );
}

/** Main viewer — shows image or inline video player */
function MediaViewer({
  activeItem,
  activeIndex,
  mediaUrls,
}: {
  activeItem: MediaItem;
  activeIndex: number;
  mediaUrls: string[];
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  // Reset playing state whenever the selected item changes
  const prevIndexRef = useRef(activeIndex);
  if (prevIndexRef.current !== activeIndex) {
    prevIndexRef.current = activeIndex;
    if (isPlaying) setIsPlaying(false);
  }

  const handlePlayClick = () => {
    if (videoRef.current) {
      videoRef.current.play();
      setIsPlaying(true);
    }
  };

  return (
    <div className="relative h-[320px] flex-1 overflow-hidden rounded bg-white ring-1 ring-slate-100 sm:h-[460px] lg:h-[576px]">
      {activeItem?.type === "image" ? (
        <>
          <DownloadMediaDropdown
            currentMediaUrl={activeItem.url}
            allMediaUrls={mediaUrls}
          />
          <div className="flex h-full w-full items-center justify-center bg-white p-5 sm:p-8">
            <img
              src={activeItem.url}
              alt="Selected product"
              className="h-auto max-h-full w-auto max-w-full object-contain"
            />
          </div>
        </>
      ) : (
        <div className="relative h-full w-full bg-black">
          <video
            key={activeItem?.url} /* remount on video change */
            ref={videoRef}
            src={activeItem?.url}
            className="h-full w-full object-contain"
            controls={isPlaying}
            playsInline
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
          />
          {/* Big play button overlay — hidden once playing */}
          {!isPlaying && (
            <button
              onClick={handlePlayClick}
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/30 transition-colors hover:bg-black/40"
              aria-label="Play video"
            >
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 shadow-lg transition-transform hover:scale-110">
                <Play className="h-7 w-7 translate-x-0.5 fill-slate-900 text-slate-900" />
              </div>
              <span className="rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white">
                Play Video
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function ProductInfo({
  product,
  onPushToShopify,
}: {
  product: any;
  onPushToShopify: () => void;
}) {
  const variant = product.variants?.find((item: any) => item.is_active);
  const skuValue =
    variant?.sku ?? product.variants?.[0]?.sku ?? "SKU not available";
  const price = resolveFinalProductPrice(product);
  const mrp = Number(product.mrp ?? 0);
  const bulkPrice = Number(product.bulk_price ?? 0);
  const gstRate = product.gst_rate
    ? `${(Number(product.gst_rate) * 100).toFixed(0)}%`
    : "-";
  const moq = product.minimum_order_quantity ?? "-";
  const discount =
    mrp > 0 && mrp > price ? Math.round(((mrp - price) / mrp) * 100) : null;

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-xl border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
          <Tag className="h-3.5 w-3.5" />
          SKU:
          <button
            className="group flex items-center gap-1.5 font-semibold text-slate-800 transition-colors hover:text-black"
            onClick={() => navigator.clipboard.writeText(skuValue)}
          >
            <span className="break-all font-mono">{skuValue}</span>
            <CopyIcon className="h-3.5 w-3.5 opacity-50 group-hover:opacity-100" />
          </button>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
            {product.title}
          </h1>
          <div className="flex flex-wrap gap-2">
            {product.brand && (
              <Badge label={`Brand: ${product.brand}`} variant="default" />
            )}
            {product.category?.name && (
              <Badge label={product.category.name} variant="default" />
            )}
            <Badge
              label={product.approval_status}
              variant={
                product.approval_status === "approved" ? "success" : "warning"
              }
            />
          </div>
        </div>

        <div className="space-y-2 rounded-lg bg-slate-50 p-4">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 sm:text-3xl">
              Rs.{price.toLocaleString()}
            </span>
            {mrp > price && (
              <span className="text-sm text-slate-400 line-through">
                Rs.{mrp.toLocaleString()} MRP
              </span>
            )}
            {discount && (
              <span className="ml-auto rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-600">
                {discount}% off
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
            <div className="rounded-md border border-slate-200 bg-white p-2.5 text-center">
              <p className="mb-0.5 text-[10px] uppercase tracking-wide text-slate-400">
                Bulk Price
              </p>
              <p className="text-sm font-bold text-slate-800">
                Rs.{bulkPrice.toLocaleString()}
              </p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white p-2.5 text-center">
              <p className="mb-0.5 text-[10px] uppercase tracking-wide text-slate-400">
                GST Rate
              </p>
              <p className="text-sm font-bold text-slate-800">{gstRate}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-500">
            <Boxes className="h-3.5 w-3.5" />
            Minimum Order Quantity:
            <span className="font-semibold text-slate-700">{moq} units</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div
            className={`flex flex-1 items-center gap-2 rounded-lg border p-2.5 text-xs ${
              product.rvp_enabled
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-200 bg-slate-50 text-slate-400"
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            RVP {product.rvp_enabled ? "Enabled" : "Disabled"}
          </div>
          <div
            className={`flex flex-1 items-center gap-2 rounded-lg border p-2.5 text-xs ${
              product.rto_enabled
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-slate-200 bg-slate-50 text-slate-400"
            }`}
          >
            <Truck className="h-3.5 w-3.5" />
            RTO {product.rto_enabled ? "Enabled" : "Disabled"}
          </div>
        </div>

        <button
          onClick={onPushToShopify}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-black py-3 text-white transition-colors hover:bg-slate-800"
        >
          <ArrowUpRight className="h-5 w-5" />
          Push To Shopify
        </button>
      </div>

      {variant && (
        <div className="space-y-1 rounded-xl border bg-white p-4 sm:p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Layers className="h-4 w-4" />
            Active Variant - {variant.title}
          </h3>
          <InfoRow icon={Tag} label="SKU" value={variant.sku} />
          <InfoRow
            icon={Boxes}
            label="Inventory"
            value={
              <span
                className={
                  variant.inventory_quantity > 0
                    ? "text-emerald-700"
                    : "text-red-600"
                }
              >
                {variant.inventory_quantity} units
              </span>
            }
          />
          <InfoRow
            icon={Weight}
            label="Weight"
            value={`${variant.weight_grams}g`}
          />
          {variant.option1 && (
            <InfoRow icon={Package} label="Color" value={variant.option1} />
          )}
          {variant.option2 && (
            <InfoRow icon={Package} label="Size" value={variant.option2} />
          )}
          {variant.option3 && (
            <InfoRow icon={Package} label="Material" value={variant.option3} />
          )}
          {variant.dimension_cm && (
            <InfoRow
              icon={Ruler}
              label="Dimensions"
              value={`${variant.dimension_cm.length} x ${variant.dimension_cm.width} x ${variant.dimension_cm.height} cm`}
            />
          )}
          <InfoRow
            icon={Info}
            label="Compare Price"
            value={
              variant.compare_at_price ? `Rs.${variant.compare_at_price}` : "-"
            }
          />
        </div>
      )}
    </div>
  );
}

export default function ProductDetailPage({ params }: ProductDetailPageProps) {
  const { productId } = use(params);
  const { data, isError } = useGetProductById(productId);

  // Build unified media list: images first, then videos
  const buildMediaItems = (product: any): MediaItem[] => {
    const images: MediaItem[] =
      product?.images?.map((img: any) => ({
        type: "image" as const,
        url: img.image_url,
      })) ?? [];

    const videos: MediaItem[] =
      product?.videos?.map((vid: any) => ({
        type: "video" as const,
        url: vid.video_url,
      })) ?? [];

    return [...images, ...videos];
  };

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isCartOpen, setIsCartOpen] = useState(false);

  if (isError) {
    return (
      <div className="p-10 text-center">
        <h1 className="text-xl font-bold">Product not found</h1>
      </div>
    );
  }

  const product = data?.data;
  if (!product) return null;
  const mediaItems = buildMediaItems(product);
  const activeItem = mediaItems[selectedIndex] ?? mediaItems[0] ?? null;

  // Keep image URLs for DownloadMediaDropdown (images only)
  const imageUrls = product?.images?.map((img: any) => img.image_url) ?? [
    "/placeholder.png",
  ];

  const activeVariant =
    product?.variants?.find((variant: any) => variant?.is_active) ??
    product?.variants?.[0];
  const finalProductPrice = resolveFinalProductPrice(product);

  const selectedProduct: DrawerProduct = {
    id: product?.product_id,
    name: product?.title,
    image: imageUrls[0] ?? "/placeholder.png",
    price: finalProductPrice,
    weightGrams: Number(activeVariant?.weight_grams ?? 0),
    ourPrice: finalProductPrice,
  };

  return (
    <>
      <div className="mx-auto max-w-6xl space-y-4 px-3 py-4 sm:space-y-6 sm:px-4 md:px-6">
        {/* Image + Info grid */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)] lg:items-start lg:gap-10">
          {/* Media Gallery */}
          <div className="flex flex-col-reverse gap-3 sm:gap-4 md:flex-row">
            {/* Thumbnail strip — no slice limit, all images + videos shown */}
            <div className="flex gap-3 overflow-x-auto pb-1 md:flex-col md:overflow-y-auto md:pb-0">
              {mediaItems.map((item, i) => (
                <MediaThumbnail
                  key={i}
                  item={item}
                  index={i}
                  isActive={selectedIndex === i}
                  onClick={() => setSelectedIndex(i)}
                />
              ))}
            </div>

            {/* Main viewer */}
            {activeItem ? (
              <MediaViewer
                activeItem={activeItem}
                activeIndex={selectedIndex}
                mediaUrls={imageUrls}
              />
            ) : (
              <div className="relative h-[280px] flex-1 overflow-hidden rounded bg-slate-100 sm:h-[380px] lg:h-[460px] flex items-center justify-center">
                <div className="text-center text-slate-400">
                  <ImageIcon className="h-16 w-16 mx-auto mb-2" />
                  <p className="text-sm">No media available</p>
                </div>
              </div>
            )}
          </div>

          {/* Product info */}
          <ProductInfo
            product={product}
            onPushToShopify={() => setIsCartOpen(true)}
          />
        </div>

        {/* Description */}
        <div className="rounded-xl border bg-white p-4 sm:p-6">
          <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
            <Info className="h-4 w-4 text-slate-400" />
            Product Description
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            {product.description || "No description available."}
          </p>
        </div>

        {/* Product Details */}
        <div className="rounded-xl border bg-white p-4 sm:p-6">
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="h-4 w-4 text-slate-400" />
            Product Details
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {[
              { label: "Brand", value: product.brand },
              { label: "Category", value: product.category?.name },
              {
                label: "Bulk Price Refresh",
                value: `Every ${product.bulk_price_refresh_days} days`,
              },
            ].map((item, index) => (
              <div key={index} className="rounded-lg bg-slate-50 p-3">
                <p className="mb-1 text-[10px] uppercase tracking-wide text-slate-400">
                  {item.label}
                </p>
                <p className="break-all text-xs font-medium text-slate-800">
                  {item.value}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Our Assurance */}
        <AssuranceSection />
      </div>

      {isCartOpen && (
        <CartDrawer
          onClose={() => setIsCartOpen(false)}
          selectedProduct={selectedProduct}
          response={null}
          isLoading={false}
          error={null}
          onRetry={() => {}}
        />
      )}
    </>
  );
}
