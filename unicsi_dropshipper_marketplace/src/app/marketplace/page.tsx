"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Banner from "@/components/partner/banner";
import TopCategories from "@/components/partner/top-categories";
import ProductsSection from "@/components/partner/product-section";

function MarketplaceHomeContent() {
  const searchParams = useSearchParams();
  const categoryId = searchParams?.get("categoryId") ?? undefined;

  return (
    <>
      <div className="hidden md:block">
        <Banner />
      </div> 
      <TopCategories />
      <ProductsSection categoryId={categoryId} />
    </>
  );
}

export default function MarketplaceHome() {
  return (
    <Suspense fallback={null}>
      <MarketplaceHomeContent />
    </Suspense>
  );
}
