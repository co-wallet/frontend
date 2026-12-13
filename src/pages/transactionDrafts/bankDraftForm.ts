import type { Account, AccountMember, TransferAccount } from '@/api/accounts'
import type { BankDraftRowEdit } from '@/api/transactionDrafts'
import type { Transaction, TransactionType } from '@/api/transactions'
import { isValidDecimal, parseDecimal } from '@/lib/decimal'
import { bankRowFacts, type BankDraftRow } from './BankDraftReview'

export type BankDraftAccount = TransferAccount & Partial<Pick<Account, 'accessMode'>>

export interface BankDraftForm {
  accountId: string
  type: TransactionType | ''
  date: string
  amount: string
  description: string
  toAccountId: string
  toAmount: string
  categoryId: string
  tags: string[]
  defaultCurrencyAmount: string
  exchangeRate: string
  shares?: Record<string, string>
}

export type UpdateField = <K extends keyof BankDraftForm>(key: K, value: BankDraftForm[K]) => void

export function initialBankDraftForm(row?: BankDraftRow, tx?: Transaction | null): BankDraftForm {
  const { accountId = '', type = '', date = '', signedAmount, description = '', toAccountId = '', toAmount = '', categoryId = '', tags = [],
    defaultCurrencyAmount = '', exchangeRate = '', shares = [], reasons = [] } = bankRowFacts(row, tx)
  return {
    accountId: reasons.includes('invalid_currency') ? '' : accountId,
    type: reasons.some(reason => ['sign_mismatch', 'unexpected_transfer_destination'].includes(reason)) ? '' : type,
    date: date.slice(0, 10), amount: signedAmount == null ? '' : String(Math.abs(signedAmount)), description,
    toAccountId: reasons.includes('destination_invalid_currency') ? '' : toAccountId,
    toAmount: String(toAmount), categoryId, tags, defaultCurrencyAmount: String(defaultCurrencyAmount), exchangeRate: String(exchangeRate),
    shares: shares.length ? Object.fromEntries(shares.map(share => [share.userId, String(share.amount)])) : undefined,
  }
}

export function positiveDecimal(value: string, scale = 4) {
  const amount = parseDecimal(value)
  const units = 10 ** scale
  return isValidDecimal(value) && amount > 0 && amount < 10 ** (15 - scale)
    && Math.round(amount * units) / units === amount
}

function validDate(value: string) {
  const date = new Date(value)
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000')
    && Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

export function bankDraftFieldErrors(values: BankDraftForm, source?: BankDraftAccount, destination?: BankDraftAccount, showCredit = false) {
  return {
    accountId: !source,
    type: !values.type,
    date: !validDate(values.date),
    amount: !positiveDecimal(values.amount),
    description: [...values.description].length > 2000 || values.description.includes('\0'),
    toAccountId: values.type === 'transfer' && !destination,
    toAmount: showCredit && !!destination && !positiveDecimal(values.toAmount),
    defaultCurrencyAmount: !!values.defaultCurrencyAmount && !positiveDecimal(values.defaultCurrencyAmount),
    exchangeRate: !!values.exchangeRate && !positiveDecimal(values.exchangeRate, 6),
  }
}

export function defaultShareAmounts(members: AccountMember[], amount: number) {
  let remaining = Math.round(amount * 10_000)
  return Object.fromEntries(members.map((member, i) => {
    const share = i === members.length - 1 ? remaining : Math.min(remaining, Math.round(amount * member.defaultShare * 100) * 100)
    remaining -= share
    return [member.userId, String(share / 10_000)]
  }))
}

export function bankDraftShares(members: AccountMember[], values?: BankDraftForm['shares']) {
  if (!values || members.length < 2) return
  return members.map(member => ({ userId: member.userId, amount: parseDecimal(values[member.userId] ?? '') }))
}

function payloadTags(tags: string[], pendingTag: string) {
  const tag = pendingTag.trim().toLowerCase()
  return tag && !tags.includes(tag) && tags.length < 10 ? [...tags, tag] : tags
}

export function bankDraftPayload(values: BankDraftForm, type: TransactionType, source: BankDraftAccount, destination: BankDraftAccount | undefined,
  reportingCurrency: string, shares: BankDraftRowEdit['shares'], pendingTag: string): BankDraftRowEdit {
  const amount = parseDecimal(values.amount)
  const operation = {
    accountId: source.id, currency: source.currency, type, date: values.date,
    description: values.description.trim(), signedAmount: type === 'income' ? amount : -amount,
    toAccountId: destination?.id, toCurrency: destination?.currency,
    toAmount: destination && destination.currency !== source.currency ? parseDecimal(values.toAmount) : undefined,
  }
  if (source.ownerUsername) return operation
  return {
    ...operation,
    categoryId: type === 'transfer' ? undefined : values.categoryId || null,
    tags: payloadTags(values.tags, pendingTag), shares,
    ...reportingFields(values, reportingCurrency),
  }
}

function reportingFields(values: BankDraftForm, reportingCurrency: string) {
 return {
  exchangeRate: values.exchangeRate ? parseDecimal(values.exchangeRate) : undefined,
  defaultCurrency: values.defaultCurrencyAmount ? reportingCurrency : undefined,
  defaultCurrencyAmount: values.defaultCurrencyAmount ? parseDecimal(values.defaultCurrencyAmount) : undefined,
 }
}
