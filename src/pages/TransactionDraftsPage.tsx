import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { IonButton, IonItem, IonLabel, IonList, IonPage, useIonRouter, useIonViewWillEnter } from '@ionic/react'
import { isAxiosError } from 'axios'
import {
  transactionDraftHistoryPath, transactionDraftsApi, transactionDraftsPath, type DraftConflictReason, type TransactionDraft,
  type TransactionDraftBalance, type TransactionDraftProposal, type TransactionDraftSummary,
} from '@/api/transactionDrafts'
import { AppContent } from '@/components/layout/AppContent'
import { PageHeader } from '@/components/layout/PageHeader'
import { useAuthStore } from '@/store/authStore'
import { BankDraftAccountPicker, BankDraftAccountSummary, useBankDraftScope } from './transactionDrafts/BankDraftAccountSummary'
import { BankDraftSelection, bankDraftEntries, bankDraftSource, bankReport, bankRowFacts, type BankDraftEntry, type BankReport } from './transactionDrafts/BankDraftReview'
import { BankDraftRows } from './transactionDrafts/BankDraftRows'
import { expenseCostSource } from './transactionDrafts/ExpenseCostReview'
import { DraftProposalRows } from './transactionDrafts/DraftProposalRows'
import { draftMoney } from './transactionDrafts/draftMoney'
import { detailKey, draftsKey, useDraftReview } from './transactionDrafts/useDraftReview'
import './TransactionDraftsPage.css'

const DATE = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' })
const transactionEditSource = 'transaction_edit'

const sourceTitles: Record<string, string> = {
  bank_import: 'Банковские операции',
  rate_recalculation: 'Пересчёт по курсу',
  [transactionEditSource]: 'Правка транзакции',
  [expenseCostSource]: 'Правка транзакций',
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
  return <div className="transaction-drafts__review bank-draft">
    <DraftOverview draft={draft} chosen={review.chosen} />
    <ProposalDraftList draft={draft} userId={userId} review={review} />
    <ReviewProblems draft={draft} review={review} />

  </div>
}


function proposalEntries(draft: TransactionDraft, review: ReviewControls): BankDraftEntry[] {
  return draft.proposals.map((proposal, index) => {
    const row = { position: index + 1, status: 'selected' as const, selected: review.chosenIds.includes(proposal.id), reasons: [], matches: [] }
    return { row, proposal, facts: bankRowFacts(undefined, proposal.after ?? proposal.before) }
  })
}
function summaryEntries(entries: BankDraftEntry[]) {
  const result = new Map<string, BankDraftEntry>()
  for (const entry of entries) {
    if (entry.row.selected && entry.proposal?.after) result.set(entry.proposal.after.id || entry.proposal.id, entry)
  }
  return [...result.values()]
}
function ProposalDraftList({ draft, review, userId }: ReviewSectionProps) {
  const entries = proposalEntries(draft, review)
  const { accounts, multiple, account, accountEntries, visibleEntries, setScope } = useBankDraftScope(entries, draft.status === 'draft')
  const visible = { ...draft, proposals: visibleEntries.flatMap(entry => entry.proposal ?? []) }
  return <>
    {multiple && <BankDraftAccountPicker accounts={accounts} account={account} onChange={setScope} />}
    {draft.status === 'draft' && <BankDraftAccountSummary account={account} entries={summaryEntries(account ? accountEntries : entries)}
      balances={review.balances.isSuccess ? review.balances.data : []} userId={userId} estimated={false} />}
    {draft.status === 'draft' && <BankDraftControls draft={draft} review={review} rowCount={entries.length} />}
    <DraftProposalRows draft={visible} userId={userId} review={review} accountId={account?.id} conflictTitles={conflictTitles} />
  </>
}
function BankDraftPackage({ draft, review, userId, report }: ReviewSectionProps & { report: BankReport }) {
  const open = draft.status === 'draft'
  const entries = bankDraftEntries(report.rows, draft.proposals)
  const { accounts, multiple, account, accountEntries, visibleEntries, setScope } = useBankDraftScope(entries, open)

  return <div className="transaction-drafts__review bank-draft">
    {multiple && <BankDraftAccountPicker accounts={accounts} account={account} onChange={setScope} />}
    {draft.status === 'draft' && <BankDraftAccountSummary account={account} entries={account ? accountEntries : entries} userId={userId}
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
      <div className="draft-selection-count" role="status"><strong>Выбрано {review.selectedCount} из {rowCount}</strong>
        {!bankReport(draft) && review.hasPending && !review.allChosen && <SelectAllButton review={review} />}
      </div>
      <div className="bank-draft__toolbar-actions">
        <ConfirmationAction review={review} label="Применить" />
        {(bankReport(draft) || review.mixed) && <IonButton color="danger" fill="outline" disabled={review.busy} onClick={review.requestRejection}>Отклонить</IonButton>}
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
    {draft.source === bankDraftSource && <BankDraftSelection applied={applied}
      proposals={applied ? draft.proposals.filter(p => p.status === 'applied') : chosen} />}
  </>
}

function SelectAllButton({ review }: { review: ReviewControls }) {
  return <IonButton fill="clear" disabled={review.allChosen || review.busy} onClick={review.selectAll}>Выбрать все</IonButton>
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

function ConfirmationAction({ review, label = 'Применить выбранное' }: { review: ReviewControls; label?: string }) {
  return <IonButton expand="block" disabled={!review.canConfirm} onClick={review.requestConfirmation}>
    {review.confirm.isPending ? 'Применяем…' : label}
  </IonButton>
}

function ConfirmationProblem({ review }: { review: ReviewControls }) {
  return <DraftRetry message={review.conflicts.size ? 'Проверьте отмеченные конфликты в списке' : 'Не удалось проверить или применить выборку'}
    retry={review.refresh} />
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
