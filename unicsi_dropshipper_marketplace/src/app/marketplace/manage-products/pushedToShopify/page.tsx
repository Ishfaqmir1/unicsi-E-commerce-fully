"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { usegetProductHistory } from "@/hooks/marketplace/useProduct";

// ── API response types ───────────────────────────────────────────────
interface ApiProductVariant {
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
  ourPrice:number| any; // Optional field for our price
}

interface ApiProductImage {
  id: number;
  src: string;
  position: number;
  width: number;
  height: number;
  alt: string | null;
  variant_ids: number[];
}

interface ApiProduct {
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

// ── Derived row type ─────────────────────────────────────────────────
interface PushedProduct {
  shopifyProductId: string;
  title: string;
  imageUrl: string | null;
  pushedAt: string; // formatted
  skuId: string;
  ourPrice: number;
  sellingPrice: number;
  margin: number;
  inventory: number;
}

// ── Helpers ──────────────────────────────────────────────────────────
function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  return (
    d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    }) +
    " " +
    d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  );
}

function buildRows(products: ApiProduct[]): PushedProduct[] {
  const rows: PushedProduct[] = [];
  for (const product of products) {
    for (const variant of product.variants) {
      const ourPrice = parseFloat(variant.ourPrice) || 0;
      const sellingPrice = variant.compare_at_price
        ? parseFloat(variant.compare_at_price)
        : variant.price ? parseFloat(variant.price) : 0;
      rows.push({
        shopifyProductId: product.shopify_product_id,
        title: product.title,
        imageUrl: product.image?.src ?? null,
        pushedAt: product.shopify_created_at
          ? formatTimestamp(product.shopify_created_at)
          : "—",
        skuId: variant.sku,
        ourPrice,
        sellingPrice,
        margin: sellingPrice - ourPrice,
        inventory: variant.inventory_quantity,
      });
    }
  }
  return rows;
}

// ── Thumbnail ────────────────────────────────────────────────────────
function ProductThumbnail({ src, alt }: { src: string | null; alt: string }) {
  const [imgError, setImgError] = useState(false);

  if (src && !imgError) {
    return (
      <div className="w-10 h-10 rounded border border-gray-200 overflow-hidden flex-shrink-0">
        <img
          src={src}
          alt={alt}
          className="w-full h-full object-cover"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div className="w-10 h-10 rounded border border-gray-200 bg-gray-100 flex items-center justify-center flex-shrink-0">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#9ca3af"
        strokeWidth="1.5"
      >
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 21V9" />
      </svg>
    </div>
  );
}

// ── Skeleton ─────────────────────────────────────────────────────────
// ── Edit / Delete icons ───────────────────────────────────────────────
function EditIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
    </svg>
  );
}

// ── Main Component ────────────────────────────────────────────────────
const PAGE_SIZE_OPTIONS = [10, 20, 50];
type PaginationToken = number | "...";

function buildPaginationTokens(
  currentPage: number,
  totalPages: number,
): PaginationToken[] {
  if (totalPages <= 1) return [1];

  const pages: PaginationToken[] = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) {
    pages.push("...");
  }

  for (let page = start; page <= end; page += 1) {
    pages.push(page);
  }

  if (end < totalPages - 1) {
    pages.push("...");
  }

  pages.push(totalPages);
  return pages;
}

