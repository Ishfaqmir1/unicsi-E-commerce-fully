'use client'

import { useState, useRef } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Download, Loader2, Upload, CheckCircle2 } from 'lucide-react'
import {
  useSettlementStats,
  useSettlementList,
  useProcessSettlement,
  type SettlementRow,
  type SettlementFilters,
} from '@/hooks/useSettlements'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Banknote, Filter, RotateCcw, Search, TrendingUp, Wallet, BarChart3 } from 'lucide-react'

function formatCurrency(amount: number) {
  if (amount >= 1e7) return `₹${(amount / 1e7).toFixed(1)}Cr`
  if (amount >= 1e5) return `₹${(amount / 1e5).toFixed(1)}L`
  return `₹${amount.toLocaleString('en-IN')}`
}

function ProcessSettlementDialog({
  settlement,
  open,
  onClose,
}: {
  settlement: SettlementRow | null
  open: boolean
  onClose: () => void
}) {
  const processSettlement = useProcessSettlement()
  const [bankReference, setBankReference] = useState('')
  const [proofFile, setProofFile] = useState<File | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleSubmit = async () => {
    if (!settlement || !bankReference.trim()) return
    try {
      await processSettlement.mutateAsync({
        settlementId: settlement.settlement_id,
        bankReference: bankReference.trim(),
        paymentProof: proofFile || undefined,
      })
      setBankReference('')
      setProofFile(null)
      onClose()
    } catch {
      // error handled by react-query
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Process Settlement</DialogTitle>
          <DialogDescription>
            Mark this settlement as paid. Enter the bank reference / UTR number and optionally attach a payment screenshot.
          </DialogDescription>
        </DialogHeader>
        {settlement && (
          <div className="space-y-4 py-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Entity</span>
              <span className="font-medium">{settlement.entity_name}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Amount</span>
              <span className="font-semibold text-green-600">{formatCurrency(settlement.amount)}</span>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bankRef">Bank Reference / UTR Number *</Label>
              <Input
                id="bankRef"
                placeholder="e.g. UTR123456789"
                value={bankReference}
                onChange={(e) => setBankReference(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Payment Screenshot (optional)</Label>
              <div
                className="border-2 border-dashed border-border rounded-lg p-4 text-center cursor-pointer hover:border-primary/50 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                {proofFile ? (
                  <div className="flex items-center justify-center gap-2 text-sm text-green-600">
                    <CheckCircle2 className="w-4 h-4" />
                    {proofFile.name}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">
                    <Upload className="w-5 h-5 mx-auto mb-1" />
                    Click to upload screenshot
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setProofFile(e.target.files?.[0] || null)}
              />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            onClick={handleSubmit}
            disabled={!bankReference.trim() || processSettlement.isPending}
          >
            {processSettlement.isPending && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
            Confirm & Process
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SettlementsTable({ list, isLoading }: { list: SettlementRow[] | undefined; isLoading: boolean }) {
  const [selectedSettlement, setSelectedSettlement] = useState<SettlementRow | null>(null)

  if (isLoading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )
  }

  if (!list?.length) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>No settlements found</p>
      </div>
    )
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Entity Type</TableHead>
            <TableHead>Entity Name</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Bank Reference</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((row: SettlementRow) => (
            <TableRow key={row.settlement_id}>
              <TableCell>
                {row.settlement_date
                  ? new Date(row.settlement_date).toLocaleDateString('en-IN')
                  : new Date(row.created_at).toLocaleDateString('en-IN')}
              </TableCell>
              <TableCell>
                <Badge variant="outline">{row.entity_type}</Badge>
              </TableCell>
              <TableCell className="font-medium">{row.entity_name}</TableCell>
              <TableCell>{formatCurrency(row.amount)}</TableCell>
              <TableCell>
                <Badge variant={row.settlement_status === 'completed' ? 'default' : 'secondary'}>
                  {row.settlement_status}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {row.bank_reference ?? '—'}
                {row.payment_proof && (
                  <a
                    href={row.payment_proof}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-xs text-blue-600 hover:underline mt-0.5"
                  >
                    View proof
                  </a>
                )}
              </TableCell>
              <TableCell className="text-right">
                {row.settlement_status === 'pending' ? (
                  <Button size="sm" onClick={() => setSelectedSettlement(row)}>
                    Process
                  </Button>
                ) : (
                  <Badge variant="outline" className="text-green-600">
                    <CheckCircle2 className="w-3 h-3 mr-1" />
                    Done
                  </Badge>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ProcessSettlementDialog
        settlement={selectedSettlement}
        open={!!selectedSettlement}
        onClose={() => setSelectedSettlement(null)}
      />
    </>
  )
}

export default function SettlementPage() {
  const [filters, setFilters] = useState<SettlementFilters>({})
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const { data: stats, isLoading: statsLoading } = useSettlementStats()

  const { data: list, isLoading: listLoading } = useSettlementList(filters)

  const applyFilters = () => {
    setFilters({
      ...filters,
      ...(dateFrom && { date_from: dateFrom }),
      ...(dateTo && { date_to: dateTo }),
    })
  }

  const clearFilters = () => {
    setDateFrom('')
    setDateTo('')
    setFilters({})
  }

  const exportCsv = () => {
    if (!list?.length) return
    const headers = ['Date', 'Entity Type', 'Entity Name', 'Amount', 'Status', 'Bank Reference']
    const rows = list.map((r) => [
      r.settlement_date ? new Date(r.settlement_date).toISOString().slice(0, 10) : new Date(r.created_at).toISOString().slice(0, 10),
      r.entity_type,
      r.entity_name,
      r.amount,
      r.settlement_status,
      r.bank_reference ?? '',
    ])
    const csv = [headers.join(','), ...rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `settlements-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Settlement Reports</h1>
          <p className="text-muted-foreground mt-1">Financial settlement and reconciliation reports</p>
        </div>
        <Button variant="outline" onClick={exportCsv}>
          <Download className="w-4 h-4 mr-2" />
          Export CSV
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-primary/10 p-2 sm:p-2.5">
                <Banknote className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-16 sm:h-7 sm:w-20 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-primary truncate">
                    {stats ? formatCurrency(stats.total_gmv) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Total GMV</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-green-500/10 p-2 sm:p-2.5">
                <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-green-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-16 sm:h-7 sm:w-20 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-green-600 truncate">
                    {stats ? formatCurrency(stats.total_payouts) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Total Payouts</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-blue-500/10 p-2 sm:p-2.5">
                <Wallet className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-16 sm:h-7 sm:w-20 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-blue-600 truncate">
                    {stats ? formatCurrency(stats.platform_revenue) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Platform Revenue</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-yellow-500/10 p-2 sm:p-2.5">
                <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-10 sm:h-7 sm:w-12 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-yellow-600 truncate">{stats?.reconciliation_rate ?? 0}%</p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Reconciliation Rate</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <CardTitle className="text-base">Filters</CardTitle>
          </div>
          <CardDescription>Filter settlements by entity type, status, and date range</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          <div className="space-y-2">
            <Label className="text-xs font-medium">Entity Type</Label>
            <Select
              value={filters.entity_type ?? 'all'}
              onValueChange={(v) => setFilters({ ...filters, entity_type: v === 'all' ? undefined : v })}
            >
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="supplier">Supplier</SelectItem>
                <SelectItem value="seller">Partner</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">Status</Label>
            <Select
              value={filters.status ?? 'all'}
              onValueChange={(v) => setFilters({ ...filters, status: v === 'all' ? undefined : v })}
            >
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="processing">Processing</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">From Date</Label>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-[150px]"
            />
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">To Date</Label>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-[150px]"
            />
          </div>
          <Button size="sm" onClick={applyFilters}>
            <Search className="w-3.5 h-3.5 mr-1.5" />
            Apply
          </Button>
          <Button size="sm" variant="outline" onClick={clearFilters}>
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Clear
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Settlements</CardTitle>
          <CardDescription>Settlement list with entity and status</CardDescription>
        </CardHeader>
        <CardContent>
          <SettlementsTable list={list} isLoading={listLoading} />
        </CardContent>
      </Card>
    </div>
  )
}
