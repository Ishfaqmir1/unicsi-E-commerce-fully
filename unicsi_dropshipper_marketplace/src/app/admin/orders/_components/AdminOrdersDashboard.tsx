"use client"

import { useEffect, useMemo, useState } from "react"
import {
  ChevronLeft,
  ChevronRight,
  CircleX,
  Clock3,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { apiClient } from "@/lib/api-client"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  emptyAdminOrdersData,
  useAdminOrders,
  type AdminOrderListRow,
  type AdminOrderPaymentMethod,
  type AdminOrderPaymentStatus,
  type AdminOrdersStatusFilter,
} from "@/hooks/useAdminOrders"

const PAGE_SIZE = 10

const STATUS_TONE: Record<string, string> = {
  Pending: "bg-amber-100 text-amber-900 border-amber-200",
  Hold: "bg-orange-100 text-orange-900 border-orange-200",
  Dispatched: "bg-sky-100 text-sky-900 border-sky-200",
  In_Transit: "bg-blue-100 text-blue-900 border-blue-200",
  Delivered: "bg-emerald-100 text-emerald-900 border-emerald-200",
  Cancelled: "bg-rose-100 text-rose-900 border-rose-200",
  Refunded: "bg-zinc-200 text-zinc-900 border-zinc-300",
}

const PAYMENT_TONE: Record<string, string> = {
  COD: "bg-amber-100 text-amber-900 border-amber-200",
  Prepaid: "bg-emerald-100 text-emerald-900 border-emerald-200",
}

const STATUS_OPTIONS: Array<{ label: string; value: AdminOrdersStatusFilter }> = [
  { label: "All statuses", value: "all" },
  { label: "Processing", value: "processing" },
  { label: "Shipped", value: "shipped" },
  { label: "Delivered", value: "delivered" },
  { label: "Cancelled", value: "cancelled" },
  { label: "RTO", value: "rto" },
  { label: "Refunded", value: "refunded" },
]

const PAYMENT_METHOD_OPTIONS: Array<{ label: string; value: AdminOrderPaymentMethod }> = [
  { label: "All methods", value: "all" },
  { label: "COD", value: "COD" },
  { label: "Prepaid", value: "Prepaid" },
]

const PAYMENT_STATUS_OPTIONS: Array<{ label: string; value: AdminOrderPaymentStatus }> = [
  { label: "All payment states", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "COD Collected", value: "cod_collected" },
  { label: "Remitted", value: "remitted" },
  { label: "Settled", value: "settled" },
  { label: "Refunded", value: "refunded" },
]

type AdminOrdersDashboardProps = {
  title: string
  description: string
  initialStatus?: AdminOrdersStatusFilter
  initialSearch?: string
  initialOrderId?: string
  initialHighlightOrderId?: string
  lockStatus?: boolean
}

type SupplierOption = {
  supplier_id: string
  name: string | null
  account_status: string | null
}

type SupplierListResponse = {
  success?: boolean
  data?: Array<{
    supplier_id?: string
    name?: string | null
    account_status?: string | null
  }>
  message?: string
}

const REASSIGNABLE_STATUSES = new Set(["Pending"])

const formatNumber = (value: unknown) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return "0"
  return numeric.toLocaleString("en-IN")
}

const formatPercent = (value: unknown) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return "0.00%"
  return `${numeric.toFixed(2)}%`
}

const formatCurrency = (value: unknown) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return "Rs.0"
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(numeric)
}

const formatCompactCurrency = (value: unknown) => {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return "Rs.0"
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(numeric)
}

const safeDisplay = (value: string | null | undefined) => {
  const text = String(value || "").trim()
  return text || "--"
}

function buildPageWindow(currentPage: number, totalPages: number) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }
  if (currentPage <= 3) {
    return [1, 2, 3, 4, 5]
  }
  if (currentPage >= totalPages - 2) {
    return [
      totalPages - 4,
      totalPages - 3,
      totalPages - 2,
      totalPages - 1,
      totalPages,
    ]
  }
  return [
    currentPage - 2,
    currentPage - 1,
    currentPage,
    currentPage + 1,
    currentPage + 2,
  ]
}

