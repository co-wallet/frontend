import type { ExpenseCostDetails } from '@/api/expenseCost'
import type { TransactionDraft, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { ExpenseCostEvidence } from '@/components/ExpenseCostEvidence'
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

export const expenseCostSource = 'expense_cost_recalculation'

function baseAmount(tx: Transaction | null) {
  return tx?.defaultCurrency && tx.defaultCurrencyAmount != null
    ? draftMoney(tx.defaultCurrencyAmount, tx.defaultCurrency) : '—'
}

export function ExpenseCostProposal({ proposal }: { proposal: TransactionDraftProposal }) {
  const cost = proposal.diagnostics as ExpenseCostDetails & { unchanged?: boolean } | undefined
  if (!Array.isArray(cost?.parts)) return null
  return <div className="transaction-drafts__evidence">
    <p>Было {baseAmount(proposal.before)} · {proposal.status === 'applied' ? 'Стало' : 'Предлагается'} {baseAmount(proposal.after)}</p>
    {cost.unchanged && <p>Стоимость уже совпадает с расчётом</p>}
    <ExpenseCostEvidence cost={cost} />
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
