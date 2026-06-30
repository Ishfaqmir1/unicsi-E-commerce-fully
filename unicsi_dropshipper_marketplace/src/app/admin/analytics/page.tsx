'use client'

import { useMemo, useState, type ReactNode } from 'react'
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarDays,
  Download,
  MapPin,
  RefreshCcw,
  ShieldAlert,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Users2,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  downloadAdminAnalyticsExport,
  useAdminAnalyticsOverview,
  type AnalyticsExportDataset,
  type AnalyticsExportFormat,
  type AdminAnalyticsGroupBy,
} from '@/hooks/useAdminAnalyticsOverview'

const toLocalDateInput = (date: Date) => {
  const localTime = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return localTime.toISOString().slice(0, 10)
}

const getDateRangeByDays = (days: number) => {
  const end = new Date()
  const start = new Date(end.getTime() - (days - 1) * 86_400_000)
  return {
    start: toLocalDateInput(start),
    end: toLocalDateInput(end),
  }
}

const formatCurrency = (value: number) => {
  const amount = Number(value || 0)
  return `INR ${Math.round(amount).toLocaleString('en-IN')}`
}

const formatCompactCurrency = (value: number) => {
  const absolute = Math.abs(value)
  if (absolute >= 1e7) return `INR ${(value / 1e7).toFixed(2)} Cr`
  if (absolute >= 1e5) return `INR ${(value / 1e5).toFixed(2)} L`
  if (absolute >= 1e3) return `INR ${(value / 1e3).toFixed(2)} K`
  return `INR ${Math.round(value)}`
}

const formatPercentage = (value: number) => `${Number(value || 0).toFixed(2)}%`

const formatPeriodLabel = (period: string) => {
  if (!period) return '-'
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    return new Date(`${period}T12:00:00.000Z`).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
    })
  }
  return period
}

const formatShortDate = (value: string) => {
  if (!value) return '-'
  return new Date(`${value}T12:00:00.000Z`).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

const humanizeReason = (value: string) =>
  value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())

