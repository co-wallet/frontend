import { IonItemGroup, IonList } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import type { DraftConflictReason, TransactionDraft } from '@/api/transactionDrafts'
import { type Category } from '@/api/categories'
import { currenciesApi, type Currency } from '@/api/currencies'
import { DraftOperationRow, type DraftOperationKind } from './DraftOperationRow'
import { useDraftCategories } from './useDraftCategories'
import { TransactionDateDivider } from '@/components/TransactionDateDivider'
import { formatCurrencyAmount, formatTransactionDate, transactionAmountInCurrency,
  TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { useAuthStore } from '@/store/authStore'
import { bankRowReasons, bankRowSelected, bankRowStatus, bankTransferCredit,
  bankTransferIsIncoming, bankSourceAmountIsInvalid, type BankDraftEntry, type BankDraftRow } from './BankDraftReview'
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

function TransferCredit({ facts: { toCurrency, toAmount, currency } }: Pick<BankDraftEntry, 'facts'>) {
  if (!toCurrency || toCurrency === currency || toAmount == null) return null
  return <span className="transaction-item__amount-meta">{formatCurrencyAmount(toAmount, toCurrency)}</span>
}

function BankRowContent({ entry, display, category, conflict, selectable, review, open, matchButton, rates, accountId }: {
  entry: BankDraftEntry; display: ReturnType<typeof rowDisplay>; category?: Category; conflict?: string; selectable: boolean;
  review: ReviewControls; open?: () => void; matchButton?: ReactNode; rates: Currency[]; accountId?: string;
}) {
  const { row, facts } = entry
  const { tags, incoming, ...fields } = display
  const statusTitle = bankRowStatus(row)
  const description = [fields.title, fields.meta, fields.amount, ...tags.map(tag => `#${tag}`), statusTitle, conflict]
  const highlighted = open && ((row.status === 'needs_clarification' && statusTitle) || conflict)
  const variant = bankVariant(entry, !!highlighted)
  return <DraftOperationRow {...fields} variant={variant} category={category} onOpen={open} record={bankRecord(entry)} currencies={rates} accountId={accountId}
    accessibleLabel={description.filter(Boolean).join('. ')}
    className={`${matchButton ? 'bank-draft__row--saved-match' : ''}${highlighted ? ' bank-draft__row--review' : ''}`}
    selection={selectable ? { checked: bankRowSelected(row), disabled: review.busy,
      change: checked => { void review.saveRow({ position: row.position, change: { excluded: !checked } }).catch(() => undefined) },
    } : undefined}
    beforeAmount={matchButton} amountDetails={incoming ? undefined : <TransferCredit facts={facts} />}>
    {!!tags.length && <p className="transaction-item__tags">{tags.map(tag => <span key={tag}>#{tag}</span>)}</p>}
  </DraftOperationRow>
}

function BankRow({ entry, accountId, draft, review, userId, conflictTitles, categories, rates }: Omit<BankDraftRowsProps, 'entries'> & {
  entry: BankDraftEntry; categories: Map<string, Category>; rates: Currency[];
}) {
  const { row, facts, proposal } = entry
  const category = categories.get(facts.categoryId ?? '')
  const display = rowDisplay(entry, category, accountId)
  const reason = rowConflict(entry, review)
  const conflict = reason && conflictTitles[reason]
  const selectable = !!draft.bankRowsEditable && reason !== 'access_changed'
  const content = { entry, display, category, conflict, selectable, review, rates, accountId }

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
    defaultCurrency: orNull(facts.defaultCurrency), defaultCurrencyAmount: orNull(facts.defaultCurrencyAmount),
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
  const categories = useDraftCategories()
  const applied = props.draft.status === 'applied'
  const shown = applied ? entries.filter(({ row }) => row.status === 'applied') : entries

  return <IonList className="bank-draft__list" aria-label="Операции пакета">
    {groupsByDate(shown, applied, props.accountId, defaultCurrency, currencies).map(({ date, items, total }) => <IonItemGroup key={date}>
      <TransactionDateDivider label={date ? formatTransactionDate(date) : 'Без даты'} total={total} currency={defaultCurrency} />
      {items.map(entry => <BankRow key={entry.row.position} entry={entry} {...props} categories={categories} rates={currencies} />)}
    </IonItemGroup>)}
  </IonList>
}

function bankVariant({ row }: BankDraftEntry, warning: boolean): DraftOperationKind {
  if (row.status === 'possible_duplicate' || row.status === 'already_accounted' || row.matches.length > 0) return 'duplicate'
  return warning ? 'review' : 'create'
}

function bankRecord({ facts, proposal }: BankDraftEntry) {
  if (!facts.type || !facts.signedAmount || !facts.currency || bankSourceAmountIsInvalid(facts.reasons)) return undefined
  return {
    ...bankRecordMeta(proposal), type: facts.type, amount: Math.abs(facts.signedAmount), currency: facts.currency,
    accountId: orEmpty(facts.accountId), accountName: facts.accountName, toAccountId: orNull(facts.toAccountId), toAccountName: facts.toAccountName,
    toAmount: orNull(facts.toAmount), toCurrency: facts.toCurrency, categoryId: orNull(facts.categoryId), categoryName: facts.categoryName,
    description: orNull(facts.description), date: orEmpty(facts.date), createdBy: '', createdAt: '',
    exchangeRate: orNull(facts.exchangeRate), defaultCurrency: orNull(facts.defaultCurrency), defaultCurrencyAmount: orNull(facts.defaultCurrencyAmount),
  }
}

function orNull<T>(value: T | undefined) { return value ?? null }
function orArray<T>(value: T[] | undefined) { return value ?? [] }
function orEmpty(value: string | undefined) { return value ?? '' }

function bankRecordMeta(proposal?: BankDraftEntry['proposal']) {
  const saved = proposal?.after
  return { ...(saved ?? {}), id: orEmpty(saved?.id), shares: orArray(saved?.shares), tags: orArray(saved?.tags) }
}
function rowConflict({ row, proposal }: BankDraftEntry, review: ReviewControls) {
  return review.conflicts.get(row.position) ?? (proposal && (review.conflicts.get(proposal.id) ?? proposal.conflict))
}
