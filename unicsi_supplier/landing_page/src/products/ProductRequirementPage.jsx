import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import FiltersBar from "./FiltersBar";
import RequirementCard from "./RequirementCard";
import Pagination from "../ui/Pagination";
import { getRequestProducts } from "../services/prodile/profile.service";

const DEFAULT_DATE_FILTER = "All Time";
const DEFAULT_STATUS_FILTER = "All Status";
const STATUS_FILTER_OPTIONS = [
  DEFAULT_STATUS_FILTER,
  "Pending",
  "In Review",
  "Fulfilled",
  "Rejected",
];

const STATUS_FILTER_TO_KEY = {
  Pending: "pending",
  "In Review": "in_review",
  Fulfilled: "fulfilled",
  Rejected: "rejected",
};

const normalizeStatusKey = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

const hasDateMatch = (createdAt, dateFilter) => {
  if (dateFilter === DEFAULT_DATE_FILTER) return true;

  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return false;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayMs = 24 * 60 * 60 * 1000;
  const diffMs = now.getTime() - created.getTime();

  if (dateFilter === "Today") return created >= startOfToday;
  if (dateFilter === "Last 7 Days") return diffMs <= 7 * dayMs;
  if (dateFilter === "Last 30 Days") return diffMs <= 30 * dayMs;
  return true;
};

const mapRequests = (response) => {
  const requests = response?.data?.data?.requests;
  if (!Array.isArray(requests)) return [];

  return requests.map((item, index) => ({
    id: item?.requestId || `req-${index}`,
    requestId: item?.requestId || "",
    title: String(item?.productName || "").trim(),
    category: String(item?.productCategory || "").trim(),
    imageUrl: String(item?.productImageUrl || "").trim(),
    productUrl: String(item?.productUrl || "").trim(),
    expectedPrice: Number(item?.expectedPrice || 0),
    expectedDailyOrders:
      item?.expectedDailyOrders == null ? null : Number(item?.expectedDailyOrders),
    status: item?.status || "PENDING",
    submittedAt: item?.submittedAt || null,
  }));
};

export default function ProductRequirementPage() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const [dateFilter, setDateFilter] = useState(DEFAULT_DATE_FILTER);
  const [statusFilter, setStatusFilter] = useState(DEFAULT_STATUS_FILTER);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const fetchRequests = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }

    try {
      const response = await getRequestProducts();
      setRequests(mapRequests(response));
    } catch (requestError) {
      if (!silent) {
        const message =
          requestError?.response?.data?.error ||
          requestError?.response?.data?.message ||
          requestError?.message ||
          "Failed to load product requirements";
        setError(message);
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  useEffect(() => {
    const timer = setInterval(() => {
      void fetchRequests({ silent: true });
    }, 45000);

    const handleWindowFocus = () => {
      void fetchRequests({ silent: true });
    };

    window.addEventListener("focus", handleWindowFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [fetchRequests]);

  const filteredRequests = useMemo(() => {
    const query = searchValue.trim().toLowerCase();
    const selectedStatusKey = STATUS_FILTER_TO_KEY[statusFilter] || null;

    return requests.filter((request) => {
      if (selectedStatusKey && normalizeStatusKey(request.status) !== selectedStatusKey) {
        return false;
      }

      if (!hasDateMatch(request.submittedAt, dateFilter)) {
        return false;
      }

      if (!query) return true;

      const haystack = [
        request.requestId,
        request.title,
        request.category,
        request.productUrl,
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [requests, searchValue, dateFilter, statusFilter]);

  useEffect(() => {
    setPage(1);
  }, [searchValue, dateFilter, statusFilter, limit]);

  const total = filteredRequests.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedRequests = useMemo(() => {
    const startIndex = (page - 1) * limit;
    return filteredRequests.slice(startIndex, startIndex + limit);
  }, [filteredRequests, page, limit]);

  const handleClearFilters = () => {
    setSearchValue("");
    setDateFilter(DEFAULT_DATE_FILTER);
    setStatusFilter(DEFAULT_STATUS_FILTER);
  };

  const handleStartSelling = (request) => {
    const query = new URLSearchParams();
    if (request?.requestId) query.set("source_request_id", request.requestId);
    if (request?.title) query.set("title", request.title);
    if (request?.category) query.set("category", request.category);
    if (request?.expectedPrice) query.set("expected_price", String(request.expectedPrice));
    if (request?.imageUrl) query.set("image_url", request.imageUrl);
    if (request?.productUrl) query.set("product_url", request.productUrl);

    const nextPath = `/products/add${query.toString() ? `?${query.toString()}` : ""}`;
    navigate(nextPath);
  };

  return (
    <div className="box-border w-full min-w-0 max-w-full pb-6">
      <header className="mb-4 min-w-0 sm:mb-5">
        <h1 className="mb-2 break-words text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">
          Product Requirement
        </h1>
        <p className="max-w-3xl break-words text-sm leading-relaxed text-gray-600 sm:text-base">
          Review source requests and start listing products directly from this page.
        </p>
      </header>

      <FiltersBar
        type="manage-product-requirements"
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        dateFilter={dateFilter}
        onDateFilterChange={setDateFilter}
        requirementStatusFilter={statusFilter}
        onRequirementStatusFilterChange={setStatusFilter}
        requirementStatusOptions={STATUS_FILTER_OPTIONS}
        onClearFilters={handleClearFilters}
      />

      <div className="mb-3 mt-2 text-sm font-medium text-slate-600">
        {loading ? "Loading product requirements..." : `${total} requirement(s) found`}
      </div>

      <div className="mt-1 min-w-0 w-full max-w-full">
        {loading ? (
          <div
            className="flex min-h-[160px] w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[#b8e8f0] bg-[#f8fdfe] px-4 py-10 text-center text-gray-600"
            role="status"
            aria-live="polite"
          >
            <span className="inline-block h-9 w-9 animate-spin rounded-full border-2 border-[#0097b2] border-t-transparent" />
            <p className="text-sm font-medium">Loading products...</p>
          </div>
        ) : error ? (
          <div
            className="rounded-xl border border-red-200 bg-red-50/90 px-4 py-4 text-sm text-red-800 sm:text-base"
            role="alert"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void fetchRequests()}
              className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-100"
            >
              Retry
            </button>
          </div>
        ) : total === 0 ? (
          <p className="rounded-xl border border-[#e0f4f7] bg-white px-4 py-8 text-center text-sm text-gray-600 sm:text-base">
            No product requirements found for selected filters.
          </p>
        ) : (
          <>
            <div
              className="grid w-full min-w-0 auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 lg:grid-cols-4"
              style={{ boxSizing: "border-box" }}
            >
              {paginatedRequests.map((request) => (
                <RequirementCard
                  key={request.id}
                  request={request}
                  onStartSelling={handleStartSelling}
                />
              ))}
            </div>

            <Pagination
              page={page}
              totalPages={totalPages}
              total={total}
              limit={limit}
              onPageChange={setPage}
              onLimitChange={(newLimit) => {
                setLimit(newLimit);
                setPage(1);
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
