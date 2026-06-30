"use client"

import { useEffect, useMemo, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import {
  Search,
  Store,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Power,
  PowerOff,
  Package,
  ShoppingCart,
  CircleDollarSign,
} from "lucide-react"
import {
  adminShopifyStoreDetailQueryKey,
  fetchAdminShopifyStoreDetail,
  useAdminShopifyStoreDetail,
  useAdminShopifyStores,
  useUpdateAdminShopifyStoreStatus,
  type AdminShopifyStoreStatusFilter,
} from "@/hooks/useAdminShopifyStores"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Textarea } from "@/components/ui/textarea"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts"

const PAGE_SIZE = 10

const formatNumber = (value: unknown) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return "0"
  return num.toLocaleString("en-IN")
}

const formatCurrency = (value: unknown) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return "Rs.0"
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num)
}

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return "--"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return "--"
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

const statusBadge = (isActive: boolean) =>
  isActive
    ? { variant: "default" as const, label: "Active" }
    : { variant: "secondary" as const, label: "Inactive" }

function SummaryCard({
  title,
  value,
}: {
  title: string
  value: string
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="mt-2 text-3xl font-bold text-foreground">{value}</p>
      </CardContent>
    </Card>
  )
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

type DetailTab = "overview" | "products" | "orders"
type StatusTarget = {
  store_id: string
  store_name: string | null
  is_active: boolean
}

export default function AdminShopifyStoresPage() {
  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<AdminShopifyStoreStatusFilter>("all")
  const [detailStoreId, setDetailStoreId] = useState<string | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailTab, setDetailTab] = useState<DetailTab>("overview")
  const [openingStoreId, setOpeningStoreId] = useState<string | null>(null)
  const [statusTarget, setStatusTarget] = useState<StatusTarget | null>(null)
  const [statusReason, setStatusReason] = useState("")
  const [statusActionError, setStatusActionError] = useState<string | null>(null)

  const queryClient = useQueryClient()
  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useAdminShopifyStores({
    page,
    limit: PAGE_SIZE,
    search,
    status,
  })

  const detailQuery = useAdminShopifyStoreDetail(detailStoreId, detailOpen)
  const statusMutation = useUpdateAdminShopifyStoreStatus()

  const rows = useMemo(() => (Array.isArray(data?.data) ? data.data : []), [data?.data])
  const pagination = data?.pagination
  const totalItems = pagination?.totalItems ?? data?.count ?? rows.length
  const totalPages = Math.max(1, pagination?.totalPages ?? 1)
  const visiblePages = buildPageWindow(page, totalPages)
  const summary = data?.summary

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    setPage(1)
  }, [search, status])

  useEffect(() => {
    if (!isLoading && page > totalPages) {
      setPage(totalPages)
    }
  }, [isLoading, page, totalPages])

  const openDetail = async (storeId: string, tab: DetailTab = "overview") => {
    if (!storeId || openingStoreId) return

    setOpeningStoreId(storeId)
    try {
      await queryClient.fetchQuery({
        queryKey: adminShopifyStoreDetailQueryKey(storeId),
        queryFn: () => fetchAdminShopifyStoreDetail(storeId),
      })
      setDetailTab(tab)
      setDetailStoreId(storeId)
      setDetailOpen(true)
    } catch (error) {
      console.error("Failed to open Shopify store detail:", error)
    } finally {
      setOpeningStoreId(null)
    }
  }

  const runStatusUpdate = async () => {
    if (!statusTarget) return
    const isDisabling = Boolean(statusTarget.is_active)
    const normalizedReason = statusReason.trim()
    if (isDisabling && !normalizedReason) {
      setStatusActionError("Reason is required.")
      return
    }
    setStatusActionError(null)
    try {
      await statusMutation.mutateAsync({
        storeId: statusTarget.store_id,
        isActive: !statusTarget.is_active,
        reason: isDisabling ? normalizedReason : undefined,
      })
      setStatusTarget(null)
      setStatusReason("")
      if (detailOpen) {
        await detailQuery.refetch()
      }
    } catch (err) {
      setStatusActionError(
        err instanceof Error
          ? err.message
          : "Failed to update Shopify store status",
      )
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Shopify Stores</h1>
          <p className="text-muted-foreground">
            Monitor every dropshipper&apos;s Shopify store.
          </p>
        </div>
        <Badge variant="secondary" className="shrink-0">
          {formatNumber(summary?.dropshippers ?? totalItems)} dropshippers
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard title="Stores" value={formatNumber(summary?.stores)} />
        <SummaryCard title="Active" value={formatNumber(summary?.active)} />
        <SummaryCard title="Inactive" value={formatNumber(summary?.inactive)} />
        <SummaryCard
          title="Products listed"
          value={formatNumber(summary?.products_listed)}
        />
        <SummaryCard
          title="Orders (all-time)"
          value={formatNumber(summary?.orders_all_time)}
        />
        <SummaryCard title="Orders 7d" value={formatNumber(summary?.orders_7d)} />
        <SummaryCard
          title="Orders today"
          value={formatNumber(summary?.orders_today)}
        />
        <SummaryCard title="Revenue" value={formatCurrency(summary?.revenue)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex w-full items-center gap-2 rounded-lg border bg-input px-3 py-2 md:max-w-xl">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search by store or dropshipper..."
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
          <Select
            value={status}
            onValueChange={(next) => setStatus(next as AdminShopifyStoreStatusFilter)}
          >
            <SelectTrigger className="w-full md:w-[180px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All status</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="md:ml-auto"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="Refresh stores"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "opacity-60" : ""}`} />
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Stores List</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? null : isError ? (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-center">
              <p className="text-sm font-medium text-destructive">
                Could not load Shopify stores.
              </p>
              <p className="text-xs text-muted-foreground">
                {error instanceof Error ? error.message : "Unknown error"}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
              >
                Retry
              </Button>
            </div>
          ) : rows.length === 0 ? (
            <div className="py-14 text-center text-muted-foreground">
              {search || status !== "all"
                ? "No stores match current filters."
                : "No Shopify stores connected yet."}
            </div>
          ) : (
            <>
              <div className="overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Dropshipper</TableHead>
                      <TableHead>Stores</TableHead>
                      <TableHead>Products</TableHead>
                      <TableHead>Total Orders</TableHead>
                      <TableHead>Today Orders</TableHead>
                      <TableHead>Revenue</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Connected</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row, index) => {
                      const statusMeta = statusBadge(row.is_active)
                      const rowStoreId = row.store_id || row.active_store_id || ""
                      const rowKey =
                        row.dropshipper?.user_id || rowStoreId || `dropshipper-row-${index}`
                      return (
                        <TableRow key={rowKey}>
                          <TableCell>
                            <div className="space-y-1">
                              <p className="font-medium">
                                {row.dropshipper?.name || "--"}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {row.dropshipper?.email || "--"}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>{formatNumber(row.total_stores_for_dropshipper)}</TableCell>
                          <TableCell>{formatNumber(row.total_products)}</TableCell>
                          <TableCell>{formatNumber(row.total_orders)}</TableCell>
                          <TableCell>{formatNumber(row.today_orders)}</TableCell>
                          <TableCell>{formatCurrency(row.revenue)}</TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                              {row.admin_shopify_disabled ? (
                                <p className="text-xs text-destructive">
                                  Disabled by admin
                                </p>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>{formatDateTime(row.connected_at)}</TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex flex-col items-end gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void openDetail(rowStoreId, "overview")}
                                disabled={!rowStoreId || Boolean(openingStoreId)}
                              >
                                <Store className="mr-1 h-4 w-4" />
                                View stores
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                  Showing {totalItems === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}-
                  {Math.min(page * PAGE_SIZE, totalItems)} of {totalItems} dropshippers
                </p>
                {totalPages > 1 ? (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      disabled={page <= 1}
                      onClick={() => setPage(Math.max(1, page - 1))}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    {visiblePages.map((pageNum) => (
                      <Button
                        key={pageNum}
                        variant={pageNum === page ? "default" : "outline"}
                        size="sm"
                        className="h-8 min-w-8 px-2"
                        onClick={() => setPage(pageNum)}
                      >
                        {pageNum}
                      </Button>
                    ))}
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      disabled={page >= totalPages}
                      onClick={() => setPage(Math.min(totalPages, page + 1))}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={detailOpen}
        onOpenChange={(open) => {
          setDetailOpen(open)
          if (!open) {
            setDetailStoreId(null)
          }
        }}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>Shopify Store Detail</DialogTitle>
            <DialogDescription>
              Overview, products and order analytics with live data.
            </DialogDescription>
          </DialogHeader>

          {detailQuery.isError ? (
            <div className="space-y-2 rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-center">
              <p className="text-sm text-destructive">
                {detailQuery.error instanceof Error
                  ? detailQuery.error.message
                  : "Failed to load store detail"}
              </p>
              <Button variant="outline" size="sm" onClick={() => void detailQuery.refetch()}>
                Retry
              </Button>
            </div>
          ) : detailQuery.data ? (
            <Tabs value={detailTab} onValueChange={(tab) => setDetailTab(tab as DetailTab)}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <TabsList>
                  <TabsTrigger value="overview">Overview</TabsTrigger>
                  <TabsTrigger value="products">Products</TabsTrigger>
                  <TabsTrigger value="orders">Orders</TabsTrigger>
                </TabsList>
                <Button
                  size="sm"
                  variant={detailQuery.data.store.is_active ? "destructive" : "default"}
                  disabled={statusMutation.isPending || !detailQuery.data.store.store_id}
                  onClick={() => {
                    setStatusActionError(null)
                    setStatusReason("")
                    setStatusTarget({
                      store_id: detailQuery.data!.store.store_id,
                      store_name: detailQuery.data!.store.store_name,
                      is_active: detailQuery.data!.store.is_active,
                    })
                  }}
                >
                  {detailQuery.data.store.is_active ? "Disable Store" : "Enable Store"}
                </Button>
              </div>

              <TabsContent value="overview" className="space-y-4 pt-2">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-sm text-muted-foreground">Store Name</p>
                      <p className="mt-1 text-lg font-semibold">
                        {detailQuery.data.store.store_name || "--"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {detailQuery.data.store.store_domain ||
                          detailQuery.data.store.store_url ||
                          "--"}
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-sm text-muted-foreground">Dropshipper</p>
                      <p className="mt-1 text-lg font-semibold">
                        {detailQuery.data.dropshipper.name || "--"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {detailQuery.data.dropshipper.email || "--"}
                      </p>
                      {detailQuery.data.dropshipper.admin_shopify_disabled ? (
                        <p className="mt-1 text-xs text-destructive">
                          Shopify access is disabled by admin
                        </p>
                      ) : null}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-sm text-muted-foreground">Products</p>
                      <p className="mt-1 text-2xl font-bold">
                        {formatNumber(detailQuery.data.overview.total_products)}
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <p className="text-sm text-muted-foreground">Revenue</p>
                      <p className="mt-1 text-2xl font-bold">
                        {formatCurrency(detailQuery.data.overview.revenue)}
                      </p>
                    </CardContent>
                  </Card>
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle>Last 14 Days Order Trend</CardTitle>
                  </CardHeader>
                  <CardContent className="h-72">
                    {detailQuery.data.overview.trend_14d.length === 0 ? (
                      <div className="flex h-full items-center justify-center text-muted-foreground">
                        No orders in last 14 days.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={detailQuery.data.overview.trend_14d}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="date" />
                          <YAxis />
                          <Tooltip
                            formatter={(value, name) =>
                              name === "revenue"
                                ? [formatCurrency(value), "Revenue"]
                                : [formatNumber(value), "Orders"]
                            }
                          />
                          <Line
                            type="monotone"
                            dataKey="orders"
                            stroke="#1d4ed8"
                            strokeWidth={2}
                            dot={{ r: 2 }}
                            activeDot={{ r: 4 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="revenue"
                            stroke="#0f766e"
                            strokeWidth={2}
                            dot={{ r: 2 }}
                            activeDot={{ r: 4 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Stores for This Dropshipper</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {detailQuery.data.stores_for_dropshipper.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No stores found.</p>
                    ) : (
                      detailQuery.data.stores_for_dropshipper.map((store) => {
                        const meta = statusBadge(store.is_active)
                        return (
                          <div
                            key={store.store_id}
                            className="flex flex-col gap-2 rounded-lg border p-3 md:flex-row md:items-center md:justify-between"
                          >
                            <div>
                              <p className="font-medium">{store.store_name || "--"}</p>
                              <p className="text-xs text-muted-foreground">
                                {store.store_domain || store.store_url || "--"}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
                              <Badge variant={meta.variant}>{meta.label}</Badge>
                              {store.is_selected ? (
                                <Badge variant="outline">Selected</Badge>
                              ) : null}
                              <span className="inline-flex items-center gap-1">
                                <Package className="h-4 w-4 text-muted-foreground" />
                                {formatNumber(store.total_products)}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <ShoppingCart className="h-4 w-4 text-muted-foreground" />
                                {formatNumber(store.total_orders)}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <CircleDollarSign className="h-4 w-4 text-muted-foreground" />
                                {formatCurrency(store.revenue)}
                              </span>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={
                                  detailStoreId === store.store_id ||
                                  Boolean(openingStoreId)
                                }
                                onClick={() => void openDetail(store.store_id, detailTab)}
                              >
                                View store
                              </Button>
                              <Button
                                size="sm"
                                variant={store.is_active ? "destructive" : "default"}
                                disabled={statusMutation.isPending}
                                onClick={() => {
                                  setStatusActionError(null)
                                  setStatusReason("")
                                  setStatusTarget({
                                    store_id: store.store_id,
                                    store_name: store.store_name,
                                    is_active: store.is_active,
                                  })
                                }}
                              >
                                {store.is_active ? (
                                  <PowerOff className="mr-1 h-4 w-4" />
                                ) : (
                                  <Power className="mr-1 h-4 w-4" />
                                )}
                                {store.is_active ? "Disable" : "Enable"}
                              </Button>
                            </div>
                          </div>
                        )
                      })
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="products" className="pt-2">
                <Card>
                  <CardHeader>
                    <CardTitle>
                      Products pushed to Shopify ({formatNumber(detailQuery.data.products.total)})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {detailQuery.data.products.rows.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No pushed products found.
                      </p>
                    ) : (
                      <div className="overflow-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Product</TableHead>
                              <TableHead>Supplier</TableHead>
                              <TableHead>Orders</TableHead>
                              <TableHead>Qty Sold</TableHead>
                              <TableHead>Revenue</TableHead>
                              <TableHead>Pushed At</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {detailQuery.data.products.rows.map((product) => (
                              <TableRow key={product.product_id}>
                                <TableCell>
                                  <div className="space-y-1">
                                    <p className="font-medium">{product.title}</p>
                                    <p className="text-xs text-muted-foreground">
                                      Shopify Product: {product.shopify_product_id || "--"}
                                    </p>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <div className="space-y-1">
                                    <p>{product.supplier_name || "--"}</p>
                                    <p className="text-xs text-muted-foreground">
                                      {product.supplier_email || product.supplier_phone || "--"}
                                    </p>
                                  </div>
                                </TableCell>
                                <TableCell>{formatNumber(product.order_count)}</TableCell>
                                <TableCell>{formatNumber(product.quantity_sold)}</TableCell>
                                <TableCell>{formatCurrency(product.revenue)}</TableCell>
                                <TableCell>{formatDateTime(product.pushed_at)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="orders" className="space-y-4 pt-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Orders by Product</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {detailQuery.data.orders.by_product.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No order analytics available yet.
                      </p>
                    ) : (
                      <div className="overflow-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Product</TableHead>
                              <TableHead>Supplier</TableHead>
                              <TableHead>Orders</TableHead>
                              <TableHead>Qty Sold</TableHead>
                              <TableHead>Revenue</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {detailQuery.data.orders.by_product.map((row) => (
                              <TableRow key={row.product_id}>
                                <TableCell className="font-medium">{row.title}</TableCell>
                                <TableCell>{row.supplier_name || "--"}</TableCell>
                                <TableCell>{formatNumber(row.order_count)}</TableCell>
                                <TableCell>{formatNumber(row.quantity_sold)}</TableCell>
                                <TableCell>{formatCurrency(row.revenue)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>
                      Recent Orders ({formatNumber(detailQuery.data.orders.rows.length)})
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {detailQuery.data.orders.rows.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No orders found.</p>
                    ) : (
                      <div className="overflow-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Order</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Products</TableHead>
                              <TableHead>Suppliers</TableHead>
                              <TableHead>Amount</TableHead>
                              <TableHead>Date</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {detailQuery.data.orders.rows.map((order) => (
                              <TableRow key={order.order_id}>
                                <TableCell>
                                  <div className="space-y-1">
                                    <p className="font-medium">
                                      {order.order_name || order.order_id}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                      {order.payment_method || "--"}
                                    </p>
                                  </div>
                                </TableCell>
                                <TableCell>{order.status || "--"}</TableCell>
                                <TableCell className="max-w-[300px]">
                                  <p className="truncate">
                                    {order.products.length
                                      ? order.products.join(", ")
                                      : "--"}
                                  </p>
                                </TableCell>
                                <TableCell className="max-w-[260px]">
                                  <p className="truncate">
                                    {order.suppliers.length
                                      ? order.suppliers.join(", ")
                                      : "--"}
                                  </p>
                                </TableCell>
                                <TableCell>{formatCurrency(order.total_price)}</TableCell>
                                <TableCell>{formatDateTime(order.created_at)}</TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          ) : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setStatusTarget(null)
            setStatusReason("")
            setStatusActionError(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {statusTarget?.is_active ? "Disable store?" : "Enable store?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {statusTarget ? (
                <>
                  <span className="font-medium text-foreground">
                    {statusTarget.store_name || "Selected store"}
                  </span>{" "}
                  will be marked as{" "}
                  {statusTarget.is_active ? "inactive" : "active"}.
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {statusTarget?.is_active ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Reason</p>
              <Textarea
                value={statusReason}
                onChange={(event) => {
                  setStatusReason(event.target.value)
                  if (statusActionError) {
                    setStatusActionError(null)
                  }
                }}
                rows={4}
                maxLength={1000}
                placeholder="Write reason for disabling this store..."
              />
              <p className="text-xs text-muted-foreground">
                This reason will be shared with the dropshipper by notification and email.
              </p>
            </div>
          ) : null}
          {statusActionError ? (
            <p className="text-sm text-destructive">{statusActionError}</p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={statusMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault()
                void runStatusUpdate()
              }}
              disabled={
                statusMutation.isPending ||
                (statusTarget?.is_active ? !statusReason.trim() : false)
              }
              className={statusTarget?.is_active ? "bg-destructive text-white hover:bg-destructive/90" : ""}
            >
              {statusMutation.isPending ? "Saving..." : statusTarget?.is_active ? (
                "Disable"
              ) : (
                "Enable"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}





