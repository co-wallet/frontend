import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useIonAlert } from '@ionic/react'
import { isAxiosError } from 'axios'
import { transactionDraftsApi, type DraftConflictReason, type TransactionDraft, type TransactionDraftSelection } from '@/api/transactionDrafts'
import { bankReport, bankRowProposal } from './BankDraftReview'
import type { DraftRowChange } from './DraftRowActions'

export const draftsKey = (userId: string | undefined) => ['transaction-draft-packages', userId] as const
export const detailKey = (userId: string | undefined, id: string) => [...draftsKey(userId), 'detail', id] as const

function responseConflicts(error: unknown) {
  return isAxiosError<{ conflicts?: { proposalId: string; reason: DraftConflictReason }[] }>(error)
    ? error.response?.data?.conflicts ?? []
    : []
}

function useSelection(draft: TransactionDraft) {
  const [omitted, setOmitted] = useState<Set<string>>(() => new Set())
  const report = bankReport(draft)
  const statementRows = new Map(report?.rows.map(row => [bankRowProposal(row, draft.proposals)?.id, String(row.position)]))
  const keyFor = (id: string) => statementRows.get(id) ?? id
  const pending = draft.proposals.filter(p => p.status === 'pending')
  const chosen = pending.filter(p => !omitted.has(keyFor(p.id)))

  function toggle(id: string, checked: boolean) {
    setOmitted(previous => {
      const next = new Set(previous)
      if (checked) next.delete(keyFor(id))
      else next.add(keyFor(id))
      return next
    })
  }

  return { chosen, allChosen: chosen.length === pending.length, hasPending: pending.length > 0, toggle, selectAll: () => setOmitted(new Set()) }
}

function useDraftMutations(draft: TransactionDraft, userId: string, openLatest?: (id: string) => void) {
  const queryClient = useQueryClient()

  function updatePackage(result: TransactionDraft) {
    queryClient.setQueryData(detailKey(userId, result.id), result)
    void queryClient.invalidateQueries({ queryKey: [...draftsKey(userId), 'list'] })
  }

  const confirm = useMutation({
    mutationFn: (selected: TransactionDraftSelection) => transactionDraftsApi.confirm(draft.id, selected),
    onSuccess(result) {
      updatePackage(result)
      for (const key of [['transactions'], ['accounts'], ['analytics'], ['tags']]) {
        void queryClient.invalidateQueries({ queryKey: key })
      }
    },
  })
  const edit = useMutation({
    mutationFn: (target: DraftRowChange) => 'position' in target
      ? transactionDraftsApi.editBankRow(draft.id, target.position, draft.version, target.change)
      : transactionDraftsApi.editProposal(draft.id, target.proposalId, { version: draft.version, ...target.change }),
    onSuccess: updatePackage,
  })
  const refreshCost = useMutation({
    mutationFn: () => transactionDraftsApi.refreshExpenseCost(draft.id, draft.version),
    onSuccess(result) {
      updatePackage(result)
      if (result.id !== draft.id) openLatest?.(result.id)
      else refresh()
    },
  })

  function refresh() {
    confirm.reset()
    edit.reset()
    refreshCost.reset()
    void queryClient.invalidateQueries({ queryKey: detailKey(userId, draft.id) })
  }

  return { confirm, edit, refreshCost, refresh, busy: confirm.isPending || edit.isPending || refreshCost.isPending }
}

export function useDraftReview(draft: TransactionDraft, userId: string, openLatest?: (id: string) => void) {
  const selection = useSelection(draft)
  const mutations = useDraftMutations(draft, userId, openLatest)
  const { confirm, edit, busy } = mutations
  const [presentAlert] = useIonAlert()
  const chosenIds = selection.chosen.map(p => p.id)
  const request = { version: draft.version, proposalIds: chosenIds }
  const balances = useQuery({
    queryKey: [...detailKey(userId, draft.id), 'balances', request],
    queryFn: ({ signal }) => transactionDraftsApi.balances(draft.id, request, signal),
    enabled: draft.status === 'draft' && chosenIds.length > 0,
    retry: false,
  })
  const conflicts = new Map([...responseConflicts(balances.error), ...responseConflicts(confirm.error)]
    .map(({ proposalId, reason }) => [proposalId, reason]))
  const canConfirm = balances.isSuccess && !balances.isFetching && !confirm.isError && !busy

  function requestConfirmation() {
    if (!canConfirm) return
    void presentAlert({
      header: 'Применить выбранные операции?',
      message: `Операций к применению: ${chosenIds.length}`,
      buttons: [
        { text: 'Отмена', role: 'cancel' },
        { text: 'Применить', handler: () => confirm.mutate(request) },
      ],
    })
  }

  return {
    ...mutations, ...selection, chosenIds, balances, conflicts, canConfirm, requestConfirmation,
    toggle(id: string, checked: boolean) { confirm.reset(); selection.toggle(id, checked) },
    selectAll() { confirm.reset(); selection.selectAll() },
    saveRow(change: DraftRowChange) { confirm.reset(); return edit.mutateAsync(change) },
  }
}
