'use client'

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useTransactionStats, useTransactionList, type TransactionRow, type TransactionFilters } from '@/hooks/useTransactionHistory'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ArrowDownUp, ArrowUpDown, Download, Filter, RotateCcw, Search, TrendingUp, AlertTriangle, CheckCircle2 } from 'lucide-react'

function formatCurrency(amount: number) {
  if (amount >= 1e7) return `₹${(amount / 1e7).toFixed(1)}Cr`
  if (amount >= 1e5) return `₹${(amount / 1e5).toFixed(1)}L`
  return `₹${amount.toLocaleString('en-IN')}`
}

function TransactionsTable({ list, isLoading }: { list: TransactionRow[] | undefined; isLoading: boolean }) {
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
        <p>No transactions found</p>
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Entity</TableHead>
          <TableHead>Credit/Debit</TableHead>
          <TableHead>Amount</TableHead>
          <TableHead>Balance After</TableHead>
          <TableHead>Reference</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.map((row: TransactionRow) => (
          <TableRow key={row.ledger_id}>
            <TableCell>{new Date(row.created_at).toLocaleString('en-IN')}</TableCell>
            <TableCell>
              <span className="capitalize">{row.reference_type}</span>
            </TableCell>
            <TableCell>
              <span className="font-medium">{row.entity_name}</span>
              <span className="ml-1 text-muted-foreground text-xs">({row.entity_type})</span>
            </TableCell>
            <TableCell>
              <span className={row.transaction_type === 'credit' ? 'text-green-600' : 'text-red-600'}>
                {row.transaction_type}
              </span>
            </TableCell>
            <TableCell>
              <span className={row.transaction_type === 'credit' ? 'text-green-600' : 'text-red-600'}>
                {row.transaction_type === 'credit' ? '+' : '-'}{formatCurrency(Number(row.amount))}
              </span>
            </TableCell>
            <TableCell className="text-muted-foreground">
              {row.balance_after != null ? formatCurrency(Number(row.balance_after)) : '—'}
            </TableCell>
            <TableCell className="text-muted-foreground max-w-[180px] truncate" title={row.description ?? row.reference_id}>
              {row.description ?? row.reference_id}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export default function TransactionHistoryPage() {
  const [filters, setFilters] = useState<TransactionFilters>({})
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const { data: stats, isLoading: statsLoading } = useTransactionStats()
  const { data: list, isLoading: listLoading } = useTransactionList(filters)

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
    const headers = ['Date', 'Type', 'Entity', 'Entity Type', 'Credit/Debit', 'Amount', 'Balance After', 'Reference']
    const rows = list.map((r) => [
      new Date(r.created_at).toLocaleString('en-IN'),
      r.reference_type,
      r.entity_name,
      r.entity_type,
      r.transaction_type,
      r.amount,
      r.balance_after ?? '',
      r.description ?? r.reference_id,
    ])
    const csv = [headers.join(','), ...rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Transaction History</h1>
          <p className="text-muted-foreground mt-1">Complete payment and transaction logs</p>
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
                <ArrowUpDown className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-12 sm:h-7 sm:w-16 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-primary truncate">{stats?.total_transactions?.toLocaleString() ?? 0}</p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Total Transactions</p>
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
                    {stats ? formatCurrency(stats.total_value) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Total Value</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-blue-500/10 p-2 sm:p-2.5">
                <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-10 sm:h-7 sm:w-12 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-blue-600 truncate">{stats?.success_rate ?? 0}%</p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Success Rate</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-yellow-500/10 p-2 sm:p-2.5">
                <AlertTriangle className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-10 sm:h-7 sm:w-12 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-yellow-600 truncate">{stats?.failed_retried ?? 0}</p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Failed (Retried)</p>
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
          <CardDescription>Filter by entity, transaction type, and date range</CardDescription>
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
                <SelectItem value="platform">Platform</SelectItem>
                <SelectItem value="supplier">Supplier</SelectItem>
                <SelectItem value="reseller">Reseller</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">Type</Label>
            <Select
              value={filters.type ?? 'all'}
              onValueChange={(v) => setFilters({ ...filters, type: v === 'all' ? undefined : v })}
            >
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="All" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="order">Order</SelectItem>
                <SelectItem value="order_item">Order Item</SelectItem>
                <SelectItem value="payout">Payout</SelectItem>
                <SelectItem value="refund">Refund</SelectItem>
                <SelectItem value="rto">RTO</SelectItem>
                <SelectItem value="commission">Commission</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">From Date</Label>
            <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-[150px]" />
          </div>
          <div className="space-y-2">
            <Label className="text-xs font-medium">To Date</Label>
            <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-[150px]" />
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
          <CardTitle>Transactions</CardTitle>
          <CardDescription>Ledger entries (credits and debits)</CardDescription>
        </CardHeader>
        <CardContent>
          <TransactionsTable list={list} isLoading={listLoading} />
        </CardContent>
      </Card>
    </div>
  )
}
