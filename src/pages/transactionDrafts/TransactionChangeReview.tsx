import { useQuery } from '@tanstack/react-query'
import { accountsApi } from '@/api/accounts'
import type { Transaction } from '@/api/transactions'
import type { TransactionDraftProposal } from '@/api/transactionDrafts'
import { TRANSACTION_TYPE_LABELS, formatTransactionDate } from '@/lib/transactionList'
import { transferAccountLabel } from '@/lib/transferAccounts'
import { draftMoney } from './draftMoney'

function useMemberNames(record: Transaction | null) {
  return useQuery({
    queryKey: ['account-members', record?.accountId],
    queryFn: () => accountsApi.getMembers(record?.accountId ?? ''),
    enabled: !!record && !record.readOnly && (record.shares?.length ?? 0) > 0,
  }).data ?? []
}

type Member = { userId: string; username: string }

function transactionFields(tx: Transaction | null, members: Member[], money = draftMoney) {
  if (!tx) return []
  const shares = shareLabel(tx, members)
  const credit = creditLabel(tx, money)
  return [
    ['Тип', TRANSACTION_TYPE_LABELS[tx.type]],
    ['Счёт', accountLabel(tx.accountName, tx.accountOwnerUsername)],
    ['Счёт зачисления', destinationLabel(tx)],
    ['Дата', formatTransactionDate(tx.date.slice(0, 10))],
    ['Валюта', tx.currency],
    ['Сумма', money(tx.amount, tx.currency)],
    ['Сумма зачисления', credit],
    ['Категория', textLabel(tx.categoryName ?? tx.categoryId)],
    ['Описание', textLabel(tx.description)],
    ['Теги', tagsLabel(tx)],
    ['Базовая валюта', textLabel(tx.defaultCurrency)],
    ['Сумма в базовой валюте', reportingLabel(tx, money)],
    ['Курс', rateLabel(tx)],
    ['Доли', textLabel(shares)],
    ['Распределение', shareMode(tx)],
  ]
}

export function TransactionChangeReview({ proposal }: { proposal: TransactionDraftProposal }) {
  const beforeMembers = useMemberNames(proposal.before)
  const afterMembers = useMemberNames(proposal.after)
  const before = transactionFields(proposal.before, beforeMembers)
  const after = transactionFields(proposal.after, afterMembers)
  const rows = changedRows(proposal.kind, before, after)
  const previous = new Map(before.map(([label, value]) => [label, value]))
  if (proposal.kind === 'update') return rows.length ? <p className="draft-change-summary" aria-label="Прежние значения">
    Раньше: {rows.map(([label]) => previous.get(label) ?? '—').join(' · ')}
  </p> : null
  return <div className={`transaction-drafts__changes${proposal.kind === 'delete' ? ' transaction-drafts__changes--delete' : ''}`}>
    <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </div>
}

function textLabel(value?: string | null) { return value || '—' }
function accountLabel(name?: string, owner?: string) { return transferAccountLabel(name ?? 'Счёт', owner) }
function destinationLabel(tx: Transaction) { return tx.toAccountId ? accountLabel(tx.toAccountName, tx.toAccountOwnerUsername) : '—' }
function tagsLabel(tx: Transaction) { return textLabel((tx.tags ?? []).map(tag => `#${tag.name}`).sort().join(', ')) }
function rateLabel(tx: Transaction) { return tx.exchangeRate == null ? '—' : String(tx.exchangeRate) }
function reportingLabel(tx: Transaction, money = draftMoney) { return tx.defaultCurrencyAmount != null && tx.defaultCurrency ? money(tx.defaultCurrencyAmount, tx.defaultCurrency) : '—' }
function creditLabel(tx: Transaction, money = draftMoney) { return tx.type === 'transfer' ? money(tx.toAmount ?? tx.amount, tx.toCurrency ?? tx.currency) : '—' }
function shareMode(tx: Transaction) { return (tx.shares?.length ?? 0) ? ((tx.shares ?? []).some(share => share.isCustom) ? 'Вручную' : 'По умолчанию') : '—' }
function shareLabel(tx: Transaction, members: Member[]) {
  return [...(tx.shares ?? [])].sort((a, b) => a.userId.localeCompare(b.userId))
    .map(share => `${members.find(member => member.userId === share.userId)?.username ?? 'Участник'}: ${draftMoney(share.amount, tx.currency)}`).join('; ')
}

function changedRows(kind: TransactionDraftProposal['kind'], before: string[][], after: string[][]) {
  if (kind === 'update') return after.filter(([label, value]) => before.find(([key]) => key === label)?.[1] !== value)
  return (kind === 'delete' ? before : after).filter(([, value]) => value !== '—')
}
