import { apiClient } from './client'
import type { CreateTransactionDto, UpdateTransactionDto, Transaction, TransactionType } from './transactions'

export interface TransactionDraftSummary {
  id: string
  source: string
  status: 'draft' | 'applied' | 'rejected'
  createdAt: string
  version: number
  appliedAt?: string | null
  rejectedAt?: string | null
}

export type DraftConflictReason = 'access_changed' | 'stale_transaction' | 'invalid_proposal' | 'not_pending' | 'stale_cost_basis' | 'cost_history_busy' | 'bank_duplicate'

export interface TransactionDraftProposal {
  id: string
  kind: 'create' | 'update' | 'delete' | 'review'
  costRecalculation?: boolean
  status: 'pending' | 'excluded' | 'applied' | 'skipped' | 'conflict'
  conflict?: DraftConflictReason
  before: Transaction | null
  after: Transaction | null
  diagnostics?: unknown
  appliedTransactionId?: string
}

export interface TransactionDraft extends TransactionDraftSummary {
  scenarioCost?: { baseCurrency: string; expenses: number; inputProposalIds: string[]; openingBalances: { accountId: string; accountName: string; currency: string; amount: number; date: string; baseCurrency: string; rate: number }[] }
  proposals: TransactionDraftProposal[]
  diagnostics?: unknown
  bankRowsEditable?: boolean
}

export interface BankDraftRowEdit {
  accountId: string
  currency: string
  type: TransactionType
  date: string
  signedAmount: number
  description: string
  toAccountId?: string
  toCurrency?: string
  toAmount?: number
  categoryId?: string | null
  tags?: string[]
  exchangeRate?: number
  defaultCurrency?: string
  defaultCurrencyAmount?: number
  shares?: CreateTransactionDto['shares']
}

export type DraftTransactionUpdate = UpdateTransactionDto & { type: TransactionType; currency: string; exchangeRate?: number; clearFields: string[] }
export type ProposalChange = { excluded: boolean } | { create: CreateTransactionDto } | { update: DraftTransactionUpdate }

export type BankRowChange = { row: BankDraftRowEdit } | { excluded: boolean }

export interface TransactionDraftSelection {
  version: number
  proposalIds?: string[]
}

export interface TransactionDraftBalance {
  accountId: string
  accountName: string
  currency: string
  projected: string
}

export interface SavedBankImportMatch {
  reason: string
  transaction: Transaction
}

export const transactionDraftsPath = '/transaction-draft-packages'
export const transactionDraftHistoryPath = '/transaction-draft-history'
const packagePath = (id: string) => `${transactionDraftsPath}/${encodeURIComponent(id)}`

async function postDraftAction(id: string, action: 'confirm' | 'reject' | 'refresh-expense-cost', selection: TransactionDraftSelection) {
  const { data } = await apiClient.post<TransactionDraft>(`${packagePath(id)}/${action}`, selection)
  return data
}

export const transactionDraftsApi = {
  async list(page: number, signal?: AbortSignal, view: 'active' | 'history' = 'active') {
    const { data } = await apiClient.get<TransactionDraftSummary[]>(transactionDraftsPath, { params: { page, view }, signal })
    return data
  },
  async get(id: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<TransactionDraft>(packagePath(id), { signal })
    return data
  },
  async savedBankMatches(id: string, position: number, signal?: AbortSignal) {
    const { data } = await apiClient.get<SavedBankImportMatch[]>(`${packagePath(id)}/bank-rows/${position}/saved-matches`, { signal })
    return data
  },
  async balances(id: string, selection: TransactionDraftSelection, signal?: AbortSignal) {
    const { data } = await apiClient.post<TransactionDraftBalance[]>(`${packagePath(id)}/balance-preview`, selection, { signal })
    return data
  },
  async estimateBalances(id: string, version: number, signal?: AbortSignal) {
    const { data } = await apiClient.post<TransactionDraftBalance[]>(`${packagePath(id)}/balance-estimate`, { version }, { signal })
    return data
  },
  confirm: (id: string, selection: TransactionDraftSelection) => postDraftAction(id, 'confirm', selection),
  reject: (id: string, version: number) => postDraftAction(id, 'reject', { version }),
  async editProposal(id: string, proposalId: string, edit: ProposalChange & { version: number }) {
    const { data } = await apiClient.patch<TransactionDraft>(`${packagePath(id)}/proposals/${encodeURIComponent(proposalId)}`, edit)
    return data
  },
  async editBankRow(id: string, position: number, version: number, change: BankRowChange) {
    const { data } = await apiClient.patch<TransactionDraft>(`${packagePath(id)}/bank-rows/${position}`, { version, ...change })
    return data
  },
  refreshExpenseCost: (id: string, version: number, proposalIds?: string[]) => postDraftAction(id, 'refresh-expense-cost', { version, ...(proposalIds ? { proposalIds } : {}) }),
}
