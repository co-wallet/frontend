import { apiClient } from './client'
import type { CreateTransactionDto, Transaction, TransactionType } from './transactions'

export interface TransactionDraftSummary {
  id: string
  source: string
  status: 'draft' | 'applied'
  createdAt: string
  version: number
  appliedAt?: string | null
}

export type DraftConflictReason = 'access_changed' | 'stale_transaction' | 'invalid_proposal' | 'not_pending' | 'stale_cost_basis' | 'cost_history_busy' | 'bank_duplicate'

export interface TransactionDraftProposal {
  id: string
  kind: 'create' | 'update' | 'review'
  status: 'pending' | 'excluded' | 'applied' | 'skipped' | 'conflict'
  conflict?: DraftConflictReason
  before: Transaction | null
  after: Transaction | null
  diagnostics?: unknown
  appliedTransactionId?: string
}

export interface TransactionDraft extends TransactionDraftSummary {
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
  includePossibleDuplicate?: boolean
}

export type ProposalChange = { excluded: boolean } | { create: CreateTransactionDto }

export type BankRowChange = { row: BankDraftRowEdit } | { excluded: boolean }

export interface TransactionDraftSelection {
  version: number
  proposalIds: string[]
}

export interface TransactionDraftBalance {
  accountId: string
  accountName: string
  currency: string
  projected: string
}

export const transactionDraftsPath = '/transaction-draft-packages'
const packagePath = (id: string) => `${transactionDraftsPath}/${encodeURIComponent(id)}`

export const transactionDraftsApi = {
  async list(page: number, signal?: AbortSignal) {
    const { data } = await apiClient.get<TransactionDraftSummary[]>(transactionDraftsPath, { params: { page }, signal })
    return data
  },
  async get(id: string, signal?: AbortSignal) {
    const { data } = await apiClient.get<TransactionDraft>(packagePath(id), { signal })
    return data
  },
  async balances(id: string, selection: TransactionDraftSelection, signal?: AbortSignal) {
    const { data } = await apiClient.post<TransactionDraftBalance[]>(`${packagePath(id)}/balance-preview`, selection, { signal })
    return data
  },
  async confirm(id: string, selection: TransactionDraftSelection) {
    const { data } = await apiClient.post<TransactionDraft>(`${packagePath(id)}/confirm`, selection)
    return data
  },
  async editProposal(id: string, proposalId: string, edit: ProposalChange & { version: number }) {
    const { data } = await apiClient.patch<TransactionDraft>(`${packagePath(id)}/proposals/${encodeURIComponent(proposalId)}`, edit)
    return data
  },
  async editBankRow(id: string, position: number, version: number, change: BankRowChange) {
    const { data } = await apiClient.patch<TransactionDraft>(`${packagePath(id)}/bank-rows/${position}`, { version, ...change })
    return data
  },
  async refreshExpenseCost(id: string, version: number) {
    const { data } = await apiClient.post<TransactionDraft>(`${packagePath(id)}/refresh-expense-cost`, { version })
    return data
  },
}
