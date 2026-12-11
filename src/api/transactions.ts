import { apiClient } from './client'
import type { AccountKind } from './accounts'

export type TransactionType = 'expense' | 'income' | 'transfer'

export interface TransactionShare {
  userId: string
  amount: number
  isCustom: boolean
}

export interface TransactionTag {
  id: string
  name: string
}

export interface Transaction {
  accountOwnerUsername?: string
  toAccountOwnerUsername?: string
  accountName?: string
  toAccountName?: string
  toCurrency?: string
  readOnly?: boolean
  id: string
  accountId: string
  toAccountId: string | null
  toAmount: number | null
  type: TransactionType
  amount: number
  currency: string
  exchangeRate: number | null
  defaultCurrency: string | null
  defaultCurrencyAmount: number | null
  categoryId: string | null
  categoryName?: string | null
  description: string | null
  date: string
  createdBy: string
  createdAt: string
  shares: TransactionShare[]
  tags: TransactionTag[]
}

export interface CreateTransactionDto {
  accountId: string
  toAccountId?: string
  toAmount?: number
  type: TransactionType
  amount: number
  currency: string
  defaultCurrency?: string
  defaultCurrencyAmount?: number
  categoryId?: string | null
  description?: string | null
  date: string
  shares?: { userId: string; amount: number }[]
  tags?: string[]
}

export interface UpdateTransactionDto {
  accountId?: string
  toAccountId?: string
  amount?: number
  toAmount?: number | null
  defaultCurrency?: string
  defaultCurrencyAmount?: number | null
  categoryId?: string | null
  description?: string | null
  date?: string
  shares?: { userId: string; amount: number }[]
  tags?: string[]
}

export interface TransactionFilter {
  accountIds?: string[]
  types?: TransactionType[]
  accountKinds?: AccountKind[]
  includeShared?: boolean
  onlyShared?: boolean
  includeTransferExpenses?: boolean
  includeTransferIncome?: boolean
  categoryIds?: string[]
  tagIds?: string[]
  tagMode?: 'or' | 'and'
  withoutTags?: boolean
  withoutCategory?: boolean
  dateFrom?: string
  dateTo?: string
  page?: number
  limit?: number
}

export const transactionsApi = {
  list: async (filter: TransactionFilter = {}): Promise<Transaction[]> => {
    const params: Record<string, string> = {}
    if (filter.accountIds?.length) params.account_ids = filter.accountIds.join(',')
    if (filter.types?.length) params.types = filter.types.join(',')
    if (filter.categoryIds?.length) params.category_ids = filter.categoryIds.join(',')
    if (filter.tagIds?.length) params.tag_ids = filter.tagIds.join(',')
    if (filter.tagMode === 'and') params.tag_mode = 'and'
    if (filter.withoutTags) params.without_tags = 'true'
    if (filter.withoutCategory) params.without_category = 'true'
    if (filter.dateFrom) params.date_from = filter.dateFrom
    if (filter.dateTo) params.date_to = filter.dateTo
    if (filter.page) params.page = String(filter.page)
    if (filter.limit) params.limit = String(filter.limit)
    const { data } = await apiClient.get<Transaction[]>('/transactions', { params })
    return data
  },

  get: async (id: string): Promise<Transaction> => {
    const { data } = await apiClient.get<Transaction>(`/transactions/${id}`)
    return data
  },

  create: async (dto: CreateTransactionDto): Promise<Transaction> => {
    const { data } = await apiClient.post<Transaction>('/transactions', dto)
    return data
  },

  update: async (id: string, dto: UpdateTransactionDto): Promise<Transaction> => {
    const { data } = await apiClient.patch<Transaction>(`/transactions/${id}`, dto)
    return data
  },

  delete: async (id: string): Promise<void> => {
    await apiClient.delete(`/transactions/${id}`)
  },
}
