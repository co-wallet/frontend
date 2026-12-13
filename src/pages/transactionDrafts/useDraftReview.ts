import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useIonAlert } from '@ionic/react'
import { isAxiosError } from 'axios'
import {
  transactionDraftsApi, type DraftConflictReason, type TransactionDraft, type TransactionDraftProposal, type TransactionDraftSelection,
} from '@/api/transactionDrafts'
import { bankReport, bankRowNeedsClarification, bankRowProposal, bankRowSelected, type BankReport } from './BankDraftReview'
import type { DraftRowChange } from './DraftRowActions'

export const draftsKey = (userId: string | undefined) => ['transaction-draft-packages', userId] as const
export const detailKey = (userId: string | undefined, id: string) => [...draftsKey(userId), 'detail', id] as const

function responseConflicts(error: unknown) {
  return isAxiosError<{ conflicts?: { position?: number; proposalId?: string; reason: DraftConflictReason }[] }>(error)
    ? error.response?.data?.conflicts ?? []
    : []
}

function useSelection(draft: TransactionDraft) {
  const [omitted, setOmitted] = useState<Set<string>>(() => new Set())
  const pending = draft.proposals.filter(p => p.status === 'pending')
  const chosen = pending.filter(p => !omitted.has(p.id))

  function toggle(id: string, checked: boolean) {
    setOmitted(previous => {
      const next = new Set(previous)
      if (checked) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return { chosen, allChosen: chosen.length === pending.length, hasPending: pending.length > 0, toggle, selectAll: () => setOmitted(new Set()) }
}

function useDraftMutations(draft: TransactionDraft, userId: string, openLatest?: (id: string) => void, onBankClosed?: () => void, scenarioIds?: string[]) {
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
      if (bankReport(draft)) onBankClosed?.()
    },
  })
  const edit = useMutation({
    mutationFn: (target: DraftRowChange) => 'position' in target
      ? transactionDraftsApi.editBankRow(draft.id, target.position, draft.version, target.change)
      : transactionDraftsApi.editProposal(draft.id, target.proposalId, { version: draft.version, ...target.change }),
    onSuccess: updatePackage,
  })
  const refreshCost = useMutation({
    mutationFn: () => (scenarioIds === undefined ? transactionDraftsApi.refreshExpenseCost(draft.id, draft.version) : transactionDraftsApi.refreshExpenseCost(draft.id, draft.version, scenarioIds)),
    onSuccess(result) {
      updatePackage(result)
      if (result.id !== draft.id) openLatest?.(result.id)
      else refresh()
    },
  })
  const reject = useMutation({
    mutationFn: () => transactionDraftsApi.reject(draft.id, draft.version),
    onSuccess(result) {
      updatePackage(result)
      onBankClosed?.()
    },
  })

  function refresh() {
    confirm.reset()
    edit.reset()
    refreshCost.reset()
    reject.reset()
    void queryClient.invalidateQueries({ queryKey: detailKey(userId, draft.id) })
  }

  return { confirm, edit, refreshCost, reject, refresh, busy: [confirm, edit, refreshCost, reject].some(mutation => mutation.isPending) }
}

function reviewSelection(draft: TransactionDraft, local: TransactionDraftProposal[], statement?: BankReport) {
  const chosenRows = statement?.rows.filter(bankRowSelected)
  const chosen = chosenRows ? chosenRows.flatMap(row => bankRowProposal(row, draft.proposals) ?? []) : local
  const chosenIds = chosen.map(proposal => proposal.id)
  return {
    chosen, chosenIds,
    selectedCount: chosenRows?.length ?? chosenIds.length,
    bankIncomplete: Boolean(chosenRows?.some(bankRowNeedsClarification)),
    request: statement ? { version: draft.version } : { version: draft.version, proposalIds: chosenIds },
  }
}

function reviewConflicts(...errors: unknown[]) {
  const conflicts = new Map<string | number, DraftConflictReason>()
  for (const { proposalId, position, reason } of errors.flatMap(responseConflicts)) {
    if (proposalId) conflicts.set(proposalId, reason)
    if (position != null) conflicts.set(position, reason)
  }
  return conflicts
}

