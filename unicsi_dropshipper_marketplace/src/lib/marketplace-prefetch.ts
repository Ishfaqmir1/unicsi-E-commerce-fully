"use client";

import { apiClient } from "@/lib/api-client";

export const MARKETPLACE_HOT_ROUTES = [
  "/marketplace",
  "/marketplace/dashboard/analytics/overview",
  "/marketplace/order/manage",
  "/marketplace/manage-ndr",
  "/marketplace/manage-products/pushedToShopify",
  "/marketplace/hands-a-product",
  "/marketplace/reports",
  "/marketplace/payments",
  "/marketplace/shopify-store-manager",
  "/marketplace/profile",
  "/marketplace/change-password",
];

const buildOrderAnalyticsOverviewEndpoint = () => {
  const { from, to } = getPresetOrderAnalyticsRange(30);
  const analyticsQs = new URLSearchParams({ from, to }).toString();
  return `dropshipper/analytics/orders-overview?${analyticsQs}`;
};

const buildCriticalWarmEndpoints = () => {
  return [
    "auth/me",
    "categories",
    "dropshipper/products?page=1&limit=20",
    "dropshipper/shopify/orders?page=1&limit=20",
    "dropshipper/shopify/product-history",
    "dropshipper/shopify/access-token",
    "dropshipper/wallet/balance",
    buildOrderAnalyticsOverviewEndpoint(),
  ];
};

const buildSecondaryWarmEndpoints = () => {
  return [
    "dropshipper/wallet/transactions",
    "dropshipper/wallet/settlements",
    "dropshipper/reports/overview",
    "dropshipper/reports/sales?group_by=day",
    "dropshipper/reports/top-products",
    buildOrderAnalyticsOverviewEndpoint(),
  ];
};

type NavigatorConnectionLike = {
  saveData?: boolean;
  effectiveType?: string;
};

type NavigatorWithConnection = Navigator & {
  connection?: NavigatorConnectionLike;
};

const isSlowConnection = () => {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as NavigatorWithConnection).connection;
  if (!connection) return false;

  const effectiveType = String(connection.effectiveType || "").toLowerCase();
  return (
    connection.saveData === true ||
    effectiveType === "slow-2g" ||
    effectiveType === "2g"
  );
};

const delay = (ms: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function splitIntoChunks<T>(items: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

async function warmEndpointBatch(
  endpoints: string[],
  options: {
    cacheTtlMs: number;
    concurrency: number;
    delayBetweenBatchesMs: number;
  },
) {
  const batches = splitIntoChunks(endpoints, options.concurrency);

  for (const batch of batches) {
    await Promise.all(
      batch.map(async (endpoint) => {
        try {
          await apiClient.get(endpoint, {
            cache: true,
            cacheTtlMs: options.cacheTtlMs,
            silent: true,
          });
        } catch {
          // Best-effort warmup.
        }
      }),
    );

    if (options.delayBetweenBatchesMs > 0) {
      await delay(options.delayBetweenBatchesMs);
    }
  }
}

function utcTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function startDateForPreset(endStr: string, days: number) {
  const end = new Date(`${endStr}T00:00:00.000Z`);
  end.setUTCDate(end.getUTCDate() - (days - 1));
  return end.toISOString().slice(0, 10);
}

function getPresetOrderAnalyticsRange(days: number) {
  const to = utcTodayStr();
  const from = startDateForPreset(to, days);
  return { from, to };
}

export async function warmMarketplaceApiCache(options?: {
  cacheTtlMs?: number;
  onlyCritical?: boolean;
  concurrency?: number;
  delayBetweenBatchesMs?: number;
}) {
  const cacheTtlMs = Math.max(30_000, options?.cacheTtlMs ?? 120_000);
  const delayBetweenBatchesMs = Math.max(
    0,
    options?.delayBetweenBatchesMs ?? 50,
  );
  const concurrency = Number.isFinite(options?.concurrency)
    ? Math.max(1, Math.min(8, Number(options?.concurrency)))
    : 3;

  await warmEndpointBatch(buildCriticalWarmEndpoints(), {
    cacheTtlMs,
    concurrency,
    delayBetweenBatchesMs,
  });

  if (options?.onlyCritical || isSlowConnection()) {
    return;
  }

  await warmEndpointBatch(buildSecondaryWarmEndpoints(), {
    cacheTtlMs,
    concurrency: Math.max(1, concurrency - 1),
    delayBetweenBatchesMs,
  });
}
