'use client'

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { FileSpreadsheet, RefreshCcw, Search } from 'lucide-react'
import { API_BASE_URL, apiClient } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

type FilterFieldKey =
  | 'start_date'
  | 'end_date'
  | 'group_by'
  | 'supplier_id'
  | 'dropshipper_id'
  | 'status'
  | 'payment_method'

type BaseReportKey =
  | 'dashboard'
  | 'sales'
  | 'suppliers'
  | 'dropshippers'
  | 'products'
  | 'payments'
  | 'shipping'
  | 'returns'
  | 'inventory'
  | 'gst'
  | 'pnl'
  | 'orders'
  | 'analytics'

type ReportSelection = BaseReportKey | 'all_reports'

type FilterState = {
  start_date: string
  end_date: string
  group_by: 'day' | 'week' | 'month'
  supplier_id: string
  dropshipper_id: string
  status: string
  payment_method: string
}

type ReportDefinition = {
  key: BaseReportKey
  label: string
  description: string
  endpoint: string
  filters: FilterFieldKey[]
}

type FlatRowValue = string | number | boolean | null
type FlatRow = Record<string, FlatRowValue>
type ReportSection = {
  title: string
  rows: FlatRow[]
}

const REPORT_TYPE_OPTIONS: BaseReportKey[] = [
  'dashboard',
  'sales',
  'suppliers',
  'dropshippers',
  'products',
  'orders',
  'payments',
  'shipping',
  'returns',
  'pnl',
  'gst',
]

const REPORT_DEFINITIONS: Record<BaseReportKey, ReportDefinition> = {
  dashboard: {
    key: 'dashboard',
    label: 'Dashboard Overview',
    description: 'Platform wide high-level snapshot.',
    endpoint: 'dashboard',
    filters: ['start_date', 'end_date'],
  },
  sales: {
    key: 'sales',
    label: 'Sales Report',
    description: 'Orders, GMV, margin and trend by period.',
    endpoint: 'sales',
    filters: [
      'start_date',
      'end_date',
      'group_by',
      'supplier_id',
      'dropshipper_id',
      'status',
      'payment_method',
    ],
  },
  suppliers: {
    key: 'suppliers',
    label: 'Supplier Performance',
    description: 'Supplier-wise performance, delivery and revenue.',
    endpoint: 'suppliers',
    filters: ['start_date', 'end_date', 'supplier_id'],
  },
  dropshippers: {
    key: 'dropshippers',
    label: 'Dropshipper Performance',
    description: 'Dropshipper-wise sales and delivery metrics.',
    endpoint: 'dropshippers',
    filters: ['start_date', 'end_date', 'dropshipper_id'],
  },
  products: {
    key: 'products',
    label: 'Product Performance',
    description: 'Top products by revenue, units and profit.',
    endpoint: 'products',
    filters: ['start_date', 'end_date', 'supplier_id'],
  },
  payments: {
    key: 'payments',
    label: 'Payments Report',
    description: 'Payment method, status and settlement overview.',
    endpoint: 'payments',
    filters: ['start_date', 'end_date'],
  },
  shipping: {
    key: 'shipping',
    label: 'Shipping Report',
    description: 'Courier performance and logistics cost stats.',
    endpoint: 'shipping',
    filters: ['start_date', 'end_date'],
  },
  returns: {
    key: 'returns',
    label: 'RTO & Returns Report',
    description: 'RTO trend, return reasons and NDR distributions.',
    endpoint: 'returns',
    filters: ['start_date', 'end_date'],
  },
  inventory: {
    key: 'inventory',
    label: 'Inventory Report',
    description: 'Stock, low-stock and out-of-stock insights.',
    endpoint: 'inventory',
    filters: ['supplier_id'],
  },
  gst: {
    key: 'gst',
    label: 'GST Report',
    description: 'GST invoice summary and monthly tax metrics.',
    endpoint: 'gst',
    filters: ['start_date', 'end_date'],
  },
  pnl: {
    key: 'pnl',
    label: 'Platform P&L',
    description: 'Revenue, costs and net profit trend.',
    endpoint: 'pnl',
    filters: ['start_date', 'end_date', 'group_by'],
  },
  orders: {
    key: 'orders',
    label: 'Detailed Orders Report',
    description: 'Order-level operational export with financial fields.',
    endpoint: 'export/orders',
    filters: [
      'start_date',
      'end_date',
      'supplier_id',
      'dropshipper_id',
      'status',
      'payment_method',
    ],
  },
  analytics: {
    key: 'analytics',
    label: 'Unified Analytics',
    description: 'Combined analytics summary payload.',
    endpoint: 'analytics/overview',
    filters: ['start_date', 'end_date', 'group_by'],
  },
}

