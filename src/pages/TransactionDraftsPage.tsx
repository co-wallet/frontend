import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { IonButton, IonCheckbox, IonItem, IonLabel, IonList, IonListHeader, IonPage, useIonAlert, useIonViewWillEnter } from '@ionic/react'
import { isAxiosError } from 'axios'
import {
  transactionDraftsApi, transactionDraftsPath, type DraftConflictReason, type TransactionDraft,
  type TransactionDraftBalance, type TransactionDraftProposal, type TransactionDraftSelection,
} from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { AppContent } from '@/components/layout/AppContent'
import { PageHeader } from '@/components/layout/PageHeader'
import { TRANSACTION_TYPE_LABELS, formatCurrencyAmount } from '@/lib/transactionList'
import { useAuthStore } from '@/store/authStore'
import './TransactionDraftsPage.css'

const draftsKey = (userId: string | undefined) => ['transaction-draft-packages', userId] as const
const detailKey = (userId: string | undefined, id: string) => [...draftsKey(userId), 'detail', id] as const
const DATE = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium' })
const INTEGER = new Intl.NumberFormat('ru-RU')

const sourceTitles: Record<string, string> = {
  bank_import: 'Банковские операции',
  rate_recalculation: 'Пересчёт по курсу',
}

const conflictTitles: Record<DraftConflictReason, string> = {
  access_changed: 'Доступ к счёту изменился',
  stale_transaction: 'Транзакция уже изменена',
  invalid_proposal: 'Операцию нужно уточнить',
  not_pending: 'Строка недоступна для применения',
}

const statusTitles: Record<Exclude<TransactionDraftProposal['status'], 'pending'>, string> = {
  applied: 'Применено',
  excluded: 'Исключено',
  skipped: 'Пропущено',
  conflict: 'Конфликт',
}

