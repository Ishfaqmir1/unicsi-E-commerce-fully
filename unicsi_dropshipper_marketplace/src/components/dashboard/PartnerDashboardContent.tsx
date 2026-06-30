"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronsUpDown,
  Download,
  IndianRupee,
  Info,
  PackageCheck,
  RotateCcw,
  Search,
  Settings2,
  ShoppingBag,
  Store,
  TrendingDown,
  TrendingUp,
  Truck,
  XCircle,
  Minus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { OrderTrendsChart } from "./OrderTrendsChart";
import { MarginPctChart } from "./MarginPctChart";
import { useUser } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import {
  useDropshipperOrderAnalytics,
  resolveOrderAnalyticsRange,
  getPresetOrderAnalyticsRange,
  validateOrderAnalyticsRange,
  computeRoposoStyleKpis,
  type OrderAnalyticsByStatusRow,
  type OrderAnalyticsRangePreset,
  type OrderAnalyticsRangeState,
  type RoposoStyleKpis,
} from "@/hooks/useDropshipperOrderAnalytics";
import { cn } from "@/lib/utils";

/* ─── Constants ──────────────────────────────────────────────────────────── */

type RangeSelectValue = "all" | "7" | "30" | "90" | "custom";

const RANGE_OPTIONS: { value: RangeSelectValue; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "custom", label: "Custom range" },
];

/* ─── Helpers ────────────────────────────────────────────────────────────── */

const formatInr = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n || 0);

function formatRangePill(from: string, to: string) {
  const fmt = (iso: string) =>
    new Date(`${iso}T12:00:00.000Z`).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
    });
  return `${fmt(from)} - ${fmt(to)}`;
}

function shopifyStoreHostname(raw: string | null | undefined): string | null {
  const s = raw?.trim();
  if (!s) return null;
  try {
    const u = /^https?:\/\//i.test(s) ? new URL(s) : new URL(`https://${s}`);
    const h = u.hostname.replace(/^www\./i, "");
    return h || null;
  } catch {
    return s.length > 0 ? s : null;
  }
}

type OrderStatusFilterBucket = "all" | string;
type PaymentMethodFilterBucket = "all" | "cod" | "prepaid";
type OrderStatusFilterOption = { value: string; label: string };

