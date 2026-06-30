"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Power,
  RefreshCcw,
  Store,
  RotateCcw,
  Search,
  Filter,
  ChevronDown,
  Calendar,
} from "lucide-react";
import { useSyncOrders } from "@/hooks/useSyncOrders";
import {
  useUnregisterShopifyWebhooks,
  useRegisterShopifyWebhooks,
} from "@/hooks/useUnregisterShopifyWebhooks";
import {
  usegetAllShopifyOrders,
  useConfirmShopifyOrder,
  useSyncConfirmedOrders,
  useShopifyAccessToken,
  type ShopifyAccessTokenItem,
} from "@/hooks/marketplace/useProduct";
import { ToastContainer, toast } from "react-toastify";

type PanelTab = "orders" | "webhooks" | "setup";

type StatusTab =
  | "All"
  | "Pending"
  | "Confirmed"
  | "In Processing"
  | "Delivered"
  | "Cancelled"
  | "Refunded"
  | "Hold";

const STATUS_TABS: StatusTab[] = [
  "All",
  "Pending",
  "Confirmed",
  "In Processing",
  "Delivered",
  "Cancelled",
  "Refunded",
  "Hold",
];

const STATUS_TAB_MATCH: Record<StatusTab, string[]> = {
  All: [],
  Pending: ["Pending"],
  Confirmed: ["Confirmed", "Shipped"],
  "In Processing": ["In Processing", "In Transit"],
  Delivered: ["Delivered", "Closed"],
  Cancelled: ["Cancelled"],
  Refunded: ["Refunded"],
  Hold: ["Hold"],
};

type OrderRow = {
  id: string;
  dbId: string;
  shopifyId: string;
  date: string;
  time: string;
  customer: string;
  customerCity: string;
  contact: string;
  product: string;
  sku: string;
  productImage: string | null;
  amount: string;
  amountValue: number;
  margin: string;
  marginValue: number;
  shipping: string;
  payment: string;
  status:
    | "Pending"
    | "Confirmed"
    | "In Processing"
    | "Delivered"
    | "Cancelled"
    | "Refunded"
    | "Hold"
    | "FAILED_TO_SYNC";
  statusDate: string;
  trackingNumber: string;
  trackingUrl: string;
  trackingCarrier: string;
  billingAddress: {
    name: string;
    city: string;
    address1: string;
  } | null;
};

type WebhookRow = {
  topic: string;
  endpoint: string;
  registered: boolean;
};

type SetupStep = {
  id: string;
  title: string;
  description: string;
  cta?: string;
};

const tabs: Array<{ value: PanelTab; label: string }> = [
  { value: "orders", label: "Orders" },
];

const orderStatusOptions = [
  "All statuses",
  "Pending",
  "Confirmed",
  "In Processing",
  "Delivered",
  "Cancelled",
  "Refunded",
  "FAILED_TO_SYNC",
] as const;

const initialWebhooks: WebhookRow[] = [
  {
    topic: "orders/create",
    endpoint: "/api/dropshipper/shopify/webhook/orders",
    registered: true,
  },
  {
    topic: "orders/updated",
    endpoint: "/api/dropshipper/shopify/webhook/orders",
    registered: true,
  },
  {
    topic: "orders/paid",
    endpoint: "/api/dropshipper/shopify/webhook/orders",
    registered: false,
  },
  {
    topic: "orders/cancelled",
    endpoint: "/api/dropshipper/shopify/webhook/orders",
    registered: true,
  },
  {
    topic: "orders/fulfilled",
    endpoint: "/api/dropshipper/shopify/webhook/orders",
    registered: true,
  },
];

const setupSteps: SetupStep[] = [
  {
    id: "1",
    title: "Register webhook on Shopify",
    description:
      "POST to Shopify Admin API with your backend URL as the address. Done once per shop.",
    cta: "View Postman request",
  },
  {
    id: "2",
    title: "Backend receives order payload",
    description:
      "Your endpoint at /webhook/orders processes the JSON Shopify sends on each order event.",
    cta: "View handler code",
  },
  {
    id: "3",
    title: "Orders saved to your database",
    description:
      "Backend upserts the order using shopify_order_id as the unique key to avoid duplicates.",
  },
  {
    id: "4",
    title: "Orders appear in this panel",
    description:
      "The order list queries your DB - no Shopify API call needed at read time.",
  },
  {
    id: "5",
    title: "Enable fulfillment webhook (optional)",
    description:
      "Register orders/fulfilled to auto-update status when you mark an order shipped.",
    cta: "Register now",
  },
];

const formatInr = (value: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);

const normalizeStatus = (value: unknown): OrderRow["status"] => {
  const n = String(value ?? "")
    .trim()
    .toLowerCase();
  if (n.includes("failed") || n.includes("sync")) return "FAILED_TO_SYNC";
  if (n === "hold") return "Hold";
  if (n.includes("refund")) return "Refunded";
  if (n.includes("cancel")) return "Cancelled";
  if (n.includes("deliver") || n.includes("closed") || n.includes("close"))
    return "Delivered";
  if (
    n.includes("in_transit") ||
    n.includes("in transit") ||
    n.includes("process") ||
    n.includes("dispatch")
  )
    return "In Processing";
  if (n.includes("ship") || n.includes("fulfill") || n.includes("confirm"))
    return "Confirmed";
  return "Pending";
};

