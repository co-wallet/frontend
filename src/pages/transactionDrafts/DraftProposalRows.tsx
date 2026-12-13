import { IonItemGroup, IonList } from '@ionic/react'
import type { TransactionDraft, TransactionDraftProposal, DraftConflictReason } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import type { Currency } from '@/api/currencies'
import { TransactionDateDivider } from '@/components/TransactionDateDivider'
import { formatTransactionAmount, formatTransactionDate, transactionDefaultCurrencyAmount, transactionDayTotal, TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { useAuthStore } from '@/store/authStore'
import { useQuery } from '@tanstack/react-query'
import { currenciesApi } from '@/api/currencies'
import { DraftOperationRow } from './DraftOperationRow'
import { DraftRowActions, type DraftRowChange } from './DraftRowActions'
import { TransactionChangeReview } from './TransactionChangeReview'
import { useDraftCategories } from './useDraftCategories'
import type { useDraftReview } from './useDraftReview'

type Review = Pick<ReturnType<typeof useDraftReview>, 'busy' | 'chosenIds' | 'conflicts' | 'toggle'> & { saveRow: (change: DraftRowChange) => Promise<unknown> }
interface Props { draft: TransactionDraft; review: Review; userId: string; conflictTitles: Record<DraftConflictReason, string>; accountId?: string }

function rowTitle(tx: Transaction | null) { return tx?.description || tx?.categoryName || (tx ? TRANSACTION_TYPE_LABELS[tx.type] : 'Операция') }
function selection(proposal: TransactionDraftProposal, review: Review) {
  return {
    checked: review.chosenIds.includes(proposal.id), disabled: review.busy || proposal.kind === 'review' || !['pending', 'excluded'].includes(proposal.status),
    change: (checked: boolean) => {
      if (proposal.status === 'excluded') {
        void review.saveRow({ proposalId: proposal.id, change: { excluded: false } }).catch(() => undefined)
      } else review.toggle(proposal.id, checked)
    },
  }
}
function PreviousAmount({ proposal, currency, rates }: { proposal: TransactionDraftProposal; currency: string; rates: Currency[] }) {
  const { before, after } = proposal
  if (!before || !after || before.type === 'transfer' || after.type === 'transfer') return null
  const oldValue = transactionDefaultCurrencyAmount(before, undefined, undefined, currency, rates)
  const value = transactionDefaultCurrencyAmount(after, undefined, undefined, currency, rates)
  if (oldValue == null || value == null) return null
  const oldAmount = formatTransactionAmount(oldValue, currency, before.type)
  if (oldAmount === formatTransactionAmount(value, currency, after.type)) return null
  return <del className="draft-amount-before">{oldAmount}</del>
}
function PreviousNativeAmount({ proposal }: { proposal: TransactionDraftProposal }) {
  const { before, after } = proposal
  if (!before || !after || before.type === 'transfer' || after.type === 'transfer' || before.currency !== after.currency || before.amount === after.amount) return null
  return <del className="draft-amount-before">{formatTransactionAmount(before.amount, before.currency, before.type)}</del>
}
function ProposalRow({ proposal, categories, rates, currency, ...props }: Props & {
  proposal: TransactionDraftProposal; categories: ReturnType<typeof useDraftCategories>; rates: Currency[]; currency: string;
}) {
  const { draft, review, userId, conflictTitles, accountId } = props
  const tx = proposal.after ?? proposal.before
  const reason = review.conflicts.get(proposal.id) ?? proposal.conflict
  return <DraftRowActions proposal={proposal} readOnly={draft.status !== 'draft'} bankEditable={false} userId={userId} busy={review.busy}
    save={review.saveRow} details={<TransactionChangeReview proposal={proposal} />}>
    {({ open }) => <DraftOperationRow title={rowTitle(tx)} meta="" record={tx ?? undefined} currencies={rates}
      accountId={accountId} category={categories.get(tx?.categoryId ?? '')}
      variant={proposal.kind} onOpen={open} selection={draft.status === 'draft' ? selection(proposal, review) : undefined}
      previousNativeAmount={<PreviousNativeAmount proposal={proposal} />}
      previousAmount={<PreviousAmount proposal={proposal} currency={currency} rates={rates} />}>
      {reason && <p className="transaction-drafts__conflict" role="alert">{conflictTitles[reason]}</p>}
    </DraftOperationRow>}
  </DraftRowActions>
}
function dayTotal(proposals: TransactionDraftProposal[], review: Review, currency: string, rates: Currency[], closed: boolean) {
  const selected = new Map<string, Transaction>()
  for (const p of proposals) {
    if ((closed ? p.status === 'applied' : review.chosenIds.includes(p.id)) && p.after) selected.set(p.after.id || p.id, p.after)
  }
  return transactionDayTotal([...selected.values()], tx => transactionDefaultCurrencyAmount(tx, undefined, undefined, currency, rates))
}
function byDate(proposals: TransactionDraftProposal[]) {
  const groups = new Map<string, TransactionDraftProposal[]>()
  for (const p of proposals) {
    const date = (p.after ?? p.before)?.date.slice(0, 10) ?? ''
    groups.set(date, [...(groups.get(date) ?? []), p])
  }
  return [...groups].sort(([a], [b]) => b.localeCompare(a))
}
export function DraftProposalRows(props: Props) {
  const categories = useDraftCategories()
  const currency = useAuthStore(state => state.user?.defaultCurrency ?? 'USD')
  const codes = [...new Set([currency, ...props.draft.proposals.flatMap(p => [p.before?.currency, p.after?.currency, p.after?.toCurrency]).filter((v): v is string => !!v)])].sort()
  const { data: rates = [] } = useQuery({ queryKey: ['currencies', codes], queryFn: () => currenciesApi.list(codes), enabled: codes.length > 1, staleTime: 60_000 })
  return <IonList className="bank-draft__list" aria-label="Операции пакета">
    {byDate(props.draft.proposals).map(([date, proposals]) => <IonItemGroup key={date}>
      <TransactionDateDivider label={date ? formatTransactionDate(date) : 'Без даты'} total={dayTotal(proposals, props.review, currency, rates, props.draft.status !== 'draft')} currency={currency} />
      {proposals.map(proposal => <ProposalRow key={proposal.id} {...props} proposal={proposal} categories={categories} currency={currency} rates={rates} />)}
    </IonItemGroup>)}
  </IonList>
}
