import { useEffect, useMemo, useState } from "react";
import { useQueryClient, useMutation, useQuery } from "@tanstack/react-query";
import ProductTable from "./ProductTable";
import Tabs from "./Tabs";
import FiltersBar from "./FiltersBar";
import Pagination from "../ui/Pagination";
import { toast } from "react-toastify";
import {
  updateInventory as updateInventoryApi,
  getProducts,
} from "../services/product/product.service";

const MAIN_TABS = ["Inventory", "Approved", "Purchase Order"];
const STATUS_TABS = ["All", "Pending", "Approved", "Closed"];
const DEFAULT_DATE_FILTER = "All Time";
const DEFAULT_STOCK_FILTER = "All Stock";

const normalizeStatus = (status) => String(status || "").toLowerCase();
const isPendingStatus = (status) => ["draft", "submitted"].includes(status);
const isClosedStatus = (approvalStatus, lifecycleStatus) =>
  approvalStatus === "rejected" ||
  ["inactive", "archived", "paused"].includes(lifecycleStatus);
const numberFormatter = new Intl.NumberFormat("en-IN");

const filterByDate = (createdAt, filterValue) => {
  if (!createdAt || filterValue === DEFAULT_DATE_FILTER) return true;
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return true;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffMs = now.getTime() - created.getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  if (filterValue === "Today") {
    return created >= startOfToday;
  }
  if (filterValue === "Last 7 Days") {
    return diffMs <= 7 * dayMs;
  }
  if (filterValue === "Last 30 Days") {
    return diffMs <= 30 * dayMs;
  }
  return true;
};

const fetchAllProducts = async () => {
  const firstPage = await getProducts({ page: 1, limit: 100 });
  const baseProducts = firstPage?.data?.products ?? [];
  const totalPages = Math.max(1, Number(firstPage?.data?.pagination?.totalPages) || 1);

  if (totalPages === 1) {
    return firstPage;
  }

  const pendingPages = [];
  for (let currentPage = 2; currentPage <= totalPages; currentPage += 1) {
    pendingPages.push(getProducts({ page: currentPage, limit: 100 }));
  }
  const remainingPages = await Promise.all(pendingPages);

  const allProducts = remainingPages.reduce(
    (acc, pageData) => acc.concat(pageData?.data?.products ?? []),
    [...baseProducts],
  );

  return {
    ...firstPage,
    data: {
      ...(firstPage?.data ?? {}),
      products: allProducts,
      pagination: {
        page: 1,
        limit: allProducts.length,
        total: allProducts.length,
        totalPages: 1,
      },
    },
  };
};