const extractOrderArray = (payload: any): any[] => {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  if (Array.isArray(payload.orders)) return payload.orders;
  if (Array.isArray(payload.rows)) return payload.rows;
  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && Array.isArray(payload.data.orders))
    return payload.data.orders;
  if (payload.data && Array.isArray(payload.data.rows))
    return payload.data.rows;
  if (payload.data && Array.isArray(payload.data.data))
    return payload.data.data;
  return [];
};

const normalizeApiOrders = (payload: any): OrderRow[] => {
  const rows = extractOrderArray(payload);
  return rows.map((row: any, index: number) => {
    // ── Customer name ────────────────────────────────────────────────────
    const customerFirst = String(
      row?.customer_first_name ?? row?.customer?.first_name ?? "",
    ).trim();
    const customerLast = String(
      row?.customer_last_name ?? row?.customer?.last_name ?? "",
    ).trim();
    const customerName = `${customerFirst} ${customerLast}`.trim();
    const customer =
      customerName ||
      String(row?.customer_name ?? row?.customer?.name ?? "Unknown Customer");

    // ── Shipping address ─────────────────────────────────────────────────
    const shippingAddr =
      row?.shipping_address ?? row?.customer?.default_address ?? {};
    const city = String(shippingAddr?.city ?? row?.city ?? "");
    const province = String(
      shippingAddr?.province ?? shippingAddr?.state ?? row?.state ?? "",
    );
    const customerCity = [city, province].filter(Boolean).join(", ") || "—";

    // ── Billing address ───────────────────────────────────────────────────
    const billingAddrRaw = row?.billing_address ?? null;
    const billingAddress = billingAddrRaw
      ? {
          name: String(billingAddrRaw?.name ?? ""),
          city: String(billingAddrRaw?.city ?? ""),
          address1: String(billingAddrRaw?.address1 ?? ""),
        }
      : null;

    // ── Contact ──────────────────────────────────────────────────────────
    const contact = String(
      row?.customer_phone ??
        row?.customer_email ??
        row?.customer?.phone ??
        row?.customer?.email ??
        row?.email ??
        row?.phone ??
        "-",
    );

    // ── Product — prefer items_json over line_items ───────────────────────
    const itemsJson = Array.isArray(row?.items_json) ? row.items_json : [];
    const lineItems = Array.isArray(row?.line_items) ? row.line_items : [];
    const firstItem = itemsJson[0] ?? lineItems[0] ?? null;

    const product = String(
      firstItem?.title ??
        row?.product_name ??
        row?.product ??
        "Unknown Product",
    );
    const sku = String(firstItem?.sku ?? row?.sku ?? "");

    // ── Product image ─────────────────────────────────────────────────────
    const productImage =
      String(
        firstItem?.image ??
          firstItem?.image_url ??
          firstItem?.featured_image ??
          firstItem?.product_image ??
          row?.product_image ??
          row?.image ??
          "",
      ) || null;

    // ── Amounts ──────────────────────────────────────────────────────────
    const amountValue = Number(
      row?.total_price ??
        row?.amount ??
        row?.total_amount ??
        row?.total ??
        row?.price ??
        0,
    );
    const marginValue = Number(
      row?.margin ?? row?.selling_price ?? row?.sp ?? amountValue,
    );
    const shippingValue = Number(
      row?.shipping_price ??
        row?.shipping_charges ??
        (Array.isArray(row?.shipping_lines)
          ? row.shipping_lines[0]?.price
          : 0) ??
        0,
    );

    // ── Payment ──────────────────────────────────────────────────────────
    const paymentRaw = String(
      row?.payment_method ??
        row?.financial_status ??
        row?.gateway ??
        row?.payment ??
        "COD",
    );
    const payment =
      paymentRaw.toLowerCase().includes("cod") ||
      paymentRaw.toLowerCase().includes("cash")
        ? "COD"
        : "Prepaid";

    // ── IDs ──────────────────────────────────────────────────────────────
    const shopifyId = String(
      row?.shopify_order_number ??
        row?.order_number ??
        row?.shopify_order_id ??
        row?.id ??
        index + 1000,
    );

    const orderNumber = String(
      row?.shopify_order_id ??
        row?.shopify_order_name ??
        row?.name ??
        row?.order_number ??
        row?.id ??
        index + 1,
    );
    const orderName = String(
      row?.shopify_order_name ??
        row?.name ??
        row?.order_number ??
        row?.id ??
        row?.shopify_order_id ??
        index + 1,
    );
    const id = orderNumber.startsWith("#") ? orderNumber : `#${orderNumber}`;
    const dbId = String(row?.order_id ?? row?.id ?? "");

    // ── Dates ────────────────────────────────────────────────────────────
    const dateSource =
      row?.created_at ?? row?.order_date ?? row?.createdAt ?? row?.date;
    const dateObj = dateSource ? new Date(dateSource) : null;
    const formattedDate = dateObj
      ? dateObj.toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })
      : "-";
    const formattedTime = dateObj
      ? dateObj.toLocaleTimeString("en-IN", {
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        })
      : "";

    // ── Status ───────────────────────────────────────────────────────────
    const status = normalizeStatus(
      row?.dropshipper_order_status ??
        row?.status ??
        row?.fulfillment_status ??
        row?.financial_status,
    );
    const statusDate = [formattedDate, formattedTime].filter(Boolean).join(" ");

    return {
      id,
      dbId,
      shopifyId,
      date: formattedDate,
      time: formattedTime,
      customer,
      customerCity,
      contact,
      product,
      sku,
      productImage,
      amount: `₹${formatInr(amountValue)}`,
      amountValue,
      margin: `₹${formatInr(marginValue)}`,
      marginValue,
      shipping: shippingValue > 0 ? `+₹${formatInr(shippingValue)} ship` : "-",
      payment,
      status,
      statusDate,
      trackingNumber: String(row?.tracking_number ?? ""),
      trackingUrl: String(row?.tracking_url ?? ""),
      trackingCarrier: String(row?.tracking_carrier ?? ""),
      billingAddress,
    } as OrderRow;
  });
};

