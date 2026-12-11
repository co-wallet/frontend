import type { TransactionType } from '@/api/transactions'

const exactMoney = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 })

export function formatExactMoney(amount: number, currency: string): string {
  return `${exactMoney.format(amount)} ${currency}`
}

export function needsDefaultCurrencyAmount(
  type: TransactionType,
  sourceCurrency: string,
  defaultCurrency: string,
): boolean {
  return type !== 'transfer' && !!sourceCurrency && sourceCurrency !== defaultCurrency
}
