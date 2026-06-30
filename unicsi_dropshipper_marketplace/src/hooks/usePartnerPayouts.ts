'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'

const PAYOUTS_BASE = 'admin/payouts/partners'

export interface PartnerPayoutStats {
  paid_this_month: number
  pending_payouts: number
  partners_paid: number
  on_time_rate: number
}

export interface PartnerPayoutRow {
  reseller_id: string
  user_id: string
  name: string | null
  email: string | null
  phone_number: string | null
  status: string
  rto_score: number
  has_bank_details: boolean
  bank_account_number: string | null
  bank_ifsc: string | null
  bank_name: string | null
  bank_account_holder: string | null
  bank_branch: string | null
  last_settlement_date: string | null
  last_settlement_amount: number | null
  last_settlement_status: string | null
  available_balance: number
  pending_balance: number
  pending_order_count: number
  total_credits: number
  total_debits: number
  total_penalties: number
  penalty_count: number
  total_orders: number
  total_settled_amount: number
  total_settlements: number
  eligible_order_count: number
  eligible_amount: number
  net_payable: number
  eligible_for_payout: boolean
  payout_cycle_days: number
}

export function usePartnerPayoutStats() {
  return useQuery({
    queryKey: ['partner-payout-stats'],
    queryFn: async () => {
      const res = await apiClient.get(`${PAYOUTS_BASE}/stats`)
      return res.data as PartnerPayoutStats
    },
  })
}

export function usePartnerPayoutList() {
  return useQuery({
    queryKey: ['partner-payout-list'],
    queryFn: async () => {
      const res = await apiClient.get(PAYOUTS_BASE)
      return res.data as PartnerPayoutRow[]
    },
  })
}

export function useCreatePartnerSettlement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (userId: string) => {
      const res = await apiClient.post('admin/payouts/settlements', {
        entityType: 'seller',
        entityId: userId,
      })
      return res
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['partner-payout-list'] })
      qc.invalidateQueries({ queryKey: ['partner-payout-stats'] })
      qc.invalidateQueries({ queryKey: ['settlement-list'] })
      qc.invalidateQueries({ queryKey: ['settlement-stats'] })
    },
  })
}
