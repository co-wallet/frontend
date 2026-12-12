import type { Account } from '@/api/accounts'
import type { AmountMode, AnalyticsParams } from '@/api/analytics'
import type { Currency } from '@/api/currencies'
import type { Transaction, TransactionFilter, TransactionType } from '@/api/transactions'
import type { Period } from '@/store/periodStore'
import { transactionAccountRestrictionLabels } from './accountFilters'

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  expense: 'Расход',
  income: 'Доход',
  transfer: 'Перевод',
}

export type TransactionSummaryMode = 'expenses' | 'income'

export function transactionTypesForSummary(
  mode: TransactionSummaryMode,
  includeTransfers: boolean,
): TransactionType[] {
  return [mode === 'expenses' ? 'expense' : 'income', ...(includeTransfers ? ['transfer' as const] : [])]
}

export function isTransactionTypeFilterActive(
  filter: TransactionFilter,
  mode: TransactionSummaryMode,
  includeTransfers: boolean,
): boolean {
  const expected = transactionTypesForSummary(mode, includeTransfers)
  return filter.types?.length === expected.length
    && expected.every((type) => filter.types?.includes(type))
}

export interface TransactionGroup {
  dateKey: string
  label: string
  items: Transaction[]
  total: number | null
}

export function formatCurrencyAmount(
  amount: number,
  currency: string,
  maximumFractionDigits = 4,
): string {
  const normalizedAmount = Object.is(amount, -0) ? 0 : amount
  const minimumFractionDigits = Number.isInteger(normalizedAmount)
    ? 0
    : Math.min(2, maximumFractionDigits)

  try {
    return new Intl.NumberFormat('ru-RU', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(normalizedAmount).replace('-', '−')
  } catch {
    const value = normalizedAmount.toLocaleString('ru-RU', {
      minimumFractionDigits,
      maximumFractionDigits,
    })
    return `${value} ${currency}`.replace('-', '−')
  }
}

export function formatTransactionAmount(
  amount: number,
  currency: string,
  type: TransactionType,
): string {
  const formatted = formatCurrencyAmount(Math.abs(amount), currency)
  if (type === 'income') return `+${formatted}`
  if (type === 'expense') return `−${formatted}`
  return formatted
}

export function transactionUserAmount(
  tx: Transaction,
  account: Account | undefined,
  currentUserId: string | undefined,
): number {
  if (account?.accessMode !== 'shared' || !currentUserId) return tx.amount
  return tx.shares?.find((share) => share.userId === currentUserId)?.amount ?? tx.amount
}

export function isSharedTransaction(
  tx: Transaction,
  account: Account | undefined,
  currentUserId: string | undefined,
): boolean {
  return account?.accessMode === 'shared'
    && currentUserId != null
    && tx.shares?.some((share) => share.userId === currentUserId)
}

type CurrencyRate = Pick<Currency, 'code' | 'rateToUsd'>

function unitsPerUsd(currency: string, rates: readonly CurrencyRate[]) {
  if (currency === 'USD') return 1
  const rate = rates.find(item => item.code === currency)?.rateToUsd
  return rate != null && Number.isFinite(rate) && rate > 0 ? rate : null
}

export function transactionDefaultCurrencyAmount(
  tx: Transaction,
  account: Account | undefined,
  currentUserId: string | undefined,
  defaultCurrency: string,
  currencies: readonly CurrencyRate[] = [],
  amountMode: AmountMode = 'share',
): number | null {
  const userAmount = amountMode === 'total' ? tx.amount : transactionUserAmount(tx, account, currentUserId)
  return transactionAmountInCurrency(tx, defaultCurrency, currencies, userAmount)
}

export function transactionAmountInCurrency(
  tx: Pick<Transaction, 'currency' | 'amount' | 'defaultCurrency' | 'defaultCurrencyAmount'>,
  defaultCurrency: string,
  currencies: readonly CurrencyRate[] = [],
  amount = tx.amount,
): number | null {
  if (tx.currency === defaultCurrency) return amount
  if (tx.defaultCurrency === defaultCurrency && tx.defaultCurrencyAmount != null) {
    if (tx.amount === 0) return tx.defaultCurrencyAmount
    return tx.defaultCurrencyAmount * (amount / tx.amount)
  }
  if (amount === 0) return 0
  const sourceRate = unitsPerUsd(tx.currency, currencies)
  const targetRate = unitsPerUsd(defaultCurrency, currencies)
  if (sourceRate == null || targetRate == null) return null
  return amount * targetRate / sourceRate
}

export function formatTransactionDate(dateKey: string, now = new Date()): string {
  const date = new Date(`${dateKey}T12:00:00`)
  const todayKey = localDateKey(now)
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  const yesterdayKey = localDateKey(yesterday)
  const dateText = date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }),
  })

  if (dateKey === todayKey) return `Сегодня, ${dateText}`
  if (dateKey === yesterdayKey) return `Вчера, ${dateText}`

  const weekday = date.toLocaleDateString('ru-RU', { weekday: 'long' })
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${dateText}`
}

export function formatPeriodControlLabel(
  period: Period,
  dateFrom: string,
  dateTo: string,
): string {
  const from = new Date(`${dateFrom}T12:00:00`)

  if (period === 'day') return formatCompactPeriodDate(dateFrom)
  if (period === 'month') {
    const label = from
      .toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })
      .replace(/\s*г\.$/, '')
    return `${label.charAt(0).toUpperCase()}${label.slice(1)}`
  }
  if (period === 'quarter') {
    return `${Math.floor(from.getMonth() / 3) + 1} квартал ${from.getFullYear()}`
  }
  if (period === 'year') return String(from.getFullYear())

  return `${formatCompactPeriodDate(dateFrom)} - ${formatCompactPeriodDate(dateTo)}`
}

export function transactionDayTotal<T extends { type?: TransactionType }>(
  items: T[], amountInDefaultCurrency: (tx: T) => number | null,
) {
  let total: number | null = null
  for (const tx of items) {
    if (tx.type === 'transfer') continue
    if (!tx.type) return null
    const amount = amountInDefaultCurrency(tx)
    if (amount == null) return null
    total = (total ?? 0) + (tx.type === 'income' ? amount : -amount)
  }
  return total
}

export function groupTransactionsByDate(
  transactions: Transaction[],
  amountInDefaultCurrency: (tx: Transaction) => number | null,
  now = new Date(),
): TransactionGroup[] {
  const groups = new Map<string, Transaction[]>()
  for (const tx of transactions) {
    const dateKey = tx.date.slice(0, 10)
    groups.set(dateKey, [...(groups.get(dateKey) ?? []), tx])
  }

  return Array.from(groups.keys())
    .sort((a, b) => b.localeCompare(a))
    .map((dateKey) => {
      const items = groups.get(dateKey) ?? []
      return {
        dateKey,
        label: formatTransactionDate(dateKey, now),
        items,
        total: transactionDayTotal(items, amountInDefaultCurrency),
      }
    })
}

export function buildTransactionAnalyticsParams(
  filter: TransactionFilter,
  dateFrom: string,
  dateTo: string,
  currency: string,
  amountMode: AmountMode = 'share',
): AnalyticsParams {
  return {
    amount_mode: amountMode,
    date_from: dateFrom,
    date_to: dateTo,
    currency,
    account_kinds: 'all',
    include_transfer_expenses: filter.includeTransferExpenses ?? false,
    include_transfer_income: filter.includeTransferIncome ?? true,
    ...(filter.accountIds?.length ? { account_ids: filter.accountIds.join(',') } : {}),
    ...(filter.categoryIds?.length ? { category_ids: filter.categoryIds.join(',') } : {}),
    ...(filter.tagIds?.length ? {
      tag_ids: filter.tagIds.join(','),
      tag_mode: filter.tagMode ?? 'or',
    } : {}),
    ...(filter.withoutTags ? { without_tags: true } : {}),
    ...(filter.withoutCategory ? { without_category: true } : {}),
  }
}

export function hasTransactionFilters(filter: TransactionFilter): boolean {
  return Boolean(
    filter.accountIds?.length
    || filter.types?.length
    || transactionAccountRestrictionLabels(filter).length
    || filter.includeTransferExpenses === true
    || filter.includeTransferIncome === false
    || filter.categoryIds?.length
    || filter.tagIds?.length
    || filter.withoutTags
    || filter.withoutCategory
  )
}

function localDateKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function formatCompactPeriodDate(date: string): string {
  const [year, month, day] = date.split('-')
  return `${day}.${month}.${year.slice(-2)}`
}
