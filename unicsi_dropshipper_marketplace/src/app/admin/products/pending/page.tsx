'use client'

import { useEffect, useMemo, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ProductReviewModal } from '@/components/dashboard/product-review-models'
import { usePendingProducts } from '@/hooks/usePendingProducts'
import type { PendingProduct } from '@/hooks/usePendingProducts'
import {
  AlertCircle,
  CheckCircle,
  Clock3,
  Eye,
  Search,
  SlidersHorizontal,
  XCircle,
} from 'lucide-react'

const PAGE_SIZE = 20

type PendingStatusFilter = 'all' | 'submitted' | 'approved' | 'rejected'

const STATUS_FILTERS: Array<{
  value: PendingStatusFilter
  label: string
}> = [
  { value: 'all', label: 'All' },
  { value: 'submitted', label: 'Awaiting' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
]

function formatCurrency(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'N/A'
  }

  return `\u20B9${Number(value).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function formatDate(value: string) {
  if (!value) return 'N/A'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return 'N/A'
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function getPrimaryPrice(product: PendingProduct) {
  const variantPrice =
    product.variants?.[0]?.variant_price != null &&
    String(product.variants[0].variant_price).trim() !== ''
      ? Number(product.variants[0].variant_price)
      : null

  return product.base_price ?? product.transfer_price ?? variantPrice
}

export default function PendingApprovalsPage() {
  const [page, setPage] = useState(1)
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [selectedProduct, setSelectedProduct] = useState<PendingProduct | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<PendingStatusFilter>('all')

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim())
    }, 250)
    return () => clearTimeout(timeout)
  }, [searchQuery])

  const {
    products,
    stats,
    loading,
    error,
    total,
    pagination,
    approveProduct,
    rejectProduct,
    updateProduct,
  } = usePendingProducts(page, PAGE_SIZE, {
    search: debouncedSearch,
    status: statusFilter,
  })

  const totalPages = Math.max(1, pagination?.totalPages || Math.ceil(total / PAGE_SIZE) || 1)
  const startItem = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const endItem = Math.min(page * PAGE_SIZE, total)

  useEffect(() => {
    setPage(1)
  }, [debouncedSearch, statusFilter])

  useEffect(() => {
    if (!loading && page > totalPages) {
      setPage(totalPages)
    }
  }, [loading, page, totalPages])

  const filteredProducts = products

  const localStatusCounts = useMemo(() => {
    return products.reduce(
      (acc, product) => {
        acc[product.approval_status] += 1
        return acc
      },
      { submitted: 0, under_review: 0, approved: 0, rejected: 0 } as Record<
        PendingProduct['approval_status'],
        number
      >,
    )
  }, [products])

  const awaitingCount = stats.awaiting_review ?? localStatusCounts.submitted
  const rejectedCount = stats.needs_revision ?? localStatusCounts.rejected
  const approvedCount = stats.approved ?? localStatusCounts.approved
  const totalCount =
    Number.isFinite(stats.total) && Number(stats.total) >= 0
      ? Number(stats.total)
      : awaitingCount + rejectedCount + approvedCount
  const avgReviewTime = Number.isFinite(stats.avg_review_time) ? stats.avg_review_time : 0
  const hasActiveFilters = Boolean(searchQuery.trim()) || statusFilter !== 'all'

  const getFilterCount = (value: PendingStatusFilter) => {
    if (value === 'all') return totalCount
    if (value === 'submitted') return awaitingCount
    if (value === 'rejected') return rejectedCount
    if (value === 'approved') return approvedCount
    return 0
  }

  const handleViewProduct = (product: PendingProduct) => {
    setSelectedProduct(product)
    setIsModalOpen(true)
  }

  const handleApprove = async (productId: string) => {
    try {
      await approveProduct(productId)
      setIsModalOpen(false)
    } catch (err) {
      console.error('[v0] Error approving product:', err)
      throw err
    }
  }

  const handleReject = async (productId: string, reason: string) => {
    try {
      await rejectProduct(productId, reason)
      setIsModalOpen(false)
    } catch (err) {
      console.error('[v0] Error rejecting product:', err)
      throw err
    }
  }

  const handleUpdate = async (productId: string, updates: Partial<PendingProduct>) => {
    try {
      await updateProduct(productId, updates)
      setSelectedProduct((prev) =>
        prev && prev.product_id === productId ? { ...prev, ...updates } : prev,
      )
    } catch (err) {
      console.error('[v0] Error updating product:', err)
      throw err
    }
  }

  const canModerateSelectedProduct =
    selectedProduct?.approval_status === 'submitted' ||
    selectedProduct?.approval_status === 'under_review'

  const getStatusIcon = (status: PendingProduct['approval_status']) => {
    switch (status) {
      case 'approved':
        return <CheckCircle className="h-4 w-4 text-emerald-600" />
      case 'rejected':
        return <XCircle className="h-4 w-4 text-red-600" />
      case 'under_review':
        return <Clock3 className="h-4 w-4 text-blue-600" />
      case 'submitted':
      default:
        return <Clock3 className="h-4 w-4 text-amber-600" />
    }
  }

  const getStatusBadgeVariant = (status: PendingProduct['approval_status']) => {
    switch (status) {
      case 'approved':
        return 'default'
      case 'rejected':
        return 'destructive'
      case 'under_review':
        return 'outline'
      case 'submitted':
      default:
        return 'secondary'
    }
  }

  return (
    <div className="space-y-6">
      <Card className="border-primary/20 bg-gradient-to-r from-primary/10 via-card to-card">
        <CardContent className="space-y-5 py-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Product Moderation Queue
              </div>
              <h1 className="text-3xl font-bold text-foreground">Pending Approvals</h1>
              <p className="text-sm text-muted-foreground">
                Review listings, verify pricing quality, and approve products for live catalog.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="px-3 py-1.5 text-sm">
                {filteredProducts.length} Visible
              </Badge>
              <Badge variant="default" className="px-3 py-1.5 text-sm">
                {awaitingCount} Awaiting
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {error && (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="flex items-start gap-3 pt-6">
            <AlertCircle className="mt-0.5 h-5 w-5 text-red-600" />
            <div>
              <p className="font-medium text-red-900">Unable to load products</p>
              <p className="text-sm text-red-800">{error}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-4">
          <CardTitle>Search & Filters</CardTitle>
          <CardDescription>Use quick filters to focus on the right review queue</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by title, brand, supplier, or product ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {STATUS_FILTERS.map((filter) => (
              <Button
                key={filter.label}
                variant={statusFilter === filter.value ? 'default' : 'outline'}
                size="sm"
                onClick={() => setStatusFilter(filter.value)}
                className="gap-2"
              >
                {filter.label}
                <span className="rounded-full bg-background/60 px-2 py-0.5 text-xs">
                  {getFilterCount(filter.value)}
                </span>
              </Button>
            ))}
            {hasActiveFilters ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('')
                  setStatusFilter('all')
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-amber-200 bg-amber-50/70">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-3xl font-bold text-amber-700">{awaitingCount}</p>
                <p className="text-sm text-amber-700/80">Awaiting Review</p>
              </div>
              <Clock3 className="h-8 w-8 text-amber-600" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-blue-200 bg-blue-50/70">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-3xl font-bold text-blue-700">{localStatusCounts.under_review}</p>
                <p className="text-sm text-blue-700/80">In Review</p>
              </div>
              <Search className="h-8 w-8 text-blue-600" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/70">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-3xl font-bold text-emerald-700">{approvedCount}</p>
                <p className="text-sm text-emerald-700/80">Approved</p>
              </div>
              <CheckCircle className="h-8 w-8 text-emerald-600" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-red-200 bg-red-50/70">
          <CardContent className="pt-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-3xl font-bold text-red-700">{rejectedCount}</p>
                <p className="text-sm text-red-700/80">Needs Revision</p>
              </div>
              <XCircle className="h-8 w-8 text-red-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Products Pending Approval</CardTitle>
          <CardDescription>
            Showing {startItem}-{endItem} of {total} products | Avg review time {avgReviewTime.toFixed(1)} hrs
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Stock</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <TableRow key={`loading-row-${idx}`}>
                      <TableCell colSpan={7}>
                        <div className="h-7 animate-pulse rounded bg-muted" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : filteredProducts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                      {hasActiveFilters
                        ? 'No products found for selected filters'
                        : 'No products available in this queue'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredProducts.map((product) => {
                    const primaryPrice = getPrimaryPrice(product)
                    const totalStock = (product.variants || []).reduce(
                      (sum, variant) => sum + Number(variant.variant_stock || 0),
                      0,
                    )

                    return (
                      <TableRow key={product.product_id} className="hover:bg-muted/50">
                        <TableCell className="min-w-[250px]">
                          <div className="space-y-1">
                            <p className="truncate font-medium">{product.title}</p>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span>Brand: {product.brand || 'Unbranded'}</span>
                              <span>|</span>
                              <span className="font-mono">{product.product_id}</span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          {product.supplierName?.trim() || product.supplier?.name?.trim() || 'N/A'}
                        </TableCell>
                        <TableCell className="text-right text-sm font-medium">
                          {formatCurrency(primaryPrice)}
                        </TableCell>
                        <TableCell className="text-right text-sm">
                          {totalStock > 0 ? `${totalStock} units` : 'Out of stock'}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {formatDate(product.createdAt)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {getStatusIcon(product.approval_status)}
                            <Badge variant={getStatusBadgeVariant(product.approval_status)}>
                              {product.approval_status
                                .split('_')
                                .map((word) => word[0].toUpperCase() + word.slice(1))
                                .join(' ')}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleViewProduct(product)}
                            disabled={loading}
                            className="gap-2"
                          >
                            <Eye className="h-4 w-4" />
                            Review
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {!loading && total > 0 ? (
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Page {page} of {totalPages}
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  disabled={page <= 1}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={page >= totalPages}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ProductReviewModal
        product={selectedProduct}
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setSelectedProduct(null)
        }}
        onApprove={canModerateSelectedProduct ? handleApprove : undefined}
        onReject={canModerateSelectedProduct ? handleReject : undefined}
        onUpdate={handleUpdate}
        loading={loading}
      />
    </div>
  )
}