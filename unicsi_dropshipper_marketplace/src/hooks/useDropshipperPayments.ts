'use client'

import { useQuery } from '@tanstack/react-query'
import { apiClient } from '@/lib/api-client'

const WALLET_BASE = 'dropshipper/wallet'

export interface WalletBalance {
  balance: number
  totalCredit: number
  totalDebit: number
}

export interface TransactionEntry {
  ledger_id: string
  reference_type: string
  reference_id: string
  entity_type: string
  entity_id: string
  transaction_type: 'credit' | 'debit'
  amount: number
  balance_after: number | null
  description: string | null
  createdAt: string
}

export interface SettlementEntry {
  settlement_id: string
  entity_type: string
  entity_id: string
  amount: number
  settlement_status: 'pending' | 'processing' | 'completed' | 'failed'
  bank_reference: string | null
  settlement_date: string | null
  createdAt: string
}

export interface TransactionFilters {
  type?: string
  date_from?: string
  date_to?: string
}

export function useDropshipperWallet() {
  return useQuery({
    queryKey: ['dropshipper-wallet'],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const res = await apiClient.get(`${WALLET_BASE}/balance`)
      return res as WalletBalance & { success: boolean }
    },
  })
}

export function useDropshipperTransactions(filters: TransactionFilters = {}) {
  const params = new URLSearchParams()
  if (filters.type) params.set('type', filters.type)
  if (filters.date_from) params.set('date_from', filters.date_from)
  if (filters.date_to) params.set('date_to', filters.date_to)
  const qs = params.toString()

  return useQuery({
    queryKey: ['dropshipper-transactions', filters],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const res = await apiClient.get(`${WALLET_BASE}/transactions${qs ? `?${qs}` : ''}`)
      return res.data as TransactionEntry[]
    },
  })
}

export function useDropshipperSettlements(filters: { status?: string; date_from?: string; date_to?: string } = {}) {
  const params = new URLSearchParams()
  if (filters.status) params.set('status', filters.status)
  if (filters.date_from) params.set('date_from', filters.date_from)
  if (filters.date_to) params.set('date_to', filters.date_to)
  const qs = params.toString()

  return useQuery({
    queryKey: ['dropshipper-settlements', filters],
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const res = await apiClient.get(`${WALLET_BASE}/settlements${qs ? `?${qs}` : ''}`)
      return res.data as SettlementEntry[]
    },
  })
}
