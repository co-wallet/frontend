import { IonCheckbox, IonItemGroup, IonList } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { DraftConflictReason, TransactionDraft } from '@/api/transactionDrafts'
import { categoriesApi, type Category } from '@/api/categories'
import { currenciesApi, type Currency } from '@/api/currencies'
import { TransactionListItem } from '@/components/TransactionItem'
import { TransactionDateDivider } from '@/components/TransactionDateDivider'
import { formatCurrencyAmount, formatTransactionDate, transactionAmountInCurrency,
  TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { useAuthStore } from '@/store/authStore'
import { bankRowReasons, bankRowSelected, bankRowStatus, bankTransferCredit,
  bankTransferIsIncoming, type BankDraftEntry, type BankDraftRow } from './BankDraftReview'
import { DraftRowActions } from './DraftRowActions'
import { BankSavedMatchButton } from './BankSavedMatchButton'
import type { useDraftReview } from './useDraftReview'

type ReviewControls = ReturnType<typeof useDraftReview>

function signedMoney(amount?: number, currency = '') {
  if (amount == null) return
  const sign = amount < 0 ? '−' : amount > 0 ? '+' : ''
  return sign + formatCurrencyAmount(Math.abs(amount), currency).trimEnd()
}

function amountInAccount(facts: BankDraftEntry['facts'], incoming: boolean) {
  if (!incoming) return signedMoney(facts.signedAmount, facts.currency)
  const { amount, currency } = bankTransferCredit(facts)
  return signedMoney(amount, currency)
}

function rowDisplay({ row, facts }: BankDraftEntry, category?: Category, accountId?: string) {
  const { type, description: text = '', accountName, toAccountName, tags = [] } = facts
  const description = text.trim()
  const categoryName = category?.name ?? facts.categoryName
  const title = description || categoryName || (type && TRANSACTION_TYPE_LABELS[type]) || `Строка ${row.position}`
  const accounts = [accountName, toAccountName].filter(Boolean).join(' → ')
  const meta = [description && categoryName, accounts].filter(Boolean).join(' · ')
  const incoming = bankTransferIsIncoming(facts, accountId)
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
  return <span className="transaction-item__amount-meta">{formatCurrencyAmount(toAmount, toCurrency)}</span>
}

function BankRowContent({ entry, display, category, conflict, selectable, review, open, matchButton }: {
  entry: BankDraftEntry; display: ReturnType<typeof rowDisplay>; category?: Category; conflict?: string; selectable: boolean;
  review: ReviewControls; open?: () => void; matchButton?: ReactNode;
}) {
  const { row, facts } = entry
  const { tags, incoming, ...fields } = display
  const statusTitle = bankRowStatus(row)
  const description = [fields.title, fields.meta, fields.amount, ...tags.map(tag => `#${tag}`), statusTitle, conflict]
  const highlighted = open && ((row.status === 'needs_clarification' && statusTitle) || conflict)
  return <div className={`bank-draft__row${matchButton ? ' bank-draft__row--saved-match' : ''}${highlighted ? ' bank-draft__row--review' : ''}`}>
    {selectable && <BankRowCheckbox row={row} title={fields.title} review={review} />}
    <TransactionListItem {...fields} category={category} onOpen={open} accessibleLabel={description.filter(Boolean).join('. ')}
      beforeAmount={matchButton} amountDetails={incoming ? undefined : <TransferCredit facts={facts} />}>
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
  const matchButton = reason !== 'access_changed' && row.matches.some(match => match.kind === 'transaction') &&
    <BankSavedMatchButton packageId={draft.id} version={draft.version} userId={userId} entry={entry}
      title={display.title} meta={display.meta} amount={display.amount} category={category} categories={categories} />
  return <DraftRowActions row={row} proposal={proposal} bankEditable={selectable} readOnly={reason === 'access_changed'}
    userId={userId} busy={review.busy} save={review.saveRow}
    details={<RowDetails row={row} {...display} conflict={conflict} />}>
    {({ open }) => <BankRowContent {...content} open={open} matchButton={matchButton} />}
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

interface DayMovement {
  accountId: string
  amount: number
  currency: string
  defaultCurrency: string | null
  defaultCurrencyAmount: number | null
}

function sourceDayMovement(facts: BankDraftEntry['facts']): DayMovement | undefined {
  const { accountId, signedAmount, currency, type, reasons } = facts
  if (!accountId || signedAmount == null || !currency || reasons?.includes('invalid_amount')) return
  return {
    accountId, currency, amount: type === 'transfer' ? -Math.abs(signedAmount) : signedAmount,
    defaultCurrency: facts.defaultCurrency ?? null, defaultCurrencyAmount: facts.defaultCurrencyAmount ?? null,
  }
}

function creditDayMovement(facts: BankDraftEntry['facts']): DayMovement | undefined {
  if (facts.type !== 'transfer' || !facts.toAccountId) return
  if (facts.toAmount == null && facts.reasons?.includes('invalid_amount')) return
  const credit = bankTransferCredit(facts)
  if (credit.amount == null || credit.amount < 0 || !credit.currency) return
  return { accountId: facts.toAccountId, amount: credit.amount, currency: credit.currency, defaultCurrency: null, defaultCurrencyAmount: null }
}

function bankDayTotal(entries: BankDraftEntry[], accountId: string | undefined, currency: string, currencies: Currency[]) {
  let total: number | null = null
  for (const { facts } of entries) {
    for (const movement of [sourceDayMovement(facts), creditDayMovement(facts)]) {
      if (!movement || (accountId && movement.accountId !== accountId)) continue
      const converted = transactionAmountInCurrency({ ...movement, amount: Math.abs(movement.amount) }, currency, currencies)
      if (converted != null) total = (total ?? 0) + Math.sign(movement.amount) * converted
    }
  }
  return total
}

function groupsByDate(entries: BankDraftEntry[], applied: boolean, accountId: string | undefined, currency: string, currencies: Currency[]) {
  const groups = new Map<string, BankDraftEntry[]>()
  for (const entry of entries) {
    const date = entry.facts.date?.slice(0, 10) ?? ''
    const group = groups.get(date) ?? []
    group.push(entry)
    groups.set(date, group)
  }
  return [...groups.keys()].sort().reverse().map(date => {
    const items = groups.get(date)!
    const selected = applied ? items : items.filter(({ row }) => bankRowSelected(row))
    const total = date ? bankDayTotal(selected, accountId, currency, currencies) : null
    return { date, items, total }
  })
}

export function BankDraftRows({ entries, ...props }: BankDraftRowsProps) {
  const defaultCurrency = useAuthStore(state => state.user?.defaultCurrency ?? 'USD')
  const currencyCodes = [...new Set([defaultCurrency, ...entries.flatMap(({ facts }) => [facts.currency, facts.toCurrency])])]
    .filter((code): code is string => !!code).sort()
  const { data: currencies = [] } = useQuery({
    queryKey: ['currencies', currencyCodes], queryFn: () => currenciesApi.list(currencyCodes), enabled: currencyCodes.length > 1, staleTime: 60_000,
  })
  const expenses = useQuery({ queryKey: ['categories', 'expense'], queryFn: () => categoriesApi.list('expense') })
  const income = useQuery({ queryKey: ['categories', 'income'], queryFn: () => categoriesApi.list('income') })
  const categories = new Map([...(expenses.data ?? []), ...(income.data ?? [])].map(category => [category.id, category]))
  const applied = props.draft.status === 'applied'
  const shown = applied ? entries.filter(({ row }) => row.status === 'applied') : entries

  return <IonList className="bank-draft__list" aria-label="Операции пакета">
    {groupsByDate(shown, applied, props.accountId, defaultCurrency, currencies).map(({ date, items, total }) => <IonItemGroup key={date}>
      <TransactionDateDivider label={date ? formatTransactionDate(date) : 'Без даты'} total={total} currency={defaultCurrency} />
      {items.map(entry => <BankRow key={entry.row.position} entry={entry} {...props} categories={categories} />)}
    </IonItemGroup>)}
  </IonList>
}
