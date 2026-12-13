import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { IonButton, IonCheckbox, IonItem, IonLabel, IonList, IonListHeader, IonPage, useIonRouter, useIonViewWillEnter } from '@ionic/react'
import { isAxiosError } from 'axios'
import {
  transactionDraftHistoryPath, transactionDraftsApi, transactionDraftsPath, type DraftConflictReason, type TransactionDraft,
  type TransactionDraftBalance, type TransactionDraftProposal, type TransactionDraftSummary,
} from '@/api/transactionDrafts'
import { AppContent } from '@/components/layout/AppContent'
import { PageHeader } from '@/components/layout/PageHeader'
import { TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { useAuthStore } from '@/store/authStore'
import { BankDraftAccountPicker, BankDraftAccountSummary, useBankDraftScope } from './transactionDrafts/BankDraftAccountSummary'
import { BankDraftSelection, bankDraftEntries, bankDraftSource, bankReport, type BankReport } from './transactionDrafts/BankDraftReview'
import { BankDraftRows } from './transactionDrafts/BankDraftRows'
import { ExpenseCostProposal, ExpenseCostSummary, expenseCostSource } from './transactionDrafts/ExpenseCostReview'
import { DraftRowActions } from './transactionDrafts/DraftRowActions'
import { TransactionChangeReview, ScenarioCostAssumptions } from './transactionDrafts/TransactionChangeReview'
import { draftMoney } from './transactionDrafts/draftMoney'
import { detailKey, draftsKey, useDraftReview } from './transactionDrafts/useDraftReview'
import './TransactionDraftsPage.css'

const DATE = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' })
const transactionEditSource = 'transaction_edit'

const sourceTitles: Record<string, string> = {
  bank_import: 'Банковские операции',
  rate_recalculation: 'Пересчёт по курсу',
  [transactionEditSource]: 'Правка транзакции',
  [expenseCostSource]: 'Фактическая стоимость расходов',
}

const conflictTitles: Record<DraftConflictReason, string> = {
  access_changed: 'Доступ к счёту изменился',
  stale_transaction: 'Транзакция уже изменена',
  invalid_proposal: 'Операцию нужно уточнить',
  not_pending: 'Строка недоступна для применения',
  stale_cost_basis: 'История для расчёта изменилась',
  cost_history_busy: 'История обновляется. Повторите проверку',
  bank_duplicate: 'Операция с этой строки выписки уже учтена в выбранном или применённом импорте',
}

const statusTitles: Record<Exclude<TransactionDraftProposal['status'], 'pending'>, string> = {
  applied: 'Применено',
  excluded: 'Исключено',
  skipped: 'Пропущено',
  conflict: 'Конфликт',
}

function draftTitle(draft?: TransactionDraftSummary) {
  return sourceTitles[draft?.source ?? ''] ?? 'Пакет операций'
}

function DraftListItem({ draft }: { draft: TransactionDraftSummary }) {
  const status = { draft: 'Черновик', applied: 'Применён', rejected: 'Отклонён' }[draft.status]
  return <IonItem routerLink={`${transactionDraftsPath}/${encodeURIComponent(draft.id)}`} detail>
    <IonLabel>
      <h2>{draftTitle(draft)}</h2>
      <p>{DATE.format(new Date(draft.appliedAt ?? draft.rejectedAt ?? draft.createdAt))} · {status}</p>
    </IonLabel>
  </IonItem>
}

function DraftHistory({ drafts }: { drafts: UseQueryResult<TransactionDraftSummary[]> }) {
  if (drafts.isPending) return <p role="status">Загружаем черновики…</p>
  if (drafts.isError) return <DraftRetry message="Не удалось загрузить черновики" retry={() => void drafts.refetch()} />
  if (!drafts.data?.length) return <p>На этой странице нет пакетов</p>
  return <IonList>{drafts.data.map(draft => <DraftListItem key={draft.id} draft={draft} />)}</IonList>
}

export function TransactionDraftsPage({ view = 'active' }: { view?: 'active' | 'history' }) {
  const userId = useAuthStore(state => state.user?.id)
  const [page, setPage] = useState(1)
  const drafts = useQuery({
    queryKey: [...draftsKey(userId), 'list', page, view],
    queryFn: ({ signal }) => transactionDraftsApi.list(page, signal, view),
    enabled: !!userId,
  })

  return (
    <IonPage>
      <PageHeader title={view === 'history' ? 'История черновиков' : 'Черновики'}
        actions={view === 'active' && <IonButton routerLink={transactionDraftHistoryPath}>История</IonButton>} />
      <AppContent backHref={view === 'history' ? transactionDraftsPath : '/transactions'} className="transaction-drafts">
        <DraftHistory drafts={drafts} />
        <div className="transaction-drafts__pagination">
          {page > 1 && <IonButton fill="clear" onClick={() => setPage(page - 1)}>Предыдущая</IonButton>}
          {drafts.data?.length === 50 && <IonButton fill="clear" onClick={() => setPage(page + 1)}>Следующая</IonButton>}
        </div>
      </AppContent>
    </IonPage>
  )
}

export function TransactionDraftPage() {
  const userId = useAuthStore(state => state.user?.id)
  const queryClient = useQueryClient()
  const router = useIonRouter()
  const { packageID } = useParams<{ packageID: string }>()
  const draft = useQuery({
    queryKey: detailKey(userId, packageID),
    queryFn: ({ signal }) => transactionDraftsApi.get(packageID, signal),
    enabled: !!userId,
    retry: false,
  })
  useIonViewWillEnter(() => {
    if (userId) void queryClient.invalidateQueries({ queryKey: detailKey(userId, packageID) })
  }, [queryClient, userId, packageID])
  return (
    <IonPage>
      <PageHeader title={draftTitle(draft.data)} />
      <AppContent backHref={transactionDraftsPath} className="transaction-drafts">
        <DraftLoadStatus query={draft} />
        {userId && draft.data && !draft.isError && <DraftReview draft={draft.data} userId={userId} key={draft.data.id}
          onBankClosed={() => router.push(transactionDraftsPath, 'back', 'replace')}
          openLatest={id => router.push(`${transactionDraftsPath}/${encodeURIComponent(id)}`, 'forward', 'replace')} />}
      </AppContent>
    </IonPage>
  )
}

function DraftLoadStatus({ query }: { query: UseQueryResult<TransactionDraft> }) {
  if (query.isPending) return <p role="status">Загружаем пакет…</p>
  if (isAxiosError(query.error) && query.error.response?.status === 404) return <p role="alert">Пакет недоступен</p>
  if (query.isError) return <DraftRetry message="Не удалось загрузить пакет" retry={() => void query.refetch()} />
  return null
}

function DraftRetry({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div>
      <p role="alert">{message}</p>
      <IonButton fill="outline" onClick={retry}>Повторить</IonButton>
    </div>
  )
}

type DraftReviewProps = { draft: TransactionDraft; userId: string; openLatest?: (id: string) => void; onBankClosed?: () => void }
type ReviewControls = ReturnType<typeof useDraftReview>
type ReviewSectionProps = Pick<DraftReviewProps, 'draft' | 'userId'> & { review: ReviewControls }

export function DraftReview({ draft, userId, openLatest, onBankClosed }: DraftReviewProps) {
  const review = useDraftReview(draft, userId, openLatest, onBankClosed)
  const report = bankReport(draft)
  if (report) return <BankDraftPackage draft={draft} report={report} review={review} userId={userId} />
  return <div className="transaction-drafts__review">
    <ScenarioCostAssumptions draft={draft} />
    <DraftOverview draft={draft} chosen={review.chosen} />
    <ReviewRows draft={draft} userId={userId} review={review} />
    <ReviewProblems draft={draft} review={review} />
    {draft.status === 'draft' && <DraftConfirmation review={review} />}
  </div>
}

function BankDraftPackage({ draft, review, userId, report }: ReviewSectionProps & { report: BankReport }) {
  const open = draft.status === 'draft'
  const entries = bankDraftEntries(report.rows, draft.proposals)
  const { accounts, multiple, account, accountEntries, visibleEntries, setScope } = useBankDraftScope(entries, open)

  return <div className="transaction-drafts__review bank-draft">
    {multiple && <BankDraftAccountPicker accounts={accounts} account={account} onChange={setScope} />}
    {account && <BankDraftAccountSummary account={account} entries={accountEntries} userId={userId}
      balances={review.balances.isSuccess ? review.balances.data : review.estimate.data ?? []}
      estimated={!review.balances.isSuccess && review.estimate.isSuccess} />}
    {open ? <BankDraftControls draft={draft} review={review} rowCount={entries.length} />
      : <CompletedBankDraft draft={draft} chosen={review.chosen} />}
    <BankDraftRows entries={visibleEntries} accountId={account?.id}
      draft={draft} review={review} userId={userId} conflictTitles={conflictTitles} />
  </div>
}

function BankDraftControls({ draft, review, rowCount }: Omit<ReviewSectionProps, 'userId'> & {
  rowCount: number;
}) {
  return <>
    <div className="bank-draft__toolbar">
      <div role="status"><strong>Выбрано {review.selectedCount} из {rowCount}</strong></div>
      <div className="bank-draft__toolbar-actions">
        <ConfirmationAction review={review} label="Применить" />
        <IonButton color="danger" fill="outline" disabled={review.busy} onClick={review.requestRejection}>Отклонить</IonButton>
      </div>
    </div>
    {(review.balances.isError || review.confirm.isError) && <ConfirmationProblem review={review} />}
    {review.reject.isError && <DraftRetry message="Не удалось отклонить черновик. Загрузите актуальную версию" retry={review.refresh} />}
    <ReviewProblems draft={draft} review={review} />
  </>
}

function CompletedBankDraft({ draft, chosen }: { draft: TransactionDraft; chosen: TransactionDraftProposal[] }) {
  if (draft.status === 'rejected') return <p role="status">Пакет отклонён{draft.rejectedAt && ` · ${DATE.format(new Date(draft.rejectedAt))}`}</p>
  return <DraftOverview draft={draft} chosen={chosen} />
}

function DraftOverview({ draft, chosen }: { draft: TransactionDraft; chosen: TransactionDraftProposal[] }) {
  const applied = draft.status === 'applied'
  return <>
    {applied && <p role="status">Пакет применён{draft.appliedAt && ` · ${DATE.format(new Date(draft.appliedAt))}`}</p>}
    {draft.status === 'rejected' && <p role="status">Пакет отклонён</p>}
    {draft.source === expenseCostSource && <ExpenseCostSummary draft={draft} />}
    {draft.source === bankDraftSource && <BankDraftSelection applied={applied}
      proposals={applied ? draft.proposals.filter(p => p.status === 'applied') : chosen} />}
  </>
}

function ReviewRows(props: ReviewSectionProps) {
  const { draft, review } = props
  return <IonList aria-label="Операции пакета">
    {draft.status === 'draft' && review.hasPending && <IonListHeader className="transaction-drafts__select-all">
      <SelectAllButton review={review} />
    </IonListHeader>}
    {draft.proposals.map(proposal => <ReviewRow key={proposal.id} {...props} proposal={proposal} />)}
  </IonList>
}

function SelectAllButton({ review }: { review: ReviewControls }) {
  return <IonButton fill="clear" disabled={review.allChosen || review.busy} onClick={review.selectAll}>Выбрать все</IonButton>
}

function ReviewRow({ draft, review, proposal, userId }: ReviewSectionProps & { proposal: TransactionDraftProposal }) {
  const fifo = draft.source === expenseCostSource
  return <IonItem>
    <div className="transaction-drafts__item">
      <ProposalSelector proposal={proposal} review={review} fifo={fifo} open={draft.status === 'draft'} />
      {draft.source === 'transaction_batch' && <TransactionChangeReview proposal={proposal} />}
      {fifo && <ExpenseCostProposal proposal={proposal} />}
      {draft.source === transactionEditSource && <><EditedTextFields proposal={proposal} /><TransactionChangeReview proposal={proposal} omitFields={['Описание', 'Категория', 'Сумма']} /></>}
      {draft.status === 'draft' && <DraftRowActions proposal={proposal} bankEditable={false}
        userId={userId} busy={review.busy} save={review.saveRow} />}
    </div>
  </IonItem>
}

function ProposalSelector({ proposal, review, fifo, open }: {
  proposal: TransactionDraftProposal; review: ReviewControls; fifo: boolean; open: boolean;
}) {
  const text = <DraftProposalText proposal={proposal} fifo={fifo} conflict={review.conflicts.get(proposal.id)} />
  if (!open || proposal.status !== 'pending') return text
  return <IonCheckbox checked={review.chosenIds.includes(proposal.id)} disabled={review.busy} justify="start"
    onIonChange={event => review.toggle(proposal.id, event.detail.checked)}>{text}</IonCheckbox>
}

function staleCost(draft: TransactionDraft, review: ReviewControls) {
  if (draft.status !== 'draft' || (draft.source !== expenseCostSource && !draft.scenarioCost)) return false
  const reasons = [...draft.proposals.map(proposal => proposal.conflict), ...review.conflicts.values()]
  return reasons.some(reason => reason === 'stale_cost_basis' || reason === 'stale_transaction')
}

function ReviewProblems({ draft, review }: Pick<ReviewSectionProps, 'draft' | 'review'>) {
  return <>
    {staleCost(draft, review) && <IonButton fill="outline" disabled={review.busy}
      onClick={() => review.refreshCost.mutate()}>Пересчитать по текущим данным</IonButton>}
    {review.refreshCost.isError && <DraftRetry message="Не удалось пересчитать пакет. Загрузите актуальную версию" retry={review.refresh} />}
    {review.edit.isError && <DraftRetry message="Не удалось изменить строку. Проверьте актуальную версию пакета" retry={review.refresh} />}
  </>
}

function DraftBalancePreview({ review }: { review: ReviewControls }) {
  if (!review.selectedCount) return <p>Выберите операции для расчёта остатка.</p>
  if (review.balances.isFetching) return <p role="status">Рассчитываем остаток…</p>
  if (review.balances.isSuccess) {
    return review.balances.data.length
      ? <ProjectedBalances balances={review.balances.data} />
      : <p>Остатки по счетам не изменятся.</p>
  }
  if (review.balances.isError) return <p>Не удалось рассчитать остаток.</p>
  return null
}

function DraftConfirmation({ review }: { review: ReviewControls }) {
  return <section className="transaction-drafts__balances" aria-labelledby="draft-balances-heading">
    <h2 id="draft-balances-heading">Остаток после применения</h2>
    <DraftBalancePreview review={review} />
    {(review.balances.isError || review.confirm.isError) && <ConfirmationProblem review={review} />}
    <ConfirmationAction review={review} />
    {review.mixed && <IonButton fill="outline" color="danger" disabled={review.busy} onClick={review.requestRejection}>Отклонить пакет</IonButton>}
  </section>
}

function ConfirmationAction({ review, label = 'Применить выбранное' }: { review: ReviewControls; label?: string }) {
  return <IonButton expand="block" disabled={!review.canConfirm} onClick={review.requestConfirmation}>
    {review.confirm.isPending ? 'Применяем…' : label}
  </IonButton>
}

function ConfirmationProblem({ review }: { review: ReviewControls }) {
  return <DraftRetry message={review.conflicts.size ? 'Проверьте отмеченные конфликты в списке' : 'Не удалось проверить или применить выборку'}
    retry={review.refresh} />
}

function DraftProposalText({ proposal, conflict, fifo }: { proposal: TransactionDraftProposal; conflict?: DraftConflictReason; fifo: boolean }) {
  const tx = proposal.after ?? proposal.before
  const reason = conflict ?? proposal.conflict
  return <span className="transaction-drafts__row">
    <strong>{tx ? tx.description || TRANSACTION_TYPE_LABELS[tx.type] : 'Операция'}</strong>
    {tx && <ProposalDetails transaction={tx} before={proposal.before} showOldAmount={!fifo && !!proposal.after} />}
    {proposal.status !== 'pending' && <span>{statusTitles[proposal.status]}</span>}
    {reason && <span className="transaction-drafts__conflict">{conflictTitles[reason]}</span>}
  </span>
}

function EditedTextFields({ proposal: { before, after } }: { proposal: TransactionDraftProposal }) {
  if (!before || !after) return null
  return <div className="transaction-drafts__row">
    <ChangedText label="Описание" before={before.description} after={after.description} />
    <ChangedText label="Категория" before={categoryCaption(before)} after={categoryCaption(after)} />
  </div>
}

function categoryCaption(transaction: NonNullable<TransactionDraftProposal['after']>) {
  return transaction.categoryName ?? transaction.categoryId
}

function ChangedText({ label, before, after }: { label: string; before: string | null; after: string | null }) {
  const previous = before || '—'
  const proposed = after || '—'
  if (previous === proposed) return null
  return <span>{label} · {previous} → {proposed}</span>
}

function ProposalDetails({ transaction: tx, before, showOldAmount }: {
  transaction: NonNullable<TransactionDraftProposal['after']>; before: TransactionDraftProposal['before']; showOldAmount: boolean;
}) {
  return <span>
    {tx.date.slice(0, 10)} · {tx.accountName ?? tx.accountId} ·{' '}
    {showOldAmount && before && <>{draftMoney(before.amount, before.currency)} → </>}
    {draftMoney(tx.amount, tx.currency)}
    {tx.toAccountName && <> → {tx.toAccountName}</>}
  </span>
}

export function ProjectedBalances({ balances }: { balances: TransactionDraftBalance[] }) {
  return (
    <dl className="transaction-drafts__totals" aria-live="polite">
      {balances.map(balance => (
        <div key={balance.accountId}>
          <dt>{balance.accountName}</dt>
          <dd>{draftMoney(balance.projected, balance.currency)}</dd>
        </div>
      ))}
    </dl>
  )
}
