import type { TransactionDraft, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { draftMoney } from './draftMoney'

interface CostTotals {
  count: number
  after: string
  comparableBefore: string
  comparableChange: string
  withoutComparableBefore: number
}

interface CostSummary {
  baseCurrency: string
  storageScale: number
  proposed: CostTotals
  applied: CostTotals
}

interface Issue { code: string; transferId?: string; feeExpenseId?: string }
interface Rate { fromCurrency: string; toCurrency: string; toPerFrom: number }
interface Fee { expenseId: string; currency: string; amount?: number; side: 'debit' | 'credit' }
interface Source { transferId: string; date: string; rate?: Rate; feesConfirmed: boolean; fees: Fee[] }
interface Part { amount: number; baseAmount?: number; rate?: Rate; sources: Source[]; issues: Issue[] }
interface CostDetails {
  baseCurrency: string
  currency: string
  knownBaseAmount: number
  unknownAmount: number
  parts: Part[]
  issues: Issue[]
  unchanged?: boolean
}

export const expenseCostSource = 'expense_cost_recalculation'
const rates = new Intl.NumberFormat('ru-RU', { maximumSignificantDigits: 12 })

const issueTitles: Record<string, string> = {
  unconfirmed_opening_balance: 'Начальный остаток не имеет подтверждённого курса',
  income_without_cost: 'Пополнение без известной стоимости',
  insufficient_history: 'Недостаточно истории пополнений',
  history_unavailable: 'Часть истории недоступна',
  incomplete_transfer: 'В переводе не хватает данных',
  order_uncertain: 'Порядок операций за день неясен',
  fee_link_uncertain: 'Нужно уточнить связь комиссии с переводом',
  fee_cannot_be_allocated: 'Комиссию нельзя учесть в стоимости пополнения',
  fee_timing_uncertain: 'Неясно, когда была списана комиссия',
  expense_allocated_to_transfer: 'Этот расход уже учтён как комиссия за перевод',
  amount_out_of_range: 'Сумма вне диапазона расчёта',
}

function RateLine({ value }: { value: Rate }) {
  return <span>Курс {`1 ${value.fromCurrency} = ${rates.format(value.toPerFrom)} ${value.toCurrency}`}</span>
}

function Issues({ items }: { items: Issue[] }) {
  if (!items.length) return null
  return <ul className="transaction-drafts__notes">
    {[...new Set(items.map(item => item.code))].map(code => <li key={code}>{issueTitles[code] ?? 'Нужно уточнить основание расчёта'}</li>)}
  </ul>
}

function CostSource({ source }: { source: Source }) {
  return <li>
    <strong>Перевод от {source.date.slice(0, 10)}</strong>
    {source.rate && <RateLine value={source.rate} />}
    {source.fees.map(fee => <span key={fee.expenseId}>
      Комиссия {fee.side === 'debit' ? 'со счёта списания' : 'со счёта пополнения'} · {fee.amount == null ? 'Сумма неизвестна' : draftMoney(fee.amount, fee.currency)}
    </span>)}
    {!source.fees.length && source.feesConfirmed && <span>Без отдельной комиссии</span>}
  </li>
}

function CostPart({ part, cost }: { part: Part; cost: CostDetails }) {
  return <li className="transaction-drafts__part">
    <strong>{draftMoney(part.amount, cost.currency)} → {part.baseAmount == null ? 'Стоимость неизвестна' : draftMoney(part.baseAmount, cost.baseCurrency)}</strong>
    {part.rate && <RateLine value={part.rate} />}
    {!!part.sources.length && <ul className="transaction-drafts__sources">
      {part.sources.map(source => <CostSource key={source.transferId} source={source} />)}
    </ul>}
    <Issues items={part.issues} />
  </li>
}

function baseAmount(tx: Transaction | null) {
  return tx?.defaultCurrency && tx.defaultCurrencyAmount != null
    ? draftMoney(tx.defaultCurrencyAmount, tx.defaultCurrency) : '—'
}

export function ExpenseCostProposal({ proposal }: { proposal: TransactionDraftProposal }) {
  const cost = proposal.diagnostics as CostDetails | undefined
  if (!Array.isArray(cost?.parts)) return null
  return <div className="transaction-drafts__evidence">
    <p>Было {baseAmount(proposal.before)} · {proposal.status === 'applied' ? 'Стало' : 'Предлагается'} {baseAmount(proposal.after)}</p>
    {cost.unchanged && <p>Стоимость уже совпадает с расчётом</p>}
    {cost.unknownAmount > 0 && <p>Известная стоимость {draftMoney(cost.knownBaseAmount, cost.baseCurrency)} · Без расчёта {draftMoney(cost.unknownAmount, cost.currency)}</p>}
    <Issues items={cost.issues} />
    {!!cost.parts.length && <details>
      <summary>Разбивка по пополнениям</summary>
      <ol className="transaction-drafts__parts">
        {cost.parts.map((part, index) => <CostPart key={index} part={part} cost={cost} />)}
      </ol>
    </details>}
  </div>
}

export function ExpenseCostSummary({ draft }: { draft: TransactionDraft }) {
  const cost = draft.diagnostics as CostSummary | undefined
  if (!cost?.proposed || !cost.applied) return null
  const applied = draft.status === 'applied'
  const totals = applied ? cost.applied : cost.proposed
  return <section className="transaction-drafts__section">
    <h2>{applied ? 'Фактический итог' : 'Итог предложений'}</h2>
    <dl className="transaction-drafts__totals">
      <div><dt>{applied ? 'Пересчитано расходов' : 'Расходов к пересчёту'}</dt><dd>{totals.count}</dd></div>
      <div><dt>Общая стоимость</dt><dd>{draftMoney(totals.after, cost.baseCurrency)}</dd></div>
      <div><dt>Прежняя сопоставимая стоимость</dt><dd>{draftMoney(totals.comparableBefore, cost.baseCurrency)}</dd></div>
      <div><dt>Изменение сопоставимой стоимости</dt><dd>{draftMoney(totals.comparableChange, cost.baseCurrency)}</dd></div>
    </dl>
    {totals.withoutComparableBefore > 0 && <p>Расходов без сопоставимой прежней суммы {totals.withoutComparableBefore}</p>}
    <p>Стоимость каждого расхода округляется после сложения частей до {cost.storageScale} знаков.</p>
  </section>
}
