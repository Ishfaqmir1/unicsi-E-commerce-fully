"use client";

import {
  Heart,
  Star,
  ChevronLeft,
  ChevronRight,
  SearchIcon,
  Package,
} from "lucide-react";
import { motion, easeOut } from "framer-motion";
import { useRef, useEffect, useState, useCallback } from "react";
import bg from "../../../public/images/bgNew1.png";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/api-client";
import { uploadsImageDisplayUrl } from "@/lib/media-url";

type ShowcaseProduct = {
  id: string;
  name: string;
  discountedPrice: string;
  originalPrice: string;
  rating: number;
  reviews: number;
  image: string;
  category?: string;
};

type MarketplaceProduct = {
  product_id: string;
  title: string;
  brand?: string | null;
  mrp?: string | number | null;
  base_price?: string | number | null;
  transfer_price?: string | number | null;
  dropshipperSellingPrice?: string | number | null;
  images?: { image_url?: string | null; sort_order?: number | null }[];
  variants?: {
    price?: string | number | null;
    compare_at_price?: string | number | null;
  }[];
  category?: { name?: string | null };
};

const CARD_WIDTH = 320; // w-80
const GAP = 24; // gap-6
const STEP = CARD_WIDTH + GAP;
const LOGIN_PATH = "/auth/login";
const PRODUCT_LIMIT = 15;

const formatCurrency = (value: unknown) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return "";

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(numeric);
};

const getProductPrice = (product: MarketplaceProduct) =>
  product.dropshipperSellingPrice ??
  product.base_price ??
  product.transfer_price ??
  product.variants?.[0]?.price ??
  0;

const normalizeProduct = (product: MarketplaceProduct): ShowcaseProduct => {
  const sortedImages = [...(product.images ?? [])].sort(
    (a, b) => Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0),
  );
  const imageUrl = String(sortedImages[0]?.image_url ?? "").trim();
  const price = getProductPrice(product);
  const mrp = product.mrp ?? product.variants?.[0]?.compare_at_price;

  return {
    id: product.product_id,
    name: product.title || "Untitled product",
    discountedPrice: formatCurrency(price) || "Price on login",
    originalPrice: formatCurrency(mrp) || "",
    rating: 4.8,
    reviews: 120,
    image: imageUrl ? uploadsImageDisplayUrl(imageUrl) : "/placeholder.svg",
    category: product.category?.name ?? product.brand ?? "Trending",
  };
};

const cardVariants = {
  hidden: { opacity: 0, y: 50, scale: 0.95 },
  visible: (i: number) => ({
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.05,
      delay: (i % 4) * 0.08,
      ease: easeOut,
    },
  }),
};

interface PopularProductsProps {
  isInView: boolean;
}

