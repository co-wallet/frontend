import type { TransactionDraft, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction, TransactionType } from '@/api/transactions'
import { TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { draftMoney } from './draftMoney'

export const bankDraftSource = 'bank_import'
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
interface BankCount { count: number; amount: string }
interface BankTotals extends BankGroup { recognized: BankCount; alreadyAccounted: BankCount; excluded: BankCount; selected: BankCount }
interface BankReconciliation extends Partial<BankGroup> {
  screenshotId?: string
  status: string
  bankAmount?: string
  recognizedAmount?: string
  difference?: string
}
export interface BankReport { schemaVersion: number; rows: BankDraftRow[]; totals: BankTotals[]; reconciliation: BankReconciliation[] }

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
  same_details: 'Совпадают дата, сумма и описание', same_amount_without_description: 'Совпадают дата и сумма, описания недостаточно',
  identity_conflict: 'Те же реквизиты, другие данные',
  [legacyExclusionReason]: 'Строка была исключена в старом черновике. Восстановите её или подтвердите исключение.',
}

const matchTitles: Record<string, string> = { transaction: 'Сохранённая операция', draft: 'Строка другого черновика' }
const reconciliationTitles: Record<string, string> = {
  matched: 'Суммы совпали', mismatch: 'Есть расхождение', unavailable: 'Нет контрольной суммы банка', incomplete: 'Данных для полной сверки недостаточно',
}

export function bankReport(draft: TransactionDraft) {
  const report = draft.diagnostics as BankReport | undefined
  return draft.source === bankDraftSource && report?.schemaVersion === 1 &&
    Array.isArray(report.rows) && Array.isArray(report.totals) && Array.isArray(report.reconciliation) ? report : undefined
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

const initiallySelected = new Set<BankRowStatus>(['selected', 'needs_clarification', 'possible_duplicate'])

export function bankRowSelected(row: BankDraftRow) {
  return row.selected ?? initiallySelected.has(row.status)
}

function groupTitle({ currency, type }: Partial<BankGroup>) {
  if (!type) return 'Выписка'
  return `${currency} · ${type === 'transfer_credit' ? 'Зачисление перевода' : TRANSACTION_TYPE_LABELS[type]}`
}

function matchTitle(match: Match) {
  return match.kind === 'row' ? `Строка ${match.position}` : matchTitles[match.kind] ?? 'Совпадение'
}

export function bankRowStatus(row: BankDraftRow) {
  if (row.status === 'selected') return
  if (row.status === 'needs_clarification' && row.reasons.length === 1 && row.reasons[0] === legacyExclusionReason) return
  return statusTitles[row.status]
}

export function bankRowReasons(row: BankDraftRow) {
  return [
    ...row.reasons.map(reason => reasonTitles[reason]).filter(Boolean),
    ...row.matches.map(match => `${matchTitle(match)} · ${reasonTitles[match.reason] ?? 'Проверьте совпадение'}`),
  ]
}

function BankReconciliationItem({ row }: { row: BankReconciliation }) {
  return <div className="transaction-drafts__statement">
    <strong>{groupTitle(row)}{row.screenshotId && ` · ${row.screenshotId}`}</strong>
    <span>{reconciliationTitles[row.status] ?? 'Проверьте сверку'}</span>
    {row.currency && row.bankAmount != null && <span>По банку {draftMoney(row.bankAmount, row.currency)}</span>}
    {row.currency && row.recognizedAmount != null && <span>Распознано для сверки {draftMoney(row.recognizedAmount, row.currency)}</span>}
    {row.currency && row.difference != null && <span>Разница {draftMoney(row.difference, row.currency)}</span>}
  </div>
}

export function BankDraftSummary({ report }: { report: BankReport }) {
  return <section className="transaction-drafts__section">
    <h2>Сверка с выпиской</h2>
    <div className="transaction-drafts__statements">
      {report.reconciliation.map(row => <BankReconciliationItem key={`${row.currency}-${row.type}-${row.screenshotId}`} row={row} />)}
    </div>
    {!!report.totals.length && <details>
      <summary>Итоги выписки по валютам</summary>
      {report.totals.map(row => <div key={`${row.currency}-${row.type}`} className="transaction-drafts__statement">
        <strong>{groupTitle(row)}</strong>
        <span>Распознано {draftMoney(row.recognized.amount, row.currency)} · Строк {row.recognized.count}</span>
        <span>Уже учтено {draftMoney(row.alreadyAccounted.amount, row.currency)}</span>
        <span>Исключено {draftMoney(row.excluded.amount, row.currency)}</span>
        <span>Подготовлено к импорту {draftMoney(row.selected.amount, row.currency)}</span>
      </div>)}
    </details>}
  </section>
}

interface BankSelectionTotal extends BankGroup { units: bigint; count: number }

function accumulate(groups: Map<string, BankSelectionTotal>, currency: string, type: GroupType, amount: number) {
  const key = `${currency}-${type}`
  const group = groups.get(key) ?? { currency, type, units: 0n, count: 0 }
  group.units += BigInt(amount.toFixed(4).replace('.', ''))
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

function fromUnits(units: bigint) {
  return `${units / 10_000n}.${String(units % 10_000n).padStart(4, '0')}`
}

export function BankDraftSelection({ proposals, applied }: { proposals: TransactionDraftProposal[]; applied: boolean }) {
  const totals = bankSelectionTotals(proposals)
  if (!totals.length) return null
  return <section className="transaction-drafts__section">
    <h2>{applied ? 'Фактический итог' : 'Итог выбранных операций'}</h2>
    <dl className="transaction-drafts__totals">
      {totals.map(group => <div key={`${group.currency}-${group.type}`}>
        <dt>{groupTitle(group)} · Операций {group.count}</dt>
        <dd>{draftMoney(fromUnits(group.units), group.currency)}</dd>
      </div>)}
    </dl>
  </section>
}
