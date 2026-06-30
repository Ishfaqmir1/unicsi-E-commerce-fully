"use client"

import { useEffect, useMemo, useState } from "react"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Search,
  MoreHorizontal,
  Ban,
  CheckCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"
import {
  useAdminDropshippers,
  useUpdateDropshipperStatus,
  type AdminDropshipperRow,
} from "@/hooks/useAdminDropshippers"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

const PAGE_SIZE = 5

function statusBadgeVariant(
  status: string | null | undefined,
): "default" | "secondary" | "destructive" | "outline" {
  const s = (status || "active").toLowerCase()
  if (s === "active") return "default"
  if (s === "blocked") return "destructive"
  return "secondary"
}

function kycBadgeVariant(
  status: string | null | undefined,
): "default" | "secondary" | "destructive" | "outline" {
  const s = (status || "incomplete").toLowerCase()
  if (s === "verified") return "default"
  if (s === "rejected") return "destructive"
  if (s === "pending") return "outline"
  return "secondary"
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

function DropshippersTable({
  rows,
  search,
  totalItems,
  page,
  totalPages,
  loading,
  isError,
  error,
  isFetching,
  refetch,
  onPageChange,
}: {
  rows: AdminDropshipperRow[]
  search: string
  totalItems: number
  page: number
  totalPages: number
  loading: boolean
  isError: boolean
  error: unknown
  isFetching: boolean
  refetch: () => Promise<unknown>
  onPageChange: (nextPage: number) => void
}) {
  const statusMutation = useUpdateDropshipperStatus()
  const [blockTarget, setBlockTarget] = useState<AdminDropshipperRow | null>(
    null,
  )
  const [unblockTarget, setUnblockTarget] =
    useState<AdminDropshipperRow | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const startItem = totalItems === 0 ? 0 : (page - 1) * PAGE_SIZE + 1
  const endItem = Math.min(page * PAGE_SIZE, totalItems)
  const visiblePages = buildPageWindow(page, totalPages)

  const runBlock = async () => {
    if (!blockTarget) return
    setActionError(null)
    try {
      await statusMutation.mutateAsync({
        resellerId: blockTarget.reseller_id,
        status: "blocked",
      })
      setBlockTarget(null)
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Failed to block dropshipper",
      )
    }
  }

  const runUnblock = async () => {
    if (!unblockTarget) return
    setActionError(null)
    try {
      await statusMutation.mutateAsync({
        resellerId: unblockTarget.reseller_id,
        status: "active",
      })
      setUnblockTarget(null)
    } catch (e) {
      setActionError(
        e instanceof Error ? e.message : "Failed to unblock dropshipper",
      )
    }
  }

  if (loading) {
    return null
  }

  if (isError) {
    return (
      <div className="rounded-lg border border-destructive/50 bg-destructive/5 px-4 py-6 text-center space-y-3">
        <p className="text-sm text-destructive font-medium">
          Could not load dropshippers from the server.
        </p>
        <p className="text-xs text-muted-foreground">
          {error instanceof Error ? error.message : "Unknown error"}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  if (!rows.length) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>
          {search.trim()
            ? "No dropshippers match your search."
            : "No dropshippers found."}
        </p>
      </div>
    )
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Phone</TableHead>
            <TableHead>RTO score</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>KYC Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const isBlocked = row.status === "blocked"
            const name = row.user?.name ?? "-"
            const email = row.user?.email ?? "-"
            const phone = row.user?.phone_number ?? "-"
            return (
              <TableRow key={row.reseller_id}>
                <TableCell className="font-medium">{name}</TableCell>
                <TableCell className="max-w-[220px] [overflow-wrap:anywhere]">
                  {email}
                </TableCell>
                <TableCell>{phone}</TableCell>
                <TableCell>{row.rto_score ?? 0}</TableCell>
                <TableCell>
                  <Badge variant={statusBadgeVariant(row.status)}>
                    {row.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant={kycBadgeVariant(row.kyc_status)}>
                    {row.kyc_status ?? "incomplete"}
                  </Badge>
                  {row.kyc_status === "rejected" && row.kyc_rejection_reason ? (
                    <p className="mt-1 max-w-[240px] text-xs text-destructive [overflow-wrap:anywhere]">
                      {row.kyc_rejection_reason}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label="Open actions"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem
                        disabled={isBlocked || statusMutation.isPending}
                        onClick={() => {
                          setActionError(null)
                          setBlockTarget(row)
                        }}
                        className="gap-2"
                      >
                        <Ban className="h-4 w-4" />
                        Block
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!isBlocked || statusMutation.isPending}
                        onClick={() => {
                          setActionError(null)
                          setUnblockTarget(row)
                        }}
                        className="gap-2"
                      >
                        <CheckCircle className="h-4 w-4" />
                        Unblock
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>

      <div className="mt-4 flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          Showing {startItem}-{endItem} of {totalItems} dropshippers
        </p>
        {totalPages > 1 ? (
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {visiblePages.map((pageNum) => (
              <Button
                key={pageNum}
                variant={pageNum === page ? "default" : "outline"}
                size="sm"
                className="h-8 min-w-8 px-2"
                onClick={() => onPageChange(pageNum)}
              >
                {pageNum}
              </Button>
            ))}
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={page >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </div>

      <AlertDialog
        open={!!blockTarget}
        onOpenChange={(open) => {
          if (!open) {
            setBlockTarget(null)
            setActionError(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Block dropshipper?</AlertDialogTitle>
            <AlertDialogDescription>
              {blockTarget ? (
                <>
                  <span className="font-medium text-foreground">
                    {blockTarget.user?.name ?? "This account"}
                  </span>{" "}
                  will not be able to use partner features while blocked. You can
                  unblock them from this list at any time.
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError && blockTarget ? (
            <p className="text-sm text-destructive">{actionError}</p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={statusMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={statusMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                void runBlock()
              }}
            >
              {statusMutation.isPending ? "Blocking..." : "Block"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!unblockTarget}
        onOpenChange={(open) => {
          if (!open) {
            setUnblockTarget(null)
            setActionError(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unblock dropshipper?</AlertDialogTitle>
            <AlertDialogDescription>
              {unblockTarget ? (
                <>
                  Restore access for{" "}
                  <span className="font-medium text-foreground">
                    {unblockTarget.user?.name ?? "this account"}
                  </span>
                  .
                </>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError && unblockTarget ? (
            <p className="text-sm text-destructive">{actionError}</p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={statusMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={statusMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                void runUnblock()
              }}
            >
              {statusMutation.isPending ? "Unblocking..." : "Unblock"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export default function AdminDropshippersPage() {
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useAdminDropshippers({
    page,
    limit: PAGE_SIZE,
    search,
  })

  const rows = useMemo(
    () => ((data?.data ?? []) as AdminDropshipperRow[]),
    [data?.data],
  )
  const pagination = data?.pagination
  const totalItems = pagination?.totalItems ?? data?.count ?? rows.length
  const totalPages = Math.max(1, pagination?.totalPages ?? 1)

  useEffect(() => {
    setPage(1)
  }, [search])

  useEffect(() => {
    if (!isLoading && page > totalPages) {
      setPage(totalPages)
    }
  }, [isLoading, page, totalPages])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">
            All Dropshippers
          </h1>
          <p className="text-muted-foreground">
            Partner accounts (resellers) - block or unblock access
          </p>
        </div>
        <Badge variant="secondary" className="w-fit shrink-0">
          {totalItems} {totalItems === 1 ? "partner" : "partners"}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Search</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2 bg-input px-3 py-2 rounded-lg max-w-xl border">
            <Search className="w-4 h-4 text-muted-foreground shrink-0" />
            <input
              type="text"
              placeholder="Search dropshippers by name, email, or phone..."
              className="bg-transparent flex-1 outline-none text-sm min-w-0"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Dropshippers</CardTitle>
        </CardHeader>
        <CardContent>
          <DropshippersTable
            rows={rows}
            search={search}
            totalItems={totalItems}
            page={page}
            totalPages={totalPages}
            loading={isLoading}
            isError={isError}
            error={error}
            isFetching={isFetching}
            refetch={async () => refetch()}
            onPageChange={setPage}
          />
        </CardContent>
      </Card>
    </div>
  )
}