const FULL_SNAPSHOT_REPORTS: BaseReportKey[] = [...REPORT_TYPE_OPTIONS]

const FILTER_LABELS: Record<FilterFieldKey, string> = {
  start_date: 'Start date',
  end_date: 'End date',
  group_by: 'Trend',
  supplier_id: 'Supplier ID',
  dropshipper_id: 'Dropshipper ID',
  status: 'Order status',
  payment_method: 'Payment method',
}

const STATUS_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'Pending', label: 'Pending' },
  { value: 'Dispatched', label: 'Dispatched' },
  { value: 'In_Transit', label: 'In Transit' },
  { value: 'Delivered', label: 'Delivered' },
  { value: 'Cancelled', label: 'Cancelled' },
  { value: 'Refunded', label: 'Refunded' },
  { value: 'Hold', label: 'Hold' },
]

const PAYMENT_METHOD_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'COD', label: 'COD' },
  { value: 'Prepaid', label: 'Prepaid' },
]

const ALL_FILTER_FIELDS: FilterFieldKey[] = [
  'start_date',
  'end_date',
  'group_by',
  'supplier_id',
  'dropshipper_id',
  'status',
  'payment_method',
]

const SNAPSHOT_STRICT_FILTER_FIELDS: FilterFieldKey[] = [
  'supplier_id',
  'dropshipper_id',
  'status',
  'payment_method',
]

const PREVIEW_ROW_LIMIT = 150

const toLocalDateInput = (date: Date) => {
  const localTime = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return localTime.toISOString().slice(0, 10)
}

const defaultDateRange = () => {
  const end = new Date()
  const start = new Date(end.getTime() - 29 * 86_400_000)
  return {
    start: toLocalDateInput(start),
    end: toLocalDateInput(end),
  }
}

const defaultFilterState = (): FilterState => {
  const range = defaultDateRange()
  return {
    start_date: range.start,
    end_date: range.end,
    group_by: 'day',
    supplier_id: '',
    dropshipper_id: '',
    status: '',
    payment_method: '',
  }
}

const toDisplayString = (value: FlatRowValue) => {
  if (value === null) return ''
  return String(value)
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Object.prototype.toString.call(value) === '[object Object]'

const flattenValue = (
  value: unknown,
  out: FlatRow,
  keyPrefix: string,
  depth = 0,
) => {
  const safeKey = keyPrefix || 'value'

  if (value === null || value === undefined) {
    out[safeKey] = null
    return
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      out[safeKey] = ''
      return
    }
    if (value.every((item) => ['string', 'number', 'boolean'].includes(typeof item))) {
      out[safeKey] = value.join(' | ')
      return
    }
    out[safeKey] = JSON.stringify(value)
    return
  }

  if (typeof value === 'object') {
    if (depth >= 2) {
      out[safeKey] = JSON.stringify(value)
      return
    }
    if (!isPlainObject(value)) {
      out[safeKey] = String(value)
      return
    }
    const entries = Object.entries(value)
    if (entries.length === 0) {
      out[safeKey] = ''
      return
    }
    entries.forEach(([key, nested]) => {
      flattenValue(nested, out, keyPrefix ? `${keyPrefix}.${key}` : key, depth + 1)
    })
    return
  }

  out[safeKey] = value as string | number | boolean
}

const flattenObjectToRow = (value: unknown): FlatRow => {
  const row: FlatRow = {}
  if (isPlainObject(value)) {
    Object.entries(value).forEach(([key, nested]) => {
      flattenValue(nested, row, key)
    })
    return row
  }
  flattenValue(value, row, 'value')
  return row
}

