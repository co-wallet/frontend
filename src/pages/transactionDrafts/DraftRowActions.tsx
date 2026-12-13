import { useState, type ReactNode } from 'react'
import { IonButton, IonButtons, IonHeader, IonModal, IonTitle, IonToolbar } from '@ionic/react'
import type { BankDraftRowEdit, BankRowChange, ProposalChange, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { AppContent } from '@/components/layout/AppContent'
import { BankDraftEditor } from './BankDraftEditor'
import type { BankDraftRow } from './BankDraftReview'

export type DraftRowChange = { position: number; change: BankRowChange } | { proposalId: string; change: ProposalChange }
type ProposalActions = { proposalId: string; kind: TransactionDraftProposal['kind']; canEdit: boolean; canExclude: boolean; canRestore: boolean }
type RowTarget = { position: number; canEdit: true } | ProposalActions

function rowActions({ row, proposal, bankEditable, readOnly }: DraftRowActionProps): RowTarget | undefined {
  if (readOnly || proposal?.conflict === 'access_changed') return undefined
  if (row && bankEditable) return row.status === 'applied' ? undefined : { position: row.position, canEdit: true }
  return proposalActions(proposal)
}

function proposalActions(proposal?: TransactionDraftProposal): ProposalActions | undefined {
  if (!proposal || proposal.status === 'applied') return undefined
  return {
    kind: proposal.kind, canEdit: proposal.kind !== 'delete' && !!(proposal.after ?? proposal.before),
    canExclude: proposal.status !== 'excluded', canRestore: proposal.status === 'excluded', proposalId: proposal.id,
  }
}

type DraftRowActionProps = {
  row?: BankDraftRow; proposal?: TransactionDraftProposal; bankEditable: boolean; userId: string; busy: boolean;
  save: (request: DraftRowChange) => Promise<unknown>;
  readOnly?: boolean;
  details?: ReactNode;
  children?: (controls: { open: () => void }) => ReactNode;
}

function correction(target: RowTarget, value: BankDraftRowEdit, old?: Transaction | null): DraftRowChange {
  if ('position' in target) return { position: target.position, change: { row: value } }
  const { accountId, toAccountId, toAmount, type, signedAmount, currency, date, description, categoryId, tags,
    defaultCurrency, defaultCurrencyAmount, shares } = value
  const fields = {
    accountId, toAccountId, toAmount, type, amount: Math.abs(signedAmount), currency, date: `${date}T00:00:00Z`, description,
    categoryId: categoryId === undefined && type === old?.type ? old.categoryId : categoryId,
    tags: tags ?? old?.tags.map(tag => tag.name), defaultCurrency, defaultCurrencyAmount, shares,
  }
  if (target.kind === 'create') return { proposalId: target.proposalId, change: { create: fields } }
  const update = { ...fields, exchangeRate: value.exchangeRate }
  const clearFields = (['toAccountId', 'toAmount', 'categoryId', 'defaultCurrency', 'defaultCurrencyAmount', 'exchangeRate'] as const)
    .filter(key => update[key] == null)
  return { proposalId: target.proposalId, change: { update: { ...update, categoryId: update.categoryId ?? undefined, clearFields } } }
}

export function DraftRowActions(props: DraftRowActionProps) {
  const { row, proposal, userId, busy, save, details, children } = props
  const target = rowActions(props)
  const dialog = useRowDialog(busy, save)
  const open = () => dialog.show(target)

  return <>
    {children ? children({ open }) : target && 'proposalId' in target && <div className="transaction-drafts__actions">
      <ProposalButtons target={target} busy={busy} edit={open}
        change={excluded => void save({ proposalId: target.proposalId, change: { excluded } }).catch(() => undefined)} />
    </div>}
    {dialog.request && <RowDialog dialog={dialog} row={row} proposal={proposal} busy={busy} userId={userId}
      details={details} />}
  </>
}

function useRowDialog(busy: boolean, save: DraftRowActionProps['save']) {
  const [request, setRequest] = useState<{ target?: RowTarget }>()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()

  function show(target?: RowTarget) {
    if (busy) return
    setRequest({ target: target?.canEdit ? target : undefined })
    setOpen(true)
  }

  function dismiss() {
    setOpen(false)
    setRequest(undefined)
    setError(undefined)
  }

  async function submit(change: DraftRowChange) {
    setError(undefined)
    try {
      await save(change)
      setOpen(false)
    } catch {
      setError('Не удалось сохранить строку. Проверьте данные или загрузите актуальный пакет.')
    }
  }

  return { request, open, error, show, dismiss, submit, close: () => setOpen(false) }
}

function RowDialog({ dialog, row, proposal, busy, userId, details }: {
  dialog: ReturnType<typeof useRowDialog>; row?: BankDraftRow; proposal?: TransactionDraftProposal;
  busy: boolean; userId: string; details: ReactNode;
}) {
  const { open, error, close, dismiss, submit } = dialog
  const target = dialog.request?.target
  const record = proposal?.after ?? proposal?.before
  if (!target) return <IonModal isOpen={open} onDidDismiss={dismiss}>
    <IonHeader className="entity-form-header"><IonToolbar>
      <IonButtons slot="start"><IonButton onClick={close}>Закрыть</IonButton></IonButtons>
      <IonTitle size="small">Операция черновика</IonTitle>
    </IonToolbar></IonHeader>
    <AppContent className="transaction-form-content">{details}</AppContent>
  </IonModal>
  return <BankDraftEditor row={row} tx={record} userId={userId} saving={busy} error={error} open={open}
    close={close} dismiss={dismiss} save={value => void submit(correction(target, value, record))}
    details={proposal || row?.matches.length ? details : undefined} />
}

function ProposalButtons({ target, busy, edit, change }: { target: ProposalActions; busy: boolean; edit: () => void; change: (excluded: boolean) => void }) {
  return <>
    {target.canEdit && <IonButton fill="clear" size="small" disabled={busy} onClick={edit}>Исправить</IonButton>}
    {target.canRestore && <IonButton fill="clear" size="small" disabled={busy} onClick={() => change(false)}>Вернуть</IonButton>}
    {target.canExclude && <IonButton fill="clear" size="small" color="danger" disabled={busy} onClick={() => change(true)}>Исключить</IonButton>}
  </>
}
