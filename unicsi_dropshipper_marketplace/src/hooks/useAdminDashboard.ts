'use client'

import { useEffect, useMemo, useState } from 'react'
import { apiClient } from '@/lib/api-client'

export type DashboardTrendPoint = {
  date: string
  submissions: number
  approved: number
  rejected: number
}

export type DashboardTopSupplier = {
  id: string
  name: string
  totalProducts: number
  liveProducts: number
  pendingProducts: number
  status: 'Active' | 'Pending'
}

export type DashboardAlert = {
  title: string
  description: string
  severity: 'warning' | 'info' | 'danger'
}

type DashboardStats = {
  totalProducts: number
  gmv: number
  rejectionRate: number
  pendingApprovals: number
  activeSuppliers: number
  listedProducts: number
}

const EMPTY_STATS: DashboardStats = {
  totalProducts: 0,
  gmv: 0,
  rejectionRate: 0,
  pendingApprovals: 0,
  activeSuppliers: 0,
  listedProducts: 0,
}

const toNumber = (value: unknown) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function useAdminDashboard() {
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS)
  const [trendData, setTrendData] = useState<DashboardTrendPoint[]>([])
  const [topSuppliers, setTopSuppliers] = useState<DashboardTopSupplier[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    const fetchDashboardData = async () => {
      setLoading(true)
      setError(null)

      try {
        const response = await apiClient.get('admin/dashboard/stats')
        if (response?.success === false) {
          throw new Error(response?.error || response?.message || 'Failed to fetch dashboard data')
        }

        const payload = response?.data ?? {}

        const mappedStats: DashboardStats = {
          totalProducts: toNumber(payload?.products?.total),
          gmv: toNumber(payload?.revenue?.total_gmv),
          rejectionRate: toNumber(payload?.products?.reviewed_rejection_percent),
          pendingApprovals: toNumber(payload?.products?.pending_approvals),
          activeSuppliers: toNumber(payload?.suppliers?.active),
          listedProducts: toNumber(payload?.products?.live),
        }

        const reviewRows = Array.isArray(payload?.charts?.product_review_7d)
          ? payload.charts.product_review_7d
          : []
        const mappedTrend: DashboardTrendPoint[] = reviewRows.map((row: any) => ({
          date: String(row?.label || ''),
          submissions: toNumber(row?.submissions),
          approved: toNumber(row?.approved),
          rejected: toNumber(row?.rejected),
        }))

        const supplierRows = Array.isArray(payload?.leaderboards?.top_suppliers_by_products)
          ? payload.leaderboards.top_suppliers_by_products
          : []
        const mappedSuppliers: DashboardTopSupplier[] = supplierRows.map((row: any) => ({
          id: String(row?.supplier_id || ''),
          name: String(row?.supplier_name || 'Unknown supplier'),
          totalProducts: toNumber(row?.total_products),
          liveProducts: toNumber(row?.live_products),
          pendingProducts: toNumber(row?.pending_products),
          status: String(row?.status || '').toLowerCase() === 'active' ? 'Active' : 'Pending',
        }))

        if (cancelled) return
        setStats(mappedStats)
        setTrendData(mappedTrend)
        setTopSuppliers(mappedSuppliers)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'Failed to load dashboard')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    fetchDashboardData()

    return () => {
      cancelled = true
    }
  }, [])

  const alerts = useMemo<DashboardAlert[]>(() => {
    const nextAlerts: DashboardAlert[] = []

    if (stats.rejectionRate >= 15) {
      nextAlerts.push({
        title: 'High Product Rejection Rate',
        description: `Rejection rate is ${stats.rejectionRate.toFixed(1)}%, review product quality checks.`,
        severity: 'danger',
      })
    }

    nextAlerts.push({
      title: 'Pending Product Approvals',
      description: `${stats.pendingApprovals} products awaiting admin action.`,
      severity: stats.pendingApprovals > 10 ? 'warning' : 'info',
    })

    nextAlerts.push({
      title: 'Active Supplier Coverage',
      description: `${stats.activeSuppliers} suppliers are currently active on the platform.`,
      severity: 'info',
    })

    return nextAlerts
  }, [stats])

  return {
    loading,
    error,
    stats,
    trendData,
    topSuppliers,
    alerts,
  }
}
