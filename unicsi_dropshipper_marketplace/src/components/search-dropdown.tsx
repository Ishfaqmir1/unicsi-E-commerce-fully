// components/search-dropdown.tsx
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Loader2, Search, X } from "lucide-react";
import { useGetAllProducts } from "@/hooks/marketplace/useProduct";

type SearchResult = {
  id: string;
  name: string;
  price: number;
  image: string;
  category?: string;
  sku: string;
};

export function SearchDropdown() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useGetAllProducts(1, 100);

  const rawProducts = useMemo(
    () => (Array.isArray((data as any)?.data) ? (data as any).data : []),
    [data]
  );

  // Filter products based on query
  useEffect(() => {
    const q = query.toLowerCase().trim();
    if (!q) {
      setResults([]);
      setOpen(false);
      return;
    }

    const filtered: SearchResult[] = rawProducts
      .filter((p: any) => {
        const title = p.title?.toLowerCase() ?? "";
        const sku = p.variants?.[0]?.sku?.toLowerCase() ?? "";
        const category = p.category_name?.toLowerCase() ?? "";
        return title.includes(q) || sku.includes(q) || category.includes(q);
      })
      .slice(0, 6) // max 6 suggestions
      .map((p: any) => ({
        id: p.product_id,
        name: p.title,
        price: Number(p.variants?.[0]?.price ?? 0),
        image: p.images?.[0]?.image_url ?? "/placeholder.png",
        category: p.category_name ?? "",
        sku: p.variants?.[0]?.sku ?? "",
      }));

    setResults(filtered);
    setOpen(filtered.length > 0);
  }, [query, rawProducts]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleSelect = (id: string) => {
    setOpen(false);
    setQuery("");
    router.push(`/marketplace/product/${id}`);
  };

  const handleClear = () => {
    setQuery("");
    setResults([]);
    setOpen(false);
    inputRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Input */}
      <div className="relative flex items-center">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => results.length > 0 && setOpen(true)}
          placeholder="Search products..."
          className="w-full pl-10 pr-10 py-2 text-sm rounded-lg border border-border bg-input 
                     placeholder:text-muted-foreground focus:outline-none focus:ring-2 
                     focus:ring-ring transition"
        />
        {query && (
          <button
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Dropdown */}
      {open && (
        <div
          className="absolute top-[calc(100%+8px)] left-0 w-full min-w-[360px] bg-white 
                     rounded-xl border border-slate-200 shadow-xl z-50 overflow-hidden"
        >
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            </div>
          ) : (
            <ul>
              {results.map((product, i) => (
                <li key={product.id}>
                  <button
                    onClick={() => handleSelect(product.id)}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 
                               transition text-left group"
                  >
                    {/* Thumbnail */}
                    <div className="w-12 h-12 rounded-lg border border-slate-100 overflow-hidden flex-shrink-0 bg-slate-50">
                      <img
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-cover"
                        onError={(e) =>
                          ((e.target as HTMLImageElement).src =
                            "/placeholder.png")
                        }
                      />
                    </div>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate group-hover:text-teal-600 transition">
                        {product.name}
                      </p>
                      {product.category && (
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {product.category}
                        </p>
                      )}
                      <p className="text-sm font-semibold text-slate-700 mt-0.5">
                        ₹{product.price}
                      </p>
                    </div>
                  </button>

                  {/* Divider (skip last) */}
                  {i < results.length - 1 && (
                    <div className="mx-4 border-t border-slate-100" />
                  )}
                </li>
              ))}

              {/* View all results */}
              <div className="border-t border-slate-100">
                <button
                  onClick={() => {
                    setOpen(false);
                    router.push(`/marketplace?q=${encodeURIComponent(query)}`);
                  }}
                  className="w-full text-center text-sm text-teal-600 font-medium py-3 
                             hover:bg-slate-50 transition"
                >
                  See all results for "{query}"
                </button>
              </div>
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
