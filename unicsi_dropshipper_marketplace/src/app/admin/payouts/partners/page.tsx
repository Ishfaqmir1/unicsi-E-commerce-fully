'use client'

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Download, FileDown, Loader2, Banknote, Clock, Users, TrendingUp, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react'
import {
  usePartnerPayoutStats,
  usePartnerPayoutList,
  useCreatePartnerSettlement,
  type PartnerPayoutRow,
} from '@/hooks/usePartnerPayouts'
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
  if (amount >= 1e7) return `₹${(amount / 1e7).toFixed(1)}Cr`
  if (amount >= 1e5) return `₹${(amount / 1e5).toFixed(1)}L`
  return `₹${amount.toLocaleString('en-IN')}`
}

function downloadCSV(rows: PartnerPayoutRow[], filename: string) {
  const header = [
    'Reseller ID', 'User ID', 'Name', 'Email', 'Phone', 'Status', 'RTO Score',
    'Bank Status', 'Account Holder', 'Account Number', 'IFSC Code', 'Bank Name', 'Branch',
    'Available Balance', 'Pending Balance (T+3)', 'Pending Orders',
    'Eligible Amount', 'Eligible Orders', 'Total Penalties', 'Penalty Count', 'Net Payable', 'Payout Cycle (Days)',
    'Total Credits', 'Total Debits', 'Total Orders',
    'Total Settled Amount', 'Total Settlements',
    'Last Payout Date', 'Last Payout Amount', 'Last Payout Status',
    'Eligible for Payout',
  ]
  const csvRows = rows.map(r => [
    r.reseller_id,
    r.user_id,
    r.name ?? '',
    r.email ?? '',
    r.phone_number ?? '',
    r.status,
    r.rto_score,
    r.has_bank_details ? 'Added' : 'Missing',
    r.bank_account_holder ?? '',
    r.bank_account_number ?? '',
    r.bank_ifsc ?? '',
    r.bank_name ?? '',
    r.bank_branch ?? '',
    r.available_balance,
    r.pending_balance ?? 0,
    r.pending_order_count ?? 0,
    r.eligible_amount ?? 0,
    r.eligible_order_count,
    r.total_penalties ?? 0,
    r.penalty_count ?? 0,
    r.net_payable ?? 0,
    r.payout_cycle_days ?? 3,
    r.total_credits,
    r.total_debits,
    r.total_orders,
    r.total_settled_amount,
    r.total_settlements,
    r.last_settlement_date ? new Date(r.last_settlement_date).toLocaleDateString('en-IN') : '',
    r.last_settlement_amount ?? '',
    r.last_settlement_status ?? '',
    r.eligible_for_payout ? 'Yes' : 'No',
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

function rtoScoreBadge(score: number) {
  if (score <= 5) return <Badge variant="default" className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">{score}%</Badge>
  if (score <= 15) return <Badge variant="secondary" className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400">{score}%</Badge>
  return <Badge variant="destructive">{score}%</Badge>
}

function PartnerPayoutsTable() {
  const { data: list, isLoading } = usePartnerPayoutList()
  const createSettlement = useCreatePartnerSettlement()
  const [initiatingId, setInitiatingId] = useState<string | null>(null)

  const handleInitiatePayout = async (userId: string) => {
    setInitiatingId(userId)
    try {
      await createSettlement.mutateAsync(userId)
      toast.success('Settlement initiated successfully')
    } catch (err: any) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to initiate payout')
    } finally {
      setInitiatingId(null)
    }
  }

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
        <p>No partners found</p>
      </div>
    )
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Partner</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead>Bank</TableHead>
          <TableHead>RTO Score</TableHead>
          <TableHead>Available</TableHead>
          <TableHead>Pending (T+3)</TableHead>
          <TableHead>Eligible</TableHead>
          <TableHead>Penalties</TableHead>
          <TableHead>Net Payable</TableHead>
          <TableHead>Last Payout</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">Action</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {list.map((row: PartnerPayoutRow) => (
          <TableRow key={row.reseller_id}>
            <TableCell className="font-medium">{row.name ?? '—'}</TableCell>
            <TableCell>
              <span className="block">{row.email ?? '—'}</span>
              {row.phone_number && (
                <span className="block text-muted-foreground text-sm">{row.phone_number}</span>
              )}
            </TableCell>
            <TableCell>
              {row.has_bank_details ? (
                <div className="space-y-0.5">
                  <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200 dark:bg-green-950/30 dark:text-green-400 dark:border-green-800">
                    <CheckCircle2 className="w-3 h-3 mr-1" />
                    Added
                  </Badge>
                  <p className="text-xs text-muted-foreground">{row.bank_name ?? ''}</p>
                  <p className="text-xs text-muted-foreground font-mono">{row.bank_account_number ? `A/C: ****${row.bank_account_number.slice(-4)}` : ''}</p>
                </div>
              ) : (
                <Badge variant="outline" className="bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800">
                  <XCircle className="w-3 h-3 mr-1" />
                  Missing
                </Badge>
              )}
            </TableCell>
            <TableCell>{rtoScoreBadge(row.rto_score)}</TableCell>
            <TableCell>{formatCurrency(row.available_balance)}</TableCell>
            <TableCell>
              <span className="text-orange-600 font-medium">{formatCurrency(row.pending_balance ?? 0)}</span>
              {(row.pending_order_count ?? 0) > 0 && (
                <span className="block text-muted-foreground text-xs">{row.pending_order_count} orders</span>
              )}
            </TableCell>
            <TableCell>
              <span className="text-green-600 font-medium">{formatCurrency(row.eligible_amount ?? 0)}</span>
              {(row.eligible_order_count ?? 0) > 0 && (
                <span className="block text-muted-foreground text-xs">{row.eligible_order_count} orders</span>
              )}
            </TableCell>
            <TableCell>
              {(row.total_penalties ?? 0) > 0 ? (
                <>
                  <span className="text-red-600 font-medium">-{formatCurrency(row.total_penalties)}</span>
                  <span className="block text-muted-foreground text-xs">{row.penalty_count} deduction{(row.penalty_count ?? 0) !== 1 ? 's' : ''}</span>
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
            <TableCell>
              <span className="font-semibold">{formatCurrency(row.net_payable ?? 0)}</span>
            </TableCell>
            <TableCell>
              {row.last_settlement_date
                ? new Date(row.last_settlement_date).toLocaleDateString('en-IN')
                : '—'}
              {row.last_settlement_amount != null && (
                <span className="block text-muted-foreground text-sm">
                  {formatCurrency(row.last_settlement_amount)}
                </span>
              )}
            </TableCell>
            <TableCell>
              {row.last_settlement_status ? (
                <Badge variant={row.last_settlement_status === 'completed' ? 'default' : 'secondary'}>
                  {row.last_settlement_status}
                </Badge>
              ) : (
                <Badge variant={row.status === 'active' ? 'default' : 'secondary'}>{row.status}</Badge>
              )}
            </TableCell>
            <TableCell className="text-right space-x-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => downloadCSV([row], `partner_${row.name ?? row.user_id}_payout.csv`)}
                title="Download this partner's payout report"
              >
                <FileDown className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                disabled={
                  row.available_balance <= 0 ||
                  !row.has_bank_details ||
                  !row.eligible_for_payout ||
                  initiatingId === row.user_id
                }
                onClick={() => handleInitiatePayout(row.user_id)}
              >
                {initiatingId === row.user_id ? (
                  <Loader2 className="w-4 h-4 animate-spin mr-1" />
                ) : null}
                Initiate Payout
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export default function PartnerPayoutsPage() {
  const { data: stats, isLoading: statsLoading } = usePartnerPayoutStats()
  const { data: list } = usePartnerPayoutList()

  const handleExportAll = () => {
    if (!list?.length) {
      toast.error('No partner data to export')
      return
    }
    downloadCSV(list, `all_partners_payout_report_${new Date().toISOString().slice(0, 10)}.csv`)
    toast.success('Report exported successfully')
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Partner Payouts</h1>
          <p className="text-muted-foreground mt-1">Manage logistics and service partner payments</p>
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
              <div className="shrink-0 rounded-lg bg-green-500/10 p-2 sm:p-2.5">
                <Banknote className="h-4 w-4 sm:h-5 sm:w-5 text-green-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-16 sm:h-7 sm:w-20 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-green-600 truncate">
                    {stats ? formatCurrency(stats.paid_this_month) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Paid This Month</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-blue-500/10 p-2 sm:p-2.5">
                <Clock className="h-4 w-4 sm:h-5 sm:w-5 text-blue-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-16 sm:h-7 sm:w-20 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-blue-600 truncate">
                    {stats ? formatCurrency(stats.pending_payouts) : '₹0'}
                  </p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Pending Payouts</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-primary/10 p-2 sm:p-2.5">
                <Users className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-10 sm:h-7 sm:w-12 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-primary truncate">{stats?.partners_paid ?? 0}</p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">Partners Paid</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:pt-6 sm:pb-4 sm:px-6">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="shrink-0 rounded-lg bg-yellow-500/10 p-2 sm:p-2.5">
                <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-yellow-600" />
              </div>
              <div className="min-w-0">
                {statsLoading ? (
                  <Skeleton className="h-6 w-10 sm:h-7 sm:w-12 mb-1" />
                ) : (
                  <p className="text-lg sm:text-2xl font-bold text-yellow-600 truncate">{stats?.on_time_rate ?? 0}%</p>
                )}
                <p className="text-[10px] sm:text-xs text-muted-foreground truncate">On-Time Rate</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payout Status</CardTitle>
          <CardDescription>Current payout cycle status</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between p-4 border border-border rounded-lg">
            <div>
              <p className="font-medium">Paid Payouts</p>
              <p className="text-sm text-muted-foreground">Successfully transferred</p>
            </div>
            <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
              {statsLoading ? '—' : stats ? formatCurrency(stats.paid_this_month) : '₹0'}
            </Badge>
          </div>
          <div className="flex items-center justify-between p-4 border border-border rounded-lg">
            <div>
              <p className="font-medium">Pending Payouts</p>
              <p className="text-sm text-muted-foreground">Waiting for next cycle</p>
            </div>
            <Badge className="bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400">
              {statsLoading ? '—' : stats ? formatCurrency(stats.pending_payouts) : '₹0'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Partners</CardTitle>
          <CardDescription>Partners (resellers) with payout history</CardDescription>
        </CardHeader>
        <CardContent>
          <PartnerPayoutsTable />
        </CardContent>
      </Card>
    </div>
  )
}
