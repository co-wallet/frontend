import { useState } from 'react'
import { IonButton } from '@ionic/react'
import type { BankDraftRowEdit, BankRowChange, ProposalChange, TransactionDraftProposal } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { BankDraftEditor } from './BankDraftEditor'
import type { BankDraftRow } from './BankDraftReview'

export type DraftRowChange = { position: number; change: BankRowChange } | { proposalId: string; change: ProposalChange }
type ActionTarget = { position: number } | { proposalId: string }
type AvailableActions = ActionTarget & { canEdit: boolean; excluded: boolean }

function statementActions(row: BankDraftRow): AvailableActions | undefined {
  if (row.status === 'already_accounted') return undefined
  if (row.status === 'excluded' && !row.reasons.includes('excluded_by_user')) return undefined
  return { canEdit: row.status !== 'excluded', excluded: row.status === 'excluded', position: row.position }
}

function rowActions(row: BankDraftRow | undefined, proposal: TransactionDraftProposal | undefined, bankEditable: boolean): AvailableActions | undefined {
  if (proposal?.conflict === 'access_changed') return undefined
  if (row && bankEditable) return statementActions(row)
  if (!proposal || proposal.kind === 'review') return undefined
  return {
    canEdit: proposal.kind === 'create' && proposal.status === 'pending' && !!proposal.after,
    excluded: proposal.status === 'excluded', proposalId: proposal.id,
  }
}

type DraftRowActionProps = {
  row?: BankDraftRow; proposal?: TransactionDraftProposal; bankEditable: boolean; userId: string; busy: boolean;
  save: (request: DraftRowChange) => Promise<unknown>;
}

function existenceChange(target: AvailableActions): DraftRowChange {
  const change = { excluded: !target.excluded }
  return 'position' in target ? { position: target.position, change } : { proposalId: target.proposalId, change }
}

function correction(target: AvailableActions, value: BankDraftRowEdit, old?: Transaction | null): DraftRowChange {
  if ('position' in target) return { position: target.position, change: { row: value } }
  const { accountId, toAccountId, toAmount, type, signedAmount, currency, date, description } = value
  return { proposalId: target.proposalId, change: { create: {
    accountId, toAccountId, toAmount, type, amount: Math.abs(signedAmount), currency, date: `${date}T00:00:00Z`, description,
    categoryId: type === old?.type ? old.categoryId : undefined, tags: old?.tags.map(tag => tag.name),
  } } }
}

export function DraftRowActions({ row, proposal, bankEditable, userId, busy, save }: DraftRowActionProps) {
  const target = rowActions(row, proposal, bankEditable)
  const [editor, setEditor] = useState<AvailableActions>()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()

  function openEditor(current: AvailableActions) {
    setEditor(current)
    setOpen(true)
  }

  function dismissEditor() {
    setOpen(false)
    setEditor(undefined)
    setError(undefined)
  }

  async function saveCorrection(current: AvailableActions, value: BankDraftRowEdit) {
    setError(undefined)
    try {
      await save(correction(current, value, proposal?.after))
      setOpen(false)
    } catch {
      setError('Не удалось сохранить строку. Проверьте данные или загрузите актуальный пакет.')
    }
  }

  return <div className="transaction-drafts__actions">
    {target && <RowButtons target={target} busy={busy} edit={() => openEditor(target)} change={() => void save(existenceChange(target)).catch(() => undefined)} />}
    {editor && <BankDraftEditor row={row} tx={proposal?.after} userId={userId} saving={busy} error={error} open={open}
      close={() => setOpen(false)} dismiss={dismissEditor} save={value => void saveCorrection(editor, value)} />}
  </div>
}

function RowButtons({ target, busy, edit, change }: { target: AvailableActions; busy: boolean; edit: () => void; change: () => void }) {
  return <>
    {target.canEdit && <IonButton fill="clear" size="small" disabled={busy} onClick={edit}>Исправить</IonButton>}
    <IonButton fill="clear" size="small" color={target.excluded ? 'primary' : 'danger'} disabled={busy} onClick={change}>
      {target.excluded ? 'Вернуть' : 'Исключить'}
    </IonButton>
  </>
}
