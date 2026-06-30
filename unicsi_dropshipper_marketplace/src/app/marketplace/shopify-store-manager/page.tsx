"use client";
import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { apiClient } from "@/hooks/marketplace/useShopifySecret";
import {
  ArrowUpRight,
  Check,
  Copy,
  ExternalLink,
  ImageOff,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";

// ── Types ─────────────────────────────────────────────────────────────────────
type StoreRow = {
  id: string;
  linkedOn: string;
  storeName: string;
  domain: string;
  isActive: boolean;
  isDefault?: boolean;
  adminDisabled?: boolean;
  logoUrl?: string;
};

// Shape returned by GET /dropshipper/shopify/stores
type ApiStore = {
  id?: string;
  storeId?: string;
  store_name: string;
  store_url: string;
  access_token?: string;
  is_default?: boolean;
  is_active?: boolean;
  admin_disabled?: boolean;
  created_at?: string;
  installed_at?: string;
};

type LinkStep = {
  id: string;
  text: string;
  linkLabel?: string;
  linkHref?: string;
  trailingText?: string;
  tooltipLabel?: string;
  tooltipContent?: string;
};

const shopifyStoreAdminUrl = "https://admin.shopify.com";
const appUrl = "https://unicsi.com";
const redirectUrl =
  "https://apis.unicsi.com/api/v1/dropshipper/shopify/callback";

const scopesText =
  "read_all_orders, read_assigned_fulfillment_orders, write_assigned_fulfillment_orders, read_customer_events, read_customers, read_customer_data_erasure, write_customer_data_erasure, read_customer_payment_methods, read_customer_merge, write_customer_merge, write_draft_orders, read_draft_orders, read_merchant_managed_fulfillment_orders, write_merchant_managed_fulfillment_orders, read_orders, write_orders, write_payment_mandate, read_payment_mandate, read_payment_terms, write_payment_terms, read_privacy_settings, write_privacy_settings, read_products, write_products, write_reports, read_reports, read_returns, write_returns, read_third_party_fulfillment_orders, write_third_party_fulfillment_orders, customer_read_companies, customer_write_companies, customer_write_customers, customer_read_customers, customer_read_draft_orders, customer_read_markets, customer_read_metaobjects, customer_read_orders, customer_write_orders, customer_read_quick_sale, customer_write_quick_sale, customer_read_store_credit_account_transactions, customer_read_store_credit_accounts, customer_write_own_subscription_contracts, customer_read_own_subscription_contracts, unauthenticated_write_customers, unauthenticated_read_customers, unauthenticated_read_customer_tags";

const linkSteps: LinkStep[] = [
  {
    id: "store",
    text: "Go to your store:",
    linkLabel: shopifyStoreAdminUrl,
    linkHref: shopifyStoreAdminUrl,
  },
  {
    id: "develop-app",
    text: "Click on Settings, go to Apps, click Develop apps, then click Build App in Dev Dashboard.",
  },
  {
    id: "create-app",
    text: "Create app and fill required details. App URL:",
    linkLabel: appUrl,
    linkHref: appUrl,
    trailingText: "Embed app in Shopify admin: untick this.",
  },
  {
    id: "scopes",
    text: "Set scopes.",
    tooltipLabel: "Hover to view full scopes",
    tooltipContent: scopesText,
  },
  {
    id: "redirect",
    text: "Add redirect URL:",
    linkLabel: redirectUrl,
    linkHref: redirectUrl,
  },
  {
    id: "release",
    text: "Release app. Go to settings and copy Client ID and Secret.",
  },
  {
    id: "paste-creds",
    text: "Back to our platform, paste Client ID and Secret there and save.",
  },
  {
    id: "final-store-url",
    text: "Go back to",
    linkLabel: shopifyStoreAdminUrl,
    linkHref: shopifyStoreAdminUrl,
    trailingText: "copy store URL and paste here.",
  },
];

// ── Helper: map API store → StoreRow ─────────────────────────────────────────
function mapApiStore(apiStore: ApiStore, index: number): StoreRow {
  const resolvedId = apiStore.storeId || apiStore.id || `store-${index + 1}`;
  return {
    id: resolvedId,
    linkedOn: apiStore.installed_at
      ? new Date(apiStore.installed_at).toLocaleString("en-GB", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      : "—",
    storeName: apiStore.store_name,
    domain: apiStore.store_url,
    isActive: false,
    isDefault: false,
    adminDisabled: Boolean(apiStore.admin_disabled),
  };
}

export default function ShopifyStoreManagerPage() {
  // ── store list state ──────────────────────────────────────────────────────
  const [storeRows, setStoreRows] = useState<StoreRow[]>([]);
  const [isFetchingStores, setIsFetchingStores] = useState(true);
  const [fetchStoresError, setFetchStoresError] = useState("");

  // ── other UI state ────────────────────────────────────────────────────────
  const [isLinkStoreDrawerOpen, setIsLinkStoreDrawerOpen] = useState(false);
  const [editingStore, setEditingStore] = useState<StoreRow | null>(null);
  const [pendingRemoveStore, setPendingRemoveStore] = useState<StoreRow | null>(
    null,
  );
  const [editStoreName, setEditStoreName] = useState("");
  const [editLogoUrl, setEditLogoUrl] = useState<string | undefined>(undefined);
  const [isUpdatingStore, setIsUpdatingStore] = useState(false);
  const [editStoreError, setEditStoreError] = useState("");
  const [isRemovingStore, setIsRemovingStore] = useState(false);
  const [removeStoreError, setRemoveStoreError] = useState("");
  const [showUpdateToast, setShowUpdateToast] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ── link store state ──────────────────────────────────────────────────────
  const [storeUrl, setStoreUrl] = useState("");
  const [linkError, setLinkError] = useState("");
  const [isLinking, setIsLinking] = useState(false);
  const [copiedTooltipId, setCopiedTooltipId] = useState<string | null>(null);

  // ── credentials modal state ───────────────────────────────────────────────
  const [isCredModalOpen, setIsCredModalOpen] = useState(false);
  const [isLoadingSecrets, setIsLoadingSecrets] = useState(false);
  const [isEditingCredentials, setIsEditingCredentials] = useState(false);
  const [existingSecretId, setExistingSecretId] = useState<string | null>(null);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [secretsError, setSecretsError] = useState("");

  // ── OAuth success modal state ─────────────────────────────────────────────
  const [oauthSuccess, setOauthSuccess] = useState<{
    shopName: string;
    shopUrl: string;
    accessToken: string;
  } | null>(null);
  const [isLinkingStore, setIsLinkingStore] = useState(false);
  const [linkStoreError, setLinkStoreError] = useState("");

  // ── OAuth failure modal state ─────────────────────────────────────────────
  const [oauthError, setOauthError] = useState<{ message: string } | null>(
    null,
  );

  const isEditModalOpen = editingStore !== null;
  const isRemoveConfirmOpen = pendingRemoveStore !== null;

  // ── Fetch stores from API ─────────────────────────────────────────────────
  const fetchStores = useCallback(async () => {
    setIsFetchingStores(true);
    setFetchStoresError("");
    try {
      const response = await apiClient.get("dropshipper/shopify/access-token");
      const list: ApiStore[] = Array.isArray(response)
        ? response
        : Array.isArray(response?.data)
          ? response.data
          : [];
      const mappedRows = list.map(mapApiStore);
      setStoreRows(mappedRows);
    } catch (err: any) {
      // If no stores are linked yet, the API may throw — treat as empty list
      const message = err instanceof Error ? err.message : "";
      const isNotFound = /not found/i.test(message);
      if (isNotFound) {
        setStoreRows([]);
        setFetchStoresError("");
      } else {
        setFetchStoresError(message || "Failed to load Shopify stores.");
      }
    } finally {
      setIsFetchingStores(false);
    }
  }, []);

  // Fetch on mount
  useEffect(() => {
    fetchStores();
  }, [fetchStores]);

  // ── Parse OAuth callback params on mount ──────────────────────────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const shop = params.get("shop");
    const shopName = params.get("shop_name") ?? shop?.split(".")[0] ?? "";
    const accessToken = params.get("access_token");
    const error = params.get("error");
    const errorDescription = params.get("error_description");

    if (shop && accessToken) {
      setOauthSuccess({ shopName, shopUrl: shop, accessToken });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (error) {
      setOauthError({
        message:
          errorDescription || "OAuth authorization was denied or failed.",
      });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (!shop && accessToken) {
      setOauthError({
        message:
          'Invalid OAuth callback: the "shop" parameter is missing or misspelled in the redirect URL.',
      });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (shop && !accessToken) {
      setOauthError({
        message:
          'Invalid OAuth callback: the "access_token" parameter is missing in the redirect URL.',
      });
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  // ── lock body scroll when any overlay is open ─────────────────────────────
  useEffect(() => {
    if (
      !isLinkStoreDrawerOpen &&
      !isEditModalOpen &&
      !isRemoveConfirmOpen &&
      !isCredModalOpen &&
      !oauthSuccess &&
      !oauthError
    )
      return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsLinkStoreDrawerOpen(false);
        setEditingStore(null);
        setPendingRemoveStore(null);
        setIsCredModalOpen(false);
        setIsEditingCredentials(false);
        setOauthSuccess(null);
        setOauthError(null);
      }
    };
    window.addEventListener("keydown", onEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onEscape);
    };
  }, [
    isEditModalOpen,
    isLinkStoreDrawerOpen,
    isRemoveConfirmOpen,
    isCredModalOpen,
    oauthSuccess,
    oauthError,
  ]);

  // ── store edit helpers ────────────────────────────────────────────────────
  const openEditModal = (store: StoreRow) => {
    setEditingStore(store);
    setEditStoreName(store.storeName);
    setEditLogoUrl(store.logoUrl);
    setEditStoreError("");
  };

  const closeEditModal = () => {
    setEditingStore(null);
    setEditStoreError("");
  };

  const onLogoFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setEditLogoUrl(URL.createObjectURL(file));
  };

  const updateStoreDetails = async () => {
    if (!editingStore || isUpdatingStore) return;

    const trimmedStoreName = editStoreName.trim();
    if (!trimmedStoreName) {
      setEditStoreError("Store name is required.");
      return;
    }

    setIsUpdatingStore(true);
    setEditStoreError("");
    try {
      await apiClient.put(`dropshipper/shopify/access-token/${editingStore.id}`, {
        store_name: trimmedStoreName,
      });
      await fetchStores();
      closeEditModal();
      setShowUpdateToast(true);
      window.setTimeout(() => setShowUpdateToast(false), 3000);
    } catch (err) {
      setEditStoreError(
        err instanceof Error ? err.message : "Failed to update store details.",
      );
    } finally {
      setIsUpdatingStore(false);
    }
  };

  const requestRemoveStore = (store: StoreRow) => {
    setPendingRemoveStore(store);
    setRemoveStoreError("");
  };
  const closeRemoveConfirmModal = () => {
    if (isRemovingStore) return;
    setPendingRemoveStore(null);
    setRemoveStoreError("");
  };
  const confirmRemoveStore = async () => {
    if (!pendingRemoveStore || isRemovingStore) return;
    setIsRemovingStore(true);
    setRemoveStoreError("");
    try {
      await apiClient.delete(
        `dropshipper/shopify/access-token/${pendingRemoveStore.id}`,
      );
      await fetchStores();
      closeRemoveConfirmModal();
      setShowUpdateToast(true);
      window.setTimeout(() => setShowUpdateToast(false), 3000);
    } catch (err) {
      setRemoveStoreError(
        err instanceof Error ? err.message : "Failed to remove store.",
      );
    } finally {
      setIsRemovingStore(false);
    }
  };

  // ── link store handler ────────────────────────────────────────────────────
  const handleLinkStore = async (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    setLinkError("");
    if (!storeUrl.trim()) {
      setLinkError("Please enter your Shopify store URL");
      return;
    }
    let normalizedUrl = storeUrl.trim().toLowerCase();
    if (normalizedUrl.startsWith("http://"))
      normalizedUrl = normalizedUrl.replace("http://", "");
    else if (normalizedUrl.startsWith("https://"))
      normalizedUrl = normalizedUrl.replace("https://", "");

    if (!normalizedUrl.includes(".myshopify.com")) {
      if (!normalizedUrl.includes(".")) {
        normalizedUrl = `${normalizedUrl}.myshopify.com`;
      } else {
        setLinkError(
          "Please enter a valid Shopify store URL (e.g., your-store.myshopify.com)",
        );
        return;
      }
    }
    setIsLinking(true);
    try {
      const response = await apiClient.get(
        `dropshipper/shopify/install?shop=${normalizedUrl}`,
      );
      const installUrl = response?.authUrl;
      if (!installUrl) throw new Error("Failed to initiate OAuth flow");
      window.location.href = installUrl;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "An error occurred. Please try again.";
      setOauthError({ message });
      setIsLinking(false);
    }
  };

  // ── Save linked store — POST /dropshipper/shopify/access-token ────────────
  const handleSaveLinkedStore = async () => {
    if (!oauthSuccess) return;
    setIsLinkingStore(true);
    setLinkStoreError("");
    try {
      await apiClient.post("dropshipper/shopify/access-token", {
        store_name: oauthSuccess.shopName,
        store_url: oauthSuccess.shopUrl,
        access_token: oauthSuccess.accessToken,
      });
      // Re-fetch store list from server to stay in sync
      await fetchStores();
      setOauthSuccess(null);
      setShowUpdateToast(true);
      window.setTimeout(() => setShowUpdateToast(false), 3000);
    } catch (err: any) {
      setLinkStoreError(
        err?.message ?? "Failed to save store. Please try again.",
      );
    } finally {
      setIsLinkingStore(false);
    }
  };

  const handleCopyTooltipContent = async (
    tooltipId: string,
    tooltipContent: string,
  ) => {
    try {
      await navigator.clipboard.writeText(tooltipContent);
      setCopiedTooltipId(tooltipId);
      window.setTimeout(() => {
        setCopiedTooltipId((current) =>
          current === tooltipId ? null : current,
        );
      }, 1500);
    } catch (error) {
      console.error("Failed to copy tooltip content:", error);
    }
  };

  // ── credentials modal helpers ─────────────────────────────────────────────
  const openCredentialsModal = async () => {
    setIsCredModalOpen(true);
    setIsEditingCredentials(false);
    setIsLoadingSecrets(true);
    setSecretsError("");
    setClientId("");
    setClientSecret("");
    setExistingSecretId(null);
    try {
      const { data } = await apiClient.get("dropshipper/shopify/secrets");
      const record = data;
      if (record?.shopify_client_id) {
        setExistingSecretId(record.dropshipper_shopify_secretes_id ?? "exists");
        setClientId(record.shopify_client_id ?? "");
        setClientSecret(record.shopify_client_secret ?? "");
      } else {
        setIsEditingCredentials(true);
      }
    } catch {
      setIsEditingCredentials(true);
      setSecretsError("No saved credentials found. Add new credentials.");
    } finally {
      setIsLoadingSecrets(false);
    }
  };

  const closeCredentialsModal = () => {
    setIsCredModalOpen(false);
    setIsEditingCredentials(false);
    setSecretsError("");
  };

  const handleSubmitSecrets = async () => {
    if (!clientId || !clientSecret) return;
    try {
      setIsSubmitting(true);
      setSecretsError("");
      await apiClient.post("dropshipper/shopify/secrets", {
        shopifyClientId: clientId,
        shopifyClientSecret: clientSecret,
      });
      closeCredentialsModal();
      setShowUpdateToast(true);
      window.setTimeout(() => setShowUpdateToast(false), 3000);
    } catch (err: any) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to save Shopify credentials.";
      setSecretsError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 md:px-6">
      {/* ── Page header ── */}
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <h1 className="text-lg md:text-xl font-bold text-[#111827]">
          Shopify Store Manager
        </h1>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Button
            type="button"
            onClick={openCredentialsModal}
            aria-label="Manage Shopify API credentials"
            className="ml-2 rounded-xs bg-linear-to-r from-[#0097b2] to-[#7ed957] px-3 text-white hover:bg-black/90"
          >
            <Plus className="size-5" />
            Add Shopify Credential
          </Button>
          <Button
            className="rounded-xs bg-linear-to-r from-[#0097b2] to-[#7ed957] px-8 text-sm text-white hover:bg-black/90"
            onClick={() => setIsLinkStoreDrawerOpen(true)}
          >
            <Link2 className="size-5" />
            Link New Shopify Store
          </Button>
        </div>
      </div>

      {/* ── Stores table ── */}
      <div className="w-full overflow-x-auto border border-[#e3e3e3]">
        <table className="min-w-[900px] w-full border-collapse">
          <thead className="bg-[#f2f2f2] text-left">
            <tr className="text-sm font-semibold text-[#2f3640]">
              <th className="w-16 px-6 py-4">#</th>
              <th className="px-4 py-3 whitespace-nowrap">Linked On</th>
              <th className="w-80 px-6 py-4">Store Platform</th>
              <th className="px-6 py-4">Store Details</th>
              <th className="px-4 py-3 whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody>
            {/* ── Loading skeleton ── */}
            {isFetchingStores &&
              Array.from({ length: 2 }).map((_, i) => (
                <tr key={i} className="border-t border-[#e6e6e6] animate-pulse">
                  <td className="px-6 py-6">
                    <div className="h-3 w-4 rounded bg-[#e5e7eb]" />
                  </td>
                  <td className="px-6 py-6">
                    <div className="h-3 w-36 rounded bg-[#e5e7eb]" />
                  </td>
                  <td className="px-6 py-6">
                    <div className="h-3 w-20 rounded bg-[#e5e7eb]" />
                  </td>
                  <td className="px-6 py-6">
                    <div className="flex items-center gap-4">
                      <div className="h-16 w-16 rounded bg-[#e5e7eb]" />
                      <div className="space-y-2">
                        <div className="h-3 w-24 rounded bg-[#e5e7eb]" />
                        <div className="h-3 w-40 rounded bg-[#e5e7eb]" />
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-6">
                    <div className="flex gap-3">
                      <div className="h-10 w-24 rounded bg-[#e5e7eb]" />
                      <div className="h-10 w-24 rounded bg-[#e5e7eb]" />
                    </div>
                  </td>
                </tr>
              ))}

            {/* ── Fetch error ── */}
            {!isFetchingStores && fetchStoresError && (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <p className="mb-4 text-sm text-red-500">
                    {fetchStoresError}
                  </p>
                  <Button
                    variant="outline"
                    className="gap-2 text-sm"
                    onClick={fetchStores}
                  >
                    <RefreshCw className="size-4" />
                    Retry
                  </Button>
                </td>
              </tr>
            )}

            {/* ── Empty state ── */}
            {!isFetchingStores &&
              !fetchStoresError &&
              storeRows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-16 text-center">
                    <Store className="mx-auto mb-3 size-10 text-[#d1d5db]" />
                    <p className="text-sm font-semibold text-[#6b7280]">
                      No stores linked yet
                    </p>
                    <p className="mt-1 text-xs text-[#9ca3af]">
                      Click "Link New Shopify Store" to get started.
                    </p>
                  </td>
                </tr>
              )}

            {/* ── Store rows ── */}
            {!isFetchingStores &&
              !fetchStoresError &&
              storeRows.map((store, index) => (
                <tr
                  key={store.id}
                  className="border-t border-[#e6e6e6] align-top"
                >
                  <td className="px-6 py-6 text-xs text-[#1f2937]">
                    {index + 1}.
                  </td>
                  <td className="px-6 py-6 text-xs text-[#334155]">
                    {store.linkedOn}
                  </td>
                  <td className="px-6 py-6">
                    <div className="flex items-center gap-2">
                      <ShoppingBag className="size-4 text-[#67a844]" />
                      <span className="text-sm font-bold italic text-[#111827]">
                        shopify
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-6">
                    <div className="flex items-center gap-4">
                      <div className="flex h-16 w-16 items-center justify-center border border-[#cfcfcf] text-[#7b7b7b]">
                        {store.logoUrl ? (
                          <img
                            src={store.logoUrl}
                            alt={`${store.storeName} logo`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Store className="size-6" />
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#1f2937]">
                          {store.storeName}
                        </p>
                        <p className="w-60 text-xs text-[#334155]">
                          {store.domain}
                        </p>
                        {store.adminDisabled ? (
                          <p className="mt-2 text-[11px] font-medium text-[#b42318]">
                            This store is currently disabled by admin. Please contact support.
                          </p>
                        ) : null}
                        {store.adminDisabled ? (
                          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-1 text-[10px] font-semibold text-red-700">
                            Blocked
                          </span>
                        ) : (
                          <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-semibold text-emerald-700">
                            Connected
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-6">
                    <div className="flex items-center gap-3">
                      <Button
                        variant="outline"
                        className="h-10 rounded-sm px-7 text-xs font-semibold text-[#1f2937] hover:bg-[#f6f6f6]"
                        onClick={() => openEditModal(store)}
                      >
                        <Pencil className="size-4" />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        className="h-10 rounded-sm px-7 text-xs font-semibold text-[#1f2937] hover:bg-[#f6f6f6]"
                        onClick={() => requestRemoveStore(store)}
                      >
                        <Trash2 className="size-4" />
                        Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {/* ── Link store drawer ── */}
      {isLinkStoreDrawerOpen && (
        <div
          className="fixed inset-0 z-120 flex justify-end bg-black/40"
          onClick={() => {
            setIsLinkStoreDrawerOpen(false);
            setStoreUrl("");
            setLinkError("");
          }}
        >
          <aside
            className="flex h-full w-full max-w-140 flex-col overflow-hidden bg-white shadow-2xl animate-slideIn"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex-1 overflow-y-auto px-8 py-12">
              <div className="mb-8 flex items-center justify-center gap-4">
                <div className="rounded-md border border-[#e5e7eb] p-4 text-center">
                  <p className="text-sm font-bold leading-none text-[#232323]">
                    UNICSI
                  </p>
                </div>
                <div className="flex items-center gap-2 text-[#7b7b7b]">
                  <span className="h-px w-14 bg-[#d1d5db]" />
                  <Link2 className="size-5" />
                  <span className="h-px w-14 bg-[#d1d5db]" />
                </div>
                <div className="rounded-md border border-[#e5e7eb] p-3">
                  <div className="flex items-center gap-1 text-sm font-bold italic text-[#111827]">
                    <ShoppingBag className="size-4 text-[#67a844]" />
                    shopify
                  </div>
                </div>
              </div>
              <h2 className="mb-6 text-sm font-semibold text-[#3d3d3d]">
                Link your Shopify store in simple steps:
              </h2>
              <ul className="list-disc space-y-5 pl-6 marker:text-[#606060]">
                {linkSteps.map((step) => (
                  <li
                    key={step.id}
                    className="pl-1 text-sm leading-7 text-[#444]"
                  >
                    {step.text}{" "}
                    {step.linkHref && step.linkLabel && (
                      <a
                        href={step.linkHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all text-[#2563eb] underline underline-offset-2"
                      >
                        {step.linkLabel}
                      </a>
                    )}{" "}
                    {step.trailingText && (
                      <span className="text-[#444]">{step.trailingText}</span>
                    )}
                    {step.tooltipContent && step.tooltipLabel && (
                      <span className="group relative ml-2 inline-block align-middle">
                        <span className="cursor-help text-[#2563eb] underline underline-offset-2">
                          {step.tooltipLabel}
                        </span>
                        <span className="pointer-events-none invisible absolute left-0 top-full z-20 w-96 max-w-[70vw] rounded-md border border-[#e5e7eb] bg-white px-3 py-4 text-xs leading-5 text-[#374151] opacity-0 shadow-lg transition-all duration-150 group-hover:visible group-hover:pointer-events-auto group-hover:opacity-100">
                          <span className="mb-2 flex items-center justify-between gap-3">
                            <span className="font-medium text-[#111827]">
                              Shopify scopes
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyTooltipContent(
                                  step.id,
                                  step.tooltipContent!,
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-[#d1d5db] bg-white px-2 py-1 text-[11px] font-medium text-[#374151] transition-colors hover:bg-[#f8fafc]"
                            >
                              {copiedTooltipId === step.id ? (
                                <>
                                  <Check className="size-3.5" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="size-3.5" />
                                  Copy
                                </>
                              )}
                            </button>
                          </span>
                          <span className="block max-h-44 overflow-y-auto pr-1">
                            {step.tooltipContent}
                          </span>
                        </span>
                      </span>
                    )}
                    {step.id === "release" && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsLinkStoreDrawerOpen(false);
                          void openCredentialsModal();
                        }}
                        className="ml-2 text-[#2563eb] underline underline-offset-2 hover:text-[#1d4ed8]"
                      >
                        click here
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
            <div className="shrink-0 border-t border-[#ececec] bg-white px-8 py-6 space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#374151]">
                  Shopify Store URL
                </label>
                <input
                  type="text"
                  value={storeUrl}
                  onChange={(e) => {
                    setStoreUrl(e.target.value);
                    setLinkError("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleLinkStore(e);
                  }}
                  placeholder="your-store.myshopify.com"
                  className="h-10 w-full rounded-sm border border-[#e3e3e3] px-3 text-sm text-[#1f2937] outline-none transition-colors focus:border-[#0097b2]"
                />
                {linkError && (
                  <p className="mt-1.5 text-xs text-red-500">{linkError}</p>
                )}
              </div>
              <Button
                className="h-12 w-full justify-center rounded-xs bg-black text-sm font-semibold text-white hover:cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                onClick={handleLinkStore}
                disabled={isLinking}
              >
                {isLinking ? (
                  <>
                    <svg
                      className="mr-2 size-4 animate-spin"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    >
                      <path
                        d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        strokeOpacity="0.25"
                      />
                      <path d="M21 12a9 9 0 00-9-9" />
                    </svg>
                    Connecting…
                  </>
                ) : (
                  <>
                    <Link2 className="size-5" />
                    Link New Shopify Store
                  </>
                )}
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* ── Edit store modal ── */}
      {isEditModalOpen && editingStore && (
        <div
          className="fixed inset-0 z-130 flex items-center justify-center bg-black/40 p-4"
          onClick={closeEditModal}
        >
          <div
            className="w-full max-w-190 rounded-xl bg-white p-7 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between">
              <h2 className="text-lg font-bold text-[#111827]">
                Edit Store Details
              </h2>
              <button
                type="button"
                aria-label="Close edit store details modal"
                onClick={closeEditModal}
                className="rounded-md p-1 text-[#374151] hover:bg-[#f3f4f6]"
              >
                <X className="size-6" />
              </button>
            </div>
            <div className="mb-6 flex items-end justify-between gap-4">
              <div className="flex gap-10 text-sm text-[#111827]">
                <div>
                  <p className="text-xs text-[#4b5563]">Original Name</p>
                  <p className="text-xs font-semibold">
                    {editingStore.storeName}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#4b5563]">Store URL</p>
                  <p className="text-xs font-semibold">{editingStore.domain}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-base font-bold italic text-[#111827]">
                <ShoppingBag className="size-5 text-[#67a844]" />
                shopify
              </div>
            </div>
            <div className="mb-6 rounded-xl bg-[#f6f6f6] p-4">
              <div className="flex items-start justify-between gap-4 border-b border-[#d4d4d4] pb-4">
                <div className="flex items-start gap-4">
                  <div className="flex h-20 w-20 items-center justify-center border border-[#bdbdbd] bg-white text-[#7b7b7b]">
                    {editLogoUrl ? (
                      <img
                        src={editLogoUrl}
                        alt="Store logo preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageOff className="size-8" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#222]">
                      Shopify Store Logo
                    </p>
                    <p className="text-[12px] leading-6 text-[#6b7280]">
                      File type: JPG, PNG | Max file size: 500kb <br />
                      Recommended dimensions: 1:1
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={onLogoFileChange}
                  />
                  <Button
                    className="h-10 bg-linear-to-r from-[#0097b2] to-[#7ed957] rounded-sm border-[#3f3f3f] px-5 text-sm text-white hover:cursor-pointer"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="size-5" />
                    Change Logo
                  </Button>
                  <Button
                    className="h-10 bg-linear-to-r from-[#0097b2] to-[#7ed957] rounded-sm border-[#3f3f3f] px-4 text-white hover:cursor-pointer"
                    onClick={() => setEditLogoUrl(undefined)}
                  >
                    <Trash2 className="size-5" />
                  </Button>
                </div>
              </div>
              <div className="pt-4">
                <p className="mb-2 text-sm font-semibold text-[#222]">
                  Shopify Store Name
                </p>
                <input
                  type="text"
                  value={editStoreName}
                  onChange={(event) => setEditStoreName(event.target.value)}
                  className="h-10 w-full border border-[#e3e3e3] bg-white px-3 text-xs text-[#1f2937] outline-none focus:border-[#9ca3af]"
                />
                <p className="mt-3 text-xs text-[#6b7280]">
                  <span className="font-semibold text-[#374151]">Note:</span>{" "}
                  Store logo and name will be printed on the shipping labels.{" "}
                  <a
                    href="#"
                    className="font-semibold text-[#111827] underline underline-offset-2"
                  >
                    Show Sample Preview
                  </a>
                  <ExternalLink className="mb-0.5 ml-1 inline size-4" />
                </p>
              </div>
            </div>
            <div className="mb-6 rounded-xl border border-[#e3e3e3] p-4">
              <p className="text-xs text-[#6b7280]">Alternate Domain</p>
              <p className="text-xs font-semibold text-[#1f2937]">
                {editingStore.domain}
              </p>
              <p className="mt-4 border-t border-[#e5e7eb] pt-3 text-xs leading-6 text-[#4b5563]">
                <span className="mr-1 font-semibold">Tip:</span> Showing a
                legitimate alternate domain on the label adds credibility on the
                package for the end Customer and the delivery partner. To know
                how to add an alternate domain,{" "}
                <a
                  href="#"
                  className="font-semibold underline underline-offset-2"
                >
                  Click here
                </a>
              </p>
            </div>
            {editStoreError && (
              <p className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                {editStoreError}
              </p>
            )}
            <Button
              className="h-10 rounded-sm bg-linear-to-r from-[#7ed957] to-[#0097b2] px-7 text-sm font-semibold text-white hover:bg-black/90"
              onClick={updateStoreDetails}
              disabled={isUpdatingStore}
            >
              {isUpdatingStore ? "Updating..." : "Update Store Details"}
            </Button>
          </div>
        </div>
      )}

      {/* ── Remove confirm modal ── */}
      {isRemoveConfirmOpen && pendingRemoveStore && (
        <div
          className="fixed inset-0 z-[135] flex items-center justify-center bg-black/40 p-4"
          onClick={closeRemoveConfirmModal}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-[#111827]">Remove Store?</h3>
            <p className="mt-3 text-sm leading-6 text-[#4b5563]">
              Are you sure you want to remove{" "}
              <span className="font-semibold text-[#111827]">
                {pendingRemoveStore.storeName}
              </span>
              ? This action cannot be undone.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              {removeStoreError && (
                <p className="mr-auto rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                  {removeStoreError}
                </p>
              )}
              <Button
                className="h-10 rounded-sm px-4 text-sm text-black border bg-white hover:bg-white cursor-pointer"
                onClick={closeRemoveConfirmModal}
                disabled={isRemovingStore}
              >
                Cancel
              </Button>
              <Button
                className="h-10 rounded-sm bg-linear-to-r from-[#0097b2] to-[#7ed957] px-5 text-sm text-white cursor-pointer"
                onClick={confirmRemoveStore}
                disabled={isRemovingStore}
              >
                {isRemovingStore ? "Removing..." : "Confirm Remove"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── Credentials Modal ── */}
      {isCredModalOpen && (
        <div
          className="fixed inset-0 z-[160] flex items-center justify-center bg-black/40"
          onClick={closeCredentialsModal}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-[#f0f0f0]">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-gradient-to-br from-[#0097b2] to-[#7ed957]">
                  <ShoppingBag className="size-4 text-white" />
                </span>
                <h2 className="text-base font-bold text-[#111827]">
                  {existingSecretId
                    ? "Shopify Credentials"
                    : "Add Shopify Credentials"}
                </h2>
              </div>
              <button
                onClick={closeCredentialsModal}
                className="rounded-md p-1 text-[#9ca3af] hover:bg-[#f3f4f6] hover:text-[#374151] transition-colors"
                aria-label="Close"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              {secretsError && (
                <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-600">
                  {secretsError}
                </p>
              )}
              {isLoadingSecrets ? (
                <div className="space-y-4 animate-pulse">
                  <div>
                    <div className="h-3 w-28 bg-[#e5e7eb] rounded mb-2" />
                    <div className="h-10 bg-[#f3f4f6] rounded" />
                  </div>
                  <div>
                    <div className="h-3 w-32 bg-[#e5e7eb] rounded mb-2" />
                    <div className="h-10 bg-[#f3f4f6] rounded" />
                  </div>
                </div>
              ) : (
                <>
                  {existingSecretId && !isEditingCredentials && (
                    <div className="flex items-center gap-2 text-xs text-[#16a34a] bg-[#f0fdf4] border border-[#bbf7d0] rounded-lg px-3 py-2">
                      <Check className="size-3.5 shrink-0" />
                      Credentials saved. Click{" "}
                      <span className="font-semibold ml-1">Edit</span>&nbsp;to
                      update them.
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                      Shopify Client ID
                    </label>
                    <input
                      type="text"
                      placeholder={
                        isEditingCredentials ? "Enter Client ID" : ""
                      }
                      value={clientId}
                      readOnly={!isEditingCredentials}
                      onChange={(e) => {
                        setSecretsError("");
                        setClientId(e.target.value);
                      }}
                      className={`w-full h-10 border rounded-md px-3 text-sm outline-none transition-colors ${
                        !isEditingCredentials
                          ? "bg-[#f9fafb] border-[#e5e7eb] text-[#6b7280] cursor-not-allowed select-none"
                          : "bg-white border-[#d1d5db] text-[#111827] focus:border-[#0097b2] focus:ring-1 focus:ring-[#0097b2]/20"
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                      Shopify Client Secret
                    </label>
                    <input
                      type={isEditingCredentials ? "text" : "password"}
                      placeholder={
                        isEditingCredentials ? "Enter Client Secret" : ""
                      }
                      value={clientSecret}
                      readOnly={!isEditingCredentials}
                      onChange={(e) => {
                        setSecretsError("");
                        setClientSecret(e.target.value);
                      }}
                      className={`w-full h-10 border rounded-md px-3 text-sm outline-none transition-colors ${
                        !isEditingCredentials
                          ? "bg-[#f9fafb] border-[#e5e7eb] text-[#6b7280] cursor-not-allowed"
                          : "bg-white border-[#d1d5db] text-[#111827] focus:border-[#0097b2] focus:ring-1 focus:ring-[#0097b2]/20"
                      }`}
                    />
                  </div>
                </>
              )}
            </div>
            {!isLoadingSecrets && (
              <div className="px-6 pb-6 flex justify-end gap-3">
                {existingSecretId && !isEditingCredentials ? (
                  <>
                    <Button
                      variant="outline"
                      className="h-10 px-5 rounded-md text-sm text-[#374151]"
                      onClick={closeCredentialsModal}
                    >
                      Close
                    </Button>
                    <Button
                      className="h-10 px-5 rounded-md text-sm font-semibold text-white bg-gradient-to-r from-[#0097b2] to-[#7ed957] hover:opacity-90 transition-opacity"
                      onClick={() => setIsEditingCredentials(true)}
                    >
                      <Pencil className="size-3.5" />
                      Edit
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="outline"
                      className="h-10 px-5 rounded-md text-sm text-[#374151]"
                      onClick={() => {
                        if (existingSecretId) {
                          setIsEditingCredentials(false);
                        } else {
                          closeCredentialsModal();
                        }
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      disabled={isSubmitting || !clientId || !clientSecret}
                      className="h-10 px-5 rounded-md text-sm font-semibold text-white bg-gradient-to-r from-[#0097b2] to-[#7ed957] hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                      onClick={handleSubmitSecrets}
                    >
                      {isSubmitting ? (
                        <>
                          <svg
                            className="animate-spin size-3.5"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                          >
                            <path
                              d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                              strokeOpacity="0.25"
                            />
                            <path d="M21 12a9 9 0 00-9-9" />
                          </svg>
                          Saving…
                        </>
                      ) : (
                        <>
                          <Check className="size-3.5" />
                          Save
                        </>
                      )}
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── OAuth Success Modal ── */}
      {oauthSuccess && (
        <div
          className="fixed inset-0 z-[170] flex items-center justify-center bg-black/50 p-4"
          onClick={() => !isLinkingStore && setOauthSuccess(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 w-full bg-gradient-to-r from-[#0097b2] to-[#7ed957]" />
            <div className="px-8 py-8 text-center">
              <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-[#f0fdf4] border-4 border-[#bbf7d0]">
                <Check className="size-10 text-[#16a34a] stroke-[2.5]" />
              </div>
              <h2 className="text-xl font-bold text-[#111827] mb-1">
                Store Connected!
              </h2>
              <p className="text-sm text-[#6b7280] mb-6">
                Your Shopify store has been successfully linked to Unicsi.
              </p>

              <div className="rounded-xl border border-[#e5e7eb] bg-[#f9fafb] p-4 text-left space-y-3 mb-6">
                {/* Store Name */}
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#dcfce7]">
                    <Store className="size-3.5 text-[#16a34a]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9ca3af]">
                      Store Name
                    </p>
                    <p className="text-sm font-semibold text-[#111827] break-all">
                      {oauthSuccess.shopName}
                    </p>
                  </div>
                </div>
                <div className="border-t border-[#e5e7eb]" />
                {/* Store URL */}
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#dcfce7]">
                    <ShoppingBag className="size-3.5 text-[#16a34a]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9ca3af]">
                      Store URL
                    </p>
                    <p className="text-sm font-semibold text-[#111827] break-all">
                      {oauthSuccess.shopUrl}
                    </p>
                  </div>
                </div>
                <div className="border-t border-[#e5e7eb]" />
                {/* Access Token */}
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#dcfce7]">
                    <Check className="size-3.5 text-[#16a34a]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9ca3af]">
                      Access Token
                    </p>
                    <p className="text-sm font-mono font-medium text-[#374151] break-all">
                      {oauthSuccess.accessToken}
                    </p>
                  </div>
                </div>
              </div>

              {linkStoreError && (
                <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-600 text-left">
                  {linkStoreError}
                </p>
              )}

              <Button
                disabled={isLinkingStore}
                className="w-full h-11 rounded-lg bg-gradient-to-r from-[#0097b2] to-[#7ed957] text-sm font-semibold text-white hover:opacity-90 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
                onClick={handleSaveLinkedStore}
              >
                {isLinkingStore ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Check className="size-4" />
                    OK
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ── OAuth Failure Modal ── */}
      {oauthError && (
        <div
          className="fixed inset-0 z-[170] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setOauthError(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-2 w-full bg-gradient-to-r from-[#e24b4a] to-[#f09595]" />
            <div className="px-8 py-8 text-center">
              <div className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-[#fcebeb] border-4 border-[#f7c1c1]">
                <X className="size-10 text-[#a32d2d] stroke-[2.5]" />
              </div>
              <h2 className="text-xl font-bold text-[#111827] mb-1">
                Connection Failed
              </h2>
              <p className="text-sm text-[#6b7280] mb-6">
                We couldn't link your Shopify store. Please try again.
              </p>
              <div className="rounded-xl border border-[#e5e7eb] bg-[#f9fafb] p-4 text-left space-y-3 mb-6">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#fee2e2]">
                    <X className="size-3.5 text-[#a32d2d]" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#9ca3af]">
                      Error
                    </p>
                    <p className="text-sm text-[#374151] break-all">
                      {oauthError.message}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1 h-11 rounded-lg text-sm font-semibold text-[#374151]"
                  onClick={() => setOauthError(null)}
                >
                  Dismiss
                </Button>
                <Button
                  className="flex-1 h-11 rounded-lg bg-gradient-to-r from-[#0097b2] to-[#7ed957] text-sm font-semibold text-white hover:opacity-90 transition-opacity"
                  onClick={() => {
                    setOauthError(null);
                    setIsLinkStoreDrawerOpen(true);
                  }}
                >
                  Try Again
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Toast ── */}
      {showUpdateToast && (
        <div className="fixed bottom-6 left-1/2 z-[200] -translate-x-1/2 rounded-md bg-green-600 px-5 py-3 text-sm font-medium text-white shadow-xl">
          Store details updated successfully!
        </div>
      )}
    </div>
  );
}