export default function ManageProducts() {
  const queryClient = useQueryClient();
  const [activeMainTab, setActiveMainTab] = useState(MAIN_TABS[0]);
  const [activeStatusTab, setActiveStatusTab] = useState(STATUS_TABS[0]);
  const [searchValue, setSearchValue] = useState("");
  const [dateFilter, setDateFilter] = useState(DEFAULT_DATE_FILTER);
  const [stockFilter, setStockFilter] = useState(DEFAULT_STOCK_FILTER);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const {
    data: productsData,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["manage-products-all"],
    queryFn: fetchAllProducts,
  });

  const { mutateAsync: updateInventory, isPending } = useMutation({
    mutationFn: ({ sku, quantity, action }) =>
      updateInventoryApi(sku, { quantity, action }),

    onSuccess: () => {
      toast.success("Inventory updated successfully");
      queryClient.invalidateQueries({ queryKey: ["manage-products-all"] });
    },

    onError: (err) => {
      const message =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        "Inventory update failed";
      toast.error(message);
    },
  });

  const flattenedRows = useMemo(() => {
    const products = productsData?.data?.products ?? [];
    return products.flatMap((item) =>
      (item?.variants ?? []).map((variant) => ({
        id: variant.variant_id ?? `${item.product_id}-${variant.sku}`,
        productDetails: item.title || item.description || "",
        skuId: variant.sku,
        QtyInStock: variant.inventory_quantity ?? 0,
        costPrice: variant.cost_price ?? 0,
        salePrice: variant.price ?? 0,
        compareAtPrice: variant.compare_at_price ?? 0,
        inventoryManagement: variant.inventory_management || "",
        weightGrams: variant.weight_grams ?? 0,
        approvalStatus: normalizeStatus(item.approval_status),
        lifecycleStatus: normalizeStatus(item.lifecycle_status),
        createdAt: item.createdAt ?? item.updatedAt ?? null,
      })),
    );
  }, [productsData]);

  const filteredRows = useMemo(() => {
    const trimmedSearch = searchValue.trim().toLowerCase();
    return flattenedRows.filter((row) => {
      if (activeMainTab === "Approved" && row.approvalStatus !== "approved") {
        return false;
      }
      if (activeMainTab === "Purchase Order" && !isPendingStatus(row.approvalStatus)) {
        return false;
      }

      if (activeStatusTab === "Pending" && !isPendingStatus(row.approvalStatus)) {
        return false;
      }
      if (activeStatusTab === "Approved" && row.approvalStatus !== "approved") {
        return false;
      }
      if (activeStatusTab === "Closed" && !isClosedStatus(row.approvalStatus, row.lifecycleStatus)) {
        return false;
      }

      if (stockFilter === "In Stock" && row.QtyInStock <= 0) {
        return false;
      }
      if (stockFilter === "Low Stock" && !(row.QtyInStock > 0 && row.QtyInStock <= 10)) {
        return false;
      }
      if (stockFilter === "Out of Stock" && row.QtyInStock > 0) {
        return false;
      }

      if (!filterByDate(row.createdAt, dateFilter)) {
        return false;
      }

      if (!trimmedSearch) {
        return true;
      }
      return (
        row.productDetails.toLowerCase().includes(trimmedSearch) ||
        String(row.skuId || "").toLowerCase().includes(trimmedSearch)
      );
    });
  }, [activeMainTab, activeStatusTab, dateFilter, flattenedRows, searchValue, stockFilter]);

  const total = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  useEffect(() => {
    setPage(1);
  }, [activeMainTab, activeStatusTab, dateFilter, searchValue, stockFilter, limit]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * limit;
    return filteredRows.slice(start, start + limit);
  }, [filteredRows, page, limit]);

  const summaryCards = useMemo(() => {
    const totalVariants = flattenedRows.length;
    const inStock = flattenedRows.filter((row) => row.QtyInStock > 0).length;
    const lowStock = flattenedRows.filter(
      (row) => row.QtyInStock > 0 && row.QtyInStock <= 10,
    ).length;
    const outOfStock = flattenedRows.filter((row) => row.QtyInStock <= 0).length;

    return [
      { label: "Total Variants", value: totalVariants, tone: "text-[#0f172a]" },
      { label: "In Stock", value: inStock, tone: "text-emerald-700" },
      { label: "Low Stock", value: lowStock, tone: "text-amber-700" },
      { label: "Out of Stock", value: outOfStock, tone: "text-rose-700" },
    ];
  }, [flattenedRows]);

  const activeFilterCount = useMemo(
    () =>
      [
        activeMainTab !== MAIN_TABS[0],
        activeStatusTab !== STATUS_TABS[0],
        Boolean(searchValue.trim()),
        dateFilter !== DEFAULT_DATE_FILTER,
        stockFilter !== DEFAULT_STOCK_FILTER,
      ].filter(Boolean).length,
    [activeMainTab, activeStatusTab, searchValue, dateFilter, stockFilter],
  );

  const handleClearFilters = () => {
    setActiveMainTab(MAIN_TABS[0]);
    setActiveStatusTab(STATUS_TABS[0]);
    setSearchValue("");
    setDateFilter(DEFAULT_DATE_FILTER);
    setStockFilter(DEFAULT_STOCK_FILTER);
  };

  return (
    <div className="box-border w-full min-w-0 max-w-full pb-6">
      <header className="mb-4 rounded-2xl border border-[#d8eef3] bg-gradient-to-r from-[#f4fbfc] via-white to-[#f7fdf8] px-4 py-4 sm:px-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Manage Products
            </h1>
            <p className="mt-1 text-sm text-slate-600 sm:text-[0.95rem]">
              Monitor stock, approval stages, and inventory updates in one clean view.
            </p>
          </div>
          <div className="inline-flex h-fit items-center rounded-full border border-[#ccecf1] bg-white px-3 py-1 text-xs font-semibold text-[#0d7490]">
            {numberFormatter.format(flattenedRows.length)} variants loaded
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {summaryCards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-[#e2f2f6] bg-white/90 px-3 py-2.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]"
            >
              <p className="text-[0.7rem] font-semibold uppercase tracking-wide text-slate-500">
                {card.label}
              </p>
              <p className={`mt-1 text-lg font-bold ${card.tone}`}>
                {numberFormatter.format(card.value)}
              </p>
            </div>
          ))}
        </div>
      </header>

      <section className="mb-4 rounded-2xl border border-[#d8eef3] bg-white p-3 shadow-[0_4px_20px_rgba(14,165,233,0.05)] sm:p-4">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Product View
            </p>
            <p className="text-xs text-slate-500 sm:text-sm">
              Choose which workflow bucket you want to manage.
            </p>
          </div>
          {activeFilterCount > 0 ? (
            <span className="rounded-full border border-[#bee4eb] bg-[#eef9fb] px-2.5 py-1 text-xs font-semibold text-[#0f728c]">
              {activeFilterCount} filter{activeFilterCount > 1 ? "s" : ""} active
            </span>
          ) : null}
        </div>

        <Tabs tabItems={MAIN_TABS} activeTab={activeMainTab} onChange={setActiveMainTab} />
      </section>

      <FiltersBar
        type="manage-product"
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        dateFilter={dateFilter}
        onDateFilterChange={setDateFilter}
        stockFilter={stockFilter}
        onStockFilterChange={setStockFilter}
        inventoryStatusFilter={activeStatusTab}
        inventoryStatusOptions={STATUS_TABS}
        onInventoryStatusFilterChange={setActiveStatusTab}
        activeFilterCount={activeFilterCount}
        onClearFilters={handleClearFilters}
      />

      <div className="mb-3 mt-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-600">
          {isLoading || isFetching
            ? "Loading products..."
            : `Showing ${numberFormatter.format(paginatedRows.length)} of ${numberFormatter.format(total)} variant(s)`}
        </p>
      </div>

      <ProductTable
        rows={paginatedRows}
        isLoading={isLoading || isFetching}
        error={error}
        onRetry={refetch}
        updateInventory={updateInventory}
        isUpdating={isPending}
      />

      <Pagination
        page={page}
        totalPages={totalPages}
        total={total}
        limit={limit}
        onPageChange={setPage}
        onLimitChange={(newLimit) => { setLimit(newLimit); setPage(1); }}
      />
    </div>
  );
}