function useDraftDialogs({ canConfirm, busy, selectedCount, bankRowCount, confirm, reject, summary }: {
  canConfirm: boolean; busy: boolean; selectedCount: number; bankRowCount?: number; summary?: string; confirm: () => void; reject: () => void;
}) {
  const [presentAlert] = useIonAlert()

  function requestConfirmation() {
    if (!canConfirm) return
    void presentAlert({
      header: 'Применить выбранные операции?',
      message: summary ?? (bankRowCount == null ? `Операций к применению: ${selectedCount}`
        : `Будет записано операций: ${selectedCount} из ${bankRowCount}. Черновик будет закрыт целиком.`),
      buttons: [
        { text: 'Отмена', role: 'cancel' },
        { text: 'Применить', handler: confirm },
      ],
    })
  }

  function requestRejection() {
    if (busy) return
    void presentAlert({
      header: 'Отклонить черновик?',
      message: 'Черновик будет закрыт без импорта операций.',
      buttons: [
        { text: 'Отмена', role: 'cancel' },
        { text: 'Отклонить', role: 'destructive', handler: reject },
      ],
    })
  }
  return { requestConfirmation, requestRejection }
}

function useDraftProjections(draft: TransactionDraft, userId: string, chosen: ReturnType<typeof reviewSelection>, bank: boolean) {
  const { request, selectedCount, bankIncomplete } = chosen
  const openSelection = draft.status === 'draft' && selectedCount > 0
  const validating = openSelection && !bankIncomplete
  const balances = useQuery({
    queryKey: [...detailKey(userId, draft.id), 'balances', request],
    queryFn: ({ signal }) => transactionDraftsApi.balances(draft.id, request, signal),
    enabled: validating,
    retry: false,
  })
  const estimate = useQuery({
    queryKey: [...detailKey(userId, draft.id), 'balance-estimate', draft.version],
    queryFn: ({ signal }) => transactionDraftsApi.estimateBalances(draft.id, draft.version, signal),
    enabled: bank && openSelection && (bankIncomplete || balances.isError),
    retry: false,
  })
  return { balances, estimate, validating }
}

export function useDraftReview(draft: TransactionDraft, userId: string, openLatest?: (id: string) => void, onBankClosed?: () => void) {
  const selection = useSelection(draft)
  const report = bankReport(draft)
  const chosen = reviewSelection(draft, selection.chosen, report)
  const { request, selectedCount } = chosen
  const mixed = draft.source === 'transaction_batch'
  const scenarioIds = draft.scenarioCost ? chosen.chosen.filter(p => !p.costRecalculation).map(p => p.id) : undefined
  const mutations = useDraftMutations(draft, userId, openLatest, onBankClosed, scenarioIds)
  const { confirm, edit, reject, busy } = mutations
  const { balances, estimate, validating } = useDraftProjections(draft, userId, chosen, !!report)
  const canConfirm = validating && balances.isSuccess && !balances.isFetching && !confirm.isError && !busy
  const dialogs = useDraftDialogs({ canConfirm, busy, selectedCount, bankRowCount: report?.rows.length,
    summary: mixed ? mixedSummary(chosen.chosen) : undefined, confirm: () => confirm.mutate(request), reject: () => reject.mutate() })

  return {
    mixed, ...mutations, ...selection, ...chosen, ...dialogs, balances, estimate, conflicts: reviewConflicts(balances.error, confirm.error), canConfirm,
    toggle(id: string, checked: boolean) { confirm.reset(); selection.toggle(id, checked) },
    selectAll() { confirm.reset(); selection.selectAll() },
    saveRow(change: DraftRowChange) { confirm.reset(); return edit.mutateAsync(change) },
  }
}

function mixedSummary(proposals: TransactionDraftProposal[]) {
  const count = (kind: string) => proposals.filter(p => p.kind === kind && !p.costRecalculation).length
  const costs = proposals.filter(p => p.costRecalculation).length
  return `Добавить: ${count('create')}. Изменить: ${count('update')}. Пересчитать FIFO: ${costs}. Удалить: ${count('delete')}.`
}