function normalizeOrderStatusKey(orderStatus: string): string {
  const normalized = String(orderStatus ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  return normalized || "UNKNOWN";
}

function formatOrderStatusLabel(orderStatus: string): string {
  const raw = String(orderStatus ?? "").trim();
  if (!raw) return "Unknown";
  return raw
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function orderStatusInBucket(
  orderStatus: string,
  bucket: OrderStatusFilterBucket,
): boolean {
  if (bucket === "all") return true;
  return normalizeOrderStatusKey(orderStatus) === bucket;
}

function paymentMethodInBucket(
  method: string,
  bucket: PaymentMethodFilterBucket,
): boolean {
  const m = (method || "").toUpperCase();
  if (bucket === "all") return true;
  if (bucket === "cod") return m.includes("COD") || m.includes("CASH");
  if (bucket === "prepaid") {
    if (!m) return false;
    return !m.includes("COD") && !m.includes("CASH");
  }
  return true;
}

function aggregateKpisForStatusSlice(
  rows: OrderAnalyticsByStatusRow[],
  marginPctOfGmvFallback: number,
): RoposoStyleKpis {
  const orderCount = rows.reduce((a, r) => a + r.count, 0);
  const gmv = rows.reduce((a, r) => a + r.gmv, 0);
  return computeRoposoStyleKpis(
    { orderCount, gmv, marginPctOfGmv: marginPctOfGmvFallback },
    rows,
  );
}

function paidLikeCount(
  rows: { paymentStatus: string; count: number }[],
): number {
  return rows
    .filter((r) => /paid|verified|complete|proof/i.test(r.paymentStatus))
    .reduce((a, r) => a + r.count, 0);
}

function exportMasterCsv(params: {
  range: { from: string; to: string };
  byStatus: { orderStatus: string; count: number; gmv: number }[];
  topProducts: {
    title: string;
    orderCount: number;
    units: number;
    gmv: number;
  }[];
  bySupplier: {
    supplierName: string;
    orderCount: number;
    units: number;
    gmv: number;
  }[];
  byPaymentMethod: { paymentMethod: string; count: number; gmv: number }[];
}) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines: string[] = [
    esc(`Unicsi analytics ${params.range.from} to ${params.range.to}`),
    "",
    "Order status",
    ["Status", "Orders", "GMV"].map(esc).join(","),
    ...params.byStatus.map((r) =>
      [r.orderStatus, r.count, r.gmv].map(esc).join(","),
    ),
    "",
    "Payment method",
    ["Method", "Orders", "GMV"].map(esc).join(","),
    ...params.byPaymentMethod.map((r) =>
      [r.paymentMethod, r.count, r.gmv].map(esc).join(","),
    ),
    "",
    "Top products",
    ["Title", "Orders", "Units", "GMV"].map(esc).join(","),
    ...params.topProducts.map((r) =>
      [r.title, r.orderCount, r.units, r.gmv].map(esc).join(","),
    ),
    "",
    "Suppliers",
    ["Supplier", "Orders", "Units", "GMV"].map(esc).join(","),
    ...params.bySupplier.map((r) =>
      [r.supplierName, r.orderCount, r.units, r.gmv].map(esc).join(","),
    ),
  ];
  const blob = new Blob([lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `unicsi-analytics-${params.range.from}-${params.range.to}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ─── Enhanced KPI Card ──────────────────────────────────────────────────── */

interface KpiCardConfig {
  title: string;
  value: string;
  subLabel: string;
  subValue: string | number;
  icon: React.ReactNode;
  accent: string;
  iconBg: string;
  pillBg: string;
  pillText: string;
  footnote?: string;
  showInfo?: boolean;
  animDelay?: number;
}

function TrendBadge({ text }: { text?: string }) {
  if (!text) return null;
  const isUp = text.includes("+") || text.toLowerCase().includes("up");
  const isDown = text.includes("-") || text.toLowerCase().includes("down");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none",
        isUp && "bg-emerald-50 text-emerald-700",
        isDown && "bg-red-50 text-red-700",
        !isUp && !isDown && "bg-zinc-100 text-zinc-500",
      )}
    >
      {isUp && <TrendingUp className="h-2.5 w-2.5" />}
      {isDown && <TrendingDown className="h-2.5 w-2.5" />}
      {!isUp && !isDown && <Minus className="h-2.5 w-2.5" />}
      {text}
    </span>
  );
}

function KpiCard({
  title,
  value,
  subLabel,
  subValue,
  icon,
  accent,
  iconBg,
  pillBg,
  pillText,
  footnote,
  showInfo,
  animDelay = 0,
}: KpiCardConfig) {
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      el.style.setProperty(
        "--mx",
        `${((e.clientX - rect.left) / rect.width) * 100}%`,
      );
      el.style.setProperty(
        "--my",
        `${((e.clientY - rect.top) / rect.height) * 100}%`,
      );
    };
    el.addEventListener("mousemove", onMove);
    return () => el.removeEventListener("mousemove", onMove);
  }, []);

  return (
    <div
      ref={cardRef}
      className="kpi-card group"
      style={
        {
          "--accent": accent,
          "--icon-bg": iconBg,
          animationDelay: `${animDelay}ms`,
        } as React.CSSProperties
      }
    >
      {/* Mouse-tracking spotlight */}
      <div className="kpi-spotlight" />

      {/* Top accent bar */}
      <div
        className="absolute inset-x-0 top-0 h-[3px] rounded-t-xl"
        style={{ background: `linear-gradient(90deg, ${accent}, ${accent}55)` }}
      />

      <div className="relative z-10 flex flex-col gap-3 p-4 pt-5">
        {/* Icon + label row */}
        <div className="flex items-start gap-3">
          <div
            className="kpi-icon-wrap flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] transition-all duration-200"
            style={{
              background: iconBg,
              color: accent,
              border: `1px solid ${accent}30`,
            }}
          >
            {icon}
          </div>
          <div className="flex flex-col gap-0.5 pt-0.5">
            <span className="flex items-center gap-1 text-[11.5px] font-medium leading-none text-zinc-500">
              {title}
              {showInfo && (
                <Info className="h-3 w-3 text-zinc-400" aria-hidden />
              )}
            </span>
          </div>
        </div>

        {/* Main value */}
        <p
          className="font-mono text-[22px] font-medium leading-none tracking-tight text-zinc-900"
          style={{ fontVariantNumeric: "tabular-nums" }}
        >
          {value}
        </p>

        {/* Sub-pill */}
        <div
          className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium"
          style={{ background: pillBg, color: pillText }}
        >
          <span className="opacity-70">{subLabel}</span>
          <span className="font-semibold">{subValue}</span>
        </div>

        {/* Footnote / compare hint */}
        {footnote && (
          <p className="text-[10.5px] leading-snug text-zinc-400">{footnote}</p>
        )}
      </div>
    </div>
  );
}

/* ─── CSS injected once ──────────────────────────────────────────────────── */

const KPI_CSS = `
  .kpi-card {
    --mx: 50%; --my: 50%;
    position: relative;
    background: #fff;
    border: 1px solid #e4e4e7;
    border-radius: 16px;
    overflow: hidden;
    opacity: 0;
    transform: translateY(8px);
    animation: kpiReveal 0.38s cubic-bezier(.22,1,.36,1) forwards;
    transition: border-color 0.2s, box-shadow 0.2s, transform 0.2s;
    cursor: default;
  }
  .kpi-card:hover {
    border-color: color-mix(in srgb, var(--accent) 35%, transparent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 10%, transparent),
                0 8px 24px -4px color-mix(in srgb, var(--accent) 18%, transparent);
    transform: translateY(-2px);
  }
  .kpi-card:hover .kpi-icon-wrap {
    background: color-mix(in srgb, var(--accent) 15%, transparent) !important;
  }
  @keyframes kpiReveal {
    to { opacity: 1; transform: translateY(0); }
  }
  .kpi-spotlight {
    pointer-events: none;
    position: absolute;
    inset: 0;
    opacity: 0;
    background: radial-gradient(
      110px circle at var(--mx) var(--my),
      color-mix(in srgb, var(--accent) 10%, transparent),
      transparent 70%
    );
    transition: opacity 0.25s;
    z-index: 0;
  }
  .kpi-card:hover .kpi-spotlight { opacity: 1; }
  .kpi-card p.font-mono { font-family: 'DM Mono', monospace; }
`;

function KpiStyleInjector() {
  useEffect(() => {
    const id = "kpi-card-styles";
    if (document.getElementById(id)) return;
    const style = document.createElement("style");
    style.id = id;
    style.textContent = KPI_CSS;
    document.head.appendChild(style);
    return () => {
      document.getElementById(id)?.remove();
    };
  }, []);
  return null;
}

/* ─── Main Dashboard ─────────────────────────────────────────────────────── */

export default function PartnerDashboardContent() {
  const { data: userRes } = useUser();
  const userShopifyRaw = (
    userRes as { data?: { shopify_store?: string | null } } | undefined
  )?.data?.shopify_store;
  const shouldFetchProfile = !String(userShopifyRaw ?? "").trim();
  const { data: profileRes } = useProfile({
    enabled: shouldFetchProfile,
  });

  const shopifyRaw =
    userShopifyRaw ??
    (profileRes as { data?: { shopify_store?: string | null } } | undefined)
      ?.data?.shopify_store;

  const shopHostname = shopifyStoreHostname(shopifyRaw ?? undefined);

  const [rangeState, setRangeState] = useState<OrderAnalyticsRangeState>({
    kind: "preset",
    days: 30,
  });
  const [draftFrom, setDraftFrom] = useState(
    () => getPresetOrderAnalyticsRange(30).from,
  );
  const [draftTo, setDraftTo] = useState(
    () => getPresetOrderAnalyticsRange(30).to,
  );
  const [customError, setCustomError] = useState<string | null>(null);
  const [comparePrior, setComparePrior] = useState(false);
  const [mainTab, setMainTab] = useState<"overall" | "product">("overall");
  const [orderStatusFilter, setOrderStatusFilter] =
    useState<OrderStatusFilterBucket>("all");
  const [paymentMethodFilter, setPaymentMethodFilter] =
    useState<PaymentMethodFilterBucket>("all");
  const [productFilter, setProductFilter] = useState<string>("all");
  const [rangePickerValue, setRangePickerValue] =
    useState<RangeSelectValue>("30");
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [productSearchQuery, setProductSearchQuery] = useState("");
  const productSearchInputRef = useRef<HTMLInputElement>(null);

  const appliedRange = useMemo(
    () => resolveOrderAnalyticsRange(rangeState),
    [rangeState],
  );
  const isAllTimeSelected = rangeState.kind === "all";

  const selectPreset = (days: OrderAnalyticsRangePreset) => {
    setRangeState({ kind: "preset", days });
    setRangePickerValue(String(days) as RangeSelectValue);
    const r = getPresetOrderAnalyticsRange(days);
    setDraftFrom(r.from);
    setDraftTo(r.to);
    setCustomError(null);
  };

  const selectRangeOption = (value: RangeSelectValue) => {
    setRangePickerValue(value);

    if (value === "all") {
      setRangeState({ kind: "all" });
      setCustomError(null);
      return;
    }

    if (value === "custom") {
      setCustomError(null);
      return;
    }

    selectPreset(Number(value) as OrderAnalyticsRangePreset);
  };

  const applyCustomRange = () => {
    const err = validateOrderAnalyticsRange(draftFrom, draftTo);
    if (err) {
      setCustomError(err);
      return;
    }
    setCustomError(null);
    setRangeState({
      kind: "custom",
      from: draftFrom.trim(),
      to: draftTo.trim(),
    });
    setRangePickerValue("custom");
  };

  useEffect(() => {
    if (isAllTimeSelected && comparePrior) {
      setComparePrior(false);
    }
  }, [isAllTimeSelected, comparePrior]);

  const {
    error,
    range,
    roposoKpis,
    roposoComparisonHints,
    comparisonRangeLabel,
    chartRows,
    byStatus,
    byPaymentMethod,
    byPaymentStatus,
    topProducts,
    bySupplier,
    summary,
    alerts,
    reload,
  } = useDropshipperOrderAnalytics(appliedRange, {
    compare: comparePrior && !isAllTimeSelected,
    allTime: isAllTimeSelected,
  });
  const statusFilterOptions = useMemo<OrderStatusFilterOption[]>(() => {
    const seen = new Set<string>();
    const options: OrderStatusFilterOption[] = [
      { value: "all", label: "All statuses" },
    ];

    for (const row of byStatus) {
      const value = normalizeOrderStatusKey(row.orderStatus);
      if (seen.has(value)) continue;
      seen.add(value);
      options.push({
        value,
        label: formatOrderStatusLabel(row.orderStatus),
      });
    }

    return options;
  }, [byStatus]);

  useEffect(() => {
    if (orderStatusFilter === "all") return;
    const exists = statusFilterOptions.some(
      (option) => option.value === orderStatusFilter,
    );
    if (!exists) {
      setOrderStatusFilter("all");
    }
  }, [orderStatusFilter, statusFilterOptions]);

  const filteredByStatus = useMemo(
    () =>
      byStatus.filter((r) =>
        orderStatusInBucket(r.orderStatus, orderStatusFilter),
      ),
    [byStatus, orderStatusFilter],
  );
  const filteredByPaymentMethod = useMemo(
    () =>
      byPaymentMethod.filter((r) =>
        paymentMethodInBucket(r.paymentMethod, paymentMethodFilter),
      ),
    [byPaymentMethod, paymentMethodFilter],
  );
  const filteredTopProducts = useMemo(
    () =>
      productFilter === "all"
        ? topProducts
        : topProducts.filter((p) => p.productId === productFilter),
    [topProducts, productFilter],
  );
  const productSearchNorm = productSearchQuery.trim().toLowerCase();
  const productOptionsForPicker = useMemo(
    () =>
      !productSearchNorm
        ? topProducts
        : topProducts.filter((p) =>
            p.title.toLowerCase().includes(productSearchNorm),
          ),
    [topProducts, productSearchNorm],
  );
  const productFilterLabel = useMemo(() => {
    if (productFilter === "all") return "All";
    return (
      topProducts.find((x) => x.productId === productFilter)?.title ??
      productFilter
    );
  }, [productFilter, topProducts]);

  const dominantPayment = useMemo(() => {
    if (!filteredByPaymentMethod.length) return { method: "N/A", count: 0 };
    const top = [...filteredByPaymentMethod].sort(
      (a, b) => b.count - a.count,
    )[0];
    return { method: top.paymentMethod, count: top.count };
  }, [filteredByPaymentMethod]);

  const kpi = roposoKpis as RoposoStyleKpis | null;
  const displayKpi = useMemo((): RoposoStyleKpis | null => {
    if (!kpi || !summary) return kpi;
    if (orderStatusFilter === "all") return kpi;
    const rows = byStatus.filter((r) =>
      orderStatusInBucket(r.orderStatus, orderStatusFilter),
    );
    return aggregateKpisForStatusSlice(rows, summary.marginPctOfGmv ?? 0);
  }, [kpi, summary, byStatus, orderStatusFilter]);

  const filtersNeutral =
    orderStatusFilter === "all" &&
    paymentMethodFilter === "all" &&
    productFilter === "all";
  const effectiveCompareHints =
    comparePrior && filtersNeutral ? roposoComparisonHints : undefined;

  /* Build KPI card configs from live data */
  const kpiCards = useMemo((): KpiCardConfig[] => {
    if (!displayKpi) return [];
    return [
      {
        title: "Synced orders",
        value: String(displayKpi.bulkOrders),
        subLabel: displayKpi.inProgress > 0 ? "In progress" : "All caught up",
        subValue: displayKpi.inProgress > 0 ? displayKpi.inProgress : "Done",
        icon: <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.6} />,
        accent: "#6366F1",
        iconBg: "#EEF2FF",
        pillBg: "#EEF2FF",
        pillText: "#4338CA",
        footnote: effectiveCompareHints?.[0],
        animDelay: 0,
      },
      {
        title: "GMV",
        value: formatInr(displayKpi.gmv),
        subLabel: "Margin applied",
        subValue: `${displayKpi.marginPctOfGmv.toFixed(1)}%`,
        icon: <IndianRupee className="h-[18px] w-[18px]" strokeWidth={1.6} />,
        accent: "#0EA5E9",
        iconBg: "#E0F2FE",
        pillBg: "#E0F2FE",
        pillText: "#0369A1",
        footnote: effectiveCompareHints?.[1],
        animDelay: 60,
      },
      {
        title: "Delivered %",
        value: `${displayKpi.deliveredPct.toFixed(1)}%`,
        subLabel: "Orders delivered",
        subValue: displayKpi.deliveredCount,
        icon: <PackageCheck className="h-[18px] w-[18px]" strokeWidth={1.6} />,
        accent: "#10B981",
        iconBg: "#ECFDF5",
        pillBg: "#ECFDF5",
        pillText: "#065F46",
        showInfo: true,
        footnote: effectiveCompareHints?.[2],
        animDelay: 120,
      },
      {
        title: "In transit %",
        value: `${displayKpi.inTransitPct.toFixed(1)}%`,
        subLabel: "Orders in transit",
        subValue: displayKpi.inTransitCount,
        icon: <Truck className="h-[18px] w-[18px]" strokeWidth={1.6} />,
        accent: "#8B5CF6",
        iconBg: "#F5F3FF",
        pillBg: "#F5F3FF",
        pillText: "#6D28D9",
        showInfo: true,
        footnote: effectiveCompareHints?.[3],
        animDelay: 180,
      },
      {
        title: "RTO %",
        value: `${displayKpi.rtoPct.toFixed(1)}%`,
        subLabel: "Orders RTO",
        subValue: displayKpi.rtoCount,
        icon: <RotateCcw className="h-[18px] w-[18px]" strokeWidth={1.6} />,
        accent: "#F59E0B",
        iconBg: "#FFFBEB",
        pillBg: "#FFFBEB",
        pillText: "#92400E",
        showInfo: true,
        footnote: effectiveCompareHints?.[4],
        animDelay: 240,
      },
      {
        title: "Cancelled %",
        value: `${displayKpi.cancelledPct.toFixed(1)}%`,
        subLabel: "Orders cancelled",
        subValue: displayKpi.cancelledCount,
        icon: <XCircle className="h-[18px] w-[18px]" strokeWidth={1.6} />,
        accent: "#EF4444",
        iconBg: "#FEF2F2",
        pillBg: "#FEF2F2",
        pillText: "#991B1B",
        showInfo: true,
        footnote: effectiveCompareHints?.[5],
        animDelay: 300,
      },
    ];
  }, [displayKpi, effectiveCompareHints]);

  return (
    <>
      <KpiStyleInjector />
      <div className="-mx-4 -mt-6 min-h-[calc(100vh-5rem)] bg-zinc-100/90 px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-[1400px] space-y-5">
          {/* ── Page header ── */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">
                Analytics
              </h1>
              <p className="mt-1 max-w-2xl text-sm text-zinc-600">
                Detailed insights for your bulk orders: GMV, platform margin
                share, delivery outcomes, and RTO — for the period you select
                (UTC).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 shadow-sm">
                <Store className="h-4 w-4 shrink-0 text-zinc-500" />
                {shopHostname ? (
                  <span
                    className="max-w-[220px] truncate font-medium text-zinc-900"
                    title={shopHostname}
                  >
                    {shopHostname}
                  </span>
                ) : (
                  <Link
                    href="/marketplace/shopify-store-manager"
                    className="text-xs font-medium text-zinc-900 underline underline-offset-2"
                  >
                    Connect Shopify store
                  </Link>
                )}
              </div>
              <Button
                variant="outline"
                size="icon"
                className="border-zinc-200 bg-white shadow-sm"
                asChild
              >
                <Link href="/marketplace/profile" aria-label="Settings">
                  <Settings2 className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>

          {/* ── Tabs ── */}
          <div className="border-b border-zinc-200">
            <div className="flex gap-8">
              {(["overall", "product"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setMainTab(tab)}
                  className={cn(
                    "border-b-2 pb-2 text-sm font-medium capitalize transition-colors",
                    mainTab === tab
                      ? "border-zinc-900 text-zinc-900"
                      : "border-transparent text-zinc-500 hover:text-zinc-800",
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {mainTab === "overall" ? (
            <>
              {/* ── Filters ── */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-zinc-600">
                    Order Status
                  </Label>
                  <Select
                    value={orderStatusFilter}
                    onValueChange={(v) =>
                      setOrderStatusFilter(v as OrderStatusFilterBucket)
                    }
                  >
                    <SelectTrigger className="h-10 w-full border-zinc-200 bg-white font-semibold text-zinc-900 shadow-sm">
                      <SelectValue placeholder="All statuses" />
                    </SelectTrigger>
                    <SelectContent
                      className="border-zinc-200 bg-white shadow-md"
                      position="popper"
                    >
                      {statusFilterOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-zinc-600">
                    Payment Method
                  </Label>
                  <Select
                    value={paymentMethodFilter}
                    onValueChange={(v) =>
                      setPaymentMethodFilter(v as PaymentMethodFilterBucket)
                    }
                  >
                    <SelectTrigger className="h-10 w-full border-zinc-200 bg-white font-semibold text-zinc-900 shadow-sm">
                      <SelectValue placeholder="All" />
                    </SelectTrigger>
                    <SelectContent
                      className="border-zinc-200 bg-white shadow-md"
                      position="popper"
                    >
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="cod">COD</SelectItem>
                      <SelectItem value="prepaid">Prepaid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-zinc-600">
                    Product Name
                  </Label>
                  <Popover
                    open={productPickerOpen}
                    onOpenChange={(open) => {
                      setProductPickerOpen(open);
                      if (!open) setProductSearchQuery("");
                    }}
                  >
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        role="combobox"
                        aria-expanded={productPickerOpen}
                        className="h-10 w-full justify-between border-zinc-200 bg-white px-3 font-semibold text-zinc-900 shadow-sm hover:bg-white"
                      >
                        <span className="line-clamp-1 min-w-0 flex-1 truncate text-left">
                          {productFilterLabel}
                        </span>
                        <ChevronsUpDown
                          className="ml-2 h-4 w-4 shrink-0 opacity-50"
                          aria-hidden
                        />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent
                      align="start"
                      className="w-[var(--radix-popover-trigger-width)] max-w-[min(100vw-2rem,28rem)] border-zinc-200 p-0 shadow-md"
                      onOpenAutoFocus={(e) => {
                        e.preventDefault();
                        requestAnimationFrame(() =>
                          productSearchInputRef.current?.focus(),
                        );
                      }}
                    >
                      <div className="flex items-center gap-2 border-b border-zinc-200 px-2 py-2">
                        <Search
                          className="h-4 w-4 shrink-0 text-zinc-400"
                          aria-hidden
                        />
                        <Input
                          ref={productSearchInputRef}
                          placeholder="Search products…"
                          value={productSearchQuery}
                          onChange={(e) =>
                            setProductSearchQuery(e.target.value)
                          }
                          className="h-8 border-0 bg-transparent shadow-none focus-visible:ring-0"
                          autoComplete="off"
                        />
                      </div>
                      <div className="max-h-60 overflow-y-auto p-1">
                        <button
                          type="button"
                          className={cn(
                            "flex w-full rounded-sm px-2 py-1.5 text-left text-sm text-zinc-900",
                            productFilter === "all"
                              ? "bg-zinc-100 font-medium"
                              : "hover:bg-zinc-50",
                          )}
                          onClick={() => {
                            setProductFilter("all");
                            setProductPickerOpen(false);
                          }}
                        >
                          All
                        </button>
                        {productOptionsForPicker.length === 0 ? (
                          <p className="px-2 py-3 text-center text-xs text-zinc-500">
                            No products match your search
                          </p>
                        ) : (
                          productOptionsForPicker.map((p) => (
                            <button
                              key={p.productId}
                              type="button"
                              className={cn(
                                "flex w-full rounded-sm px-2 py-1.5 text-left text-sm text-zinc-900",
                                productFilter === p.productId
                                  ? "bg-zinc-100 font-medium"
                                  : "hover:bg-zinc-50",
                              )}
                              onClick={() => {
                                setProductFilter(p.productId);
                                setProductPickerOpen(false);
                              }}
                            >
                              <span className="line-clamp-2">{p.title}</span>
                            </button>
                          ))
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>

              <p className="text-xs italic leading-relaxed text-zinc-500">
                All metrics are based on platform bulk orders only. Date range
                denotes the order creation period (UTC).
              </p>

              <Card className="border-zinc-200 bg-white shadow-sm">
                <CardContent className="space-y-3 p-3">
                  <div className="grid gap-3 md:grid-cols-[minmax(180px,220px)_1fr]">
                    <div className="space-y-1">
                      <Label className="text-xs font-medium text-zinc-600">
                        Date Window
                      </Label>
                      <Select
                        value={rangePickerValue}
                        onValueChange={(v) =>
                          selectRangeOption(v as RangeSelectValue)
                        }
                      >
                        <SelectTrigger className="h-9 border-zinc-200 bg-white text-xs font-semibold text-zinc-900 shadow-sm">
                          <SelectValue placeholder="Select range" />
                        </SelectTrigger>
                        <SelectContent className="border-zinc-200 bg-white shadow-md">
                          {RANGE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-medium text-zinc-600">
                        Active Range
                      </Label>
                      <div className="flex min-h-9 items-center rounded-md border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-700">
                        {formatRangePill(range.from, range.to)} (UTC)
                      </div>
                    </div>
                  </div>

                  {rangePickerValue === "custom" && (
                    <div className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-2">
                      <CalendarDays className="h-4 w-4 text-zinc-500" />
                      <input
                        type="date"
                        className="h-8 min-w-0 w-[130px] rounded border border-zinc-200 bg-white px-2 text-xs text-zinc-800 outline-none"
                        value={draftFrom}
                        onChange={(e) => setDraftFrom(e.target.value)}
                      />
                      <span className="text-zinc-400">to</span>
                      <input
                        type="date"
                        className="h-8 min-w-0 w-[130px] rounded border border-zinc-200 bg-white px-2 text-xs text-zinc-800 outline-none"
                        value={draftTo}
                        onChange={(e) => setDraftTo(e.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        className="h-8 text-xs"
                        onClick={applyCustomRange}
                      >
                        Apply Range
                      </Button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      className={cn(
                        "flex items-center gap-2 text-xs text-zinc-600",
                        isAllTimeSelected && "cursor-not-allowed opacity-60",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-zinc-300"
                        checked={comparePrior}
                        onChange={(e) => setComparePrior(e.target.checked)}
                        disabled={isAllTimeSelected}
                      />
                      Compare prior
                    </label>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 border-zinc-200 bg-white text-xs"
                      disabled={!summary}
                      onClick={() =>
                        summary &&
                        exportMasterCsv({
                          range,
                          byStatus,
                          topProducts,
                          bySupplier,
                          byPaymentMethod,
                        })
                      }
                    >
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      Export master data
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {customError && (
                <p className="text-xs text-red-600">{customError}</p>
              )}
              {comparePrior && comparisonRangeLabel && (
                <p className="text-xs italic text-zinc-500">
                  Prior window (comparison): {comparisonRangeLabel} UTC
                </p>
              )}

              {/* ── Error / alerts ── */}
              {error && (
                <Card className="border-red-200 bg-red-50">
                  <CardContent className="pt-6">
                    <p className="text-sm text-red-800">{error}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => void reload()}
                    >
                      Retry
                    </Button>
                  </CardContent>
                </Card>
              )}
              {alerts.length > 0 && (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-sm text-amber-950">
                  {alerts.map((a, i) => (
                    <p key={i}>
                      <span className="font-medium">{a.title}:</span>{" "}
                      {a.description}
                    </p>
                  ))}
                </div>
              )}

              {/* ── Enhanced KPI Cards ── */}
              {displayKpi && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {kpiCards.map((card) => (
                    <KpiCard key={card.title} {...card} />
                  ))}
                </div>
              )}

              {/* ── Charts ── */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card className="border-zinc-200 bg-white shadow-sm">
                  <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                    <div>
                      <CardTitle className="text-base font-semibold text-zinc-900">
                        Orders & GMV
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Daily trend in this range
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <OrderTrendsChart
                      data={chartRows}
                      legendOrderCount={summary?.orderCount}
                      legendGmv={summary?.gmv}
                    />
                  </CardContent>
                </Card>
                <Card className="border-zinc-200 bg-white shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base font-semibold text-zinc-900">
                      Platform margin %
                    </CardTitle>
                    <CardDescription className="text-xs">
                      As a share of GMV by day
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <MarginPctChart
                      data={chartRows}
                      periodMarginPct={summary?.marginPctOfGmv ?? 0}
                    />
                  </CardContent>
                </Card>
              </div>

              {/* ── Payment summary cards ── */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Card className="border-zinc-200 bg-white shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold text-zinc-900">
                      Orders by payment mode
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-3xl font-semibold text-zinc-900">
                      {filteredByPaymentMethod.reduce((a, r) => a + r.count, 0)}
                    </p>
                    <p className="mt-2 text-xs text-zinc-500">
                      Top: {dominantPayment.method} ({dominantPayment.count})
                    </p>
                  </CardContent>
                </Card>
                <Card className="border-zinc-200 bg-white shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold text-zinc-900">
                      Orders by payment status
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-3xl font-semibold text-zinc-900">
                      {paidLikeCount(byPaymentStatus)}
                    </p>
                    <p className="mt-2 text-xs text-zinc-500">
                      Paid / proof / verified-like statuses
                    </p>
                  </CardContent>
                </Card>
                <Card className="border-zinc-200 bg-white shadow-sm">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-semibold text-zinc-900">
                      Delivered orders
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-3xl font-semibold text-zinc-900">
                      {displayKpi?.deliveredCount ?? 0}
                    </p>
                    <p className="mt-2 text-xs text-zinc-500">
                      In selected date range
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* ── Orders by status table ── */}
              <Card className="border-zinc-200 bg-white shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold text-zinc-900">
                    Orders by status
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Filtered view (order status filter above)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {filteredByStatus.length === 0 ? (
                    <p className="text-sm text-zinc-500">
                      No rows for this filter.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-md border border-zinc-200">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium text-zinc-600">
                            <th className="px-3 py-2">Status</th>
                            <th className="px-3 py-2 text-right">Orders</th>
                            <th className="px-3 py-2 text-right">GMV</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredByStatus.map((row) => (
                            <tr
                              key={row.orderStatus}
                              className="border-b border-zinc-100"
                            >
                              <td className="px-3 py-2 text-zinc-900">
                                {row.orderStatus}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-zinc-800">
                                {row.count}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-zinc-800">
                                {formatInr(row.gmv)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          ) : (
            /* ── Product tab ── */
            <div className="space-y-4">
              <p className="text-sm text-zinc-600">
                Product-level performance for the same date range. Choose a
                product under <span className="font-medium">Product Name</span>{" "}
                on the Overall tab to focus one SKU.
              </p>
              <Card className="border-zinc-200 bg-white shadow-sm">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base font-semibold text-zinc-900">
                      Product analysis
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Showing {filteredTopProducts.length} of{" "}
                      {topProducts.length} products
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    disabled={!summary}
                    onClick={() =>
                      summary &&
                      exportMasterCsv({
                        range,
                        byStatus,
                        topProducts,
                        bySupplier,
                        byPaymentMethod,
                      })
                    }
                  >
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                    Export
                  </Button>
                </CardHeader>
                <CardContent>
                  {filteredTopProducts.length === 0 ? (
                    <p className="py-12 text-center text-sm text-zinc-500">
                      No records found.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-md border border-zinc-200">
                      <table className="w-full min-w-[640px] text-sm">
                        <thead>
                          <tr className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium text-zinc-600">
                            <th className="px-3 py-2">Product</th>
                            <th className="px-3 py-2 text-right">Orders</th>
                            <th className="px-3 py-2 text-right">Units</th>
                            <th className="px-3 py-2 text-right">GMV</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredTopProducts.map((row) => (
                            <tr
                              key={row.productId}
                              className="border-b border-zinc-100"
                            >
                              <td
                                className="max-w-[240px] truncate px-3 py-2 text-zinc-900"
                                title={row.title}
                              >
                                {row.title}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {row.orderCount}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {row.units}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatInr(row.gmv)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="border-zinc-200 bg-white shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-semibold text-zinc-900">
                    By supplier
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Share of GMV by supplier
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {bySupplier.length === 0 ? (
                    <p className="text-sm text-zinc-500">
                      No supplier breakdown.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-md border border-zinc-200">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium text-zinc-600">
                            <th className="px-3 py-2">Supplier</th>
                            <th className="px-3 py-2 text-right">Orders</th>
                            <th className="px-3 py-2 text-right">Units</th>
                            <th className="px-3 py-2 text-right">GMV</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bySupplier.map((row) => (
                            <tr
                              key={row.supplierId}
                              className="border-b border-zinc-100"
                            >
                              <td className="px-3 py-2 text-zinc-900">
                                {row.supplierName}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {row.orderCount}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {row.units}
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {formatInr(row.gmv)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