const extractSections = (payload: unknown, sectionTitle: string): ReportSection[] => {
  if (Array.isArray(payload)) {
    return [
      {
        title: sectionTitle,
        rows: payload.map((item) => flattenObjectToRow(item)),
      },
    ]
  }

  if (!isPlainObject(payload)) {
    return [{ title: sectionTitle, rows: [flattenObjectToRow(payload)] }]
  }

  const sections: ReportSection[] = []
  const summary: Record<string, unknown> = {}

  Object.entries(payload).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      sections.push({
        title: `${sectionTitle} / ${key}`,
        rows: value.map((item) => flattenObjectToRow(item)),
      })
      return
    }
    summary[key] = value
  })

  if (Object.keys(summary).length > 0) {
    sections.unshift({
      title: `${sectionTitle} / summary`,
      rows: [flattenObjectToRow(summary)],
    })
  }

  if (sections.length === 0) {
    sections.push({
      title: sectionTitle,
      rows: [flattenObjectToRow(payload)],
    })
  }

  return sections
}

const parseContentDispositionFilename = (
  value: string | null,
  fallback: string,
) => {
  if (!value) return fallback
  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) return decodeURIComponent(utf8Match[1])
  const asciiMatch = value.match(/filename="?([^";]+)"?/i)
  if (asciiMatch?.[1]) return asciiMatch[1]
  return fallback
}