export function TransactionDraftsPage() {
  const userId = useAuthStore(state => state.user?.id)
  const [page, setPage] = useState(1)
  const drafts = useQuery({
    queryKey: [...draftsKey(userId), 'list', page],
    queryFn: ({ signal }) => transactionDraftsApi.list(page, signal),
    enabled: !!userId,
  })

  return (
    <IonPage>
      <PageHeader title="Черновики" />
      <AppContent backHref="/transactions" className="transaction-drafts">
        {drafts.isPending && <p role="status">Загружаем черновики…</p>}
        {drafts.isError && <DraftRetry message="Не удалось загрузить черновики" retry={() => void drafts.refetch()} />}
        {drafts.data?.length === 0 && <p>На этой странице нет пакетов</p>}
        {!!drafts.data?.length && (
          <IonList>
            {drafts.data.map(draft => (
              <IonItem key={draft.id} routerLink={`${transactionDraftsPath}/${encodeURIComponent(draft.id)}`} detail>
                <IonLabel>
                  <h2>{sourceTitles[draft.source] ?? 'Пакет операций'}</h2>
                  <p>{DATE.format(new Date(draft.createdAt))} · {draft.status === 'applied' ? 'Применён' : 'Черновик'}</p>
                </IonLabel>
              </IonItem>
            ))}
          </IonList>
        )}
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
  const missing = isAxiosError(draft.error) && draft.error.response?.status === 404

  return (
    <IonPage>
      <PageHeader title={draft.data ? sourceTitles[draft.data.source] ?? 'Пакет операций' : 'Пакет операций'} />
      <AppContent backHref={transactionDraftsPath} className="transaction-drafts">
        {draft.isPending && <p role="status">Загружаем пакет…</p>}
        {missing ? <p role="alert">Пакет недоступен</p> : draft.isError && (
          <DraftRetry message="Не удалось загрузить пакет" retry={() => void draft.refetch()} />
        )}
        {userId && draft.data && !draft.isError && <DraftReview draft={draft.data} userId={userId} key={draft.data.id} />}
      </AppContent>
    </IonPage>
  )
}

function DraftRetry({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div>
      <p role="alert">{message}</p>
      <IonButton fill="outline" onClick={retry}>Повторить</IonButton>
    </div>
  )
}

function responseConflicts(error: unknown) {
  return isAxiosError<{ conflicts?: { proposalId: string; reason: DraftConflictReason }[] }>(error)
    ? error.response?.data?.conflicts ?? []
    : []
}

export function DraftReview({ draft, userId }: { draft: TransactionDraft; userId: string }) {
  const [omitted, setOmitted] = useState<Set<string>>(() => new Set())
  const queryClient = useQueryClient()
  const [presentAlert] = useIonAlert()
  const open = draft.status === 'draft'
  const packageKey = detailKey(userId, draft.id)
  const pending = draft.proposals.filter(p => p.status === 'pending')
  const proposalIds = pending.filter(p => !omitted.has(p.id)).map(p => p.id)
  const selection = { version: draft.version, proposalIds }
  const balances = useQuery({
    queryKey: [...packageKey, 'balances', selection],
    queryFn: ({ signal }) => transactionDraftsApi.balances(draft.id, selection, signal),
    enabled: open && proposalIds.length > 0,
    retry: false,
  })
  const confirm = useMutation({
    mutationFn: (selected: TransactionDraftSelection) => transactionDraftsApi.confirm(draft.id, selected),
    onSuccess(result) {
      queryClient.setQueryData(packageKey, result)
      for (const key of [[...draftsKey(userId), 'list'], ['transactions'], ['accounts'], ['analytics'], ['tags']]) {
        void queryClient.invalidateQueries({ queryKey: key })
      }
    },
  })
  const conflicts = new Map([...responseConflicts(balances.error), ...responseConflicts(confirm.error)]
    .map(({ proposalId, reason }) => [proposalId, reason]))
  const hasSelection = proposalIds.length > 0
  const canConfirm = open && hasSelection && balances.isSuccess && !balances.isFetching && !confirm.isPending

  function toggle(id: string, checked: boolean) {
    confirm.reset()
    setOmitted(previous => {
      const next = new Set(previous)
      if (checked) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function requestConfirmation() {
    if (!canConfirm) return
    void presentAlert({
      header: 'Применить выбранные операции?',
      message: `Операций к применению: ${proposalIds.length}`,
      buttons: [
        { text: 'Отмена', role: 'cancel' },
        { text: 'Применить', handler: () => confirm.mutate(selection) },
      ],
    })
  }

  function refresh() {
    confirm.reset()
    void queryClient.invalidateQueries({ queryKey: packageKey })
  }

  return (
    <div className="transaction-drafts__review">
      {!open && <p role="status">Пакет применён</p>}
      <IonList aria-label="Операции пакета">
        {open && pending.length > 0 && (
          <IonListHeader className="transaction-drafts__select-all">
            <IonButton
              fill="clear"
              disabled={proposalIds.length === pending.length || confirm.isPending}
              onClick={() => {
                confirm.reset()
                setOmitted(new Set())
              }}
            >
              Выбрать все
            </IonButton>
          </IonListHeader>
        )}
        {draft.proposals.map(proposal => (
          <IonItem key={proposal.id}>
            {open && proposal.status === 'pending' ? (
              <IonCheckbox
                checked={!omitted.has(proposal.id)} disabled={confirm.isPending} justify="start"
                onIonChange={event => toggle(proposal.id, event.detail.checked)}
              >
                <DraftProposalText proposal={proposal} conflict={conflicts.get(proposal.id)} />
              </IonCheckbox>
            ) : <IonLabel><DraftProposalText proposal={proposal} /></IonLabel>}
          </IonItem>
        ))}
      </IonList>
      {open && (
        <section className="transaction-drafts__balances" aria-labelledby="draft-balances-heading">
          <h2 id="draft-balances-heading">Остаток после применения</h2>
          {!hasSelection && <p>Выберите операции для расчёта остатка.</p>}
          {hasSelection && balances.isFetching && <p role="status">Рассчитываем остаток…</p>}
          {hasSelection && !balances.isFetching && balances.isSuccess && <ProjectedBalances balances={balances.data} />}
          {(balances.isError || confirm.isError) && (
            <DraftRetry
              message={conflicts.size ? 'Проверьте отмеченные конфликты в списке' : 'Не удалось проверить или применить выборку'}
              retry={refresh}
            />
          )}
          <IonButton expand="block" disabled={!canConfirm} onClick={requestConfirmation}>
            {confirm.isPending ? 'Применяем…' : 'Применить выбранное'}
          </IonButton>
        </section>
      )}
    </div>
  )
}

function DraftProposalText({ proposal, conflict }: { proposal: TransactionDraftProposal; conflict?: DraftConflictReason }) {
  const tx = proposal.after ?? proposal.before
  const reason = conflict ?? proposal.conflict
  return (
    <span className="transaction-drafts__row">
      <strong>{tx ? tx.description || TRANSACTION_TYPE_LABELS[tx.type] : 'Операция'}</strong>
      {tx && (
        <span>
          {tx.date.slice(0, 10)} · {tx.accountName ?? tx.accountId} ·{' '}
          {proposal.before && proposal.after && <>{draftAmount(proposal.before)} → </>}
          {draftAmount(tx)}
          {tx.toAccountName && <> → {tx.toAccountName}</>}
        </span>
      )}
      {reason ? <span className="transaction-drafts__conflict">{conflictTitles[reason]}</span>
        : proposal.status !== 'pending' && <span>{statusTitles[proposal.status]}</span>}
    </span>
  )
}

function draftAmount(tx: Transaction) {
  return formatCurrencyAmount(tx.amount, tx.currency)
}

function exactBalance(value: string, currency: string) {
  const [whole, fraction] = value.replace(/^-/, '').split('.')
  const decimals = fraction?.replace(/0+$/, '')
  return `${value.startsWith('-') ? '−' : ''}${INTEGER.format(BigInt(whole))}${decimals ? `,${decimals.padEnd(2, '0')}` : ''} ${currency}`
}

export function ProjectedBalances({ balances }: { balances: TransactionDraftBalance[] }) {
  return (
    <dl className="transaction-drafts__totals" aria-live="polite">
      {balances.map(balance => (
        <div key={balance.accountId}>
          <dt>{balance.accountName}</dt>
          <dd>{exactBalance(balance.projected, balance.currency)}</dd>
        </div>
      ))}
    </dl>
  )
}