const Products = ({ isInView }: PopularProductsProps) => {
  const router = useRouter();
  const [products, setProducts] = useState<ShowcaseProduct[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isHovered, setIsHovered] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [offsetIndex, setOffsetIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<ShowcaseProduct[]>([]);
  const [isSearchLoading, setIsSearchLoading] = useState(false);
  const autoplayRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const total = products.length;
  const infiniteItems = total > 0 ? [...products, ...products, ...products] : [];

  // Translate value
  const translateX = -offsetIndex * STEP;

  const redirectToLogin = useCallback(() => {
    router.push(LOGIN_PATH);
  }, [router]);

  const openSearchResults = useCallback(() => {
    if (!searchQuery.trim()) {
      redirectToLogin();
      return;
    }
    setIsSearchOpen(true);
  }, [redirectToLogin, searchQuery]);

  useEffect(() => {
    let cancelled = false;

    const fetchPopularProducts = async () => {
      setIsLoading(true);
      try {
        const response = await apiClient.get(`marketplace/products?limit=${PRODUCT_LIMIT}`, {
          cache: true,
          cacheTtlMs: 5 * 60 * 1000,
          silent: true,
        });
        const rows = response?.rows ?? response?.data ?? [];
        if (!cancelled) {
          setProducts(
            Array.isArray(rows)
              ? rows.slice(0, PRODUCT_LIMIT).map((row) => normalizeProduct(row))
              : [],
          );
        }
      } catch (error) {
        console.error("Failed to fetch popular products", error);
        if (!cancelled) setProducts([]);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    fetchPopularProducts();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (!searchRef.current?.contains(event.target as Node)) {
        setIsSearchOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchResults([]);
      setIsSearchLoading(false);
      return;
    }

    let cancelled = false;
    setIsSearchLoading(true);

    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: query, limit: "6" });
        const response = await apiClient.get(`marketplace/products?${params.toString()}`, {
          cache: true,
          cacheTtlMs: 60 * 1000,
          silent: true,
        });
        const rows = response?.rows ?? response?.data ?? [];
        if (!cancelled) {
          setSearchResults(
            Array.isArray(rows) ? rows.map((row) => normalizeProduct(row)) : [],
          );
        }
      } catch (error) {
        console.error("Failed to search products", error);
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setIsSearchLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    setOffsetIndex(total);
  }, [total]);

  const handleTransitionEnd = useCallback(() => {
    if (!total) return;
    if (offsetIndex >= total * 2) {
      setAnimate(false);
      setOffsetIndex(offsetIndex - total);
    } else if (offsetIndex < total) {
      setAnimate(false);
      setOffsetIndex(offsetIndex + total);
    }
  }, [offsetIndex, total]);

  // Re-enable animation after silent jump
  useEffect(() => {
    if (!animate) {
      const id = requestAnimationFrame(() => setAnimate(true));
      return () => cancelAnimationFrame(id);
    }
  }, [animate]);

  const goNext = useCallback(() => {
    if (!total) return;
    setAnimate(true);
    setOffsetIndex((prev) => prev + 1);
  }, [total]);

  const goPrev = useCallback(() => {
    if (!total) return;
    setAnimate(true);
    setOffsetIndex((prev) => prev - 1);
  }, [total]);

  // Autoplay
  useEffect(() => {
    if (isHovered || total <= 1) {
      if (autoplayRef.current) clearInterval(autoplayRef.current);
      return;
    }
    autoplayRef.current = setInterval(goNext, 2800);
    return () => {
      if (autoplayRef.current) clearInterval(autoplayRef.current);
    };
  }, [isHovered, goNext, total]);

  return (
    <div
      className="relative w-full max-w-7xl mx-auto min-w-0
      mt-6 sm:mt-12 md:mt-[-200px] lg:mt-[-260px] xl:mt-[-300px]
      px-3 sm:px-6 md:px-10 py-8 sm:py-12 overflow-x-clip overflow-y-visible bg-black/40 lg:bg-transparent"
    >
      {/* Background Image using Next.js Image */}
      <Image
        src={bg}
        alt="Popular Products Background"
        fill
        priority
        className="opacity-80 hidden lg:block"
      />

      {/* Content Wrapper */}
      <div className="relative z-10 pointer-events-auto w-full min-w-0">
        {/* Header Search — stack on narrow screens so row never overflows */}
        <div className="relative z-40 pb-6 sm:pb-8 md:pb-8 w-full min-w-0 flex">
          <div
            ref={searchRef}
            className="w-full min-w-0 max-w-full sm:max-w-2xl md:max-w-3xl lg:max-w-[60%] bg-white backdrop-blur-md rounded-xl sm:rounded-2xl p-2.5 sm:p-4 md:p-5
            relative flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3 md:gap-4 shadow-2xl border border-white/30"
          >
            <div className="flex min-w-0 w-full items-center gap-2 sm:gap-3 sm:flex-1 sm:min-w-0">
              <SearchIcon
                className="ml-1 sm:ml-2 shrink-0 text-black"
                size={18}
              />
              <input
                type="text"
                placeholder="Find the product you're looking for"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setIsSearchOpen(true);
                }}
                onFocus={() => setIsSearchOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    openSearchResults();
                  }
                }}
                className="min-w-0 flex-1 bg-transparent outline-none text-gray-800 placeholder:text-gray-500 text-sm sm:text-base md:text-lg"
              />
            </div>
            <button
              type="button"
              onClick={openSearchResults}
              className="my-button shrink-0 text-white px-4 sm:px-6 md:px-8 py-2.5 sm:py-3 rounded-full font-bold text-sm sm:text-base md:text-lg whitespace-nowrap w-full sm:w-auto cursor-pointer"
            >
              <span>Search</span>
            </button>

            {isSearchOpen && searchQuery.trim() ? (
              <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
                {isSearchLoading ? (
                  <div className="px-4 py-5 text-center text-sm text-slate-500">
                    Searching products...
                  </div>
                ) : searchResults.length > 0 ? (
                  searchResults.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={redirectToLogin}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50"
                    >
                      <img
                        src={product.image}
                        alt={product.name}
                        className="h-12 w-12 flex-shrink-0 rounded-lg border border-slate-100 object-cover"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-800">
                          {product.name}
                        </span>
                        <span className="block truncate text-xs text-slate-500">
                          {product.category}
                        </span>
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {product.discountedPrice}
                      </span>
                    </button>
                  ))
                ) : (
                  <div className="px-4 py-5 text-center text-sm text-slate-500">
                    No products found for "{searchQuery.trim()}"
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Title */}
        <motion.h2
          initial={{ opacity: 0, x: -30 }}
          animate={isInView ? { opacity: 1, x: 0 } : {}}
          transition={{ duration: 0.7 }}
          className="text-xl sm:text-3xl md:text-4xl font-normal text-white mb-6 sm:mb-8 pr-1 break-words"
        >
          Popular Products
        </motion.h2>

        {/* Infinite Slider */}
        <div
          className="w-full overflow-hidden"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          {isLoading ? (
            <div className="grid gap-6 py-4 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-[330px] rounded-xl bg-white/90 p-4 shadow-xl"
                >
                  <div className="h-52 animate-pulse rounded-lg bg-slate-200" />
                  <div className="mt-4 h-4 w-4/5 animate-pulse rounded bg-slate-200" />
                  <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-slate-200" />
                </div>
              ))}
            </div>
          ) : infiniteItems.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center rounded-2xl border border-white/15 bg-white/10 px-6 py-10 text-center text-white backdrop-blur-sm">
              <Package className="mb-3 h-10 w-10 text-white/70" />
              <p className="text-lg font-semibold">Products are loading soon</p>
              <p className="mt-1 max-w-md text-sm text-white/70">
                Sign in to explore the full dropshipper catalog and connect your
                store.
              </p>
            </div>
          ) : (
            <div
              className="flex gap-6 py-4"
              style={{
                width: "max-content",
                transform: `translateX(${translateX}px)`,
                transition: animate
                  ? "transform 0.55s cubic-bezier(0.25, 0.46, 0.45, 0.94)"
                  : "none",
              }}
              onTransitionEnd={handleTransitionEnd}
            >
              {infiniteItems.map((product, i) => (
                <motion.div
                  key={`${product.id}-${i}`}
                  custom={i}
                  variants={cardVariants}
                  initial="hidden"
                  animate={isInView ? "visible" : "hidden"}
                  onClick={redirectToLogin}
                  className="bg-white rounded-xl p-3 sm:p-4 flex-shrink-0 w-72 sm:w-76 md:w-80 group cursor-pointer
                  transition-all duration-300 ease-out
                  hover:scale-[1.04] hover:shadow-2xl hover:rounded-xl
                  will-change-transform"
                >
                  <div className="relative mb-3 sm:mb-4 overflow-hidden rounded-lg">
                    <img
                      src={product.image}
                      alt={product.name}
                      className="w-full h-40 sm:h-48 md:h-52 object-cover rounded-lg transition-transform duration-500 group-hover:scale-105"
                    />

                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        redirectToLogin();
                      }}
                      className="absolute top-2 right-2 p-2 bg-white rounded-full shadow-md hover:scale-110 transition-transform duration-200"
                      aria-label={`Save ${product.name}`}
                    >
                      <Heart size={18} className="text-red-500" />
                    </button>

                    <div className="absolute top-2 left-2 bg-gradient-to-r from-[#0097b2] to-[#7ed957] text-white text-xs font-bold px-2 py-1 rounded-full">
                      {product.category}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm sm:text-base font-medium text-gray-800 line-clamp-2">
                      {product.name}
                    </p>

                    <div className="flex items-center gap-1.5">
                      <Star
                        size={16}
                        className="text-yellow-400 fill-yellow-400"
                      />
                      <span className="text-sm text-gray-600 font-medium">
                        {product.rating}
                      </span>
                      <span className="text-xs text-gray-400">
                        ({product.reviews})
                      </span>
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      {product.originalPrice ? (
                        <span className="line-through text-sm text-gray-400">
                          {product.originalPrice}
                        </span>
                      ) : null}
                      <span className="font-bold text-lg sm:text-xl text-gray-900">
                        {product.discountedPrice}
                      </span>
                    </div>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom Controls Section */}
        <div className="flex flex-wrap justify-between items-center gap-4 mt-8 sm:mt-10">
          {/* Left Side Arrows */}
          <div className="flex gap-3">
            <button
              onClick={goPrev}
              disabled={total <= 1}
              className="group flex items-center justify-center w-10 h-10 rounded-full border border-gray-400 bg-white/10 cursor-pointer backdrop-blur-sm transition-all duration-300 hover:bg-black hover:scale-110"
            >
              <ChevronLeft
                size={18}
                className="text-white group-hover:text-white"
              />
            </button>

            <button
              onClick={goNext}
              disabled={total <= 1}
              className="group flex items-center justify-center w-10 h-10 rounded-full border border-gray-400 bg-white/10 cursor-pointer backdrop-blur-sm transition-all duration-300 hover:bg-black hover:text-white hover:scale-110"
            >
              <ChevronRight
                size={18}
                className="text-white group-hover:text-white"
              />
            </button>
          </div>

          {/* Right Side View More */}
          <button
            type="button"
            onClick={redirectToLogin}
            className="group flex items-center gap-2 text-white text-sm sm:text-base font-medium px-5 py-2 rounded-full border border-gray-400 bg-white/10 backdrop-blur-sm transition-all duration-300 hover:bg-black hover:text-white hover:scale-105"
          >
            View more
            <ChevronRight
              size={15}
              className="transition-transform duration-300 group-hover:translate-x-1"
            />
          </button>
        </div>
      </div>
    </div>
  );
};


export default Products;
