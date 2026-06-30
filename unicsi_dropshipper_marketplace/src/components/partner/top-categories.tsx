"use client";

import { useEffect, useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { listCategories, type Category } from "@/lib/api/categories";

export default function TopCategories() {
  const router = useRouter();

  const { data: rawCategories = [] } = useQuery({
    queryKey: ["marketplace-top-categories"],
    queryFn: () => listCategories(),
  });

  const categories = useMemo(() => {
    const activeTopLevel = rawCategories
      .filter((c) => c.is_active && c.parent_id == null)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    const featuredTopLevel = activeTopLevel.filter((c) => c.is_featured);
    const resolved = featuredTopLevel.length > 0 ? featuredTopLevel : activeTopLevel;

    return resolved.slice(0, 20);
  }, [rawCategories]);

  useEffect(() => {
    categories.slice(0, 10).forEach((category) => {
      router.prefetch(`/marketplace/category/${category.id}`);
    });
  }, [categories, router]);

  const scroll = (direction: "left" | "right") => {
    const container = document.getElementById("category-scroll");
    if (!container) return;

    container.scrollBy({
      left: direction === "left" ? -300 : 300,
      behavior: "smooth",
    });
  };

  const handleCategoryClick = (category: Category) => {
    router.push(
      `/marketplace/category/${category.id}?name=${encodeURIComponent(category.name)}`,
    );
  };

  if (categories.length === 0) return null;

  return (
    <div className="mx-auto mb-12 w-full pl-6 pr-4 sm:pl-8 sm:pr-6">
      <div className="relative mb-6 flex items-center justify-center">
        <h2 className="text-center text-2xl font-bold text-slate-900">Top Categories</h2>
        <div className="absolute right-0 flex gap-2">
          <button
            onClick={() => scroll("left")}
            className="rounded-full p-2 hover:bg-slate-100"
          >
            <ChevronLeft className="h-5 w-5 text-slate-600" />
          </button>
          <button
            onClick={() => scroll("right")}
            className="rounded-full p-2 hover:bg-slate-100"
          >
            <ChevronRight className="h-5 w-5 text-slate-600" />
          </button>
        </div>
      </div>

      <div className="relative">
        <div id="category-scroll" className="hide-scrollbar flex gap-8 overflow-x-auto pb-4">
          {categories.map((category) => (
            <div
              key={category.id}
              role="button"
              tabIndex={0}
              onClick={() => handleCategoryClick(category)}
              onMouseEnter={() => router.prefetch(`/marketplace/category/${category.id}`)}
              onKeyDown={(e) => e.key === "Enter" && handleCategoryClick(category)}
              className="group w-36 shrink-0 cursor-pointer text-center"
            >
              <div className="flex h-52 cursor-pointer flex-col rounded-3xl bg-white p-4 shadow-sm transition-all duration-300 hover:shadow-lg">
                <div className="overflow-hidden rounded-2xl">
                  <img
                    src={category.image_url || "/images/placeholder-category.jpg"}
                    alt={category.name}
                    className="h-28 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src =
                        "https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=400&h=280&fit=crop";
                    }}
                  />
                </div>
                <p className="mt-4 line-clamp-2 flex h-12 items-center justify-center text-sm font-semibold leading-5 text-gray-800 transition-colors group-hover:text-teal-600">
                  {category.name}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
