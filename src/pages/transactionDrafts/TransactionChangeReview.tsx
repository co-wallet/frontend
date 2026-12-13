import { useQuery } from '@tanstack/react-query'
import { accountsApi } from '@/api/accounts'
import type { Transaction } from '@/api/transactions'
import type { TransactionDraft, TransactionDraftProposal } from '@/api/transactionDrafts'
import { TRANSACTION_TYPE_LABELS, formatTransactionDate } from '@/lib/transactionList'
import { transferAccountLabel } from '@/lib/transferAccounts'
import { draftMoney } from './draftMoney'
import { ExpenseCostProposal } from './ExpenseCostReview'

function useMemberNames(record: Transaction | null) {
  return useQuery({
    queryKey: ['account-members', record?.accountId],
    queryFn: () => accountsApi.getMembers(record?.accountId ?? ''),
    enabled: !!record && !record.readOnly && (record.shares?.length ?? 0) > 0,
  }).data ?? []
}

type Member = { userId: string; username: string }

function transactionFields(tx: Transaction | null, members: Member[]) {
  if (!tx) return []
  const shares = shareLabel(tx, members)
  const credit = creditLabel(tx)
  return [
    ['Тип', TRANSACTION_TYPE_LABELS[tx.type]],
    ['Счёт', accountLabel(tx.accountName, tx.accountOwnerUsername)],
    ['Счёт зачисления', destinationLabel(tx)],
    ['Дата', formatTransactionDate(tx.date.slice(0, 10))],
    ['Валюта', tx.currency],
    ['Сумма', draftMoney(tx.amount, tx.currency)],
    ['Сумма зачисления', credit],
    ['Категория', textLabel(tx.categoryName)],
    ['Описание', textLabel(tx.description)],
    ['Теги', tagsLabel(tx)],
    ['Базовая валюта', textLabel(tx.defaultCurrency)],
    ['Сумма в базовой валюте', reportingLabel(tx)],
    ['Курс', rateLabel(tx)],
    ['Доли', textLabel(shares)],
    ['Распределение', shareMode(tx)],
  ]
}

export function TransactionChangeReview({ proposal, omitFields = [] }: { proposal: TransactionDraftProposal; omitFields?: string[] }) {
  const beforeMembers = useMemberNames(proposal.before)
  const afterMembers = useMemberNames(proposal.after)
  if (proposal.costRecalculation) return <div><strong>Пересчёт FIFO</strong><ExpenseCostProposal proposal={proposal} /></div>
  const before = transactionFields(proposal.before, beforeMembers)
  const after = transactionFields(proposal.after, afterMembers)
  const title = { create: 'Добавление операции', update: 'Изменение операции', delete: 'Удаление операции', review: 'Проверка операции' }[proposal.kind]
  const rows = changedRows(proposal.kind, before, after)
  const visibleRows = rows.filter(([label]) => !omitFields.includes(label))
  if (proposal.kind === 'update' && !visibleRows.length) return null
  return <div className={`transaction-drafts__changes${proposal.kind === 'delete' ? ' transaction-drafts__changes--delete' : ''}`}>
    <strong>{title}</strong>
    <dl>{visibleRows.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd>{proposal.kind === 'update' && <>{before.find(([key]) => key === label)?.[1] ?? '—'} → </>}{value}</dd>
    </div>)}</dl>
  </div>
}

export function ScenarioCostAssumptions({ draft }: { draft: TransactionDraft }) {
  const scenario = draft.scenarioCost
  if (!scenario) return null
  return <section className="transaction-drafts__section">
    <h2>Основания расчёта FIFO</h2>
    <p>Расходов в расчёте: {scenario.expenses}. Валюта: {scenario.baseCurrency}.</p>
    {scenario.openingBalances.map(opening => <p key={opening.accountId}>
      Стартовый остаток · {opening.accountName}: {draftMoney(opening.amount, opening.currency)} · {formatTransactionDate(opening.date.slice(0, 10))}. Курс: 1 {opening.currency} = {opening.rate} {opening.baseCurrency}.
    </p>)}
  </section>
}

function textLabel(value?: string | null) { return value || '—' }
function accountLabel(name?: string, owner?: string) { return transferAccountLabel(name ?? 'Счёт', owner) }
function destinationLabel(tx: Transaction) { return tx.toAccountId ? accountLabel(tx.toAccountName, tx.toAccountOwnerUsername) : '—' }
function tagsLabel(tx: Transaction) { return textLabel((tx.tags ?? []).map(tag => `#${tag.name}`).sort().join(', ')) }
function rateLabel(tx: Transaction) { return tx.exchangeRate == null ? '—' : String(tx.exchangeRate) }
function reportingLabel(tx: Transaction) { return tx.defaultCurrencyAmount != null && tx.defaultCurrency ? draftMoney(tx.defaultCurrencyAmount, tx.defaultCurrency) : '—' }
function creditLabel(tx: Transaction) { return tx.type === 'transfer' ? draftMoney(tx.toAmount ?? tx.amount, tx.toCurrency ?? tx.currency) : '—' }
function shareMode(tx: Transaction) { return (tx.shares?.length ?? 0) ? ((tx.shares ?? []).some(share => share.isCustom) ? 'Вручную' : 'По умолчанию') : '—' }
function shareLabel(tx: Transaction, members: Member[]) {
  return [...(tx.shares ?? [])].sort((a, b) => a.userId.localeCompare(b.userId))
    .map(share => `${members.find(member => member.userId === share.userId)?.username ?? 'Участник'}: ${draftMoney(share.amount, tx.currency)}`).join('; ')
}

function changedRows(kind: TransactionDraftProposal['kind'], before: string[][], after: string[][]) {
  if (kind === 'update') return after.filter(([label, value]) => before.find(([key]) => key === label)?.[1] !== value)
  return (kind === 'delete' ? before : after).filter(([, value]) => value !== '—')
}
