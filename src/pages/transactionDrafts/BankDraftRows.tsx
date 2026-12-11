import { IonButton, IonCheckbox, IonList } from '@ionic/react'
import type { ReactNode } from 'react'
import type { DraftConflictReason, TransactionDraft, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction, TransactionType } from '@/api/transactions'
import { TransactionListItem } from '@/components/TransactionItem'
import { TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import {
  bankRowIsDuplicate, bankRowProposal, bankRowReasons, bankRowStatus, type BankDraftRow,
} from './BankDraftReview'
import { DraftRowActions } from './DraftRowActions'
import { draftMoney } from './draftMoney'
import type { useDraftReview } from './useDraftReview'

type ReviewControls = ReturnType<typeof useDraftReview>

function signedMoney(amount?: number, currency = '') {
  if (amount == null) return
  const sign = amount < 0 ? '−' : amount > 0 ? '+' : ''
  return sign + draftMoney(Math.abs(amount), currency).trimEnd()
}

function rowAmount(row: BankDraftRow, proposal?: TransactionDraftProposal) {
  const transaction = proposal?.after
  if (row.signedAmount != null) return signedMoney(row.signedAmount, row.currency ?? transaction?.currency)
  if (transaction) return signedMoney(transaction.type === 'income' ? transaction.amount : -transaction.amount, transaction.currency)
}

function rowTitle(row: BankDraftRow, type?: TransactionType, description?: string | null) {
  return row.description?.trim() || description?.trim() || (type && TRANSACTION_TYPE_LABELS[type]) || `Строка ${row.position}`
}

function rowMeta(row: BankDraftRow, transaction?: Transaction | null) {
  const accounts = [row.accountName ?? transaction?.accountName, row.toAccountName ?? transaction?.toAccountName]
  return [(row.date ?? transaction?.date)?.slice(0, 10), accounts.filter(Boolean).join(' → ')].filter(Boolean).join(' · ')
}

function rowDisplay(row: BankDraftRow, proposal?: TransactionDraftProposal) {
  const transaction = proposal?.after
  const type = row.type ?? transaction?.type
  return { type, title: rowTitle(row, type, transaction?.description), meta: rowMeta(row, transaction), amount: rowAmount(row, proposal) }
}

function RowNotes({ row, conflict }: { row: BankDraftRow; conflict?: string }) {
  const status = bankRowStatus(row)
  const reasons = bankRowReasons(row)
  return <div className="bank-draft__notes">
    {status && <strong className={`bank-draft__status bank-draft__status--${row.status}`}>{status}</strong>}
    {!!reasons.length && <span>{reasons.join(' · ')}</span>}
    {conflict && <span className="transaction-drafts__conflict">{conflict}</span>}
  </div>
}

function RowDetails({ row, display }: { row: BankDraftRow; display: ReturnType<typeof rowDisplay> }) {
  return <div className="bank-draft__details">
    <strong>{display.title}</strong>
    <p>{[display.meta, display.amount].filter(Boolean).join(' · ')}</p>
    <RowNotes row={row} />
    {row.screenshotId && <p>Снимок {row.screenshotId}{row.screenshotRow && ` · Строка выписки ${row.screenshotRow}`}</p>}
  </div>
}

function RowCheckbox({ proposal, title, review }: {
  proposal: TransactionDraftProposal; title: string; review: ReviewControls;
}) {
  return <IonCheckbox aria-label={`Выбрать операцию: ${title}`} checked={review.chosenIds.includes(proposal.id)}
    disabled={review.busy} onIonChange={event => review.toggle(proposal.id, event.detail.checked)} />
}

function BankRow({ row, draft, review, userId, conflictTitles }: Omit<BankDraftRowsProps, 'rows'> & { row: BankDraftRow }) {
  const proposal = bankRowProposal(row, draft.proposals)
  const display = rowDisplay(row, proposal)
  const open = draft.status === 'draft'
  const reason = proposal && (review.conflicts.get(proposal.id) ?? proposal.conflict)
  const conflict = reason && conflictTitles[reason]
  return <DraftRowActions row={row} proposal={proposal} bankEditable={!!draft.bankRowsEditable} readOnly={!open}
    userId={userId} busy={review.busy} save={review.saveRow} details={<RowDetails row={row} display={display} />}>
    {actions => <BankRowLayout row={row} display={display} conflict={conflict} busy={review.busy}
      checkbox={open && proposal?.status === 'pending' && <RowCheckbox proposal={proposal} title={display.title} review={review} />}
      {...actions} />}
  </DraftRowActions>
}

function BankRowLayout({ row, display, conflict, busy, checkbox, open, restore, restoreLabel = 'Вернуть' }: {
  row: BankDraftRow; display: ReturnType<typeof rowDisplay>; conflict?: string; busy: boolean;
  checkbox: ReactNode; open: () => void; restore?: () => void; restoreLabel?: string;
}) {
  const description = [display.title, display.meta, display.amount, bankRowStatus(row), ...bankRowReasons(row), conflict]
  return <div className="bank-draft__row">
    <div className="bank-draft__selection">{checkbox}</div>
    <TransactionListItem {...display} onOpen={open} accessibleLabel={description.filter(Boolean).join('. ')}>
      <RowNotes row={row} conflict={conflict} />
    </TransactionListItem>
    {restore && <IonButton className="bank-draft__restore" fill="clear" size="small" disabled={busy}
      aria-label={`${restoreLabel}: ${display.title}`} onClick={restore}>{restoreLabel}</IonButton>}
  </div>
}

interface BankDraftRowsProps {
  rows: BankDraftRow[]
  draft: TransactionDraft
  review: ReviewControls
  userId: string
  conflictTitles: Record<DraftConflictReason, string>
}

export function BankDraftRows({ rows, ...props }: BankDraftRowsProps) {
  const duplicates = rows.filter(bankRowIsDuplicate)
  return <>
    <IonList className="bank-draft__list" aria-label="Операции пакета">
      {rows.filter(row => !bankRowIsDuplicate(row)).map(row => <BankRow key={row.position} row={row} {...props} />)}
    </IonList>
    {!!duplicates.length && <details className="bank-draft__disclosure">
      <summary>Дубли ({duplicates.length})</summary>
      <IonList className="bank-draft__list" aria-label="Дубли">
        {duplicates.map(row => <BankRow key={row.position} row={row} {...props} />)}
      </IonList>
    </details>}
  </>
}