const stateCode = (stateName: string) => {
  const words = stateName
    .split(/[\s-]+/)
    .map((word) => word.trim())
    .filter(Boolean)
  if (words.length === 0) return 'NA'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

type KpiCardTone = 'neutral' | 'success' | 'warning' | 'danger'

function KpiCard(props: {
  title: string
  value: string
  subLabel: string
  subValue: string
  icon: ReactNode
  tone?: KpiCardTone
}) {
  const toneClass =
    props.tone === 'success'
      ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-white'
      : props.tone === 'warning'
        ? 'border-amber-200 bg-gradient-to-br from-amber-50 to-white'
        : props.tone === 'danger'
          ? 'border-red-200 bg-gradient-to-br from-red-50 to-white'
          : 'border-slate-200 bg-gradient-to-br from-slate-50 to-white'

  return (
    <Card className={`rounded-2xl shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${toneClass}`}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {props.title}
            </p>
            <p className="text-2xl font-bold text-slate-900">{props.value}</p>
            <p className="text-xs text-slate-600">
              <span className="font-semibold">{props.subValue}</span> {props.subLabel}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-700 shadow-sm">
            {props.icon}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

type ExportCardProps = {
  title: string
  description: string
  dataset: AnalyticsExportDataset
  onDownload: (
    dataset: AnalyticsExportDataset,
    format: AnalyticsExportFormat,
  ) => Promise<void>
  disabled?: boolean
  loadingKey?: string | null
}

function ExportCard({
  title,
  description,
  dataset,
  onDownload,
  disabled = false,
  loadingKey,
}: ExportCardProps) {
  const csvKey = `${dataset}:csv`
  const xlsxKey = `${dataset}:xlsx`
  const accent =
    dataset === 'sales'
      ? 'from-cyan-50 border-cyan-200'
      : dataset === 'suppliers'
        ? 'from-emerald-50 border-emerald-200'
        : dataset === 'rto'
          ? 'from-amber-50 border-amber-200'
          : 'from-slate-100 border-slate-200'

  return (
    <Card className={`rounded-xl border bg-gradient-to-r ${accent} to-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md`}>
      <CardContent className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-slate-900">{title}</h3>
            <p className="mt-0.5 text-xs text-slate-600">{description}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            className="bg-cyan-500 text-black hover:bg-cyan-400"
            disabled={disabled || loadingKey === csvKey}
            onClick={() => onDownload(dataset, 'csv')}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {loadingKey === csvKey ? 'Exporting...' : 'CSV'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
            disabled={disabled || loadingKey === xlsxKey}
            onClick={() => onDownload(dataset, 'xlsx')}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            {loadingKey === xlsxKey ? 'Exporting...' : 'Excel'}
          </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

export default function AnalyticsPage() {
  const initialRange = useMemo(() => getDateRangeByDays(30), [])
  const [draftStartDate, setDraftStartDate] = useState(initialRange.start)
  const [draftEndDate, setDraftEndDate] = useState(initialRange.end)
  const [filters, setFilters] = useState<{
    start_date: string
    end_date: string
    group_by: AdminAnalyticsGroupBy
  }>({
    start_date: initialRange.start,
    end_date: initialRange.end,
    group_by: 'day',
  })
  const [draftGroupBy, setDraftGroupBy] = useState<AdminAnalyticsGroupBy>('day')
  const [supplierQuery, setSupplierQuery] = useState('')
  const [exportError, setExportError] = useState<string | null>(null)
  const [loadingExportKey, setLoadingExportKey] = useState<string | null>(null)

  const { data, isLoading, isFetching, error, refetch } = useAdminAnalyticsOverview(
    filters,
  )

  const analytics = data ?? null
  const hasData = Boolean(analytics)

  const dateRangeError =
    draftStartDate && draftEndDate && draftStartDate > draftEndDate
      ? 'Start date must be before end date.'
      : null

  const onApplyFilters = () => {
    if (dateRangeError) return
    setFilters((prev) => ({
      ...prev,
      start_date: draftStartDate,
      end_date: draftEndDate,
      group_by: draftGroupBy,
    }))
  }

  const onResetFilters = () => {
    const range = getDateRangeByDays(30)
    setDraftStartDate(range.start)
    setDraftEndDate(range.end)
    setDraftGroupBy('day')
    setFilters({
      start_date: range.start,
      end_date: range.end,
      group_by: 'day',
    })
  }

  const onQuickRange = (days: number) => {
    const range = getDateRangeByDays(days)
    setDraftStartDate(range.start)
    setDraftEndDate(range.end)
    setFilters((prev) => ({
      ...prev,
      start_date: range.start,
      end_date: range.end,
      group_by: draftGroupBy,
    }))
  }

  const onDownload = async (
    dataset: AnalyticsExportDataset,
    format: AnalyticsExportFormat,
  ) => {
    try {
      setExportError(null)
      const key = `${dataset}:${format}`
      setLoadingExportKey(key)
      await downloadAdminAnalyticsExport({
        dataset,
        format,
        start_date: filters.start_date,
        end_date: filters.end_date,
        group_by: filters.group_by,
      })
    } catch (downloadError) {
      setExportError(
        downloadError instanceof Error
          ? downloadError.message
          : 'Export failed. Please try again.',
      )
    } finally {
      setLoadingExportKey(null)
    }
  }

  const salesTrendData = useMemo(
    () =>
      (analytics?.sales.time_series || []).map((row) => ({
        periodLabel: formatPeriodLabel(row.period),
        gmv: row.gmv,
        net_profit: row.net_profit,
      })),
    [analytics],
  )

  const paymentRows = useMemo(() => {
    const rows = analytics?.payments || []
    const totalOrders = rows.reduce((sum, row) => sum + row.order_count, 0)
    return [...rows]
      .map((row) => ({
        ...row,
        share: totalOrders > 0 ? (row.order_count / totalOrders) * 100 : 0,
      }))
      .sort(
        (a, b) =>
          b.order_count - a.order_count ||
          b.total_revenue - a.total_revenue ||
          a.payment_method.localeCompare(b.payment_method),
      )
  }, [analytics])

  const supplierRows = useMemo(() => {
    const rows = analytics?.suppliers || []
    const query = supplierQuery.trim().toLowerCase()
    if (!query) return rows
    return rows.filter((row) => row.supplier_name.toLowerCase().includes(query))
  }, [analytics, supplierQuery])

  const stateChartData = useMemo(
    () =>
      (analytics?.rto.top_states || []).map((row) => ({
        state_code: stateCode(row.state_name),
        state_name: row.state_name,
        total_orders: row.total_orders,
        rto_rate: row.rto_rate,
      })),
    [analytics],
  )

  const rtoStateRows = useMemo(() => {
    const rows = analytics?.rto.state_performance || []
    return [...rows].sort(
      (a, b) =>
        b.rto_rate - a.rto_rate ||
        b.total_orders - a.total_orders ||
        b.rto_orders - a.rto_orders,
    )
  }, [analytics])

  const topReturnReason = analytics?.rto.returns_by_reason?.[0]
  const topNdrReason = analytics?.rto.ndr_by_reason?.[0]
  const supplierCount = analytics?.suppliers.length || 0
  return (
    <div className="space-y-5 bg-slate-50 pb-4">
      <Card className="rounded-2xl border-slate-200 bg-gradient-to-r from-cyan-50 via-white to-teal-50 shadow-sm">
        <CardContent className="p-5">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Analytics & Reporting</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Sales Analytics, Supplier Performance and RTO Analytics in one page.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge variant="outline" className="border-cyan-200 bg-cyan-50 text-cyan-800">
                    <Users2 className="mr-1 h-3.5 w-3.5" />
                    Suppliers tracked: {supplierCount.toLocaleString('en-IN')}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="border-slate-300 bg-slate-50 text-slate-700">
                  <CalendarDays className="mr-1 h-3.5 w-3.5" />
                  {formatShortDate(filters.start_date)} to {formatShortDate(filters.end_date)}
                </Badge>
                <Badge variant="outline" className="border-slate-300 bg-slate-50 text-slate-700">
                  <Activity className="mr-1 h-3.5 w-3.5" />
                  {filters.group_by === 'day'
                    ? 'Daily trend'
                    : filters.group_by === 'week'
                      ? 'Weekly trend'
                      : 'Monthly trend'}
                </Badge>
                <Button type="button" variant="outline" onClick={() => refetch()}>
                  <RefreshCcw className="mr-2 h-4 w-4" />
                  Refresh
                </Button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label htmlFor="analytics-start-date" className="text-xs text-slate-600">
                    Start date
                  </Label>
                  <Input
                    id="analytics-start-date"
                    type="date"
                    value={draftStartDate}
                    onChange={(event) => setDraftStartDate(event.target.value)}
                    className="h-9 w-[160px] border-slate-300 bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="analytics-end-date" className="text-xs text-slate-600">
                    End date
                  </Label>
                  <Input
                    id="analytics-end-date"
                    type="date"
                    value={draftEndDate}
                    onChange={(event) => setDraftEndDate(event.target.value)}
                    className="h-9 w-[160px] border-slate-300 bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="analytics-group-by" className="text-xs text-slate-600">
                    Trend
                  </Label>
                  <select
                    id="analytics-group-by"
                    value={draftGroupBy}
                    onChange={(event) =>
                      setDraftGroupBy(event.target.value as AdminAnalyticsGroupBy)
                    }
                    className="flex h-9 w-[120px] rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm"
                  >
                    <option value="day">Daily</option>
                    <option value="week">Weekly</option>
                    <option value="month">Monthly</option>
                  </select>
                </div>
                <Button
                  type="button"
                  className="bg-cyan-500 text-black hover:bg-cyan-400"
                  onClick={onApplyFilters}
                  disabled={Boolean(dateRangeError) || isFetching}
                >
                  {isFetching ? 'Applying...' : 'Apply Filters'}
                </Button>
                <Button type="button" variant="outline" onClick={onResetFilters}>
                  Reset
                </Button>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 border-slate-300 bg-white text-xs"
                    onClick={() => onQuickRange(7)}
                  >
                    Last 7D
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 border-slate-300 bg-white text-xs"
                    onClick={() => onQuickRange(30)}
                  >
                    Last 30D
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 border-slate-300 bg-white text-xs"
                    onClick={() => onQuickRange(90)}
                  >
                    Last 90D
                  </Button>
                </div>
              </div>

              {dateRangeError ? (
                <p className="mt-3 text-sm text-red-600">{dateRangeError}</p>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      {error ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="p-4 text-sm text-red-700">
            {error instanceof Error ? error.message : 'Failed to load analytics.'}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {isLoading || !analytics ? (
          Array.from({ length: 4 }).map((_, index) => (
            <Card key={index} className="rounded-2xl border-slate-200 bg-white p-4">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="mt-3 h-8 w-40" />
              <Skeleton className="mt-3 h-3 w-36" />
            </Card>
          ))
        ) : (
          <>
            <KpiCard
              title="Total GMV"
              value={formatCompactCurrency(analytics.overview.total_gmv)}
              subLabel="vs previous period"
              subValue={`${analytics.overview.gmv_change_pct >= 0 ? '+' : ''}${formatPercentage(
                analytics.overview.gmv_change_pct,
              )}`}
              icon={<TrendingUp className="h-5 w-5" />}
              tone={analytics.overview.gmv_change_pct >= 0 ? 'success' : 'warning'}
            />
            <KpiCard
              title="Top State"
              value={analytics.overview.top_state?.state_name || 'N/A'}
              subLabel="orders"
              subValue={String(analytics.overview.top_state?.total_orders || 0)}
              icon={<MapPin className="h-5 w-5" />}
            />
            <KpiCard
              title="Best Supplier"
              value={analytics.overview.best_supplier?.supplier_name || 'N/A'}
              subLabel="delivery rate"
              subValue={formatPercentage(
                analytics.overview.best_supplier?.delivery_rate || 0,
              )}
              icon={<Building2 className="h-5 w-5" />}
              tone="success"
            />
            <KpiCard
              title="Worst RTO State"
              value={analytics.overview.worst_rto_state?.state_name || 'N/A'}
              subLabel="RTO rate"
              subValue={formatPercentage(
                analytics.overview.worst_rto_state?.rto_rate || 0,
              )}
              icon={<AlertTriangle className="h-5 w-5" />}
              tone="danger"
            />
          </>
        )}
      </div>

      <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
        <CardContent className="p-5">
          <Tabs defaultValue="sales" className="space-y-4">
            <TabsList className="h-auto flex-wrap gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <TabsTrigger value="sales" className="rounded-lg data-[state=active]:bg-white data-[state=active]:shadow-sm">Sales Analytics</TabsTrigger>
              <TabsTrigger value="suppliers" className="rounded-lg data-[state=active]:bg-white data-[state=active]:shadow-sm">Supplier Performance</TabsTrigger>
              <TabsTrigger value="rto" className="rounded-lg data-[state=active]:bg-white data-[state=active]:shadow-sm">RTO Analytics</TabsTrigger>
            </TabsList>

            <TabsContent value="sales" className="space-y-4">
              {isLoading || !analytics ? (
                <Skeleton className="h-64 w-full" />
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                    <KpiCard
                      title="Total Orders"
                      value={analytics.sales.summary.total_orders.toLocaleString('en-IN')}
                      subLabel="delivered"
                      subValue={String(analytics.sales.summary.delivered_orders)}
                      icon={<ShoppingCart className="h-5 w-5" />}
                    />
                    <KpiCard
                      title="Average Order Value"
                      value={formatCompactCurrency(analytics.sales.summary.avg_order_value)}
                      subLabel="gross"
                      subValue={formatCompactCurrency(analytics.sales.summary.total_revenue)}
                      icon={<TrendingUp className="h-5 w-5" />}
                    />
                    <KpiCard
                      title="Platform Margin"
                      value={formatCompactCurrency(
                        analytics.sales.summary.total_platform_margin,
                      )}
                      subLabel="net profit"
                      subValue={formatCompactCurrency(analytics.sales.summary.net_profit)}
                      icon={<TrendingUp className="h-5 w-5" />}
                      tone="success"
                    />
                    <KpiCard
                      title="Cancelled + Refunded"
                      value={(
                        analytics.sales.summary.cancelled_orders +
                        analytics.sales.summary.refunded_orders
                      ).toLocaleString('en-IN')}
                      subLabel="of total orders"
                      subValue={formatPercentage(
                        analytics.sales.summary.total_orders > 0
                          ? ((analytics.sales.summary.cancelled_orders +
                              analytics.sales.summary.refunded_orders) /
                              analytics.sales.summary.total_orders) *
                              100
                          : 0,
                      )}
                      icon={<TrendingDown className="h-5 w-5" />}
                      tone="warning"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    <Card className="rounded-xl border-slate-200">
                      <CardHeader className="flex flex-row items-center justify-between space-y-0">
                        <CardTitle className="text-base text-slate-900">GMV vs Net Profit Trend</CardTitle>
                        <div className="flex items-center gap-3 text-[11px] font-medium">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                            GMV
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                            Net Profit
                          </span>
                        </div>
                      </CardHeader>
                      <CardContent className="h-[320px]">
                        {!salesTrendData.length ? (
                          <p className="py-10 text-center text-sm text-slate-500">
                            No trend data in selected range.
                          </p>
                        ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            <LineChart
                              data={salesTrendData}
                              margin={{ top: 8, right: 14, left: 4, bottom: 2 }}
                            >
                              <defs>
                                <linearGradient id="gmvGlow" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor="#0ea5e9" stopOpacity={0.16} />
                                  <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.02} />
                                </linearGradient>
                                <linearGradient id="profitGlow" x1="0" y1="0" x2="0" y2="1">
                                  <stop offset="0%" stopColor="#10b981" stopOpacity={0.16} />
                                  <stop offset="100%" stopColor="#10b981" stopOpacity={0.02} />
                                </linearGradient>
                              </defs>
                              <CartesianGrid strokeDasharray="4 4" stroke="#e2e8f0" vertical={false} />
                              <XAxis
                                dataKey="periodLabel"
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: '#475569', fontSize: 11 }}
                              />
                              <YAxis
                                width={86}
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: '#475569', fontSize: 11 }}
                                tickFormatter={(value) =>
                                  formatCompactCurrency(Number(value))
                                }
                              />
                              <Tooltip
                                formatter={(value, name) => [
                                  formatCurrency(Number(value)),
                                  name === 'gmv' ? 'GMV' : 'Net Profit',
                                ]}
                                contentStyle={{
                                  borderRadius: 10,
                                  borderColor: '#cbd5e1',
                                  backgroundColor: '#ffffff',
                                  boxShadow: '0 10px 20px rgba(15, 23, 42, 0.08)',
                                }}
                              />
                              <Line
                                type="monotoneX"
                                dataKey="gmv"
                                name="gmv"
                                stroke="#0ea5e9"
                                strokeWidth={3}
                                dot={{ r: 2, fill: '#0ea5e9', strokeWidth: 0 }}
                                activeDot={{ r: 5, fill: '#0ea5e9', stroke: '#ffffff', strokeWidth: 2 }}
                                connectNulls
                              />
                              <Line
                                type="monotoneX"
                                dataKey="net_profit"
                                name="net_profit"
                                stroke="#16a34a"
                                strokeWidth={3}
                                dot={{ r: 2, fill: '#16a34a', strokeWidth: 0 }}
                                activeDot={{ r: 5, fill: '#16a34a', stroke: '#ffffff', strokeWidth: 2 }}
                                connectNulls
                              />
                            </LineChart>
                          </ResponsiveContainer>
                        )}
                      </CardContent>
                    </Card>

                    <Card className="rounded-xl border-slate-200">
                      <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                          Payment Method Breakdown
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        {!paymentRows.length ? (
                          <p className="py-10 text-center text-sm text-slate-500">
                            No payment rows found.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            {paymentRows.map((row) => (
                              <div key={row.payment_method} className="space-y-1.5">
                                <div className="flex items-center justify-between text-sm">
                                  <span className="font-medium text-slate-800">
                                    {row.payment_method}
                                  </span>
                                  <span className="text-slate-700">
                                    {row.order_count.toLocaleString('en-IN')} orders
                                  </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                                  <div
                                    className="h-full rounded-full bg-cyan-500"
                                    style={{ width: `${Math.max(0, Math.min(100, row.share))}%` }}
                                  />
                                </div>
                                <div className="flex items-center justify-between text-xs text-slate-600">
                                  <span>{formatPercentage(row.share)}</span>
                                  <span>{formatCompactCurrency(row.total_revenue)}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="suppliers" className="space-y-4">
              {isLoading || !analytics ? (
                <Skeleton className="h-64 w-full" />
              ) : (
                <>
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900">Supplier Scorecard</h3>
                      <p className="text-sm text-slate-600">
                        Real-time ranking by revenue, delivery and quality.
                      </p>
                    </div>
                    <Input
                      placeholder="Search supplier by name..."
                      value={supplierQuery}
                      onChange={(event) => setSupplierQuery(event.target.value)}
                      className="h-9 w-full bg-white md:w-[280px]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <Card className="rounded-xl border-slate-200">
                      <CardContent className="p-4">
                        <p className="text-xs uppercase text-slate-500">Suppliers In Range</p>
                        <p className="mt-1 text-xl font-semibold text-slate-900">
                          {analytics.suppliers.length.toLocaleString('en-IN')}
                        </p>
                      </CardContent>
                    </Card>
                    <Card className="rounded-xl border-slate-200">
                      <CardContent className="p-4">
                        <p className="text-xs uppercase text-slate-500">Best Supplier</p>
                        <p className="mt-1 text-xl font-semibold text-slate-900">
                          {analytics.overview.best_supplier?.supplier_name || 'N/A'}
                        </p>
                      </CardContent>
                    </Card>
                    <Card className="rounded-xl border-slate-200">
                      <CardContent className="p-4">
                        <p className="text-xs uppercase text-slate-500">Best Delivery Rate</p>
                        <p className="mt-1 text-xl font-semibold text-slate-900">
                          {formatPercentage(
                            analytics.overview.best_supplier?.delivery_rate || 0,
                          )}
                        </p>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="overflow-auto rounded-lg border border-slate-200">
                    <Table>
                      <TableHeader className="bg-slate-100/70">
                        <TableRow>
                          <TableHead>Supplier</TableHead>
                          <TableHead className="text-right">Orders</TableHead>
                          <TableHead className="text-right">Delivered</TableHead>
                          <TableHead className="text-right">Cancelled</TableHead>
                          <TableHead className="text-right">Delivery %</TableHead>
                          <TableHead className="text-right">Revenue</TableHead>
                          <TableHead className="text-right">Margin</TableHead>
                          <TableHead className="text-right">RTO Charges</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {supplierRows.length ? (
                          supplierRows.map((row) => (
                            <TableRow key={row.supplier_id}>
                              <TableCell className="font-medium text-slate-900">
                                {row.supplier_name}
                              </TableCell>
                              <TableCell className="text-right">{row.total_orders}</TableCell>
                              <TableCell className="text-right">{row.delivered_orders}</TableCell>
                              <TableCell className="text-right">{row.cancelled_orders}</TableCell>
                              <TableCell className="text-right">
                                {formatPercentage(row.delivery_rate)}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatCompactCurrency(row.total_revenue)}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatCompactCurrency(row.platform_margin)}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatCompactCurrency(row.total_rto_charges)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={8} className="py-10 text-center text-slate-500">
                              No suppliers matched your search.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </TabsContent>

            <TabsContent value="rto" className="space-y-4">
              {isLoading || !analytics ? (
                <Skeleton className="h-64 w-full" />
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                    <KpiCard
                      title="Overall RTO Rate"
                      value={formatPercentage(analytics.overview.overall_rto_rate)}
                      subLabel="worst state"
                      subValue={analytics.overview.worst_rto_state?.state_name || 'N/A'}
                      icon={<AlertTriangle className="h-5 w-5" />}
                      tone="danger"
                    />
                    <KpiCard
                      title="Worst RTO Rate"
                      value={formatPercentage(analytics.overview.worst_rto_state?.rto_rate || 0)}
                      subLabel="state"
                      subValue={analytics.overview.worst_rto_state?.state_name || 'N/A'}
                      icon={<MapPin className="h-5 w-5" />}
                      tone="warning"
                    />
                    <KpiCard
                      title="Top Return Reason"
                      value={humanizeReason(topReturnReason?.reason || 'N/A')}
                      subLabel="cases"
                      subValue={String(topReturnReason?.case_count || 0)}
                      icon={<TrendingDown className="h-5 w-5" />}
                    />
                    <KpiCard
                      title="Top NDR Reason"
                      value={humanizeReason(topNdrReason?.reason || 'N/A')}
                      subLabel="cases"
                      subValue={String(topNdrReason?.case_count || 0)}
                      icon={<ShieldAlert className="h-5 w-5" />}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    <Card className="rounded-xl border-slate-200">
                      <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                          Orders By State (Top 8)
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="h-[320px]">
                        {!stateChartData.length ? (
                          <p className="py-10 text-center text-sm text-slate-500">
                            No state distribution available.
                          </p>
                        ) : (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={stateChartData}
                              margin={{ top: 8, right: 10, left: 0, bottom: 0 }}
                            >
                              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                              <XAxis
                                dataKey="state_code"
                                tick={{ fill: '#475569', fontSize: 11 }}
                              />
                              <YAxis tick={{ fill: '#475569', fontSize: 11 }} />
                              <Tooltip
                                formatter={(value, name, payload) => {
                                  if (name === 'total_orders') {
                                    return [Number(value).toLocaleString('en-IN'), 'Orders']
                                  }
                                  return [value, name]
                                }}
                                labelFormatter={(_, payload) => {
                                  if (!payload || payload.length === 0) return ''
                                  const row = payload[0].payload as {
                                    state_name: string
                                    rto_rate: number
                                  }
                                  return `${row.state_name} - RTO ${formatPercentage(row.rto_rate)}`
                                }}
                                contentStyle={{
                                  borderRadius: 10,
                                  borderColor: '#cbd5e1',
                                  backgroundColor: '#ffffff',
                                }}
                              />
                              <Bar dataKey="total_orders" fill="#22d3ee" radius={[8, 8, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        )}
                      </CardContent>
                    </Card>

                    <Card className="rounded-xl border-slate-200">
                      <CardHeader>
                        <CardTitle className="text-base text-slate-900">
                          Return and NDR Reasons
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        <div className="space-y-2">
                          <p className="text-sm font-medium text-slate-800">Return Reasons</p>
                          <div className="space-y-1">
                            {analytics.rto.returns_by_reason.length ? (
                              analytics.rto.returns_by_reason.map((row) => (
                                <div
                                  key={`return-${row.reason}`}
                                  className="flex items-center justify-between rounded-md border border-slate-200 px-2.5 py-1.5 text-sm"
                                >
                                  <span className="text-slate-700">
                                    {humanizeReason(row.reason)}
                                  </span>
                                  <span className="font-medium text-slate-900">
                                    {row.case_count}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <p className="text-sm text-slate-500">No return reasons found.</p>
                            )}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <p className="text-sm font-medium text-slate-800">NDR Reasons</p>
                          <div className="space-y-1">
                            {analytics.rto.ndr_by_reason.length ? (
                              analytics.rto.ndr_by_reason.map((row) => (
                                <div
                                  key={`ndr-${row.reason}`}
                                  className="flex items-center justify-between rounded-md border border-slate-200 px-2.5 py-1.5 text-sm"
                                >
                                  <span className="text-slate-700">
                                    {humanizeReason(row.reason)}
                                  </span>
                                  <span className="font-medium text-slate-900">
                                    {row.case_count}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <p className="text-sm text-slate-500">No NDR reasons found.</p>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="overflow-auto rounded-lg border border-slate-200">
                    <Table>
                      <TableHeader className="bg-slate-100/70">
                        <TableRow>
                          <TableHead>State</TableHead>
                          <TableHead className="text-right">Orders</TableHead>
                          <TableHead className="text-right">RTO Orders</TableHead>
                          <TableHead className="text-right">RTO %</TableHead>
                          <TableHead className="text-right">GMV</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rtoStateRows.length ? (
                          rtoStateRows.slice(0, 20).map((row) => (
                            <TableRow key={row.state_name}>
                              <TableCell className="font-medium text-slate-900">
                                {row.state_name}
                              </TableCell>
                              <TableCell className="text-right">{row.total_orders}</TableCell>
                              <TableCell className="text-right">{row.rto_orders}</TableCell>
                              <TableCell className="text-right">
                                {formatPercentage(row.rto_rate)}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatCompactCurrency(row.gmv)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={5} className="py-10 text-center text-slate-500">
                              No RTO state records available.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </TabsContent>

          </Tabs>
        </CardContent>
      </Card>

      <div className="space-y-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Export Master Data</h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Download filtered reports in CSV or Excel using live database data.
          </p>
        </div>
        {exportError ? (
          <Card className="border-red-200 bg-red-50">
            <CardContent className="p-4 text-sm text-red-700">{exportError}</CardContent>
          </Card>
        ) : null}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ExportCard
            title="GMV Report"
            description="Sales trend, order flow and margin report."
            dataset="sales"
            onDownload={onDownload}
            disabled={!hasData || isFetching}
            loadingKey={loadingExportKey}
          />
          <ExportCard
            title="Supplier Scorecard"
            description="Supplier-wise orders, delivery quality and revenue."
            dataset="suppliers"
            onDownload={onDownload}
            disabled={!hasData || isFetching}
            loadingKey={loadingExportKey}
          />
          <ExportCard
            title="RTO Analytics"
            description="State-wise RTO performance and reason distribution."
            dataset="rto"
            onDownload={onDownload}
            disabled={!hasData || isFetching}
            loadingKey={loadingExportKey}
          />
          <ExportCard
            title="Master Combined"
            description="All modules in one consolidated analytics export."
            dataset="master"
            onDownload={onDownload}
            disabled={!hasData || isFetching}
            loadingKey={loadingExportKey}
          />
        </div>
      </div>
    </div>
  )
}