const buildQueryString = (filters: FilterState, allowedFields: FilterFieldKey[]) => {
  const params = new URLSearchParams()
  allowedFields.forEach((field) => {
    const raw = filters[field]
    if (raw === undefined || raw === null) return
    const value = String(raw).trim()
    if (!value) return
    params.set(field, value)
  })
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

const hasNonEmptyFilterValue = (value: unknown) =>
  value !== undefined && value !== null && String(value).trim().length > 0

const getCompatibleSnapshotReportKeys = (filters: FilterState) =>
  FULL_SNAPSHOT_REPORTS.filter((reportKey) => {
    const definition = REPORT_DEFINITIONS[reportKey]
    return SNAPSHOT_STRICT_FILTER_FIELDS.every((field) => {
      if (!hasNonEmptyFilterValue(filters[field])) return true
      return definition.filters.includes(field)
    })
  })

const downloadCustomReportWorkbook = async (
  report: ReportSelection,
  filters: FilterState,
) => {
  const params = new URLSearchParams()
  params.set('report', report)
  ALL_FILTER_FIELDS.forEach((field) => {
    const raw = String(filters[field] ?? '').trim()
    if (raw) params.set(field, raw)
  })

  const response = await fetch(
    `${API_BASE_URL}admin/reports/export/custom?${params.toString()}`,
    {
      method: 'GET',
      credentials: 'include',
    },
  )

  if (!response.ok) {
    let message = 'Failed to export custom report'
    try {
      const payload = (await response.json()) as { message?: string; error?: string }
      message = payload?.message || payload?.error || message
    } catch {
      // ignore non-json body
    }
    throw new Error(message)
  }

  const fallbackName = `custom-report-${report}.xlsx`
  const filename = parseContentDispositionFilename(
    response.headers.get('content-disposition'),
    fallbackName,
  )

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(objectUrl)
}

async function fetchReportPayload(
  report: ReportSelection,
  filters: FilterState,
): Promise<unknown> {
  if (report === 'all_reports') {
    const payload: Record<string, unknown> = {}
    const snapshotReports = getCompatibleSnapshotReportKeys(filters)

    // Avoid spiking DB connections by requesting full snapshot reports sequentially.
    for (const reportKey of snapshotReports) {
      const definition = REPORT_DEFINITIONS[reportKey]
      const label = definition.label
      const query = buildQueryString(filters, definition.filters)
      try {
        const response = await apiClient.get(`admin/reports/${definition.endpoint}${query}`)
        if (response?.success === false) {
          throw new Error(response?.message || `Failed to load ${label}`)
        }
        payload[label] = response?.data ?? null
      } catch (error) {
        payload[label] = {
          __error: error instanceof Error ? error.message : 'Failed to load report',
        }
      }
    }

    return payload
  }

  const definition = REPORT_DEFINITIONS[report]
  const query = buildQueryString(filters, definition.filters)
  const response = await apiClient.get(`admin/reports/${definition.endpoint}${query}`)
  if (response?.success === false) {
    throw new Error(response?.message || `Failed to load ${definition.label}`)
  }
  return response?.data ?? null
}

export default function CustomReportsPage() {
  const initialFilters = useMemo(() => defaultFilterState(), [])
  const [selectedReport, setSelectedReport] = useState<ReportSelection>('all_reports')
  const [draftFilters, setDraftFilters] = useState<FilterState>(initialFilters)
  const [appliedFilters, setAppliedFilters] = useState<FilterState>(initialFilters)
  const [sectionSearch, setSectionSearch] = useState('')
  const [isExporting, setIsExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const activeFilters =
    selectedReport === 'all_reports'
      ? ALL_FILTER_FIELDS
      : REPORT_DEFINITIONS[selectedReport].filters

  const compatibleSnapshotReports = useMemo(
    () => getCompatibleSnapshotReportKeys(appliedFilters),
    [appliedFilters],
  )

  const hasPendingChanges = useMemo(() => {
    return JSON.stringify(draftFilters) !== JSON.stringify(appliedFilters)
  }, [draftFilters, appliedFilters])

  const appliedFilterBadges = useMemo(() => {
    const tags: string[] = []
    tags.push(`Range: ${appliedFilters.start_date} to ${appliedFilters.end_date}`)
    tags.push(
      `Trend: ${
        appliedFilters.group_by === 'day'
          ? 'Daily'
          : appliedFilters.group_by === 'week'
            ? 'Weekly'
            : 'Monthly'
      }`,
    )
    if (appliedFilters.status) tags.push(`Status: ${appliedFilters.status}`)
    if (appliedFilters.payment_method) {
      tags.push(`Payment: ${appliedFilters.payment_method}`)
    }
    if (appliedFilters.supplier_id) tags.push(`Supplier: ${appliedFilters.supplier_id}`)
    if (appliedFilters.dropshipper_id) {
      tags.push(`Dropshipper: ${appliedFilters.dropshipper_id}`)
    }
    return tags
  }, [appliedFilters])

  const isSnapshotNarrowed = useMemo(
    () =>
      SNAPSHOT_STRICT_FILTER_FIELDS.some((field) =>
        hasNonEmptyFilterValue(appliedFilters[field]),
      ),
    [appliedFilters],
  )

  const dateRangeError =
    draftFilters.start_date &&
    draftFilters.end_date &&
    draftFilters.start_date > draftFilters.end_date
      ? 'Start date must be before end date.'
      : null

  const reportQuery = useQuery({
    queryKey: ['admin-custom-report', selectedReport, appliedFilters],
    queryFn: () => fetchReportPayload(selectedReport, appliedFilters),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 0,
  })

  const sections = useMemo(() => {
    const payload = reportQuery.data
    if (payload === undefined) return []

    if (selectedReport === 'all_reports') {
      if (!isPlainObject(payload)) {
        return extractSections(payload, 'Full snapshot')
      }
      return Object.entries(payload).flatMap(([label, reportData]) =>
        extractSections(reportData, label),
      )
    }

    return extractSections(payload, REPORT_DEFINITIONS[selectedReport].label)
  }, [reportQuery.data, selectedReport])

  const filteredSections = useMemo(() => {
    const query = sectionSearch.trim().toLowerCase()
    if (!query) return sections
    return sections.filter((section) => section.title.toLowerCase().includes(query))
  }, [sections, sectionSearch])

  const sectionStats = useMemo(() => {
    const totalRows = sections.reduce((sum, section) => sum + section.rows.length, 0)
    return {
      sectionCount: sections.length,
      totalRows,
    }
  }, [sections])

  const applyFilters = () => {
    if (dateRangeError) return
    setExportError(null)
    setAppliedFilters(draftFilters)
  }

  const resetFilters = () => {
    const defaults = defaultFilterState()
    setExportError(null)
    setDraftFilters(defaults)
    setAppliedFilters(defaults)
  }

  const exportExcel = async () => {
    if (!sections.length || reportQuery.isFetching) return
    try {
      setExportError(null)
      setIsExporting(true)
      await downloadCustomReportWorkbook(selectedReport, appliedFilters)
    } catch (error) {
      setExportError(
        error instanceof Error ? error.message : 'Failed to export custom report',
      )
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <Card className="border-slate-200 bg-gradient-to-r from-white via-slate-50 to-cyan-50 shadow-sm">
        <CardContent className="p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-slate-900">Custom Reports</h1>
                <Badge className="border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50">
                  Live Database
                </Badge>
              </div>
              <p className="text-sm text-slate-600">
                Professional admin reporting workspace with filterable live data preview and Excel export.
              </p>
              <p className="text-xs text-slate-500">
                Export source: <span className="font-medium">admin/reports/export/custom</span> using current filters.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
                onClick={() => reportQuery.refetch()}
                disabled={reportQuery.isFetching}
              >
                <RefreshCcw className="mr-2 h-4 w-4" />
                {reportQuery.isFetching ? 'Refreshing...' : 'Refresh'}
              </Button>
              <Button
                type="button"
                className="bg-cyan-600 text-white hover:bg-cyan-700"
                onClick={exportExcel}
                disabled={reportQuery.isFetching || sections.length === 0 || isExporting}
              >
                <FileSpreadsheet className="mr-2 h-4 w-4" />
                {isExporting ? 'Preparing Excel...' : 'Download Excel'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Report Type</p>
            <p className="mt-1 text-base font-semibold text-slate-900">
              {selectedReport === 'all_reports'
                ? isSnapshotNarrowed
                  ? 'Filtered Platform Snapshot'
                  : 'Full Platform Snapshot'
                : REPORT_DEFINITIONS[selectedReport].label}
            </p>
            {selectedReport === 'all_reports' && isSnapshotNarrowed ? (
              <p className="mt-0.5 text-xs text-slate-500">
                {compatibleSnapshotReports.length} compatible report(s)
              </p>
            ) : null}
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sections</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{sectionStats.sectionCount}</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardContent className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Rows</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{sectionStats.totalRows}</p>
          </CardContent>
        </Card>
      </div>

      {exportError ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="p-4 text-sm text-red-700">{exportError}</CardContent>
        </Card>
      ) : null}

      <Card className="border-slate-200 bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-base text-slate-900">Report Builder</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="report-select">Report type</Label>
            <select
              id="report-select"
              value={selectedReport}
              onChange={(event) => setSelectedReport(event.target.value as ReportSelection)}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm"
            >
              <option value="all_reports">Full Platform Snapshot (All Reports)</option>
              {REPORT_TYPE_OPTIONS.map((reportKey) => {
                const report = REPORT_DEFINITIONS[reportKey]
                return (
                <option key={report.key} value={report.key}>
                  {report.label}
                </option>
                )
              })}
            </select>
            <p className="text-xs text-muted-foreground">
              {selectedReport === 'all_reports'
                ? isSnapshotNarrowed
                  ? `Filtered snapshot mode: ${compatibleSnapshotReports.length} compatible report(s) will be included based on applied supplier/status/payment filters.`
                  : 'Downloads and previews every available admin report in one run.'
                : REPORT_DEFINITIONS[selectedReport].description}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {activeFilters.includes('start_date') ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-start">{FILTER_LABELS.start_date}</Label>
                <Input
                  id="report-start"
                  type="date"
                  value={draftFilters.start_date}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({ ...prev, start_date: event.target.value }))
                  }
                />
              </div>
            ) : null}

            {activeFilters.includes('end_date') ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-end">{FILTER_LABELS.end_date}</Label>
                <Input
                  id="report-end"
                  type="date"
                  value={draftFilters.end_date}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({ ...prev, end_date: event.target.value }))
                  }
                />
              </div>
            ) : null}

            {activeFilters.includes('group_by') ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-group">{FILTER_LABELS.group_by}</Label>
                <select
                  id="report-group"
                  value={draftFilters.group_by}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({
                      ...prev,
                      group_by: event.target.value as FilterState['group_by'],
                    }))
                  }
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm"
                >
                  <option value="day">Daily</option>
                  <option value="week">Weekly</option>
                  <option value="month">Monthly</option>
                </select>
              </div>
            ) : null}

            {activeFilters.includes('status') ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-status">{FILTER_LABELS.status}</Label>
                <select
                  id="report-status"
                  value={draftFilters.status}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({ ...prev, status: event.target.value }))
                  }
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm"
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.label} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {activeFilters.includes('payment_method') ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-payment">{FILTER_LABELS.payment_method}</Label>
                <select
                  id="report-payment"
                  value={draftFilters.payment_method}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({
                      ...prev,
                      payment_method: event.target.value,
                    }))
                  }
                  className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 shadow-sm"
                >
                  {PAYMENT_METHOD_OPTIONS.map((option) => (
                    <option key={option.label} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {activeFilters.includes('supplier_id') ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-supplier">{FILTER_LABELS.supplier_id}</Label>
                <Input
                  id="report-supplier"
                  placeholder="UUID"
                  value={draftFilters.supplier_id}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({ ...prev, supplier_id: event.target.value }))
                  }
                />
              </div>
            ) : null}

            {activeFilters.includes('dropshipper_id') ? (
              <div className="space-y-1.5">
                <Label htmlFor="report-dropshipper">{FILTER_LABELS.dropshipper_id}</Label>
                <Input
                  id="report-dropshipper"
                  placeholder="UUID"
                  value={draftFilters.dropshipper_id}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({
                      ...prev,
                      dropshipper_id: event.target.value,
                    }))
                  }
                />
              </div>
            ) : null}

          </div>

          {dateRangeError ? (
            <p className="text-sm text-red-600">{dateRangeError}</p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">Sections: {sectionStats.sectionCount}</Badge>
              <Badge variant="outline">Rows: {sectionStats.totalRows}</Badge>
              {selectedReport === 'all_reports' && isSnapshotNarrowed ? (
                <Badge variant="outline">
                  Compatible reports: {compatibleSnapshotReports.length}
                </Badge>
              ) : null}
              {appliedFilterBadges.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
              {hasPendingChanges ? (
                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">
                  Pending changes
                </Badge>
              ) : (
                <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100">
                  Applied
                </Badge>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={resetFilters}
                disabled={reportQuery.isFetching}
              >
                Reset
              </Button>
              <Button
                type="button"
                className="bg-cyan-500 text-black hover:bg-cyan-400"
                onClick={applyFilters}
                disabled={Boolean(dateRangeError) || reportQuery.isFetching}
              >
                {reportQuery.isFetching ? 'Applying...' : 'Apply Filters'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {reportQuery.error ? (
        <Card className="border-red-200 bg-red-50">
          <CardContent className="p-4 text-sm text-red-700">
            {reportQuery.error instanceof Error
              ? reportQuery.error.message
              : 'Failed to load report'}
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-slate-200 bg-white shadow-sm">
        <CardHeader>
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="text-base">Report Preview</CardTitle>
            <div className="relative w-full md:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search section title..."
                value={sectionSearch}
                onChange={(event) => setSectionSearch(event.target.value)}
                className="pl-8"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {reportQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-48 w-full" />
            </div>
          ) : filteredSections.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {selectedReport === 'all_reports' && isSnapshotNarrowed
                ? 'No compatible report sections for current supplier/status/payment filter combination.'
                : 'No sections available for current report/filter selection.'}
            </p>
          ) : (
            filteredSections.map((section, index) => {
              const previewRows = section.rows.slice(0, PREVIEW_ROW_LIMIT)
              const headerSource = previewRows.slice(0, 30)
              const headers = Array.from(
                new Set(headerSource.flatMap((row) => Object.keys(row))),
              )

              return (
                <div key={`${section.title}-${index}`} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{section.title}</h3>
                    <Badge variant="outline">
                      {section.rows.length} rows
                      {section.rows.length > PREVIEW_ROW_LIMIT ? ` (showing ${PREVIEW_ROW_LIMIT})` : ''}
                    </Badge>
                  </div>

                  {previewRows.length === 0 ? (
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
                      No rows in this section.
                    </div>
                  ) : (
                    <div className="overflow-auto rounded-md border border-slate-200">
                      <Table>
                        <TableHeader className="bg-slate-100/70">
                          <TableRow>
                            {headers.map((header) => (
                              <TableHead key={header} className="whitespace-nowrap">
                                {header}
                              </TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {previewRows.map((row, rowIndex) => (
                            <TableRow key={rowIndex}>
                              {headers.map((header) => (
                                <TableCell key={header} className="max-w-[280px] truncate">
                                  {toDisplayString(row[header] ?? '')}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </CardContent>
      </Card>
    </div>
  )
}