'use client'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Download, FileDown, Wallet, Users, TrendingUp, Activity } from 'lucide-react'
import { useWalletStats, useWalletList, type WalletRow } from '@/hooks/useWallet'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'

function formatCurrency(amount: number) {
  if (amount == null) return '₹0'
  if (amount >= 1e7) return `₹${(amount / 1e7).toFixed(1)}Cr`
  if (amount >= 1e5) return `₹${(amount / 1e5).toFixed(1)}L`
  return `₹${amount.toLocaleString('en-IN')}`
}

function downloadCSV(rows: WalletRow[], filename: string) {
  const header = ['Entity Name', 'Email', 'Phone', 'Type', 'Available Balance', 'Pending Balance', 'Total Credits', 'Total Debits', 'Last Activity']
  const csvRows = rows.map(r => [
    r.entity_name,
    r.entity_email ?? '',
    r.entity_phone ?? '',
    r.entity_type,
    r.available_balance,
    r.pending_balance,
    r.total_credits,
    r.total_debits,
    r.last_activity ? new Date(r.last_activity).toLocaleString('en-IN') : '',
  ])
  const csv = [header, ...csvRows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function WalletTable() {
  const { data: list, isLoading } = useWalletList()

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
        <p>No wallets found</p>
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Entity</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Available Balance</TableHead>
          <TableHead>Pending Balance</TableHead>
          <TableHead>Total Credits</TableHead>
          <TableHead>Total Debits</TableHead>
          <TableHead>Last Activity</TableHead>
          <TableHead className="text-right">Export</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.map((row: WalletRow) => (
          <TableRow key={`${row.entity_type}-${row.entity_id}`}>
            <TableCell className="font-medium">{row.entity_name}</TableCell>
            <TableCell>
              <span className="block text-sm">{row.entity_email ?? '—'}</span>
              {row.entity_phone && <span className="block text-muted-foreground text-xs">{row.entity_phone}</span>}
            </TableCell>
            <TableCell>
              <Badge variant="outline">{row.entity_type}</Badge>
            </TableCell>
            <TableCell className={row.available_balance < 0 ? 'text-red-600 font-medium' : ''}>
              {formatCurrency(row.available_balance)}
            </TableCell>
            <TableCell>{formatCurrency(row.pending_balance)}</TableCell>
            <TableCell className="text-green-600">{formatCurrency(row.total_credits)}</TableCell>
            <TableCell className="text-red-600">{formatCurrency(row.total_debits)}</TableCell>
            <TableCell className="text-muted-foreground">
              {row.last_activity ? new Date(row.last_activity).toLocaleString('en-IN') : '—'}
            </TableCell>
            <TableCell className="text-right">
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadCSV([row], `wallet_${row.entity_name}_${row.entity_type}.csv`)}
                title="Download wallet report"
              >
                <FileDown className="w-4 h-4" />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export default function WalletManagementPage() {
  const { data: stats, isLoading: statsLoading } = useWalletStats()
  const { data: list } = useWalletList()

  const handleExportAll = () => {
    if (!list?.length) {
      toast.error('No wallet data to export')
      return
    }
    downloadCSV(list, `all_wallets_report_${new Date().toISOString().slice(0, 10)}.csv`)
    toast.success('Wallet report exported successfully')
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Wallet Management</h1>
          <p className="text-muted-foreground mt-1">Manage supplier and partner wallet balances</p>
        </div>
        <Button variant="outline" onClick={handleExportAll}>
          <Download className="w-4 h-4 mr-2" />
          Export Report
        </Button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-primary/10 p-2 sm:p-2.5">
                <Wallet className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-16 sm:h-7 sm:w-20 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-primary truncate">
                    {stats ? formatCurrency(stats.total_wallet_balance) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Total Wallet Balance</p>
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
                    {stats ? formatCurrency(stats.supplier_wallets_total) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Supplier Wallets</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-blue-500/10 p-2 sm:p-2.5">
                <Users className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-16 sm:h-7 sm:w-20 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-blue-600 truncate">
                    {stats ? formatCurrency(stats.partner_wallets_total) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Partner Wallets</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-yellow-500/10 p-2 sm:p-2.5">
                <Activity className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-10 sm:h-7 sm:w-12 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-yellow-600 truncate">{stats?.active_wallets ?? 0}</p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Active Wallets</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Wallet Details</CardTitle>
          <CardDescription>Suppliers and partners with available and pending balance</CardDescription>
        </CardHeader>
        <CardContent>
          <WalletTable />
        </CardContent>
      </Card>
    </div>
  )
}