export function AdminOrdersDashboard({
  title,
  description,
  initialStatus = "all",
  initialSearch = "",
  initialOrderId = "",
  initialHighlightOrderId = "",
  lockStatus = false,
}: AdminOrdersDashboardProps) {
  const [page, setPage] = useState(1)
  const [searchInput, setSearchInput] = useState(initialSearch)
  const [search, setSearch] = useState(initialSearch.trim())
  const [orderIdFilter, setOrderIdFilter] = useState(initialOrderId.trim())
  const [highlightOrderId, setHighlightOrderId] = useState(
    initialHighlightOrderId.trim(),
  )
  const [status, setStatus] = useState<AdminOrdersStatusFilter>(initialStatus)
  const [paymentMethod, setPaymentMethod] = useState<AdminOrderPaymentMethod>("all")
  const [paymentStatus, setPaymentStatus] = useState<AdminOrderPaymentStatus>("all")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [selectedSupplierId, setSelectedSupplierId] = useState("")
  const [reassignOpen, setReassignOpen] = useState(false)
  const [reassignOrder, setReassignOrder] = useState<AdminOrderListRow | null>(null)
  const [reassignSupplierId, setReassignSupplierId] = useState("")
  const [reassignReason, setReassignReason] = useState("")
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelOrder, setCancelOrder] = useState<AdminOrderListRow | null>(null)
  const [cancelReason, setCancelReason] = useState("")
  const [actionMessage, setActionMessage] = useState("")
  const [actionError, setActionError] = useState("")
  const queryClient = useQueryClient()

  const {
    data,
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useAdminOrders({
    page,
    limit: PAGE_SIZE,
    search,
    orderId: orderIdFilter,
    status,
    supplierId: selectedSupplierId,
    paymentMethod,
    paymentStatus,
    startDate,
    endDate,
  })

  const resolvedData = data || emptyAdminOrdersData
  const summary = resolvedData.summary
  const rows = resolvedData.orders
  const supplierRows = resolvedData.supplier_summary
  const pagination = resolvedData.pagination
  const totalPages = Math.max(1, pagination.totalPages || 1)
  const totalItems = Math.max(0, pagination.totalItems || 0)
  const visiblePages = buildPageWindow(page, totalPages)

  const {
    data: supplierOptions = [],
    isLoading: supplierOptionsLoading,
    isError: supplierOptionsError,
  } = useQuery({
    queryKey: ["admin-order-reassign-suppliers"],
    staleTime: 120_000,
    queryFn: async (): Promise<SupplierOption[]> => {
      const response = (await apiClient.get(
        "admin/get-all-suppliers?all=true&status=active",
        { silent: true },
      )) as SupplierListResponse

      if (response?.success === false) {
        throw new Error(response.message || "Failed to fetch suppliers")
      }

      const rows = Array.isArray(response?.data) ? response.data : []
      return rows
        .map((row) => ({
          supplier_id: String(row?.supplier_id || "").trim(),
          name: row?.name ?? null,
          account_status: row?.account_status ?? null,
        }))
        .filter((row) => row.supplier_id.length > 0)
    },
  })

  const reassignMutation = useMutation({
    mutationFn: async ({
      orderId,
      supplierId,
      reason,
    }: {
      orderId: string
      supplierId: string
      reason: string
    }) => {
      const response = (await apiClient.patch(`admin/orders/${orderId}/reassign`, {
        supplier_id: supplierId,
        reason,
      }, { silent: true })) as { success?: boolean; message?: string }

      if (response?.success === false) {
        throw new Error(response?.message || "Failed to reassign order")
      }

      return response
    },
    onSuccess: async (response) => {
      setActionError("")
      setActionMessage(response?.message || "Order reassigned successfully")
      setReassignOpen(false)
      setReassignOrder(null)
      setReassignSupplierId("")
      setReassignReason("")
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
      ])
    },
    onError: (error) => {
      setActionMessage("")
      setActionError(error instanceof Error ? error.message : "Failed to reassign order")
    },
  })

  const cancelMutation = useMutation({
    mutationFn: async ({
      orderId,
      reason,
    }: {
      orderId: string
      reason: string
    }) => {
      const response = (await apiClient.patch(`admin/orders/${orderId}/cancel`, {
        reason,
      }, { silent: true })) as { success?: boolean; message?: string }

      if (response?.success === false) {
        throw new Error(response?.message || "Failed to cancel order")
      }

      return response
    },
    onSuccess: async (response) => {
      setActionError("")
      setActionMessage(response?.message || "Order cancelled successfully")
      setCancelOpen(false)
      setCancelOrder(null)
      setCancelReason("")
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ["admin-orders"] }),
      ])
    },
    onError: (error) => {
      setActionMessage("")
      setActionError(error instanceof Error ? error.message : "Failed to cancel order")
    },
  })

  const selectedSupplier = useMemo(
    () =>
      supplierRows.find((supplier) => supplier.supplier_id === selectedSupplierId) ||
      null,
    [selectedSupplierId, supplierRows],
  )

  const currentReassignSupplierId = useMemo(
    () => String(reassignOrder?.supplier?.supplier_id || "").trim(),
    [reassignOrder],
  )

  const reassignSupplierOptions = useMemo(() => {
    if (!reassignOrder) return []

    const normalized = supplierOptions
      .filter((supplier) => String(supplier?.supplier_id || "").trim().length > 0)
      .map((supplier) => ({
        supplier_id: String(supplier.supplier_id).trim(),
        name: supplier.name,
        account_status: supplier.account_status,
      }))

    const hasCurrent = normalized.some(
      (supplier) => supplier.supplier_id === currentReassignSupplierId,
    )

    if (!hasCurrent && currentReassignSupplierId) {
      normalized.unshift({
        supplier_id: currentReassignSupplierId,
        name: reassignOrder?.supplier?.name || "Current Supplier",
        account_status: reassignOrder?.supplier?.account_status || null,
      })
    }

    if (!currentReassignSupplierId) {
      return normalized
    }

    const current = normalized.find(
      (supplier) => supplier.supplier_id === currentReassignSupplierId,
    )
    return current ? [current] : []
  }, [currentReassignSupplierId, reassignOrder, supplierOptions])

  const canSubmitReassign =
    !!reassignOrder?.order_id &&
    !!reassignSupplierId &&
    !!currentReassignSupplierId &&
    reassignSupplierId === currentReassignSupplierId

  const openReassignDialog = (order: AdminOrderListRow) => {
    const currentSupplierId = String(order?.supplier?.supplier_id || "").trim()
    setActionError("")
    setActionMessage("")
    setReassignOrder(order)
    setReassignReason("")
    setReassignSupplierId(currentSupplierId)
    setReassignOpen(true)
  }

  const submitReassignment = async () => {
    if (!reassignOrder?.order_id) {
      setActionError("Unable to identify order for reassignment")
      return
    }
    if (!reassignSupplierId) {
      setActionError("Please select a supplier")
      return
    }

    setActionError("")
    setActionMessage("")
    await reassignMutation.mutateAsync({
      orderId: reassignOrder.order_id,
      supplierId: reassignSupplierId,
      reason: reassignReason.trim(),
    })
  }

  const openCancelDialog = (order: AdminOrderListRow) => {
    setActionError("")
    setActionMessage("")
    setCancelOrder(order)
    setCancelReason("")
    setCancelOpen(true)
  }

  const submitCancelOrder = async () => {
    if (!cancelOrder?.order_id) {
      setActionError("Unable to identify order for cancellation")
      return
    }

    setActionError("")
    setActionMessage("")
    await cancelMutation.mutateAsync({
      orderId: cancelOrder.order_id,
      reason: cancelReason.trim(),
    })
  }

  const activeFilterCount = useMemo(() => {
    let total = 0
    if (search) total += 1
    if (orderIdFilter) total += 1
    if (!lockStatus && status !== "all") total += 1
    if (paymentMethod !== "all") total += 1
    if (paymentStatus !== "all") total += 1
    if (startDate) total += 1
    if (endDate) total += 1
    if (selectedSupplierId) total += 1
    return total
  }, [
    endDate,
    lockStatus,
    paymentMethod,
    paymentStatus,
    search,
    orderIdFilter,
    selectedSupplierId,
    startDate,
    status,
  ])

  const resetFilters = () => {
    setSearchInput("")
    setSearch("")
    setOrderIdFilter("")
    setHighlightOrderId("")
    if (!lockStatus) setStatus("all")
    setPaymentMethod("all")
    setPaymentStatus("all")
    setStartDate("")
    setEndDate("")
    setSelectedSupplierId("")
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    if (lockStatus) {
      setStatus(initialStatus)
    }
  }, [initialStatus, lockStatus])

  useEffect(() => {
    const normalizedSearch = String(initialSearch || "").trim()
    setSearchInput(normalizedSearch)
    setSearch(normalizedSearch)
  }, [initialSearch])

  useEffect(() => {
    setOrderIdFilter(String(initialOrderId || "").trim())
  }, [initialOrderId])

  useEffect(() => {
    setHighlightOrderId(String(initialHighlightOrderId || "").trim())
  }, [initialHighlightOrderId])

  useEffect(() => {
    setPage(1)
  }, [search, orderIdFilter, status, paymentMethod, paymentStatus, startDate, endDate, selectedSupplierId])

  useEffect(() => {
    if (!isLoading && page > totalPages) {
      setPage(totalPages)
    }
  }, [isLoading, page, totalPages])

  useEffect(() => {
    if (!reassignOpen) return
    if (reassignSupplierId) return
    if (!currentReassignSupplierId) return
    setReassignSupplierId(currentReassignSupplierId)
  }, [currentReassignSupplierId, reassignOpen, reassignSupplierId])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">{title}</h1>
          <p className="mt-1 text-muted-foreground">{description}</p>
          {selectedSupplier ? (
            <div className="mt-2 flex items-center gap-2">
              <Badge variant="outline">
                Supplier filter: {safeDisplay(selectedSupplier.name)}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedSupplierId("")}
              >
                Clear
              </Button>
            </div>
          ) : null}
        </div>
        <Button
          variant="outline"
          onClick={() => refetch()}
          disabled={isFetching}
          className="w-full md:w-auto"
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Total orders</p>
            <p className="mt-2 text-3xl font-semibold">{formatNumber(summary.total_orders)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Cancelled</p>
            <p className="mt-2 text-3xl font-semibold text-rose-700">
              {formatNumber(summary.cancelled_orders)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Rate: {formatPercent(summary.cancellation_rate)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Delivered</p>
            <p className="mt-2 text-3xl font-semibold text-emerald-700">
              {formatNumber(summary.delivered_orders)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              GMV: {formatCurrency(summary.delivered_gmv)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Processing</p>
            <p className="mt-2 text-3xl font-semibold text-amber-700">
              {formatNumber(summary.processing_orders)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Shipped: {formatNumber(summary.shipped_orders)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Total GMV</p>
            <p className="mt-2 text-3xl font-semibold">{formatCurrency(summary.total_gmv)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              AOV: {formatCurrency(summary.avg_order_value)}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/70 shadow-sm">
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Filter className="h-4 w-4" />
                Filters
              </CardTitle>
              <CardDescription className="mt-1">
                Use filters to inspect live order data from shopify_orders.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={activeFilterCount > 0 ? "default" : "outline"}>
                {activeFilterCount} active
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={resetFilters}
                disabled={activeFilterCount === 0}
              >
                <CircleX className="mr-2 h-4 w-4" />
                Reset
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-xl border border-border/60 bg-muted/25 p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="relative md:col-span-2 xl:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search by order ID, customer, supplier, AWB, tracking"
                  className="h-10 pl-9"
                />
              </div>

              <Select
                value={paymentMethod}
                onValueChange={(value) => setPaymentMethod(value as AdminOrderPaymentMethod)}
              >
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Payment method" />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHOD_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select
                value={paymentStatus}
                onValueChange={(value) => setPaymentStatus(value as AdminOrderPaymentStatus)}
              >
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Payment status" />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="mr-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Quick Status:
              </div>
              {STATUS_OPTIONS.map((option) => {
                const isActive = (lockStatus ? initialStatus : status) === option.value
                return (
                  <Button
                    key={option.value}
                    type="button"
                    size="sm"
                    variant={isActive ? "default" : "outline"}
                    className="h-8 rounded-full px-3 text-xs"
                    disabled={lockStatus}
                    onClick={() => setStatus(option.value)}
                  >
                    {option.label}
                  </Button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <Clock3 className="h-3.5 w-3.5" />
                Start Date
              </p>
              <Input
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="h-10"
              />
            </div>

            <div className="space-y-1">
              <p className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <Clock3 className="h-3.5 w-3.5" />
                End Date
              </p>
              <Input
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="h-10"
              />
            </div>

            <div className="space-y-1 md:col-span-2 xl:col-span-2">
              <p className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                <Clock3 className="h-3.5 w-3.5" />
                Quick Date Presets
              </p>
              <div className="flex h-10 flex-wrap items-center gap-2 rounded-md border border-border bg-background px-2 py-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 rounded-full px-3 text-xs"
                  onClick={() => {
                    const now = new Date()
                    const iso = now.toISOString().slice(0, 10)
                    setStartDate(iso)
                    setEndDate(iso)
                  }}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 rounded-full px-3 text-xs"
                  onClick={() => {
                    const end = new Date()
                    const start = new Date()
                    start.setDate(end.getDate() - 6)
                    setStartDate(start.toISOString().slice(0, 10))
                    setEndDate(end.toISOString().slice(0, 10))
                  }}
                >
                  Last 7 days
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 rounded-full px-3 text-xs"
                  onClick={() => {
                    const end = new Date()
                    const start = new Date()
                    start.setDate(end.getDate() - 29)
                    setStartDate(start.toISOString().slice(0, 10))
                    setEndDate(end.toISOString().slice(0, 10))
                  }}
                >
                  Last 30 days
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-7 rounded-full px-3 text-xs"
                  onClick={() => {
                    setStartDate("")
                    setEndDate("")
                  }}
                >
                  Clear dates
                </Button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 bg-background p-3">
            <Badge variant="outline">Status: {lockStatus ? initialStatus : status}</Badge>
            <Badge variant="outline">Payment: {paymentMethod}</Badge>
            <Badge variant="outline">State: {paymentStatus}</Badge>
            {selectedSupplier ? (
              <Badge variant="outline">Supplier: {safeDisplay(selectedSupplier.name)}</Badge>
            ) : null}
            <div className="ml-auto">
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                disabled={activeFilterCount === 0}
              >
                Reset all filters
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>All Orders</CardTitle>
          <CardDescription>
            Showing page {pagination.page} of {totalPages} ({formatNumber(totalItems)} orders)
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-rose-900">
              Failed to load orders: {error instanceof Error ? error.message : "Unknown error"}
            </div>
          ) : null}

          {actionError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
              {actionError}
            </div>
          ) : null}

          {actionMessage ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              {actionMessage}
            </div>
          ) : null}

          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-10 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
              No orders found for the selected filters.
            </div>
          ) : (
            <div className="rounded-lg border border-border/60">
              <Table className="table-fixed text-xs md:text-sm [&_th]:whitespace-nowrap [&_th]:px-2 [&_td]:px-2">
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Dropshipper</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const canReassign =
                      REASSIGNABLE_STATUSES.has(String(row.status || "")) && !!row.order_id
                    const canCancel = Boolean(row.can_cancel && row.order_id)
                    const needsDuplicateAttention = Boolean(row.needs_duplicate_attention)
                    const duplicateOrders = Array.isArray(row.duplicate_orders)
                      ? row.duplicate_orders
                      : []
                    const duplicateCount = Math.max(
                      0,
                      Number(row.duplicate_order_count || duplicateOrders.length || 0),
                    )
                    const isBulkQuantityOrder = Number(row.quantity_total || 0) > 1
                    const shouldBlink = needsDuplicateAttention || isBulkQuantityOrder
                    const rowHighlight = needsDuplicateAttention
                      ? "bg-rose-50/90"
                      : "bg-amber-50/80"
                    const isTargetOrder =
                      !!highlightOrderId &&
                      String(row.order_id || "").trim() === highlightOrderId
                    const rowClassName = [
                      shouldBlink ? `animate-pulse ${rowHighlight}` : "",
                      isTargetOrder ? "ring-1 ring-rose-300 bg-rose-50/60" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")

                    return (
                    <TableRow
                      key={row.order_id}
                      className={rowClassName || undefined}
                    >
                      <TableCell className="align-top">
                        <div className="max-w-[150px]">
                          <p className="font-semibold truncate">
                            {safeDisplay(row.shopify_order_id || row.shopify_order_name || row.order_id)}
                          </p>
                          {isTargetOrder ? (
                            <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700">
                              <span className="relative flex h-2.5 w-2.5">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-500 opacity-75" />
                                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-600" />
                              </span>
                              Target order
                            </span>
                          ) : null}
                        </div>
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="space-y-1 max-w-[180px]">
                          <p className="font-medium truncate">{safeDisplay(row.customer_name)}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {safeDisplay(
                              (row as any)?.customer_city ||
                                (row as any)?.shipping_city ||
                                (row as any)?.city,
                            )}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell className="text-right align-top">
                        <p className="font-semibold whitespace-nowrap">
                          {formatCompactCurrency(row.total_price)}
                        </p>
                      </TableCell>

                      <TableCell className="align-top">
                        <Badge
                          className={
                            PAYMENT_TONE[row.payment_method || ""] ||
                            "bg-zinc-100 text-zinc-900 border-zinc-200"
                          }
                        >
                          {safeDisplay(row.payment_method)}
                        </Badge>
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="flex flex-col items-start gap-1">
                          <Badge
                            className={
                              STATUS_TONE[row.status || ""] ||
                              "bg-zinc-100 text-zinc-900 border-zinc-200"
                            }
                          >
                            {safeDisplay(row.status)}
                          </Badge>
                          {needsDuplicateAttention ? (
                            <div className="group relative">
                              <Badge className="border border-rose-300 bg-rose-100 text-rose-900">
                                Duplicate ({Math.max(2, duplicateCount)})
                              </Badge>
                              {duplicateOrders.length > 0 ? (
                                <div className="absolute left-0 top-full z-50 mt-1 hidden w-72 rounded-md border border-rose-200 bg-white p-2 shadow-lg group-hover:block">
                                  <p className="mb-1 text-[11px] font-semibold text-rose-700">
                                    Duplicate Order IDs
                                  </p>
                                  <div className="max-h-44 space-y-1 overflow-auto pr-1">
                                    {duplicateOrders.map((duplicateOrder) => {
                                      const targetOrderId = String(
                                        duplicateOrder?.order_id || "",
                                      ).trim()
                                      if (!targetOrderId) return null
                                      const orderLabel = safeDisplay(
                                        duplicateOrder.shopify_order_id ||
                                          duplicateOrder.shopify_order_name ||
                                          targetOrderId,
                                      )
                                      const href = `/admin/orders?order_id=${encodeURIComponent(
                                        targetOrderId,
                                      )}&search=${encodeURIComponent(
                                        targetOrderId,
                                      )}&highlight_order_id=${encodeURIComponent(targetOrderId)}`
                                      return (
                                        <a
                                          key={targetOrderId}
                                          href={href}
                                          className="block rounded px-2 py-1 text-xs text-rose-700 transition-colors hover:bg-rose-50 hover:underline"
                                        >
                                          {orderLabel}
                                        </a>
                                      )
                                    })}
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                          {isBulkQuantityOrder ? (
                            <Badge className="border border-amber-300 bg-amber-100 text-amber-900">
                              Multi qty (x{Math.max(2, Number(row.quantity_total || 0))})
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="space-y-1 max-w-[160px]">
                          <p className="font-medium truncate">{safeDisplay(row.dropshipper.name)}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {safeDisplay(row.dropshipper.phone_number)}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="space-y-1 max-w-[160px]">
                          <p className="font-medium truncate">{safeDisplay(row.supplier.name)}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {safeDisplay(row.supplier.number)}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell className="align-top">
                        <div className="flex flex-col items-start gap-1 lg:flex-row lg:items-center">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            disabled={!canReassign || reassignMutation.isPending}
                            onClick={() => openReassignDialog(row)}
                          >
                            Reassign
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-xs"
                            disabled={!canCancel || cancelMutation.isPending}
                            onClick={() => openCancelDialog(row)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {rows.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Page {pagination.page} of {totalPages}
              </p>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                {visiblePages.map((pageNo) => (
                  <Button
                    key={pageNo}
                    variant={pageNo === page ? "default" : "outline"}
                    size="sm"
                    onClick={() => setPage(pageNo)}
                  >
                    {pageNo}
                  </Button>
                ))}
                <Button
                  variant="outline"
                  size="icon"
                  disabled={page >= totalPages}
                  onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              Status Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {resolvedData.status_breakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground">No status data yet.</p>
            ) : (
              resolvedData.status_breakdown.map((row) => (
                <div
                  key={row.status}
                  className="flex items-center justify-between rounded-lg border p-3"
                >
                  <span className="text-sm font-medium">{safeDisplay(row.status)}</span>
                  <Badge variant="outline">{formatNumber(row.count)}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4" />
              Payment Breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {resolvedData.payment_breakdown.length === 0 ? (
              <p className="text-sm text-muted-foreground">No payment data yet.</p>
            ) : (
              resolvedData.payment_breakdown.map((row) => (
                <div
                  key={row.payment_method}
                  className="flex items-center justify-between rounded-lg border p-3"
                >
                  <div>
                    <p className="text-sm font-medium">{safeDisplay(row.payment_method)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatCurrency(row.amount || 0)}
                    </p>
                  </div>
                  <Badge variant="outline">{formatNumber(row.count)}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Supplier-wise Order Performance</CardTitle>
          <CardDescription>
            Complete supplier-level order and cancellation view from real shopify_orders data.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {supplierRows.length === 0 ? (
            <div className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
              No supplier aggregates available for current filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Delivered</TableHead>
                    <TableHead className="text-right">Cancelled</TableHead>
                    <TableHead className="text-right">Shipped</TableHead>
                    <TableHead className="text-right">Processing</TableHead>
                    <TableHead className="text-right">Cancellation %</TableHead>
                    <TableHead className="text-right">GMV</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {supplierRows.map((supplier) => (
                    <TableRow key={supplier.supplier_id}>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-medium">{safeDisplay(supplier.name)}</p>
                          <p className="text-xs text-muted-foreground">
                            {safeDisplay(supplier.number)}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">{formatNumber(supplier.total_orders)}</TableCell>
                      <TableCell className="text-right">{formatNumber(supplier.delivered_orders)}</TableCell>
                      <TableCell className="text-right">{formatNumber(supplier.cancelled_orders)}</TableCell>
                      <TableCell className="text-right">{formatNumber(supplier.shipped_orders)}</TableCell>
                      <TableCell className="text-right">{formatNumber(supplier.processing_orders)}</TableCell>
                      <TableCell className="text-right">{formatPercent(supplier.cancellation_rate)}</TableCell>
                      <TableCell className="text-right">{formatCurrency(supplier.gmv)}</TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant={
                            selectedSupplierId === supplier.supplier_id
                              ? "default"
                              : "outline"
                          }
                          onClick={() =>
                            setSelectedSupplierId((value) =>
                              value === supplier.supplier_id ? "" : supplier.supplier_id,
                            )
                          }
                        >
                          {selectedSupplierId === supplier.supplier_id
                            ? "Selected"
                            : "Filter Orders"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={reassignOpen}
        onOpenChange={(open) => {
          if (!reassignMutation.isPending) {
            setReassignOpen(open)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Reassign Order</DialogTitle>
            <DialogDescription>
              Send urgent pickup reminder to assigned supplier. Supplier mapping will not change.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p>
                <span className="font-medium">Order:</span>{" "}
                {safeDisplay(
                  reassignOrder?.shopify_order_id ||
                    reassignOrder?.shopify_order_name ||
                    reassignOrder?.order_id,
                )}
              </p>
              <p className="mt-1">
                <span className="font-medium">Current Supplier:</span>{" "}
                {safeDisplay(reassignOrder?.supplier?.name)}
              </p>
              <p className="mt-1">
                <span className="font-medium">Status:</span>{" "}
                {safeDisplay(reassignOrder?.status)}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-medium">Supplier (Auto-selected)</p>
              <Select
                value={reassignSupplierId || undefined}
                onValueChange={(value) => setReassignSupplierId(value)}
                disabled
              >
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Assigned supplier" />
                </SelectTrigger>
                <SelectContent>
                  {reassignSupplierOptions.map((supplier) => (
                    <SelectItem key={supplier.supplier_id} value={supplier.supplier_id}>
                      {safeDisplay(supplier.name)} (Assigned)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {supplierOptionsLoading ? (
                <p className="text-xs text-muted-foreground">Loading suppliers...</p>
              ) : null}
              {supplierOptionsError ? (
                <p className="text-xs text-rose-600">
                  Failed to load suppliers. Try refresh once.
                </p>
              ) : null}
              {!supplierOptionsLoading && reassignSupplierOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No supplier available for this order.
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Reminder will be sent to this supplier for urgent pickup.
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-medium">Admin Note (Optional)</p>
              <Textarea
                value={reassignReason}
                onChange={(event) => setReassignReason(event.target.value)}
                maxLength={500}
                placeholder="Example: Pickup delay from previous supplier, please dispatch urgently."
                className="min-h-[90px]"
              />
              <p className="text-xs text-muted-foreground">
                {reassignReason.length}/500 characters
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setReassignOpen(false)}
              disabled={reassignMutation.isPending}
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={() => submitReassignment()}
              disabled={
                reassignMutation.isPending ||
                !canSubmitReassign
              }
            >
              {reassignMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Reassigning...
                </>
              ) : (
                "Confirm Reassign"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cancelOpen}
        onOpenChange={(open) => {
          if (!cancelMutation.isPending) {
            setCancelOpen(open)
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Cancel Order</DialogTitle>
            <DialogDescription>
              This cancels the order directly on Shopify. Cancellation is allowed only before pickup.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <p>
                <span className="font-medium">Order:</span>{" "}
                {safeDisplay(
                  cancelOrder?.shopify_order_id ||
                    cancelOrder?.shopify_order_name ||
                    cancelOrder?.order_id,
                )}
              </p>
              <p className="mt-1">
                <span className="font-medium">Supplier:</span>{" "}
                {safeDisplay(cancelOrder?.supplier?.name)}
              </p>
              <p className="mt-1">
                <span className="font-medium">Status:</span>{" "}
                {safeDisplay(cancelOrder?.status)}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-sm font-medium">Cancellation Reason (Optional)</p>
              <Textarea
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                maxLength={500}
                placeholder="Example: Customer requested cancellation before pickup."
                className="min-h-[90px]"
              />
              <p className="text-xs text-muted-foreground">{cancelReason.length}/500 characters</p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelOpen(false)}
              disabled={cancelMutation.isPending}
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={() => submitCancelOrder()}
              disabled={cancelMutation.isPending || !cancelOrder?.order_id}
            >
              {cancelMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Cancelling...
                </>
              ) : (
                "Confirm Cancel"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}