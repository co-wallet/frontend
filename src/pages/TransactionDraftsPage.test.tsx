import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TransactionDraft, TransactionDraftSelection, TransactionDraftSummary } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { DraftReview, ProjectedBalances, TransactionDraftPage, TransactionDraftsPage } from './TransactionDraftsPage'

const fixture = vi.hoisted(() => ({
  omitted: new Set<string>(),
  queryError: null as unknown,
  queryEnabled: false,
  selection: { version: 0, proposalIds: [] } as TransactionDraftSelection,
  toggle: undefined as ((event: { detail: { checked: boolean } }) => void) | undefined,
  selectAll: undefined as (() => void) | undefined,
  actions: new Map<string, () => void>(),
  submitted: vi.fn(),
  edited: vi.fn(),
  alert: vi.fn(),
  package: undefined as TransactionDraft | undefined,
  history: undefined as TransactionDraftSummary[] | undefined,
  loadError: null as unknown,
  invalidate: vi.fn(),
  value: vi.fn(),
  bankEdit: vi.fn(),
  refreshCost: vi.fn(),
  confirm: vi.fn(),
  runMutation: false,
  pendingMutation: undefined as Promise<unknown> | undefined,
  mutationIndex: 0,
  busyMutation: -1,
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: (initial: unknown) => typeof initial === 'function' && initial() instanceof Set
    ? [fixture.omitted, (update: Set<string> | ((value: Set<string>) => Set<string>)) => {
    fixture.omitted = typeof update === 'function' ? update(fixture.omitted) : update
  }] : react.useState(initial) }
})
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: fixture.invalidate, setQueryData: fixture.value }),
  useQuery: ({ queryKey, enabled }: { queryKey: unknown[]; enabled: boolean }) => {
    if (queryKey.length === 4) {
      const data = queryKey[2] === 'list' ? fixture.history : fixture.package
      return { data, isPending: !data && !fixture.loadError, isError: !!fixture.loadError, error: fixture.loadError }
    }
    fixture.selection = queryKey[queryKey.length - 1] as TransactionDraftSelection
    fixture.queryEnabled = enabled
    const projected = fixture.selection.proposalIds.includes('refund') ? '9000' : '8800'
    return {
      data: [{ accountId: 'a', currency: 'RUB', accountName: 'Карта', projected }],
      isSuccess: enabled && !fixture.queryError, isError: !!fixture.queryError, error: fixture.queryError,
    }
  },
  useMutation: ({ mutationFn, onSuccess }: { mutationFn: (input: unknown) => unknown; onSuccess?: (value: unknown) => void }) => {
    const isPending = fixture.mutationIndex++ % 3 === fixture.busyMutation
    return {
      isPending, reset: vi.fn(), mutate: (input: unknown) => {
        fixture.submitted(input)
        if (fixture.runMutation) fixture.pendingMutation = Promise.resolve(mutationFn(input)).then(onSuccess)
      }, mutateAsync: (input: unknown) => {
        fixture.edited(input)
        return Promise.resolve(mutationFn(input))
      },
    }
  },
}))
vi.mock('@/api/transactionDrafts', async importOriginal => {
  const api = await importOriginal<typeof import('@/api/transactionDrafts')>()
  return { ...api, transactionDraftsApi: { ...api.transactionDraftsApi, editBankRow: fixture.bankEdit, editProposal: fixture.bankEdit,
    refreshExpenseCost: fixture.refreshCost, confirm: fixture.confirm,
  } }
})
vi.mock('@ionic/react', () => ({
  useIonAlert: () => [fixture.alert],
  useIonRouter: () => ({ push: vi.fn() }),
  useIonViewWillEnter: () => {},
  IonPage: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonListHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonItem: ({ children, routerLink }: { children: ReactNode; routerLink?: string }) => routerLink ? <a href={routerLink}>{children}</a> : <div>{children}</div>,
  IonButton: ({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick?: () => void }) => {
    if (children === 'Выбрать все') fixture.selectAll = disabled ? undefined : onClick
    if (typeof children === 'string' && !disabled && onClick) fixture.actions.set(children, onClick)
    return <button disabled={disabled}>{children}</button>
  },
  IonCheckbox: ({ children, onIonChange }: {
    children: ReactNode
    onIonChange: (event: { detail: { checked: boolean } }) => void
  }) => {
    fixture.toggle = onIonChange
    return <div>{children}</div>
  },
}))
vi.mock('@/components/layout/AppContent', () => ({ AppContent: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock('@/store/authStore', () => ({ useAuthStore: (select: (state: unknown) => unknown) => select({ user: { id: 'user' } }) }))
vi.mock('react-router-dom', () => ({ useParams: () => ({ packageID: 'package' }) }))

const draft: TransactionDraft = {
  id: 'package', source: 'bank_import', status: 'draft', version: 2, createdAt: '2026-12-10',
  proposals: [
    { id: 'payment', kind: 'create', status: 'pending', before: null, after: null },
    { id: 'refund', kind: 'create', status: 'pending', before: null, after: null },
    { id: 'excluded', kind: 'create', status: 'excluded', before: null, after: null },
  ],
}
const render = (value = draft) => renderToStaticMarkup(<DraftReview draft={value} userId="user" />)
const readable = (html: string) => html.replace(/[\u00a0\u202f]/g, ' ')

beforeEach(() => {
  fixture.omitted = new Set()
  fixture.queryError = null
  fixture.toggle = undefined
  fixture.selectAll = undefined
  fixture.actions.clear()
  fixture.submitted.mockClear()
  fixture.edited.mockClear()
  fixture.bankEdit.mockClear()
  fixture.refreshCost.mockReset()
  fixture.confirm.mockReset()
  fixture.invalidate.mockClear()
  fixture.value.mockClear()
  fixture.alert.mockClear()
  fixture.package = undefined
  fixture.history = undefined
  fixture.loadError = null
  fixture.runMutation = false
  fixture.pendingMutation = undefined
  fixture.mutationIndex = 0
  fixture.busyMutation = -1
})

describe('Single transaction edit review', () => {
  const before = {
    type: 'expense', date: '2026-12-08', accountId: 'card', accountName: 'Карта', currency: 'RUB', amount: 120,
    categoryId: 'grocery', categoryName: 'Продукты', description: 'Супермаркет',
  } as Transaction
  const edit: TransactionDraft = {
    ...draft, source: 'transaction_edit', proposals: [{
      id: 'edit', kind: 'update', status: 'pending', before,
      after: { ...before, amount: 125.125, categoryId: 'dining', categoryName: 'Кафе', description: 'Ужин' } as Transaction,
    }],
  }

  it('opens the edit package and shows the values on both sides before confirmation', () => {
    fixture.package = edit
    const html = readable(renderToStaticMarkup(<TransactionDraftPage />))
    expect(html).toContain('<h1>Правка транзакции</h1>')
    expect(html).toContain('Супермаркет → Ужин')
    expect(html).toContain('Продукты → Кафе')
    expect(html).toContain('120 RUB → 125,125 RUB')
    expect(fixture.submitted).not.toHaveBeenCalled()
  })

  it('shows a cleared description and an unchanged category without a redundant category comparison', () => {
    const html = render({ ...edit, proposals: [{ ...edit.proposals[0], after: { ...before, description: '' } }] })
    expect(html).toContain('Супермаркет → —')
    expect(html).not.toContain('Категория ·')
  })

  it('shows a category change when the original category is empty and the new name is unavailable', () => {
    const html = render({ ...edit, proposals: [{
      ...edit.proposals[0], before: { ...before, categoryId: null, categoryName: null },
      after: { ...before, categoryId: 'dining', categoryName: undefined },
    }] })
    expect(html).toContain('Категория · — → dining')
    expect(html).not.toContain('Описание ·')
  })

  it.each([
    ['access_changed', 'Доступ к счёту изменился'],
    ['stale_transaction', 'Транзакция уже изменена'],
  ] as const)('blocks confirmation after %s', (conflict, message) => {
    const html = render({ ...edit, proposals: [{
      ...edit.proposals[0], status: 'conflict', conflict, before: null, after: null,
    }] })
    expect(html).toContain(message)
    expect(html).toContain('<button disabled="">Применить выбранное</button>')
    expect(html).not.toContain('Супермаркет')
  })
})

describe('Transaction draft balance review', () => {
  it('requests the selected pending rows and refreshes the amount when a row is unchecked', () => {
    const initial = readable(render())
    expect(initial).toContain('Остаток после применения')
    expect(initial).toContain('9 000 RUB')
    expect(initial).not.toContain('<input')
    expect(fixture.selection).toEqual({ version: 2, proposalIds: ['payment', 'refund'] })

    fixture.toggle?.({ detail: { checked: false } })
    expect(readable(render())).toContain('8 800 RUB')
    expect(fixture.selection.proposalIds).toEqual(['payment'])
  })

  it('shows the affected row on a stale preview and disables confirmation', () => {
    fixture.queryError = {
      isAxiosError: true, response: { data: { conflicts: [{ proposalId: 'payment', reason: 'stale_transaction' }] } },
    }
    const html = render()
    expect(html).toContain('Транзакция уже изменена')
    expect(html).toContain('<button disabled="">Применить выбранное</button>')
    expect(html).not.toContain('<dl')
    expect(html).not.toContain('Пересчитать по текущим данным')
  })

  it('shows a retry without row conflicts when the API cannot be reached', () => {
    fixture.queryError = { isAxiosError: true }
    expect(render()).toContain('Не удалось проверить или применить выборку')
    fixture.queryError = { isAxiosError: true, response: { status: 409 } }
    expect(render()).toContain('Не удалось проверить или применить выборку')
    expect(fixture.actions.has('Повторить')).toBe(true)
  })

  it.each([0, 1, 2])('prevents another confirmation while a package operation is running (%s)', busy => {
    fixture.busyMutation = busy
    expect(render()).toContain('<button disabled="">Примен')
  })

  it('reselects all available rows in one action and leaves excluded and conflicting rows out', () => {
    const review: TransactionDraft = {
      ...draft,
      proposals: [...draft.proposals, {
        id: 'stale', kind: 'update', status: 'conflict', conflict: 'stale_transaction', before: null, after: null,
      }],
    }
    fixture.omitted = new Set(['payment', 'refund'])
    expect(render(review)).toContain('<button>Выбрать все</button>')
    expect(fixture.queryEnabled).toBe(false)

    expect(fixture.selectAll).toBeDefined()
    fixture.selectAll?.()
    expect(readable(render(review))).toContain('9 000 RUB')
    expect(fixture.selection.proposalIds).toEqual(['payment', 'refund'])
    expect(fixture.selectAll).toBeUndefined()
  })

  it('keeps the precision from the API, including negative sub-cent balances', () => {
    const html = renderToStaticMarkup(<ProjectedBalances balances={[
      { accountId: '1', currency: 'AMD', accountName: 'Карта', projected: '-0.0001' },
      { accountId: '2', currency: 'RUB', accountName: 'Счёт', projected: '99999999999999.9999' },
    ]} />)
    expect(readable(html)).toContain('−0,0001 AMD')
    expect(readable(html)).toContain('99 999 999 999 999,9999 RUB')
  })

  it('calculates only for an open package with a selected operation', () => {
    fixture.omitted = new Set(['payment', 'refund'])
    expect(render()).toContain('Выберите операции для расчёта остатка')
    expect(fixture.queryEnabled).toBe(false)
    fixture.omitted.clear()
    expect(render({ ...draft, status: 'applied' })).toContain('Пакет применён')
    expect(fixture.queryEnabled).toBe(false)
  })

  it('requires explicit confirmation before submitting only the selected rows', () => {
    fixture.omitted = new Set(['refund'])
    render()
    fixture.actions.get('Применить выбранное')?.()
    expect(fixture.submitted).not.toHaveBeenCalled()
    expect(fixture.alert).toHaveBeenCalledTimes(1)
    fixture.alert.mock.calls[0][0].buttons[1].handler()
    expect(fixture.submitted).toHaveBeenCalledWith({ version: 2, proposalIds: ['payment'] })
  })

  it('updates the review and history with the actual result returned for the selected row', async () => {
    fixture.runMutation = true
    fixture.omitted = new Set(['refund'])
    const result: TransactionDraft = { ...draft, status: 'applied', proposals: [{ ...draft.proposals[0], status: 'applied' }] }
    fixture.confirm.mockResolvedValueOnce(result)
    render()
    fixture.actions.get('Применить выбранное')?.()
    fixture.alert.mock.calls[0][0].buttons[1].handler()
    await fixture.pendingMutation
    expect(fixture.confirm).toHaveBeenCalledWith('package', { version: 2, proposalIds: ['payment'] })
    expect(fixture.value).toHaveBeenCalledWith(['transaction-draft-packages', 'user', 'detail', 'package'], result)
    expect(fixture.invalidate).toHaveBeenCalledWith({ queryKey: ['transaction-draft-packages', 'user', 'list'] })
    expect(fixture.invalidate).toHaveBeenCalledWith({ queryKey: ['accounts'] })
  })
})

const costDraft: TransactionDraft = {
  ...draft, source: 'expense_cost_recalculation',
  diagnostics: {
    baseCurrency: 'RUB', storageScale: 4, roundingMode: 'half_up_per_expense',
    proposed: { count: 2, after: '2780.4118', comparableBefore: '2000.0000', comparableChange: '-430.5882', withoutComparableBefore: 1 },
    applied: { count: 1, after: '1569.4118', comparableBefore: '2000.0000', comparableChange: '-430.5882', withoutComparableBefore: 0 },
  },
  proposals: [{
    ...draft.proposals[0], kind: 'update', diagnostics: {
      baseCurrency: 'RUB', currency: 'AMD', nativeAmount: 5000, knownBaseAmount: 1569.4118, unknownAmount: 0,
      parts: [
        { amount: 3200, baseAmount: 1040, rate: { fromCurrency: 'RUB', toCurrency: 'AMD', toPerFrom: 3.07692308 }, issues: [],
          sources: [{ transferId: 'a', date: '2026-12-02', feesConfirmed: true, rate: { fromCurrency: 'RUB', toCurrency: 'AMD', toPerFrom: 3.2 },
            fees: [{ expenseId: 'fee', currency: 'RUB', amount: 40, side: 'debit' }] }] },
        { amount: 1800, baseAmount: 529.4118, issues: [], sources: [{ transferId: 'b', date: '2026-12-03', feesConfirmed: false, fees: [] }] },
      ], issues: [],
    },
    before: { id: 'a', type: 'expense', accountId: 'wallet', amount: 5000, currency: 'AMD', date: '2026-12-05', defaultCurrency: 'RUB', defaultCurrencyAmount: 2000 } as TransactionDraft['proposals'][number]['before'],
    after: { id: 'a', type: 'expense', accountId: 'wallet', amount: 5000, currency: 'AMD', date: '2026-12-05', defaultCurrency: 'RUB', defaultCurrencyAmount: 1569.4118 } as TransactionDraft['proposals'][number]['after'],
  }, {
    ...draft.proposals[1], kind: 'review', status: 'skipped', diagnostics: {
      baseCurrency: 'RUB', currency: 'AMD', nativeAmount: 9000, knownBaseAmount: 2500, unknownAmount: 600.0002,
      parts: [{ amount: 600.0002, sources: [], issues: [{ code: 'insufficient_history' }] }], issues: [{ code: 'insufficient_history' }],
    },
  }],
}

describe('Draft diagnostics and results', () => {
  it('shows FIFO parts, both amounts, exchange rates, fees and the incomplete result', () => {
    const html = readable(render(costDraft))
    expect(html).toContain('2 000 RUB')
    expect(html).toContain('Предлагается 1 569,4118 RUB')
    expect(html).not.toContain('5 000 AMD → 5 000 AMD')
    expect(html).toContain('1 569,4118 RUB')
    expect(html).toContain('3 200 AMD')
    expect(html).toContain('1 RUB = 3,07692308 AMD')
    expect(html).toContain('1 RUB = 3,2 AMD')
    expect(html).toContain('40 RUB')
    expect(html).toContain('Комиссия со счёта списания')
    expect(html).toContain('600,0002 AMD')
    expect(html).not.toContain('Без расчёта 0 AMD')
    expect(html).toContain('Недостаточно истории пополнений')
    expect(html).toContain('2 780,4118 RUB')
    expect(html).toContain('−430,5882 RUB')
    expect(html).toContain('Расходов без сопоставимой прежней суммы 1')
    expect(html).toContain('до 4 знаков')
  })

  it('shows distinct stale history conflicts and offers to repeat FIFO on current data', () => {
    fixture.queryError = { isAxiosError: true, response: { status: 409, data: { conflicts: [{ proposalId: 'payment', reason: 'stale_cost_basis' }] } } }
    const html = render(costDraft)
    expect(html).toContain('История для расчёта изменилась')
    expect(html).toContain('<button disabled="">Применить выбранное</button>')
    expect(html).toContain('Пересчитать по текущим данным')
  })

  it('offers a new FIFO draft after an edited expense and keeps a transient history lock retryable', () => {
    const changed: TransactionDraft = { ...costDraft, proposals: [
      { ...costDraft.proposals[0], status: 'conflict', conflict: 'stale_transaction' }, costDraft.proposals[1],
    ] }
    const stale = render(changed)
    expect(stale).toContain('Транзакция уже изменена')
    expect(stale).toContain('Пересчитать по текущим данным')
    expect(fixture.selection.proposalIds).toEqual([])
    fixture.queryError = { isAxiosError: true, response: { data: { conflicts: [{ proposalId: 'payment', reason: 'cost_history_busy' }] } } }
    const busy = render(costDraft)
    expect(busy).toContain('История обновляется. Повторите проверку')
    expect(busy).not.toContain('Пересчитать по текущим данным')
    fixture.actions.get('Повторить')?.()
    expect(fixture.invalidate).toHaveBeenCalledWith({ queryKey: ['transaction-draft-packages', 'user', 'detail', 'package'] })
  })

  it('opens the recalculated package when the server gives the current proposal a new ID', async () => {
    fixture.runMutation = true
    fixture.queryError = { isAxiosError: true, response: { data: { conflicts: [{ proposalId: 'payment', reason: 'stale_cost_basis' }] } } }
    const fresh = { ...costDraft, id: 'fresh-cost' }
    fixture.refreshCost.mockResolvedValue(fresh)
    const openLatest = vi.fn()
    renderToStaticMarkup(<DraftReview draft={costDraft} userId="user" openLatest={openLatest} />)
    fixture.actions.get('Пересчитать по текущим данным')?.()
    await fixture.pendingMutation
    expect(fixture.refreshCost).toHaveBeenCalledWith('package', 2)
    expect(fixture.value).toHaveBeenCalledWith(['transaction-draft-packages', 'user', 'detail', 'fresh-cost'], fresh)
    expect(openLatest).toHaveBeenCalledWith('fresh-cost')
  })

  it('uses the applied totals and shows the outcome of every row in history', () => {
    const final: TransactionDraft = { ...costDraft, status: 'applied', proposals: [
      { ...costDraft.proposals[0], status: 'applied' }, costDraft.proposals[1],
    ] }
    const html = readable(render(final))
    expect(html).toContain('Фактический итог')
    expect(html).toContain('1 569,4118 RUB')
    expect(html).toContain('Стало 1 569,4118 RUB')
    expect(html).not.toContain('2 780,4118 RUB')
    expect(html).not.toContain('Расходов без сопоставимой прежней суммы')
    expect(html).toContain('Применено')
    expect(html).toContain('Пропущено')
  })

  it('explains unconfirmed cost even for a fractional remainder and distinguishes fee evidence', () => {
    const html = readable(render({ ...costDraft, diagnostics: undefined, proposals: [{
      ...costDraft.proposals[0], diagnostics: {
        baseCurrency: 'RUB', currency: 'AMD', knownBaseAmount: 100, unknownAmount: 0.0001, unchanged: true,
        issues: [], parts: [{ amount: 50, baseAmount: 100, issues: [], sources: [
          { transferId: 'a', date: '2026-12-05', feesConfirmed: true, fees: [] },
          { transferId: 'b', date: '2026-12-05', feesConfirmed: false, fees: [{ expenseId: 'fee', currency: 'AMD', side: 'credit' }] },
        ] }],
      },
    }, { ...draft.proposals[1], status: 'skipped' }] }))
    expect(html).not.toContain('Итог предложений')
    expect(html).toContain('Без расчёта 0,0001 AMD')
    expect(html).toContain('Стоимость уже совпадает с расчётом')
    expect(html.match(/Без отдельной комиссии/g)).toHaveLength(1)
    expect(html).toContain('Комиссия со счёта пополнения · Сумма неизвестна')
  })

  it('shows a possible duplicate and statement reconciliation even with no selectable proposal', () => {
    const html = readable(render({ ...draft, proposals: [], diagnostics: {
      schemaVersion: 1, newRows: 0, disputedRows: 1,
      rows: [{ position: 1, description: 'Кофе', currency: 'RUB', signedAmount: -310, type: 'expense',
        status: 'possible_duplicate', reasons: ['possible_duplicate'], matches: [{ kind: 'transaction', reason: 'same_details' }] }],
      reconciliation: [{ currency: 'RUB', type: 'expense', status: 'mismatch', screenshotId: 'Декабрь', bankAmount: '300.0000', recognizedAmount: '310.0000', difference: '10.0000' }, { status: 'unavailable' }],
      totals: [{ currency: 'RUB', type: 'expense', recognized: { count: 1, amount: '310.0000' },
        alreadyAccounted: { count: 0, amount: '0.0000' }, excluded: { count: 0, amount: '0.0000' }, selected: { count: 0, amount: '0.0000' } }],
    } }))
    expect(html).toContain('Кофе')
    expect(html).toContain('Возможный дубль')
    expect(html).toContain('Сохранённая операция')
    expect(html).toContain('Сверка с выпиской')
    expect(html).toContain('Есть расхождение')
    expect(html).toContain('По банку 300 RUB')
    expect(html).toContain('Распознано для сверки 310 RUB')
    expect(html).toContain('Разница 10 RUB')
    expect(html).toContain('Итоги выписки по валютам')
    expect(html).toContain('RUB · Расход · Декабрь')
    expect(html).toContain('Нет контрольной суммы банка')
    expect(html).not.toContain('Выбрать все')
    expect(fixture.queryEnabled).toBe(false)
  })

  it('uses statement position and current version to exclude and restore a disputed row', () => {
    const statement = (status: string, reasons: string[], version: number): TransactionDraft => ({
      ...draft, bankRowsEditable: true, proposals: [], version, diagnostics: {
        schemaVersion: 1, rows: [{ position: 3, date: '2026-12-02', status, reasons, matches: [] }], totals: [], reconciliation: [],
      },
    })
    const html = render(statement('needs_clarification', ['invalid_date'], 6))
    expect(html).toContain('Строка 3')
    expect(html).toContain('2026-12-02')
    expect(html).toContain('Проверьте дату')
    expect(html).not.toContain('Итоги выписки по валютам')
    expect(html).not.toContain('transaction-drafts__notes')
    fixture.actions.get('Исключить')?.()
    expect(fixture.bankEdit).toHaveBeenLastCalledWith('package', 3, 6, { excluded: true })
    expect(render(statement('excluded', ['excluded_by_user'], 7))).toContain('Вернуть')
    fixture.actions.get('Вернуть')?.()
    expect(fixture.bankEdit).toHaveBeenLastCalledWith('package', 3, 7, { excluded: false })
    expect(render(statement('already_accounted', ['exact_duplicate'], 8))).toContain('Восстановить')
    fixture.actions.get('Восстановить')?.()
    expect(fixture.bankEdit).toHaveBeenLastCalledWith('package', 3, 8, { excluded: false })
    expect(render(statement('applied', [], 9))).not.toContain('Исправить')
  })

  it('totals actual bank writes by currency, including both sides of an applied transfer', () => {
    const transfer = { type: 'transfer', date: '2026-12-08', accountId: 'card', currency: 'RUB', amount: 3000,
      toAccountId: 'foreign-card', toAccountName: 'Другой счёт', toCurrency: 'AMD', toAmount: 10200 } as Transaction
    const expense: Transaction = { ...transfer, type: 'expense', amount: 110.01, toAccountId: null, toAccountName: undefined }
    const applied: TransactionDraft = { ...draft, status: 'applied', appliedAt: '2026-12-11', proposals: [
      { ...draft.proposals[0], status: 'applied', after: transfer },
      { ...draft.proposals[1], status: 'applied', before: expense, after: expense },
      { ...draft.proposals[2], status: 'skipped', after: { ...transfer, amount: 123.45 } },
      { ...draft.proposals[0], id: 'external', status: 'applied', after: { ...transfer, amount: 55, toAccountId: null, toAmount: null } },
    ] }
    const html = readable(render(applied))
    expect(html).toContain('Фактический итог')
    expect(html).toContain('<dt>AMD · Зачисление перевода · Операций 1</dt><dd>10 200 AMD</dd>')
    expect(html).toContain('<dt>RUB · Перевод · Операций 2</dt><dd>3 055 RUB</dd>')
    expect(html).toContain('<dt>RUB · Расход · Операций 1</dt><dd>110,01 RUB</dd>')
    expect(html).toContain('Другой счёт')
    expect(html).not.toContain('<dd>123,45 RUB</dd>')
  })

  it('uses the one-based bank proposal positions and preserves selection across corrected IDs', () => {
    const selectedRows = [{ id: 'new-first', description: 'Книга' }, { id: 'new-second', description: 'Проезд' }]
    const statement: TransactionDraft = {
      ...draft, proposals: selectedRows.map((row, index) => ({ ...draft.proposals[index], id: row.id,
        after: { type: 'expense', accountId: 'bank', date: '2026-12-08', amount: 100, currency: 'RUB', description: row.description } as Transaction })),
      diagnostics: {
        schemaVersion: 1, rows: [
          { position: 1, type: 'expense', status: 'needs_clarification', reasons: [], matches: [] },
          { position: 2, proposalPosition: 1, status: 'selected', reasons: [], matches: [] },
          { position: 3, proposalPosition: 2, status: 'selected', reasons: [], matches: [] },
        ], totals: [], reconciliation: [],
      },
    }
    expect(readable(render(statement))).toContain('<dt>RUB · Расход · Операций 2</dt><dd>200 RUB</dd>')
    expect(render(statement)).toContain('<strong>Расход</strong>')
    fixture.toggle?.({ detail: { checked: false } })
    const next = { ...statement, version: 7, proposals: statement.proposals.map(p => ({ ...p, id: `${p.id}-changed` })) }
    expect(readable(render(next))).toContain('<dt>RUB · Расход · Операций 1</dt><dd>100 RUB</dd>')
    expect(fixture.selection).toEqual({ version: 7, proposalIds: ['new-first-changed'] })
    expect(render({ ...statement, source: 'external' })).not.toContain('Сверка с выпиской')
  })

  it('keeps completed packages in history and opens diagnostics at the same route', () => {
    fixture.history = [{ ...costDraft, status: 'applied', appliedAt: '2026-12-11' }, { ...draft, id: 'bank' }]
    const html = renderToStaticMarkup(<TransactionDraftsPage />)
    expect(html).toContain('Фактическая стоимость расходов')
    expect(html).toContain('11 дек. 2026 г. · Применён')
    expect(html).toContain('href="/transaction-draft-packages/package"')
    expect(html).toContain('Черновик')
    fixture.package = costDraft
    expect(renderToStaticMarkup(<TransactionDraftPage />)).toContain('Разбивка по пополнениям')
    fixture.loadError = { isAxiosError: true, response: { status: 404 } }
    expect(renderToStaticMarkup(<TransactionDraftPage />)).toContain('Пакет недоступен')
    expect(renderToStaticMarkup(<TransactionDraftPage />)).not.toContain('Разбивка по пополнениям')
  })

  it('shows loading, empty history and an API failure', () => {
    expect(renderToStaticMarkup(<TransactionDraftsPage />)).toContain('Загружаем черновики')
    fixture.history = []
    expect(renderToStaticMarkup(<TransactionDraftsPage />)).toContain('На этой странице нет пакетов')
    fixture.loadError = Error('error')
    expect(renderToStaticMarkup(<TransactionDraftsPage />)).toContain('Не удалось загрузить черновики')
    expect(renderToStaticMarkup(<TransactionDraftPage />)).toContain('Не удалось загрузить пакет')
  })
})
