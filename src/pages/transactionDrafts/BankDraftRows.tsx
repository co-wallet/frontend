import { IonCheckbox, IonItemDivider, IonLabel, IonList } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import type { DraftConflictReason, TransactionDraft } from '@/api/transactionDrafts'
import { categoriesApi, type Category } from '@/api/categories'
import { TransactionListItem } from '@/components/TransactionItem'
import { formatTransactionDate, TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { bankRowReasons, bankRowSelected, bankRowStatus, type BankDraftEntry, type BankDraftRow } from './BankDraftReview'
import { DraftRowActions } from './DraftRowActions'
import { draftMoney } from './draftMoney'
import type { useDraftReview } from './useDraftReview'

type ReviewControls = ReturnType<typeof useDraftReview>

function signedMoney(amount?: number, currency = '') {
  if (amount == null) return
  const sign = amount < 0 ? '−' : amount > 0 ? '+' : ''
  return sign + draftMoney(Math.abs(amount), currency).trimEnd()
}

function transferIsIncoming(facts: BankDraftEntry['facts'], accountId?: string) {
  return !!accountId && facts.type === 'transfer' && facts.toAccountId === accountId
}

function amountInAccount({ signedAmount, currency, toAmount, toCurrency }: BankDraftEntry['facts'], incoming: boolean) {
  if (!incoming) return signedMoney(signedAmount, currency)
  const creditCurrency = toCurrency || currency
  const credit = toAmount ?? (creditCurrency === currency && signedAmount != null ? Math.abs(signedAmount) : undefined)
  return signedMoney(credit, creditCurrency)
}

function rowDisplay({ row, facts }: BankDraftEntry, category?: Category, accountId?: string) {
  const { type, description: text = '', accountName, toAccountName, tags = [] } = facts
  const description = text.trim()
  const categoryName = category?.name ?? facts.categoryName
  const title = description || categoryName || (type && TRANSACTION_TYPE_LABELS[type]) || `Строка ${row.position}`
  const accounts = [accountName, toAccountName].filter(Boolean).join(' → ')
  const meta = [description && categoryName, accounts].filter(Boolean).join(' · ')
  const incoming = transferIsIncoming(facts, accountId)
  return { type, title, meta, amount: amountInAccount(facts, incoming), tags, incoming }
}

function RowDetails({ row, title, meta, amount, conflict }: {
  row: BankDraftRow; title: string; meta: string; amount?: string; conflict?: string;
}) {
  const notes = [bankRowStatus(row), ...bankRowReasons(row), conflict].filter(Boolean)
  return <div className="bank-draft__details">
    <strong>{title}</strong>
    <p>{[meta, amount].filter(Boolean).join(' · ')}</p>
    {!!notes.length && <p>{notes.join(' · ')}</p>}
    {row.screenshotId && <p>Снимок {row.screenshotId}{row.screenshotRow && ` · Строка выписки ${row.screenshotRow}`}</p>}
  </div>
}

function BankRowCheckbox({ row, title, review }: { row: BankDraftRow; title: string; review: ReviewControls }) {
  const selected = bankRowSelected(row)
  return <div className="bank-draft__selection">
    <IonCheckbox aria-label={`Выбрать операцию: ${title}`} checked={selected} disabled={review.busy}
      onIonChange={event => {
        const checked = event.detail.checked
        event.target.checked = selected
        void review.saveRow({ position: row.position, change: { excluded: !checked } }).catch(() => undefined)
      }} />
  </div>
}

function TransferCredit({ facts: { toCurrency, toAmount, currency } }: Pick<BankDraftEntry, 'facts'>) {
  if (!toCurrency || toCurrency === currency || toAmount == null) return null
  return <span className="transaction-item__amount-meta">{draftMoney(toAmount, toCurrency)}</span>
}

function BankRowContent({ entry, display, category, conflict, selectable, review, open }: {
  entry: BankDraftEntry; display: ReturnType<typeof rowDisplay>; category?: Category; conflict?: string; selectable: boolean;
  review: ReviewControls; open?: () => void;
}) {
  const { row, facts } = entry
  const { tags, incoming, ...fields } = display
  const statusTitle = bankRowStatus(row)
  const description = [fields.title, fields.meta, fields.amount, ...tags.map(tag => `#${tag}`), statusTitle, conflict]
  const highlighted = open && ((row.status === 'needs_clarification' && statusTitle) || conflict)
  return <div className={`bank-draft__row${highlighted ? ' bank-draft__row--review' : ''}`}>
    {selectable && <BankRowCheckbox row={row} title={fields.title} review={review} />}
    <TransactionListItem {...fields} category={category} onOpen={open} accessibleLabel={description.filter(Boolean).join('. ')}
      amountDetails={incoming ? undefined : <TransferCredit facts={facts} />}>
      {!!tags.length && <p className="transaction-item__tags">{tags.map(tag => <span key={tag}>#{tag}</span>)}</p>}
    </TransactionListItem>
  </div>
}

function BankRow({ entry, accountId, draft, review, userId, conflictTitles, categories }: Omit<BankDraftRowsProps, 'entries'> & {
  entry: BankDraftEntry; categories: Map<string, Category>;
}) {
  const { row, facts, proposal } = entry
  const category = categories.get(facts.categoryId ?? '')
  const display = rowDisplay(entry, category, accountId)
  const reason = review.conflicts.get(row.position) ?? (proposal && (review.conflicts.get(proposal.id) ?? proposal.conflict))
  const conflict = reason && conflictTitles[reason]
  const selectable = !!draft.bankRowsEditable && reason !== 'access_changed'
  const content = { entry, display, category, conflict, selectable, review }

  if (draft.status !== 'draft') return <BankRowContent {...content} selectable={false} />
  return <DraftRowActions row={row} proposal={proposal} bankEditable={selectable} readOnly={reason === 'access_changed'}
    userId={userId} busy={review.busy} save={review.saveRow}
    details={<RowDetails row={row} {...display} conflict={conflict} />}>
    {({ open }) => <BankRowContent {...content} open={open} />}
  </DraftRowActions>
}

interface BankDraftRowsProps {
  entries: BankDraftEntry[]
  accountId?: string
  draft: TransactionDraft
  review: ReviewControls
  userId: string
  conflictTitles: Record<DraftConflictReason, string>
}

function groupsByDate(entries: BankDraftEntry[]) {
  const groups = new Map<string, BankDraftEntry[]>()
  for (const entry of entries) {
    const date = entry.facts.date?.slice(0, 10) ?? ''
    const group = groups.get(date) ?? []
    group.push(entry)
    groups.set(date, group)
  }
  return [...groups.keys()].sort().reverse().map(date => ({ date, items: groups.get(date)! }))
}

export function BankDraftRows({ entries, ...props }: BankDraftRowsProps) {
  const expenses = useQuery({ queryKey: ['categories', 'expense'], queryFn: () => categoriesApi.list('expense') })
  const income = useQuery({ queryKey: ['categories', 'income'], queryFn: () => categoriesApi.list('income') })
  const categories = new Map([...(expenses.data ?? []), ...(income.data ?? [])].map(category => [category.id, category]))
  const shown = props.draft.status === 'applied' ? entries.filter(({ row }) => row.status === 'applied') : entries

  return <IonList className="bank-draft__list" aria-label="Операции пакета">
    {groupsByDate(shown).flatMap(({ date, items }) => [
      <IonItemDivider key={date} sticky className="transactions-date-divider">
        <IonLabel role="heading" aria-level={2}>{date ? formatTransactionDate(date) : 'Без даты'}</IonLabel>
      </IonItemDivider>,
      ...items.map(entry => <BankRow key={entry.row.position} entry={entry} {...props} categories={categories} />),
    ])}
  </IonList>
}
