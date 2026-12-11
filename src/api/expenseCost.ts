import { apiClient } from './client'

interface Issue { code: string; transferId?: string; feeExpenseId?: string }
export interface ExpenseCostRate { fromCurrency: string; toCurrency: string; toPerFrom: number }
interface Fee { expenseId: string; currency: string; amount?: number; side: 'debit' | 'credit' }
export interface ExpenseCostSource { transferId: string; date: string; rate?: ExpenseCostRate; feesConfirmed: boolean; fees: Fee[] }
export interface ExpenseCostPart { amount: number; baseAmount?: number; rate?: ExpenseCostRate; sources: ExpenseCostSource[]; issues: Issue[] }

export interface ExpenseCostDetails {
  baseCurrency: string
  currency: string
  knownBaseAmount: number
  unknownAmount: number
  storageBaseAmount?: number
  parts: ExpenseCostPart[]
  issues: Issue[]
}

export interface ExpenseCostInput { accountId: string; date: string; amount: number }

export async function previewExpenseCost(input: ExpenseCostInput, signal: AbortSignal): Promise<ExpenseCostDetails> {
  const { data } = await apiClient.post<ExpenseCostDetails>('/transactions/expense-cost-preview', input, { signal })
  return data
}