function OrderStatusBadge({ status }: { status: OrderRow["status"] }) {
  let cls = "border border-orange-300 bg-orange-50 text-orange-600";
  let shortLabel = "P";
  let displayLabel = "Pending";

  if (status === "Confirmed")
    cls = "border border-green-300 bg-green-50 text-green-700";
  if (status === "Confirmed") {
    shortLabel = "C";
    displayLabel = "Confirmed";
  }
  if (status === "In Processing") {
    cls = "border border-indigo-300 bg-indigo-50 text-indigo-700";
    shortLabel = "P";
    displayLabel = "In Processing";
  }
  if (status === "Delivered") {
    cls = "border border-emerald-300 bg-emerald-50 text-emerald-700";
    shortLabel = "D";
    displayLabel = "Delivered";
  }
  if (status === "Cancelled") {
    cls = "border border-red-300 bg-red-50 text-red-600";
    shortLabel = "C";
    displayLabel = "Cancelled";
  }
  if (status === "Refunded") {
    cls = "border border-purple-300 bg-purple-50 text-purple-600";
    shortLabel = "R";
    displayLabel = "Refunded";
  }
  if (status === "Hold") {
    cls = "border border-yellow-400 bg-yellow-50 text-yellow-700";
    shortLabel = "H";
    displayLabel = "On Hold";
  }
  if (status === "FAILED_TO_SYNC") {
    cls = "border border-red-400 bg-red-100 text-red-700";
    shortLabel = "!";
    displayLabel = "Needs Attention";
  }

  return (
    <span
      className="group relative inline-flex"
      // title={displayLabel}
      aria-label={displayLabel}
    >
      <span
        className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-bold ${cls}`}
      >
        {shortLabel}
      </span>
      <span className="pointer-events-none absolute left-1/2 top-full z-30 mt-1 -translate-x-1/2 whitespace-nowrap rounded-md bg-[#1f2937] px-2 py-1 text-[11px] font-semibold text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100">
        {displayLabel}
      </span>
    </span>
  );
}

function PaymentBadge({ payment }: { payment: string }) {
  return (
    <span className="inline-flex items-center rounded border border-[#d5d5d0] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#444]">
      {payment}
    </span>
  );
}

// ── Product thumbnail — shows real image or a clean fallback ──────────────────
function ProductThumb({
  imageUrl,
  title,
}: {
  imageUrl: string | null;
  title?: string;
}) {
  if (imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={title ?? "Product"}
        className="h-12 w-12 shrink-0 rounded border border-[#e0e0da] object-cover bg-[#f2f2ee]"
        onError={(e) => {
          // If image fails to load, hide it and show fallback
          (e.currentTarget as HTMLImageElement).style.display = "none";
          (
            e.currentTarget.nextSibling as HTMLElement | null
          )?.style.removeProperty("display");
        }}
      />
    );
  }
  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-[#e0e0da] bg-[#f2f2ee] text-[8px] font-bold uppercase tracking-tight text-[#888]">
      <span className="text-center leading-tight">
        NO
        <br />
        IMAGE
      </span>
    </div>
  );
}

export default function OrdersPage() {
  const { syncOrders } = useSyncOrders();
  const { registerShopifyWebhooks } = useRegisterShopifyWebhooks();
  const { unregisterShopifyWebhooks } = useUnregisterShopifyWebhooks();
  const confirmOrder = useConfirmShopifyOrder();
  const syncConfirmed = useSyncConfirmedOrders();

  const [confirmingOrderIds, setConfirmingOrderIds] = useState<Set<string>>(new Set());

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const {
    data: allOrdersData,
    isLoading: isOrdersLoading,
    isError: isOrdersError,
  } = usegetAllShopifyOrders(currentPage, pageSize);
  const {
    data: shopifyAccessTokenResponse,
    isLoading: isStoreCheckLoading,
    isError: isStoreCheckError,
    error: storeCheckError,
  } = useShopifyAccessToken();

  const [activeTab, setActiveTab] = useState<PanelTab>("orders");
  const [search, setSearch] = useState("");
  const [statusOverrides, setStatusOverrides] = useState<
    Record<string, OrderRow["status"]>
  >({});
  const [selectedPayment, setSelectedPayment] = useState("All");
  const [selectedStatusDropdown, setSelectedStatusDropdown] =
    useState<(typeof orderStatusOptions)[number]>("All statuses");
  const [activeStatusTab, setActiveStatusTab] = useState<StatusTab>("All");
  const [webhookRows, setWebhookRows] = useState<WebhookRow[]>(initialWebhooks);

  const allWebhooksEnabled =
    webhookRows.length > 0 && webhookRows.every((r) => r.registered);

  // Extract pagination from API response
  const paginationData = useMemo(() => {
    const raw = allOrdersData as any;
    const pagination = raw?.pagination || raw?.data?.pagination;
    return pagination || {
      page: currentPage,
      limit: pageSize,
      totalItems: 0,
      totalPages: 1,
    };
  }, [allOrdersData, currentPage, pageSize]);

  const storeRows = useMemo<ShopifyAccessTokenItem[]>(() => {
    const payload = shopifyAccessTokenResponse as any;
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.data)) return payload.data;
    return [];
  }, [shopifyAccessTokenResponse]);

  const primaryStore = storeRows[0] ?? null;
  const connectedStoreUrl = String(
    primaryStore?.store_url ?? primaryStore?.shop ?? "",
  );
  const storeAccessToken = String(primaryStore?.access_token ?? "");
  const isStoreConnected = Boolean(connectedStoreUrl);
  const storeConnectionMessage =
    isStoreCheckError && storeCheckError instanceof Error
      ? storeCheckError.message
      : "Shopify store not connected";

  const orderRows = useMemo(() => {
    if (!allOrdersData) return [];
    const normalized = normalizeApiOrders(allOrdersData);
    if (!Object.keys(statusOverrides).length) return normalized;

    return normalized.map((row) => {
      const key = row.dbId || row.id;
      const nextStatus = statusOverrides[key];
      if (!nextStatus) return row;
      return {
        ...row,
        status: nextStatus,
      };
    });
  }, [allOrdersData, statusOverrides]);

  const handleMarkConfirmed = (orderId: string, dbId: string) => {
    const key = dbId || orderId;
    if (confirmingOrderIds.has(key)) return;
    setConfirmingOrderIds((prev) => new Set(prev).add(key));
    confirmOrder.mutate(dbId || orderId, {
      onSuccess: () => {
        setStatusOverrides((prev) => ({
          ...prev,
          [key]: "Confirmed",
        }));
        toast.success("Order marked as confirmed");
      },
      onError: (error: any) => {
        const msg =
          error?.data?.message ||
          error?.message ||
          "Failed to confirm order";
        if (error?.status === 429) {
          toast.error("Too many requests. Please wait a moment and try again.");
        } else if (error?.status === 400) {
          toast.error(msg);
        } else {
          toast.error(msg);
        }
      },
      onSettled: () => {
        setConfirmingOrderIds((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      },
    });
  };

  const statusTabCounts = useMemo<Record<StatusTab, number>>(() => {
    const counts = {} as Record<StatusTab, number>;
    STATUS_TABS.forEach((tab) => {
      if (tab === "All") {
        counts[tab] = orderRows.length;
      } else {
        counts[tab] = orderRows.filter((r) =>
          STATUS_TAB_MATCH[tab].includes(r.status),
        ).length;
      }
    });
    return counts;
  }, [orderRows]);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    return orderRows.filter((order) => {
      const matchesStatusTab =
        activeStatusTab === "All" ||
        STATUS_TAB_MATCH[activeStatusTab].includes(order.status);
      const matchesStatusDropdown =
        selectedStatusDropdown === "All statuses" ||
        order.status === selectedStatusDropdown;
      const matchesPayment =
        selectedPayment === "All" || order.payment === selectedPayment;
      const matchesSearch =
        !query ||
        order.id.toLowerCase().includes(query) ||
        order.shopifyId.toLowerCase().includes(query) ||
        order.customer.toLowerCase().includes(query) ||
        order.contact.toLowerCase().includes(query);
      return (
        matchesStatusTab &&
        matchesStatusDropdown &&
        matchesPayment &&
        matchesSearch
      );
    });
  }, [
    search,
    activeStatusTab,
    selectedStatusDropdown,
    selectedPayment,
    orderRows,
  ]);

  const handleSyncOrders = async () => {
    if (!isStoreConnected || isStoreCheckLoading) return;
    try {
      await syncOrders.mutateAsync();
      toast.success("Orders synced successfully");
    } catch (error) {
      console.error("Failed to sync orders", error);
    }
  };

  const handleToggleAllWebhooks = async () => {
    const payload = { shop: connectedStoreUrl, access_token: storeAccessToken };
    if (allWebhooksEnabled) {
      try {
        await unregisterShopifyWebhooks.mutateAsync(payload);
        setWebhookRows((prev) =>
          prev.map((r) => ({ ...r, registered: false })),
        );
      } catch (e) {
        console.error(e);
      }
    } else {
      try {
        await registerShopifyWebhooks.mutateAsync(payload);
        setWebhookRows((prev) => prev.map((r) => ({ ...r, registered: true })));
      } catch (e) {
        console.error(e);
      }
    }
  };

  const handleUnregisterWebhooks = async () => {
    try {
      await unregisterShopifyWebhooks.mutateAsync({
        shop: connectedStoreUrl,
        access_token: storeAccessToken,
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleReset = () => {
    setActiveStatusTab("All");
    setSelectedStatusDropdown("All statuses");
    setSelectedPayment("All");
    setSearch("");
  };

  const isLoading = isOrdersLoading;
  const showNotConnectedState =
    !isLoading &&
    !isStoreCheckLoading &&
    !isStoreConnected &&
    filteredOrders.length === 0;
  const showNoOrdersState =
    !isLoading &&
    filteredOrders.length === 0 &&
    !showNotConnectedState;

  return (
    <div className="mx-auto w-full px-4 py-4 sm:p-6">
      <div className="overflow-hidden rounded-xl border border-[#e5e5e0] bg-transparent shadow-sm">
        {/* ── Page header ─────────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3 border-b border-[#e5e5e0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-[#1a1a1a]">Shopify Orders</h1>
            {connectedStoreUrl && (
              <p className="mt-0.5 text-xs text-[#777]">{connectedStoreUrl}</p>
            )}
          </div>
        </div>

        {/* ── Error banners ────────────────────────────────────────────────── */}
        {(syncOrders.isError ||
          registerShopifyWebhooks.isError ||
          unregisterShopifyWebhooks.isError ||
          isOrdersError) && (
          <div className="space-y-1 px-5 py-2">
            {isOrdersError && (
              <p className="text-xs text-red-600">
                Failed to load orders automatically. Use "Sync now" to retry.
              </p>
            )}
            {syncOrders.isError && (
              <p className="text-xs text-red-600">
                {(syncOrders.error as Error)?.message ||
                  "Failed to sync orders"}
              </p>
            )}
            {registerShopifyWebhooks.isError && (
              <p className="text-xs text-red-600">
                {(registerShopifyWebhooks.error as Error)?.message ||
                  "Failed to enable webhooks"}
              </p>
            )}
            {unregisterShopifyWebhooks.isError && (
              <p className="text-xs text-red-600">
                {(unregisterShopifyWebhooks.error as Error)?.message ||
                  "Failed to unregister webhooks"}
              </p>
            )}
          </div>
        )}

        {/* ── Panel tab nav ────────────────────────────────────────────────── */}
        <div className="flex items-center gap-1 border-b border-[#e5e5e0] px-4 pt-4">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setActiveTab(tab.value)}
              className={`px-4 py-2 text-sm font-semibold transition-colors border-b-2 -mb-px ${
                activeTab === tab.value
                  ? "border-[#0097b2] text-[#0097b2]"
                  : "border-transparent text-[#555] hover:text-[#222]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ═══════════════════════ ORDERS TAB ══════════════════════════════ */}
        {activeTab === "orders" && (
          <div>
            {/* Status quick-filter tabs */}
            <div className="overflow-x-auto border-b border-[#e5e5e0] px-4">
              <div className="flex min-w-max items-center gap-0">
                {STATUS_TABS.map((tab) => {
                  const isActive = activeStatusTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveStatusTab(tab)}
                      className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors ${
                        isActive
                          ? "border-[#0097b2] text-[#0097b2]"
                          : "border-transparent text-[#555] hover:text-[#222]"
                      }`}
                    >
                      <span>{tab}</span>
                      <span
                        className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${
                          isActive
                            ? "bg-[#0097b2] text-white"
                            : "bg-[#ececec] text-[#666]"
                        }`}
                      >
                        {statusTabCounts[tab]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filter row */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[#e5e5e0] bg-[#fafaf8] px-4 py-3">
              <button className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d5d5d0] bg-white px-3 text-xs font-medium text-[#333] hover:bg-[#f7f7f5]">
                <Calendar className="h-3.5 w-3.5 text-[#777]" />
                21 Mar 26 – 20 Apr 26
              </button>

              <div className="relative">
                <select
                  value={selectedPayment}
                  onChange={(e) => setSelectedPayment(e.target.value)}
                  className="h-9 appearance-none rounded-lg border border-[#d5d5d0] bg-white pl-3 pr-7 text-sm font-medium text-[#333] focus:outline-none focus:ring-1 focus:ring-[#0097b2]"
                >
                  <option value="All">Payment</option>
                  <option value="COD">COD</option>
                  <option value="Prepaid">Prepaid</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[#888]" />
              </div>

              <div className="relative">
                <select
                  value={selectedStatusDropdown}
                  onChange={(e) =>
                    setSelectedStatusDropdown(e.target.value as any)
                  }
                  className="h-9 appearance-none rounded-lg border border-[#d5d5d0] bg-white pl-3 pr-7 text-sm font-medium text-[#333] focus:outline-none focus:ring-1 focus:ring-[#0097b2]"
                >
                  {orderStatusOptions.map((s) => (
                    <option key={s} value={s}>
                      {s === "All statuses" ? "Order Status" : s}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-[#888]" />
              </div>

              <button
                onClick={handleReset}
                className="inline-flex h-9 items-center rounded-lg border border-[#d5d5d0] bg-white px-3 text-sm font-medium text-[#555] hover:bg-[#f7f7f5]"
              >
                Reset
              </button>

              <button className="inline-flex h-9 items-center rounded-lg bg-[#0097b2] px-4 text-sm font-semibold text-white hover:bg-[#007d96]">
                Apply
              </button>

              {/* <button
                onClick={handleSyncOrders}
                disabled={syncOrders.isPending || !isStoreConnected}
                title="Refresh orders"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#d5d5d0] bg-white text-[#555] hover:bg-[#f7f7f5] disabled:opacity-50"
              >
                <RotateCcw
                  className={`h-4 w-4 ${syncOrders.isPending ? "animate-spin" : ""}`}
                />
              </button> */}

              {/* <button
                onClick={() =>
                  syncConfirmed.mutate(undefined, {
                    onSuccess: (data: any) => {
                      const synced = data?.data?.synced ?? 0;
                      toast.success(
                        data?.message ||
                          `${synced} confirmed order(s) synced to supplier`,
                      );
                    },
                    onError: (err: any) => {
                      toast.error(err.message || "Failed to sync confirmed orders");
                    },
                  })
                }
                disabled={
                  syncConfirmed.isPending || statusTabCounts["Confirmed"] === 0
                }
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0097b2] px-4 text-sm font-semibold text-white hover:bg-[#007d96] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {syncConfirmed.isPending
                  ? "Syncing..."
                  : `Sync Confirmed (${statusTabCounts["Confirmed"]})`}
              </button> */}

              <button className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d5d5d0] bg-white px-3 text-sm font-medium text-[#333] hover:bg-[#f7f7f5]">
                <Filter className="h-3.5 w-3.5 text-[#777]" />
                RTO Risk
                <ChevronDown className="h-4 w-4 text-[#888]" />
              </button>

              <div className="relative ml-auto">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#bbb]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Order ID or Shopify ID"
                  className="h-9 w-52 rounded-lg border border-[#d5d5d0] bg-white pl-9 pr-3 text-sm text-[#333] placeholder:text-[#bbb] focus:outline-none focus:ring-1 focus:ring-[#0097b2]"
                />
              </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto  overflow-y-hidden">
              <table className="w-full min-w-[860px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#e5e5e0] bg-[#f7f7f5]">
                    {[
                      "Order ID",
                      "Product Details",
                      "Shopify Id",
                      "Payment",
                      "Order Status",
                      "Customer",
                      "Action",
                    ].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-[#555]"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {/* Not connected */}
                  {showNotConnectedState && (
                    <tr>
                      <td colSpan={7} className="px-4 py-16 text-center">
                        <div className="flex flex-col items-center gap-3">
                          <Store className="h-12 w-12 text-[#ccc]" />
                          <p className="text-base font-medium text-[#555]">
                            {storeConnectionMessage ||
                              "Shopify store not connected"}
                          </p>
                          <p className="text-sm text-[#aaa]">
                            Click "Link New Shopify Store" to get started.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}

                  {/* Empty */}
                  {showNoOrdersState && (
                      <tr>
                        <td
                          colSpan={7}
                          className="px-4 py-12 text-center text-sm text-[#888]"
                        >
                          No orders match your filters.
                        </td>
                      </tr>
                    )}

                  {/* Order rows */}
                  {!isLoading &&
                    filteredOrders.map((order) => (
                      <tr
                        key={order.id}
                        className="border-b border-[#f0f0ec] transition-colors hover:bg-[#fafaf8]"
                      >
                        {/* Order ID */}
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-[#1a1a1a]">
                            {order.id}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-[#888]">
                            <Calendar className="h-3 w-3" /> {order.date}
                          </p>
                          {order.time && (
                            <p className="mt-0.5 text-xs text-[#888]">
                              ⏱ {order.time}
                            </p>
                          )}
                        </td>

                        {/* Product Details */}
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-center gap-3">
                            {/* ── Product image / fallback ── */}
                            {/* <ProductThumb
                              imageUrl={order.productImage}
                              title={order.product}
                            /> */}
                            <div>
                              <p className="font-medium text-[#1a1a1a]">
                                {order.product}
                              </p>
                              {order.sku && (
                                <p className="mt-0.5 text-xs text-[#888]">
                                  SKU: {order.sku}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Shopify Id */}
                        <td className="px-4 py-3.5 align-top">
                          <span className="font-medium text-[#333]">
                            {order.shopifyId}
                          </span>
                        </td>

                        {/* Payment */}
                        <td className="px-4 py-3.5 align-top">
                          <p className="text-xs text-[#555]">
                            SP: {order.amount}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold text-[#2a8a2a]">
                            Margin: {order.margin}
                          </p>
                          <div className="mt-1.5">
                            <PaymentBadge payment={order.payment} />
                          </div>
                        </td>

                        {/* Order Status */}
                        <td className="px-4 py-3.5 align-top">
                          <OrderStatusBadge status={order.status} />
                          <p className="mt-1 text-xs text-[#888]">
                            {order.statusDate}
                          </p>
                          {order.trackingNumber && (
                            <div className="mt-1.5 space-y-0.5">
                              <p className="text-[10px] text-[#888]">
                                AWB:{" "}
                                {order.trackingCarrier && (
                                  <span className="font-medium">
                                    {order.trackingCarrier} ·{" "}
                                  </span>
                                )}
                                <span className="font-semibold text-[#333]">
                                  {order.trackingNumber}
                                </span>
                              </p>
                              {order.trackingUrl && (
                                <a
                                  href={order.trackingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[10px] font-semibold text-[#0097b2] hover:underline"
                                >
                                  Track Shipment →
                                </a>
                              )}
                            </div>
                          )}
                          {(order.status === "FAILED_TO_SYNC" ||
                            order.status === "Pending") 
                          //   && (
                          //   <button className="mt-1 text-xs font-semibold text-[#0097b2] hover:underline">
                          //     Check Reasons
                          //   </button>
                          // )
                          }
                        </td>

                        {/* Customer — with billing address hover tooltip */}
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-medium text-[#1a1a1a]">
                            {order.customer}
                          </p>
                          {order.customerCity && (
                            <p className="mt-0.5 text-xs text-[#888]">
                              {order.customerCity}
                            </p>
                          )}

                          {/* View Details hover tooltip */}
                          <div className="relative mt-1 inline-block group">
                            <button className="text-xs font-semibold text-[#0097b2] hover:underline">
                              View Details
                            </button>

                            {order.billingAddress && (
                              <div className="pointer-events-none absolute left-0 top-full z-50 mt-1.5 w-64 rounded-lg border border-[#e5e5e0] bg-white p-3 shadow-lg opacity-0 group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity duration-150">
                                {/* Arrow */}
                                <div className="absolute -top-1.5 left-4 h-3 w-3 rotate-45 border-l border-t border-[#e5e5e0] bg-white" />
                                {/* <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[#aaa]">
                                  Billing Address
                                </p> */}
                                <div className="flex items-start gap-2">
                                  <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#bbb] w-14 shrink-0">
                                    Name
                                  </span>
                                  <p className="text-xs font-semibold text-[#1a1a1a] leading-snug">
                                    {order.billingAddress.name || "—"}
                                  </p>
                                </div>
                                <div className="mt-1.5 flex items-start gap-2">
                                  <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#bbb] w-14 shrink-0">
                                    Address
                                  </span>
                                  <p className="text-xs text-[#444] leading-snug">
                                    {order.billingAddress.address1 || "—"}
                                  </p>
                                </div>
                                <div className="mt-1.5 flex items-start gap-2">
                                  <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#bbb] w-14 shrink-0">
                                    City
                                  </span>
                                  <p className="text-xs text-[#444] leading-snug">
                                    {order.billingAddress.city || "—"}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Action */}
                        <td className="px-4 py-3.5 align-top">
                          {order.status === "Pending" ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleMarkConfirmed(order.id, order.dbId)
                              }
                              disabled={confirmingOrderIds.has(order.dbId || order.id)}
                              className="inline-flex items-center gap-2 rounded-lg bg-linear-to-r from-[#0097b2] to-[#7ed957] px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
                            >
                              {confirmingOrderIds.has(order.dbId || order.id) ? (
                                <>
                                  <RotateCcw className="h-3.5 w-3.5 animate-spin" />
                                  Confirming...
                                </>
                              ) : (
                                "Mark Confirmed"
                              )}
                            </button>
                          ) : (
                            <span className="inline-flex rounded-lg bg-[#f0f0ec] px-3 py-1.5 text-xs font-semibold text-[#888]">
                              {order.status}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e5e0] px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-[#555]">
                <span>Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="h-8 rounded border border-[#d5d5d0] bg-white px-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#0097b2]"
                >
                  {[10, 20, 50, 100].map((size) => (
                    <option key={size} value={size}>{size}</option>
                  ))}
                </select>
                <span className="text-xs text-[#888]">
                  {paginationData.totalItems > 0
                    ? `${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, paginationData.totalItems)} of ${paginationData.totalItems}`
                    : "0 results"}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={currentPage <= 1}
                  className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#d5d5d0] bg-white text-sm font-medium text-[#333] hover:bg-[#f7f7f5] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ‹
                </button>
                {Array.from({ length: Math.min(paginationData.totalPages, 5) }, (_, i) => {
                  let pageNum: number;
                  if (paginationData.totalPages <= 5) {
                    pageNum = i + 1;
                  } else if (currentPage <= 3) {
                    pageNum = i + 1;
                  } else if (currentPage >= paginationData.totalPages - 2) {
                    pageNum = paginationData.totalPages - 4 + i;
                  } else {
                    pageNum = currentPage - 2 + i;
                  }
                  return (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => setCurrentPage(pageNum)}
                      className={`inline-flex h-8 w-8 items-center justify-center rounded text-sm font-medium ${
                        currentPage === pageNum
                          ? "bg-[#0097b2] text-white"
                          : "border border-[#d5d5d0] bg-white text-[#333] hover:bg-[#f7f7f5]"
                      }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, paginationData.totalPages))}
                  disabled={currentPage >= paginationData.totalPages}
                  className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#d5d5d0] bg-white text-sm font-medium text-[#333] hover:bg-[#f7f7f5] disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  ›
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ═══════════════════════ WEBHOOKS TAB ════════════════════════════ */}
        {activeTab === "webhooks" && (
          <div className="p-5">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-[#30302c]">
                Auto-sync triggers registered on your Shopify store
              </p>
              <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={handleToggleAllWebhooks}
                  disabled={
                    registerShopifyWebhooks.isPending ||
                    unregisterShopifyWebhooks.isPending ||
                    !isStoreConnected ||
                    isStoreCheckLoading
                  }
                  className="inline-flex h-10 items-center justify-between gap-3 rounded-xl border border-[#d7d7d2] bg-white px-3 py-2 disabled:opacity-60 sm:w-[290px]"
                >
                  <span className="inline-flex items-center gap-3">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#dceecd] text-[#3f7c25]">
                      <Power className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-semibold text-[#1f2937]">
                      {registerShopifyWebhooks.isPending
                        ? "Enabling…"
                        : unregisterShopifyWebhooks.isPending
                          ? "Disabling…"
                          : "Enable All Webhooks"}
                    </span>
                  </span>
                  <span
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${allWebhooksEnabled ? "bg-[#3f7c25]" : "bg-[#d1d5db]"}`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${allWebhooksEnabled ? "translate-x-6" : "translate-x-1"}`}
                    />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleUnregisterWebhooks}
                  disabled={
                    unregisterShopifyWebhooks.isPending ||
                    !isStoreConnected ||
                    isStoreCheckLoading
                  }
                  className="inline-flex h-10 w-full items-center justify-center gap-1 rounded-xl border border-[#d7d7d2] bg-white px-4 text-sm font-semibold text-[#222] sm:w-auto disabled:opacity-60"
                >
                  {unregisterShopifyWebhooks.isPending
                    ? "Unregistering..."
                    : "+ Add topic"}
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="rounded-xl border border-[#ddddda] bg-white">
              {webhookRows.map((row) => (
                <div
                  key={row.topic}
                  className="flex flex-col gap-4 border-b border-[#e7e7e2] px-4 py-4 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#1f1f1f]">
                      {row.topic}
                    </p>
                    <p className="mt-1 break-all text-xs text-[#4e4e49]">
                      {row.endpoint}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:shrink-0 sm:justify-end">
                    <span
                      className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${row.registered ? "bg-[#e2efd6] text-[#3f7c25]" : "bg-[#f0efeb] text-[#75756f]"}`}
                    >
                      <div
                        className={`m-1 h-2 w-2 rounded-full ${row.registered ? "bg-[#3f7c25]" : "bg-[#75756f]"}`}
                      />
                      {row.registered ? "Registered" : "Not registered"}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={row.registered}
                      onClick={() =>
                        setWebhookRows((prev) =>
                          prev.map((item) =>
                            item.topic === row.topic
                              ? { ...item, registered: !item.registered }
                              : item,
                          ),
                        )
                      }
                      className={`relative h-7 w-12 rounded-full border transition-colors ${row.registered ? "border-[#9fcb86] bg-[#dceecd]" : "border-[#c9c9c4] bg-[#f8f8f6]"}`}
                    >
                      <span
                        className={`absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-white shadow-sm transition-all ${row.registered ? "left-6" : "left-1"}`}
                      />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ═══════════════════════ SETUP TAB ═══════════════════════════════ */}
        {activeTab === "setup" && (
          <div className="p-5">
            <div className="space-y-3">
              {setupSteps.map((step) => (
                <div
                  key={step.id}
                  className="rounded-xl border border-[#e2e2dc] bg-[#f2f2ee] p-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e2efd6] text-sm font-bold text-[#3f7c25]">
                      {step.id === "5" ? (
                        step.id
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-[#222]">
                        {step.title}
                      </p>
                      <p className="mt-1 text-sm text-[#444]">
                        {step.description}
                      </p>
                      {step.cta && (
                        <button
                          type="button"
                          className="mt-3 inline-flex h-9 items-center gap-1 rounded-xl border border-[#d1d1cc] bg-white px-4 text-xs font-semibold text-[#262626]"
                        >
                          {step.cta}
                          <ArrowUpRight className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ToastContainer
        position="top-right"
        autoClose={5000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        rtl={false}
        pauseOnFocusLoss
        draggable
        pauseOnHover
      />
    </div>
  );
}
