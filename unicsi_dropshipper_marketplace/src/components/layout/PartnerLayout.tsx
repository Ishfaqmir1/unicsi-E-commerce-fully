"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { PartnerSidebar } from "./PartnerSidebar";
import { PartnerHeader } from "./PartnerHeader";
import { BottomNav } from "./BottomNav";
import { useUser } from "@/hooks/useAuth";
import { DropshipperKycPopup } from "./DropshipperKycPopup";
import {
  MARKETPLACE_HOT_ROUTES,
  warmMarketplaceApiCache,
} from "@/lib/marketplace-prefetch";

export function PartnerLayout({ children }: { children: React.ReactNode }) {
  const { data: user } = useUser();
  const [isMobileOpen, setIsMobileOpen] = React.useState(false);
  const router = useRouter();

  React.useEffect(() => {
    let cancelled = false;
    let timeoutId: number | null = null;
    let idleId: number | null = null;

    // First-click routes should be warm as early as possible.
    MARKETPLACE_HOT_ROUTES.slice(0, 5).forEach((href) => {
      router.prefetch(href);
    });

    const runBackgroundWarmup = () => {
      if (cancelled) return;

      MARKETPLACE_HOT_ROUTES.slice(5).forEach((href) => {
        router.prefetch(href);
      });

      void warmMarketplaceApiCache({
        cacheTtlMs: 3 * 60 * 1000,
        onlyCritical: true,
        concurrency: 4,
        delayBetweenBatchesMs: 0,
      }).then(() => {
        if (cancelled) return;

        return warmMarketplaceApiCache({
          cacheTtlMs: 3 * 60 * 1000,
          concurrency: 3,
          delayBetweenBatchesMs: 40,
        });
      }).catch(() => undefined);
    };

    const win = window as Window & {
      requestIdleCallback?: (
        callback: (deadline: {
          didTimeout: boolean;
          timeRemaining: () => number;
        }) => void,
        options?: { timeout: number },
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(runBackgroundWarmup, {
        timeout: 1200,
      });
    } else {
      timeoutId = window.setTimeout(runBackgroundWarmup, 120);
    }

    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
    };
  }, [router]);

  return (
    <div className="flex h-screen bg-background">
      <PartnerSidebar
        isMobileOpen={isMobileOpen}
        setIsMobileOpen={setIsMobileOpen}
      />

      {isMobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      <div className="flex flex-1 flex-col overflow-hidden">
        <PartnerHeader onMenuClick={() => setIsMobileOpen(true)} />
        <DropshipperKycPopup enabled={Boolean(user?.data?.role === "RESELLER")} />

        <main className="flex-1 overflow-y-auto pb-4 lg:pb-2">
          <div className="p-2">{children}</div>
        </main>
      </div>

      <BottomNav onMenuClick={() => setIsMobileOpen(true)} />
    </div>
  );
}
