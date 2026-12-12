import { IonButton, IonButtons, IonHeader, IonIcon, IonList, IonModal, IonTitle, IonToolbar } from '@ionic/react'
import { useQuery } from '@tanstack/react-query'
import { copyOutline } from 'ionicons/icons'
import { useState } from 'react'
import { transactionDraftsApi, type SavedBankImportMatch } from '@/api/transactionDrafts'
import type { Category } from '@/api/categories'
import { AppContent } from '@/components/layout/AppContent'
import { TransactionListItem } from '@/components/TransactionItem'
import { formatTransactionAmount, formatTransactionDate, TRANSACTION_TYPE_LABELS } from '@/lib/transactionList'
import { bankMatchReason, type BankDraftEntry } from './BankDraftReview'
import { detailKey } from './useDraftReview'

type MatchButtonProps = {
  packageId: string; version: number; userId: string; entry: BankDraftEntry;
  title: string; meta: string; amount?: string; category?: Category; categories: Map<string, Category>;
}

export function BankSavedMatchButton(props: MatchButtonProps) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  return <>
    <IonButton className="bank-draft__saved-match-button" fill="clear" aria-label={`Сверить с операцией на счёте: ${props.title}`}
      title="Сверить с операцией на счёте" onClick={() => setOpen(true)}>
      <IonIcon icon={copyOutline} slot="icon-only" aria-hidden="true" />
    </IonButton>
    <IonModal isOpen={open} onDidDismiss={close} aria-label="Сверка операций">
      <IonHeader className="entity-form-header">
        <IonToolbar>
          <IonButtons slot="start"><IonButton onClick={close}>Закрыть</IonButton></IonButtons>
          <IonTitle size="small">Сверка операций</IonTitle>
        </IonToolbar>
      </IonHeader>
      <AppContent className="transaction-form-content">
        {open && <BankSavedMatchDetails {...props} />}
      </AppContent>
    </IonModal>
  </>
}

function BankSavedMatchDetails({ packageId, version, userId, entry, title, meta, amount, category, categories }: MatchButtonProps) {
  const date = entry.facts.date?.slice(0, 10)
  return <div className="bank-match-comparison">
    <section>
      <h2>Из выписки</h2>
      <IonList><TransactionListItem type={entry.facts.type} category={category} title={title} amount={amount}
        meta={[date && formatTransactionDate(date), meta].filter(Boolean).join(' · ')} /></IonList>
    </section>
    <section>
      <h2>Операция на счёте</h2>
      <SavedMatches packageId={packageId} version={version} userId={userId} position={entry.row.position} categories={categories} />
    </section>
  </div>
}

function SavedMatches({ packageId, version, userId, position, categories }:
  Pick<MatchButtonProps, 'packageId' | 'version' | 'userId' | 'categories'> & { position: number }) {
  const matches = useQuery({
    queryKey: [...detailKey(userId, packageId), 'saved-matches', version, position],
    queryFn: ({ signal }) => transactionDraftsApi.savedBankMatches(packageId, position, signal),
    retry: false,
  })
  if (matches.isPending) return <p role="status">Ищем совпадения…</p>
  if (matches.isError) return <div>
    <p role="alert">Не удалось загрузить совпадения.</p>
    <IonButton fill="clear" onClick={() => void matches.refetch()}>Повторить</IonButton>
  </div>
  if (!matches.data.length) return <p>Сохранённое совпадение больше не найдено.</p>
  return matches.data.map(match => <SavedMatchRow key={match.transaction.id} match={match}
    category={categories.get(match.transaction.categoryId ?? '')} />)
}

function SavedMatchRow({ match, category }: { match: SavedBankImportMatch; category?: Category }) {
  const tx = match.transaction
  const title = tx.description?.trim() || tx.categoryName || TRANSACTION_TYPE_LABELS[tx.type]
  const accounts = [tx.accountName, tx.toAccountName].filter(Boolean).join(' → ')
  const meta = [formatTransactionDate(tx.date.slice(0, 10)), accounts, tx.categoryName].filter(Boolean).join(' · ')
  return <div>
    <IonList><TransactionListItem type={tx.type} category={category} title={title} meta={meta}
      amount={formatTransactionAmount(tx.amount, tx.currency, tx.type)} /></IonList>
    <p>{bankMatchReason(match.reason)}</p>
  </div>
}
