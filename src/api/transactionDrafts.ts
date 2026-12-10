import { apiClient } from './client'
import type { Transaction } from './transactions'

export interface TransactionDraftSummary {
  id: string
  source: string
  status: 'draft' | 'applied'
  createdAt: string
  version: number
}

export type DraftConflictReason = 'access_changed' | 'stale_transaction' | 'invalid_proposal' | 'not_pending'

export interface TransactionDraftProposal {
  id: string
  kind: 'create' | 'update'
  status: 'pending' | 'excluded' | 'applied' | 'skipped' | 'conflict'
  conflict?: DraftConflictReason
  before: Transaction | null
  after: Transaction | null
}

export interface TransactionDraft extends TransactionDraftSummary {
  proposals: TransactionDraftProposal[]
}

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
}
