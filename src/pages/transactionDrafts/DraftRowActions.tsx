import { useState, type ReactNode } from 'react'
import { IonButton, IonButtons, IonHeader, IonModal, IonTitle, IonToolbar } from '@ionic/react'
import type { BankDraftRowEdit, BankRowChange, ProposalChange, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { AppContent } from '@/components/layout/AppContent'
import { BankDraftEditor } from './BankDraftEditor'
import { bankRowSelected, type BankDraftRow } from './BankDraftReview'

export type DraftRowChange = { position: number; change: BankRowChange } | { proposalId: string; change: ProposalChange }
type ActionTarget = { position: number } | { proposalId: string }
type AvailableActions = ActionTarget & { canEdit: boolean; canExclude: boolean; canRestore: boolean; restoreLabel?: string }

function statementActions(row: BankDraftRow): AvailableActions | undefined {
  if (row.status === 'applied') return undefined
  const selected = bankRowSelected(row)
  const requiresDecision = row.reasons.includes('legacy_exclusion_needs_decision')
  return {
    position: row.position, canEdit: true, canExclude: selected, canRestore: !selected || requiresDecision,
    restoreLabel: 'Включить в черновик',
  }
}

function rowActions({ row, proposal, bankEditable, readOnly }: DraftRowActionProps): AvailableActions | undefined {
  if (readOnly || proposal?.conflict === 'access_changed') return undefined
  if (row && bankEditable) return statementActions(row)
  return proposalActions(proposal)
}

function proposalActions(proposal?: TransactionDraftProposal): AvailableActions | undefined {
  if (!proposal || proposal.kind === 'review' || proposal.status === 'applied') return undefined
  return {
    canEdit: proposal.kind === 'create' && proposal.status === 'pending' && !!proposal.after,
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

function existenceChange(target: AvailableActions, excluded: boolean): DraftRowChange {
  const change = { excluded }
  return 'position' in target ? { position: target.position, change } : { proposalId: target.proposalId, change }
}

function correction(target: AvailableActions, value: BankDraftRowEdit, old?: Transaction | null): DraftRowChange {
  if ('position' in target) return { position: target.position, change: { row: value } }
  const { accountId, toAccountId, toAmount, type, signedAmount, currency, date, description, categoryId, tags,
    defaultCurrency, defaultCurrencyAmount, shares } = value
  return { proposalId: target.proposalId, change: { create: {
    accountId, toAccountId, toAmount, type, amount: Math.abs(signedAmount), currency, date: `${date}T00:00:00Z`, description,
    categoryId: categoryId === undefined && type === old?.type ? old.categoryId : categoryId,
    tags: tags ?? old?.tags.map(tag => tag.name), defaultCurrency, defaultCurrencyAmount, shares,
  } } }
}

export function DraftRowActions(props: DraftRowActionProps) {
  const { row, proposal, userId, busy, save, details, children } = props
  const target = rowActions(props)
  const dialog = useRowDialog(busy, save)
  const open = () => dialog.show(target)

  function change(excluded: boolean) {
    if (target) void save(existenceChange(target, excluded)).catch(() => undefined)
  }

  return <>
    {children ? children({ open }) : target && <div className="transaction-drafts__actions">
      <RowButtons target={target} busy={busy} edit={open} change={change} />
    </div>}
    {dialog.request && <RowDialog dialog={dialog} row={row} proposal={proposal} busy={busy} userId={userId}
      details={details} showDecisions={!!children} />}
  </>
}

function useRowDialog(busy: boolean, save: DraftRowActionProps['save']) {
  const [request, setRequest] = useState<{ target?: AvailableActions }>()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()

  function show(target?: AvailableActions) {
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

function RowDialog({ dialog, row, proposal, busy, userId, details, showDecisions }: {
  dialog: ReturnType<typeof useRowDialog>; row?: BankDraftRow; proposal?: TransactionDraftProposal;
  busy: boolean; userId: string; details: ReactNode; showDecisions: boolean;
}) {
  const { open, error, close, dismiss, submit } = dialog
  const target = dialog.request?.target
  if (!target) return <IonModal isOpen={open} onDidDismiss={dismiss}>
    <IonHeader className="entity-form-header"><IonToolbar>
      <IonButtons slot="start"><IonButton onClick={close}>Закрыть</IonButton></IonButtons>
      <IonTitle size="small">Операция из выписки</IonTitle>
    </IonToolbar></IonHeader>
    <AppContent className="transaction-form-content">{details}</AppContent>
  </IonModal>
  return <BankDraftEditor row={row} tx={proposal?.after} userId={userId} saving={busy} error={error} open={open}
    close={close} dismiss={dismiss} save={value => void submit(correction(target, value, proposal?.after))}
    details={row?.matches.length ? details : undefined} actions={showDecisions && <div className="transaction-drafts__actions">
      <RowButtons target={target} busy={busy} change={excluded => void submit(existenceChange(target, excluded))} />
    </div>} />
}

function RowButtons({ target, busy, edit, change }: { target: AvailableActions; busy: boolean; edit?: () => void; change: (excluded: boolean) => void }) {
  return <>
    {edit && target.canEdit && <IonButton fill="clear" size="small" disabled={busy} onClick={edit}>Исправить</IonButton>}
    {target.canRestore && <IonButton fill="clear" size="small" disabled={busy} onClick={() => change(false)}>{target.restoreLabel ?? 'Вернуть'}</IonButton>}
    {target.canExclude && <IonButton fill="clear" size="small" color="danger" disabled={busy} onClick={() => change(true)}>
      {'position' in target ? 'Исключить из черновика' : 'Исключить'}
    </IonButton>}
  </>
}