export default function PushedToShopify() {
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const { data: productResponse, isLoading, isError } = usegetProductHistory();
  const products = useMemo<ApiProduct[]>(
    () => (productResponse as any)?.data?.data ?? [],
    [productResponse],
  );
  const allRows = useMemo(() => buildRows(products), [products]);

  // ── Filter ───────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter(
      (row) =>
        row.skuId.toLowerCase().includes(q) ||
        row.title.toLowerCase().includes(q),
    );
  }, [allRows, deferredSearchQuery]);

  // ── Pagination ───────────────────────────────────────────────────
  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(filtered.length / pageSize)),
    [filtered.length, pageSize],
  );
  const paginated = useMemo(
    () => filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [currentPage, filtered, pageSize],
  );
  const paginationTokens = useMemo(
    () => buildPaginationTokens(currentPage, totalPages),
    [currentPage, totalPages],
  );

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  function goToPage(p: number) {
    setCurrentPage(Math.max(1, Math.min(p, totalPages)));
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 pt-5 pb-3 border-b border-gray-200">
        <div className="flex items-center gap-2 mb-4">
          <h2 className="text-base font-semibold text-blue-600">
            Pushed to Shopify
          </h2>
          <span className="text-xs font-semibold bg-indigo-100 text-indigo-700 rounded-full px-2 py-0.5">
            {isLoading ? "—" : filtered.length}
          </span>
        </div>

        {/* Search */}
        <div className="relative w-72">
          <svg
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            placeholder="Search by SKU ID or Product Name"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full pl-8 pr-3 py-1.5 rounded border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent placeholder-gray-400"
          />
        </div>
      </div>

      {/* Error */}
      {isError && (
        <div className="text-center py-12 text-red-400 text-sm">
          Failed to load products. Please try again.
        </div>
      )}

      {/* Table */}
      {!isError && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-white">
                {[
                  "Product Details",
                  "Pushed Timestamp",
                  "SKU ID",
                  "Our Price",
                  "Selling Price",
                  "Inventory",
                  "Action",
                ].map((h) => (
                  <th
                    key={h}
                    className="text-left px-5 py-3 font-semibold text-gray-700 whitespace-nowrap text-sm"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-10 text-center text-sm text-gray-500"
                  >
                    Loading products...
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-5 py-12 text-center text-gray-400 text-sm"
                  >
                    No products found.
                  </td>
                </tr>
              ) : (
                paginated.map((row, idx) => (
                  <tr
                    key={row.shopifyProductId + row.skuId + idx}
                    className="hover:bg-gray-50 transition-colors"
                  >
                    {/* Product Details */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="text-gray-400 text-xs">—</span>
                        <ProductThumbnail src={row.imageUrl} alt={row.title} />
                        <a
                          href="#"
                          className="text-blue-600 hover:underline font-medium max-w-[200px] truncate block"
                          title={row.title}
                        >
                          {row.title}
                        </a>
                      </div>
                    </td>

                    {/* Pushed Timestamp */}
                    <td className="px-5 py-3.5 whitespace-nowrap text-gray-600">
                      {row.pushedAt}
                    </td>

                    {/* SKU ID */}
                    <td className="px-5 py-3.5 whitespace-nowrap text-gray-700 font-medium">
                      {row.skuId}
                    </td>

                    {/* Our Price */}
                    <td className="px-5 py-3.5 whitespace-nowrap text-gray-800">
                      ₹{row.ourPrice.toLocaleString("en-IN")}
                    </td>

                    {/* Selling Price */}
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="text-gray-800">
                        SP: ₹{row.sellingPrice.toLocaleString("en-IN")}
                      </p>
                      <p className="text-green-600 font-medium text-xs">
                        Margin: ₹{row.margin.toLocaleString("en-IN")}
                      </p>
                    </td>

                    {/* Inventory */}
                    <td className="px-5 py-3.5 whitespace-nowrap text-gray-700">
                      {row.inventory}
                    </td>

                    {/* Action */}
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <button
                          className="p-1.5 rounded text-gray-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                          title="Edit"
                        >
                          <EditIcon />
                        </button>
                        <button
                          className="p-1.5 rounded text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                          title="Delete"
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {!isError && !isLoading && filtered.length > 0 && (
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-gray-100">
          <button
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage === 1}
            className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed text-xs"
          >
            ‹
          </button>

          {/* Page numbers */}
          {paginationTokens.map((p, i) =>
              p === "..." ? (
                <span
                  key={`ellipsis-${i}`}
                  className="text-gray-400 text-xs px-1"
                >
                  …
                </span>
              ) : (
                <button
                  key={p}
                  onClick={() => goToPage(p as number)}
                  className={`w-7 h-7 flex items-center justify-center rounded border text-xs font-medium transition-colors ${
                    currentPage === p
                      ? "border-blue-500 bg-white text-blue-600"
                      : "border-gray-200 text-gray-500 hover:bg-gray-50"
                  }`}
                >
                  {p}
                </button>
              ),
            )}

          <button
            onClick={() => goToPage(currentPage + 1)}
            disabled={currentPage === totalPages}
            className="w-7 h-7 flex items-center justify-center rounded border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed text-xs"
          >
            ›
          </button>

          {/* Page size selector */}
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="ml-2 h-7 px-2 rounded border border-gray-200 text-xs text-gray-600 bg-white focus:outline-none focus:ring-1 focus:ring-blue-400"
          >
            {PAGE_SIZE_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s} / page
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
