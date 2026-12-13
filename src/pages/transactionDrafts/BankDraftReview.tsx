import type { TransactionDraft, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction, TransactionType } from '@/api/transactions'
import { TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { draftMoneyFromUnits, draftMoneyUnits } from './draftMoney'

export const bankDraftSource = 'bank_import'
export const bankDraftAccountQueryKey = (userId: string) => ['accounts', userId, 'draft-edit']
const legacyExclusionReason = 'legacy_exclusion_needs_decision'

type BankRowStatus = 'selected' | 'needs_clarification' | 'possible_duplicate' | 'already_accounted' | 'excluded' | 'applied' | 'skipped'
interface Match { kind: string; reason: string; position?: number }

export interface BankDraftRow {
  position: number
  proposalPosition?: number
  status: BankRowStatus
  selected?: boolean | null
  reasons: string[]
  matches: Match[]
  description?: string
  date?: string
  signedAmount?: number
  currency?: string
  type?: TransactionType
  screenshotId?: string
  screenshotRow?: number
  accountId?: string
  accountName?: string
  toAccountId?: string
  toAccountName?: string
  toCurrency?: string
  toAmount?: number
  categoryId?: string
  categoryName?: string | null
  tags?: string[]
  exchangeRate?: number
  defaultCurrency?: string
  defaultCurrencyAmount?: number
  shares?: { userId: string; amount: number }[]
}

type GroupType = TransactionType | 'transfer_credit'
interface BankGroup { currency: string; type: GroupType }
export interface BankReport { schemaVersion: number; rows: BankDraftRow[] }

const statusTitles: Record<BankRowStatus, string> = {
  selected: 'Новая операция', needs_clarification: 'Нужно уточнить', possible_duplicate: 'Возможный дубль',
  already_accounted: 'Точный дубль', excluded: 'Исключено', applied: 'Применено', skipped: 'Пропущено',
}

const reasonTitles: Record<string, string> = {
  invalid_currency: 'Валюта не распознана', invalid_type: 'Тип операции не распознан', invalid_date: 'Проверьте дату',
  invalid_amount: 'Проверьте сумму', sign_mismatch: 'Знак суммы не соответствует типу операции',
  invalid_description: 'Проверьте описание', invalid_source_identity: 'Проверьте реквизиты строки выписки',
  account_required: 'Укажите счёт', account_name_mismatch: 'Название счёта не совпадает', account_ambiguous: 'Найдено несколько счетов',
  account_currency_mismatch: 'Валюта счёта не совпадает', account_unavailable: 'Счёт недоступен',
  destination_account_required: 'Укажите счёт зачисления', destination_account_name_mismatch: 'Название счёта зачисления не совпадает',
  destination_account_ambiguous: 'Найдено несколько счетов зачисления', destination_account_currency_mismatch: 'Валюта счёта зачисления не совпадает',
  destination_account_unavailable: 'Счёт зачисления недоступен', destination_invalid_currency: 'Проверьте валюту зачисления',
  destination_invalid_amount: 'Проверьте сумму зачисления', destination_amount_mismatch: 'Суммы одновалютного перевода различаются',
  destination_amount_required: 'Укажите сумму зачисления', same_transfer_account: 'Выберите разные счета перевода',
  unexpected_transfer_destination: 'Проверьте счёт зачисления и тип операции',
  source_identity_conflict: 'Операция с теми же реквизитами имеет другие данные',
  same_bank_operation: 'Совпадает идентификатор банка', same_screenshot_row: 'Совпадает строка выписки',
  same_values: 'Совпадают дата, сумма и счета', same_details: 'Совпадают дата, сумма и описание', same_amount_without_description: 'Совпадают дата и сумма, описания недостаточно',
  identity_conflict: 'Те же реквизиты, другие данные',
  [legacyExclusionReason]: 'Строка была исключена в старом черновике. Восстановите её или подтвердите исключение.',
}

const matchTitles: Record<string, string> = { transaction: 'Сохранённая операция', draft: 'Строка другого черновика' }
export function bankReport(draft: TransactionDraft) {
  const report = draft.diagnostics as BankReport | undefined
  return draft.source === bankDraftSource && report?.schemaVersion === 1 && Array.isArray(report.rows) ? report : undefined
}

export function bankRowProposal(row: BankDraftRow, proposals: TransactionDraftProposal[]) {
  return proposals[(row.proposalPosition ?? 0) - 1]
}

function transactionFacts(tx: Transaction): Partial<BankDraftRow> {
  const { accountId, accountName, toAccountName, type, date, currency, amount, toCurrency, categoryName, shares = [], tags = [] } = tx
  return {
    accountId, accountName, toAccountName, type, date, currency, toCurrency, categoryName,
    description: tx.description ?? undefined, toAccountId: tx.toAccountId ?? undefined, toAmount: tx.toAmount ?? undefined,
    signedAmount: type === 'income' ? amount : -amount, categoryId: tx.categoryId ?? undefined,
    tags: tags.map(tag => tag.name), shares: shares.filter(share => share.isCustom),
    exchangeRate: tx.exchangeRate ?? undefined, defaultCurrency: tx.defaultCurrency ?? undefined,
    defaultCurrencyAmount: tx.defaultCurrencyAmount ?? undefined,
  }
}

export function bankRowFacts(row?: BankDraftRow, tx?: Transaction | null): Partial<BankDraftRow> {
  return { ...(tx && transactionFacts(tx)), ...row }
}

export function bankDraftEntries(rows: BankDraftRow[], proposals: TransactionDraftProposal[]) {
  return rows.map(row => {
    const proposal = bankRowProposal(row, proposals)
    return { row, facts: bankRowFacts(row, proposal?.after), proposal }
  })
}

export type BankDraftEntry = ReturnType<typeof bankDraftEntries>[number]

export function bankSourceAmountIsInvalid(reasons: string[] = []) {
  return reasons.includes('invalid_amount') || reasons.includes('sign_mismatch')
}

export function bankTransferIsIncoming(facts: BankDraftEntry['facts'], accountId?: string) {
  return !!accountId && facts.type === 'transfer' && facts.toAccountId === accountId
}

export function bankTransferCredit({ signedAmount, currency, toAmount, toCurrency }: BankDraftEntry['facts']) {
  const creditCurrency = toCurrency || currency
  const amount = toAmount ?? (creditCurrency === currency && signedAmount != null ? Math.abs(signedAmount) : undefined)
  return { amount, currency: creditCurrency }
}

const initiallySelected = new Set<BankRowStatus>(['selected', 'needs_clarification'])

export function bankRowSelected(row: BankDraftRow) {
  return row.selected ?? initiallySelected.has(row.status)
}

function groupTitle({ currency, type }: BankGroup) {
  return `${currency} · ${type === 'transfer_credit' ? 'Зачисление перевода' : TRANSACTION_TYPE_LABELS[type]}`
}

function matchTitle(match: Match) {
  return match.kind === 'row' ? `Строка ${match.position}` : matchTitles[match.kind] ?? 'Совпадение'
}

export function bankRowStatus(row: BankDraftRow) {
  if (row.status === 'selected') return
  if (row.status === 'needs_clarification' && !bankRowNeedsClarification(row)) return
  return statusTitles[row.status]
}

export function bankRowNeedsClarification(row: BankDraftRow) {
  const legacyOnly = row.reasons.length === 1 && row.reasons[0] === legacyExclusionReason
  return row.status === 'needs_clarification' && !legacyOnly
}

export function bankMatchReason(reason: string) {
  return reasonTitles[reason] ?? 'Проверьте совпадение'
}

export function bankRowReasons(row: BankDraftRow) {
  return [
    ...row.reasons.map(reason => reasonTitles[reason]).filter(Boolean),
    ...row.matches.map(match => `${matchTitle(match)} · ${bankMatchReason(match.reason)}`),
  ]
}

interface BankSelectionTotal extends BankGroup { units: bigint; count: number }

function accumulate(groups: Map<string, BankSelectionTotal>, currency: string, type: GroupType, amount: number) {
  const key = `${currency}-${type}`
  const group = groups.get(key) ?? { currency, type, units: 0n, count: 0 }
  group.units += draftMoneyUnits(amount)
  group.count++
  groups.set(key, group)
}

function bankSelectionTotals(proposals: TransactionDraftProposal[]) {
  const groups = new Map<string, BankSelectionTotal>()
  for (const { after } of proposals) {
    if (!after) continue
    accumulate(groups, after.currency, after.type, after.amount)
    addTransferCredit(groups, after)
  }
  return [...groups.values()]
}

function addTransferCredit(groups: Map<string, BankSelectionTotal>, tx: NonNullable<TransactionDraftProposal['after']>) {
  if (tx.type !== 'transfer' || !tx.toAccountId) return
  accumulate(groups, tx.toCurrency || tx.currency, 'transfer_credit', tx.toAmount ?? tx.amount)
}

export function BankDraftSelection({ proposals, applied }: { proposals: TransactionDraftProposal[]; applied: boolean }) {
  const totals = bankSelectionTotals(proposals)
  if (!totals.length) return null
  return <section className="transaction-drafts__section">
    <h2>{applied ? 'Фактический итог' : 'Итог выбранных операций'}</h2>
    <dl className="transaction-drafts__totals">
      {totals.map(group => <div key={`${group.currency}-${group.type}`}>
        <dt>{groupTitle(group)} · Операций {group.count}</dt>
        <dd>{draftMoneyFromUnits(group.units, group.currency)}</dd>
      </div>)}
    </dl>
  </section>
}
