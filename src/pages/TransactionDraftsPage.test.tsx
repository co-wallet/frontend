import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BankDraftRowEdit, TransactionDraft, TransactionDraftBalance, TransactionDraftSelection, TransactionDraftSummary } from '@/api/transactionDrafts'
import type { Transaction } from '@/api/transactions'
import { DraftReview, ProjectedBalances, TransactionDraftPage, TransactionDraftsPage } from './TransactionDraftsPage'

const fixture = vi.hoisted(() => ({
  omitted: new Set<string>(),
  viewEntries: [] as (() => void)[],
  queryError: null as unknown,
  queryEnabled: false,
  projectedBalances: undefined as TransactionDraftBalance[] | undefined,
  estimatedBalances: [] as TransactionDraftBalance[],
  savedMatches: [] as { reason: string; transaction: Transaction }[],
  savedMatchStatus: 'ready' as 'ready' | 'loading' | 'error',
  retrySavedMatch: vi.fn(),
  estimateVersion: undefined as number | undefined,
  currentAccounts: undefined as { id: string; balance: { totalNative: number } }[] | undefined,
  currencyRates: [] as { code: string; rateToUsd: number }[],
  changeAccount: undefined as ((event: { detail: { value: string } }) => void) | undefined,
  selection: { version: 0, proposalIds: [] } as TransactionDraftSelection,
  toggle: undefined as ((event: { detail: { checked: boolean }; target: { checked: boolean } }) => void) | undefined,
  checkboxes: new Map<string, (event: { detail: { checked: boolean }; target: { checked: boolean } }) => void>(),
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
  reject: vi.fn(),
  push: vi.fn(),
  runMutation: false,
  pendingMutation: undefined as Promise<unknown> | undefined,
  mutationIndex: 0,
  busyMutation: -1,
  failedMutation: -1,
  rowActions: [] as (() => void)[],
  rowState: [] as unknown[],
  rowStateIndex: 0,
  trackRow: false,
  saveRow: undefined as ((row: BankDraftRowEdit) => void) | undefined,
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: (initial: unknown) => {
    if (typeof initial === 'function' && initial() instanceof Set) {
      return [fixture.omitted, (update: Set<string> | ((value: Set<string>) => Set<string>)) => {
        fixture.omitted = typeof update === 'function' ? update(fixture.omitted) : update
      }]
    }
    if (!fixture.trackRow) return react.useState(initial)
    const index = fixture.rowStateIndex++
    if (index === fixture.rowState.length) fixture.rowState.push(initial)
    return [fixture.rowState[index], (value: unknown) => { fixture.rowState[index] = value }]
  } }
})
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: fixture.invalidate, setQueryData: fixture.value }),
  useQuery: ({ queryKey, enabled }: { queryKey: unknown[]; enabled: boolean }) => {
    if (queryKey[0] === 'account-members') return { data: [] }
    if (queryKey[0] === 'categories') return { data: [{ id: 'food', name: 'Продукты', type: 'expense' }] }
    if (queryKey[0] === 'accounts') return { data: fixture.currentAccounts }
    if (queryKey[0] === 'currencies') return { data: fixture.currencyRates }
    if (queryKey[2] === 'list' || queryKey.length === 4) {
      const data = queryKey[2] === 'list' ? fixture.history : fixture.package
      return { data, isPending: !data && !fixture.loadError, isError: !!fixture.loadError, error: fixture.loadError }
    }
    if (queryKey[4] === 'balance-estimate') {
      fixture.estimateVersion = enabled ? queryKey[5] as number : undefined
      return { data: enabled ? fixture.estimatedBalances : undefined, isSuccess: enabled }
    }
    if (queryKey[4] === 'saved-matches') return {
      data: fixture.savedMatches, isPending: fixture.savedMatchStatus === 'loading',
      isError: fixture.savedMatchStatus === 'error', refetch: fixture.retrySavedMatch,
    }
    fixture.selection = queryKey[queryKey.length - 1] as TransactionDraftSelection
    fixture.queryEnabled = enabled
    const projected = fixture.selection.proposalIds?.includes('refund') ? '9000' : '8800'
    return {
      data: fixture.projectedBalances ?? [{ accountId: 'a', currency: 'RUB', accountName: 'Карта', projected }],
      isSuccess: enabled && !fixture.queryError, isError: !!fixture.queryError, error: fixture.queryError,
    }
  },
  useMutation: ({ mutationFn, onSuccess }: { mutationFn: (input: unknown) => unknown; onSuccess?: (value: unknown) => void }) => {
    const index = fixture.mutationIndex++ % 4
    return {
      isPending: index === fixture.busyMutation, isError: index === fixture.failedMutation, reset: vi.fn(), mutate: (input: unknown) => {
        fixture.submitted(input)
        if (fixture.runMutation) fixture.pendingMutation = Promise.resolve(mutationFn(input)).then(onSuccess)
      }, mutateAsync: (input: unknown) => {
        fixture.edited(input)
        fixture.pendingMutation = Promise.resolve(mutationFn(input)).then(result => {
          onSuccess?.(result)
          return result
        })
        return fixture.pendingMutation
      },
    }
  },
}))
vi.mock('@/api/transactionDrafts', async importOriginal => {
  const api = await importOriginal<typeof import('@/api/transactionDrafts')>()
  return { ...api, transactionDraftsApi: { ...api.transactionDraftsApi, editBankRow: fixture.bankEdit, editProposal: fixture.bankEdit,
    refreshExpenseCost: fixture.refreshCost, confirm: fixture.confirm, reject: fixture.reject,
  } }
})
vi.mock('@ionic/react', () => ({
  useIonAlert: () => [fixture.alert],
  useIonRouter: () => ({ push: fixture.push }),
  useIonViewWillEnter: (callback: () => void) => { fixture.viewEntries.push(callback) },
  IonPage: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonListHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonItemDivider: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  IonItemGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonItem: ({ children, routerLink, onClick }: { children: ReactNode; routerLink?: string; onClick?: () => void }) => {
    if (onClick) fixture.rowActions.push(onClick)
    return routerLink ? <a href={routerLink}>{children}</a> : <div>{children}</div>
  },
  IonNote: ({ children, className }: { children: ReactNode; className?: string }) => <span className={className}>{children}</span>,
  IonSelect: ({ children, label, value, onIonChange }: {
    children: ReactNode; label: string; value: string; onIonChange: NonNullable<typeof fixture.changeAccount>;
  }) => {
    fixture.changeAccount = onIonChange
    return <select aria-label={label} value={value} onChange={() => {}}>{children}</select>
  },
  IonSelectOption: ({ children, value }: { children: ReactNode; value: string }) => <option value={value}>{children}</option>,
  IonIcon: () => null,
  IonModal: ({ children, isOpen }: { children: ReactNode; isOpen: boolean }) => <div role="dialog" data-open={isOpen}>{children}</div>,
  IonHeader: ({ children }: { children: ReactNode }) => <header>{children}</header>,
  IonToolbar: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonTitle: ({ children }: { children: ReactNode }) => <h2>{children}</h2>,
  IonButtons: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonButton: ({ children, disabled, onClick, routerLink, 'aria-label': label }: {
    children: ReactNode; disabled?: boolean; onClick?: () => void; routerLink?: string; 'aria-label'?: string;
  }) => {
    if (children === 'Выбрать все') fixture.selectAll = disabled ? undefined : onClick
    if (typeof children === 'string' && !disabled && onClick) fixture.actions.set(children, onClick)
    if (label && !disabled && onClick) fixture.actions.set(label, onClick)
    return routerLink ? <a href={routerLink}>{children}</a> : <button aria-label={label} disabled={disabled}>{children}</button>
  },
  IonCheckbox: ({ children, onIonChange, checked, 'aria-label': label }: {
    children: ReactNode
    checked?: boolean
    'aria-label'?: string
    onIonChange: NonNullable<typeof fixture.toggle>
  }) => {
    if (label) fixture.checkboxes.set(label, onIonChange)
    if (checked) fixture.toggle = onIonChange
    return <div aria-label={label} data-checked={checked}>{children}</div>
  },
}))
vi.mock('./transactionDrafts/BankDraftEditor', () => ({
  BankDraftEditor: ({ open, actions, details, save }: { open: boolean; actions: ReactNode; details: ReactNode; save: (row: BankDraftRowEdit) => void }) => {
    fixture.saveRow = save
    return <div role="dialog" data-open={open}>{details}{actions}</div>
  },
}))
vi.mock('@/components/layout/AppContent', () => ({ AppContent: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: ({ title, actions }: { title: string; actions?: ReactNode }) => <><h1>{title}</h1>{actions}</> }))
vi.mock('@/store/authStore', () => ({ useAuthStore: (select: (state: unknown) => unknown) => select({ user: { id: 'user', defaultCurrency: 'RUB' } }) }))
vi.mock('react-router-dom', () => ({ useParams: () => ({ packageID: 'package' }) }))

const draft: TransactionDraft = {
  id: 'package', source: 'bank_import', status: 'draft', version: 2, createdAt: '2026-12-10',
  proposals: [
    { id: 'payment', kind: 'create', status: 'pending', before: null, after: null },
    { id: 'refund', kind: 'create', status: 'pending', before: null, after: null },
    { id: 'excluded', kind: 'create', status: 'excluded', before: null, after: null },
  ],
}
const render = (value = draft) => {
  fixture.rowStateIndex = 0
  fixture.rowActions = []
  fixture.selectAll = undefined
  return renderToStaticMarkup(<DraftReview draft={value} userId="user" />)
}
const readable = (html: string) => html.replace(/[\u00a0\u202f]/g, ' ')

beforeEach(() => {
  fixture.omitted = new Set()
  fixture.queryError = null
  fixture.projectedBalances = undefined
  fixture.estimatedBalances = []
  fixture.savedMatches = []
  fixture.savedMatchStatus = 'ready'
  fixture.retrySavedMatch.mockReset()
  fixture.estimateVersion = undefined
  fixture.currentAccounts = undefined
  fixture.currencyRates = []
  fixture.changeAccount = undefined
  fixture.toggle = undefined
  fixture.checkboxes.clear()
  fixture.selectAll = undefined
  fixture.actions.clear()
  fixture.submitted.mockClear()
  fixture.edited.mockClear()
  fixture.bankEdit.mockReset().mockResolvedValue(draft)
  fixture.refreshCost.mockReset()
  fixture.confirm.mockReset()
  fixture.reject.mockReset()
  fixture.push.mockClear()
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
  fixture.failedMutation = -1
  fixture.trackRow = false
  fixture.rowState = []
  fixture.rowStateIndex = 0
  fixture.rowActions = []
  fixture.saveRow = undefined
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

  it('shows the field summary only after opening the editor', () => {
    fixture.trackRow = true
    expect(render(edit)).not.toContain('Раньше:')
    fixture.rowActions[0]()
    fixture.rowStateIndex = 0
    const html = render(edit)
    expect(html).toContain('data-open="true"')
    expect(html).toContain('Раньше: 120 RUB · Продукты · Супермаркет')
    expect(html).not.toContain('Изменено:')
  })

  it('shows current fields and only the previous amount in the list', () => {
    fixture.package = edit
    const html = readable(renderToStaticMarkup(<TransactionDraftPage />))
    expect(html).toContain('<h1>Правка транзакции</h1>')
    expect(html).not.toContain('Супермаркет')
    expect(html).toContain('Ужин')
    expect(html).not.toContain('draft-diff')
    expect(html).toContain('Кафе')
    expect(html).toContain('<del class="draft-amount-before">−120 ₽</del>')
    expect(html).toContain('125,125 ₽')
    expect(fixture.submitted).not.toHaveBeenCalled()
  })

  it('shows a cleared description and an unchanged category without a redundant category comparison', () => {
    const html = render({ ...edit, proposals: [{ ...edit.proposals[0], after: { ...before, description: '' } }] })
    expect(html).not.toContain('Супермаркет')
    expect(html).not.toContain('draft-change-summary')
    expect(html).not.toContain('Категория ·')
  })

  it('does not add category comparisons when the new name is unavailable', () => {
    const html = render({ ...edit, proposals: [{
      ...edit.proposals[0], before: { ...before, categoryId: null, categoryName: null },
      after: { ...before, categoryId: 'dining', categoryName: undefined },
    }] })
    expect(html).not.toContain('<dt>Категория</dt>')
    expect(html).not.toContain('draft-diff')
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
    expect(html).toContain('<button disabled="">Применить</button>')
    expect(html).not.toContain('Супермаркет')
  })
})

describe('Transaction draft balance review', () => {
  it('requests the selected pending rows and refreshes the amount when a row is unchecked', () => {
    const initial = readable(render())
    expect(initial).toContain('После применения')
    expect(initial).toContain('9 000 RUB')
    expect(initial).not.toContain('<input')
    expect(fixture.selection).toEqual({ version: 2, proposalIds: ['payment', 'refund'] })

    fixture.toggle?.({ detail: { checked: false }, target: { checked: false } })
    expect(readable(render())).toContain('8 800 RUB')
    expect(fixture.selection.proposalIds).toEqual(['payment'])
  })

  it('shows the affected row on a stale preview and disables confirmation', () => {
    fixture.queryError = {
      isAxiosError: true, response: { data: { conflicts: [{ proposalId: 'payment', reason: 'stale_transaction' }] } },
    }
    const html = render()
    expect(html).toContain('Транзакция уже изменена')
    expect(html).toContain('<button disabled="">Применить</button>')
    expect(html).not.toContain('9 000 RUB')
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
    expect(render()).toContain('Выбрано 0 из 3')
    expect(fixture.queryEnabled).toBe(false)
    fixture.omitted.clear()
    expect(render({ ...draft, status: 'applied' })).toContain('Пакет применён')
    expect(fixture.queryEnabled).toBe(false)
  })

  it('allows the original proposal actions only while a legacy draft is open', () => {
    expect(render()).toContain('data-checked="false"')
    expect(render()).toContain('aria-label="Выбрать операцию: Операция"')
    expect(render({ ...draft, status: 'applied' })).not.toContain('Выбрать операцию:')
  })

  it('requires explicit confirmation before submitting only the selected rows', () => {
    fixture.omitted = new Set(['refund'])
    render()
    fixture.actions.get('Применить')?.()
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
    fixture.actions.get('Применить')?.()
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
  it('highlights a match on the account and opens a comparison with the saved operation', () => {
    fixture.trackRow = true
    fixture.savedMatches = [{ reason: 'same_bank_operation', transaction: {
      id: 'saved', description: 'Сохранённый билет', accountName: 'Карта', type: 'expense', amount: 900,
      currency: 'RUB', date: '2026-12-11',
    } as Transaction }]
    const row = { status: 'already_accounted', selected: false, type: 'expense', currency: 'RUB', signedAmount: -900,
      accountId: 'bank', accountName: 'Карта', date: '2026-12-11', reasons: [] }
    const statement = { ...draft, bankRowsEditable: true, proposals: [], diagnostics: { schemaVersion: 1, rows: [
      { ...row, position: 1, description: 'Билет из выписки', matches: [{ kind: 'transaction', reason: 'same_bank_operation' }] },
      { ...row, position: 2, description: 'Повтор в файле', matches: [{ kind: 'row', position: 1, reason: 'same_screenshot_row' }] },
    ] } }
    const html = render(statement)
    const action = 'Сверить с операцией на счёте: Билет из выписки'
    expect(html.match(/bank-draft__row--saved-match/g)).toHaveLength(1)
    expect(html).toContain(`slot="end" class="transaction-item__before-amount"><button aria-label="${action}"`)
    expect(html).not.toContain('>Точный дубль<')
    expect(html).not.toContain('Сохранённый билет')
    fixture.actions.get(action)?.()
    const comparison = readable(render(statement))
    expect(comparison).toContain('>Операция на счёте<')
    expect(comparison).toContain('>Сохранённый билет<')
    expect(comparison).toContain('Совпадает идентификатор банка')
    expect(fixture.edited).not.toHaveBeenCalled()

    fixture.savedMatchStatus = 'loading'
    expect(render(statement)).toContain('Ищем совпадения…')
    fixture.savedMatchStatus = 'error'
    expect(render(statement)).toContain('Не удалось загрузить совпадения.')
    fixture.actions.get('Повторить')?.()
    expect(fixture.retrySavedMatch).toHaveBeenCalledOnce()
    fixture.savedMatchStatus = 'ready'
    fixture.savedMatches = []
    expect(render(statement)).toContain('Сохранённое совпадение больше не найдено.')
  })

  it('sorts all bank rows by date, counts incomplete selections, and sends only the saved version', () => {
    const statement: TransactionDraft = { ...draft, bankRowsEditable: true, diagnostics: {
      schemaVersion: 1, totals: [], reconciliation: [], rows: [
        { position: 1, description: 'Неразобранная покупка', status: 'needs_clarification', selected: true, reasons: ['invalid_date'], matches: [] },
        { position: 2, description: 'Снятая строка', status: 'excluded', selected: false, date: '2026-12-08', reasons: [], matches: [] },
        { position: 3, description: 'Точная копия', status: 'already_accounted', selected: false, date: '2026-12-12', reasons: [], matches: [] },
      ],
    } }
    const html = render(statement)
    expect(html).toContain('Выбрано 1 из 3')
    expect(html).toMatch(/Точная копия.*Снятая строка.*Без даты.*Неразобранная покупка/)
    expect(html).not.toContain('Завершите проверку выбранных операций или снимите с них выбор.')
    expect(html).toContain('aria-label="Неразобранная покупка. Нужно уточнить"')
    expect(html).not.toContain('>Проверьте дату<')
    expect(fixture.selection).toEqual({ version: 2 })
    expect(fixture.actions.get('Применить')).toBeUndefined()
    const report = statement.diagnostics as { rows: Array<Record<string, unknown>> }
    const updated = render({ ...statement, version: 3, diagnostics: { ...report, rows: [
      { ...report.rows[0], status: 'selected', date: '2026-12-13' }, ...report.rows.slice(1),
    ] } })
    expect(updated).toMatch(/Неразобранная покупка.*Точная копия.*Снятая строка/)
    expect(updated).not.toContain('>Без даты<')
    expect(updated).not.toContain('bank-draft__row--review')
    expect(fixture.actions.get('Применить')).toBeDefined()
  })

  it.each([
    [0, 'Не удалось проверить или применить выборку'],
    [1, 'Не удалось изменить строку'],
    [3, 'Не удалось отклонить черновик'],
  ])('keeps the saved selection and the active screen on failed mutation %i', (index, message) => {
    fixture.failedMutation = index
    fixture.package = { ...draft, bankRowsEditable: true, diagnostics: { schemaVersion: 1, totals: [], reconciliation: [], rows: [
      { position: 1, status: 'selected', selected: true, description: 'Зарплата', reasons: [], matches: [] },
      { position: 2, status: 'excluded', selected: false, description: 'Продукты', reasons: [], matches: [] },
    ] } }
    const html = renderToStaticMarkup(<TransactionDraftPage />)
    expect(html).toContain(message)
    expect(html).toContain('Выбрано 1 из 2')
    expect(html).toContain('aria-label="Выбрать операцию: Продукты" data-checked="false"')
    expect(fixture.push).not.toHaveBeenCalled()
  })

  it('shows category, account, amount and tags in ordinary rows, with status announced on the highlighted row', () => {
    const html = readable(render({ ...draft, bankRowsEditable: true, diagnostics: {
      schemaVersion: 1, totals: [], reconciliation: [], rows: [
        { position: 1, proposalPosition: 1, status: 'selected', type: 'expense', description: 'Покупка',
          categoryId: 'food', tags: ['семья'], accountName: 'Карта', date: '2026-12-11', signedAmount: -1000.1234, currency: 'RUB', reasons: [], matches: [] },
        { position: 2, status: 'needs_clarification', type: 'transfer', description: 'Снятие наличных',
          reasons: ['destination_account_required'], matches: [] },
      ],
    } }))
    expect(html).toContain('transaction-item__open')
    expect(html).toContain('−1 000,1234 ₽')
    expect(html).toContain('Продукты · Карта')
    expect(html).toContain('<span>#семья</span>')
    expect(html.match(/bank-draft__row--review/g)).toHaveLength(1)
    expect(html).toContain('bank-draft__row--review"><div class="bank-draft__selection"><div aria-label="Выбрать операцию: Снятие наличных"')
    expect(html).toContain('aria-label="Снятие наличных. Нужно уточнить"')
    expect(html).not.toContain('>Нужно уточнить<')
    expect(html).not.toContain('Укажите счёт зачисления')
  })

  it('highlights actual errors, including on a previously excluded row', () => {
    const legacyReason = 'legacy_exclusion_needs_decision'
    const html = readable(render({ ...draft, bankRowsEditable: true, diagnostics: {
      schemaVersion: 1, totals: [], reconciliation: [], rows: [
        { position: 1, status: 'needs_clarification', type: 'income', description: 'Выплата', accountName: 'Карта',
          date: '2026-12-04', signedAmount: 150, currency: 'RUB', selected: true, reasons: [legacyReason], matches: [] },
        { position: 2, status: 'needs_clarification', description: 'Покупка без даты', selected: true,
          reasons: ['invalid_date', legacyReason], matches: [] },
      ],
    } }))
    expect(html.match(/bank-draft__row--review/g)).toHaveLength(1)
    expect(html).toContain('aria-label="Покупка без даты. Нужно уточнить"')
    expect(html).toContain('aria-label="Выплата. Карта. +150 ₽"')
    expect(html).toContain('aria-label="Выбрать операцию: Выплата" data-checked="true"')
  })

  it('shows small signed amounts, a recognized zero and known fields from linked operations', () => {
    const expense = { id: 'spent', type: 'expense', description: 'Завтрак', date: '2026-12-08', amount: 22.5,
      currency: 'RUB', accountName: 'Карта', accountId: 'card' } as Transaction
    const income = { ...expense, id: 'received', type: 'income', description: 'Возврат', amount: 15.5 } as Transaction
    const html = readable(render({ ...draft, proposals: [
      { ...draft.proposals[0], after: expense }, { ...draft.proposals[1], after: income },
    ], diagnostics: { schemaVersion: 1, reconciliation: [], totals: [], rows: [
      { position: 1, proposalPosition: 1, status: 'selected', reasons: [], matches: [] },
      { position: 2, proposalPosition: 2, status: 'selected', reasons: [], matches: [] },
      { position: 3, status: 'needs_clarification', description: 'Ноль', signedAmount: 0, currency: 'RUB', reasons: ['invalid_amount'], matches: [] },
      { position: 4, status: 'needs_clarification', description: 'Списание', signedAmount: -0.45, reasons: ['invalid_currency'], matches: [] },
      { position: 5, status: 'needs_clarification', description: 'Зачисление', signedAmount: 0.45, reasons: ['invalid_currency'], matches: [] },
      { position: 6, status: 'selected', description: 'Перевод', signedAmount: -2.5, currency: 'USD', type: 'transfer',
        toCurrency: 'RUB', toAmount: 200, reasons: [], matches: [] },
    ] } }))
    expect(html).toContain('Завтрак. Карта. −22,50 ₽')
    expect(html).toContain('Возврат. Карта. +15,50 ₽')
    expect(html).toContain('Ноль. 0 ₽. Нужно уточнить')
    expect(html).toContain('Списание. −0,45. Нужно уточнить')
    expect(html).toContain('Зачисление. +0,45. Нужно уточнить')
    expect(html).toContain('−2,50 $')
    expect(html).toContain('transaction-item__amount--transfer">200 ₽')
  })

  it('shows the daily net for the selected account including the debit side of a transfer', () => {
    fixture.trackRow = true
    const row = { status: 'selected', selected: true, accountId: 'a', currency: 'RUB', date: '2026-12-08', reasons: [], matches: [] }
    const statement = { ...draft, proposals: [], diagnostics: { schemaVersion: 1, rows: [
      { ...row, position: 1, type: 'expense', signedAmount: -20.12 },
      { ...row, position: 2, type: 'income', signedAmount: 100 },
      { ...row, position: 3, type: 'expense', signedAmount: -500, status: 'excluded', selected: false },
      { ...row, position: 4, type: 'transfer', signedAmount: -70, toAccountId: 'b', toCurrency: 'RUB' },
      { ...row, position: 5, type: 'income', signedAmount: 10, date: undefined },
    ] } }
    fixture.trackRow = true
    render(statement)
    fixture.changeAccount?.({ detail: { value: 'a' } })
    const html = readable(render(statement))
    expect(html).toContain('transactions-date-divider__date">Вторник, 8 декабря')
    expect(html).toContain('transactions-date-divider__total is-income">9,88 ₽')
    expect(html.match(/transactions-date-divider__total/g)).toHaveLength(1)
    expect(html).toContain('Без даты')
    fixture.changeAccount?.({ detail: { value: 'b' } })
    expect(readable(render(statement))).toContain('transactions-date-divider__total is-income">70 ₽')
    fixture.changeAccount?.({ detail: { value: '' } })
    expect(readable(render(statement))).toContain('transactions-date-divider__total is-income">79,88 ₽')
  })

  it.each([
    [{ signedAmount: undefined }, '100 ₽'],
    [{ currency: undefined }, '100 ₽'],
    [{ type: undefined }, '80 ₽'],
    [{ signedAmount: 20, reasons: ['sign_mismatch'] }, '120 ₽'],
  ])('shows the daily net of calculable movements with an incomplete row %#', (incomplete, total) => {
    const row = { status: 'needs_clarification', selected: true, date: '2026-12-08', accountId: 'a', currency: 'RUB', reasons: [], matches: [] }
    const html = readable(render({ ...draft, proposals: [], diagnostics: { schemaVersion: 1, rows: [
      { ...row, position: 1, type: 'income', signedAmount: 100 },
      { ...row, position: 2, type: 'expense', signedAmount: -20, ...incomplete },
    ] } }))
    expect(html).toContain('transactions-date-divider__date">Вторник, 8 декабря')
    expect(html).toContain(`transactions-date-divider__total is-income">${total}`)
  })

  it('totals the recorded operations by day after the bank draft is applied', () => {
    const row = { date: '2026-12-08', accountId: 'a', currency: 'RUB', selected: false, reasons: [], matches: [] }
    const html = readable(render({ ...draft, status: 'applied', proposals: [], diagnostics: { schemaVersion: 1, rows: [
      { ...row, position: 1, type: 'expense', status: 'applied', signedAmount: -50 },
      { ...row, position: 2, type: 'income', status: 'skipped', signedAmount: 200 },
    ] } }))
    expect(html).toContain('transactions-date-divider__total is-expense">−50 ₽')
    expect(html).not.toContain('+200 ₽')
  })

  it('updates the mixed-currency daily total as conversion becomes available', () => {
    fixture.trackRow = true
    const row = { status: 'selected', selected: true, date: '2026-12-08', reasons: [], matches: [] }
    const statement: TransactionDraft = { ...draft, proposals: [], diagnostics: { schemaVersion: 1, rows: [
      { ...row, position: 1, type: 'income', signedAmount: 210, accountId: 'a', currency: 'RUB' },
      { ...row, position: 2, type: 'expense', signedAmount: -2, accountId: 'b', currency: 'USD' },
    ] } }
    render(statement)
    fixture.changeAccount?.({ detail: { value: '' } })
    expect(readable(render(statement))).toContain('transactions-date-divider__total is-income">210 ₽')
    const report = statement.diagnostics as { rows: { position: number }[] }
    const saved = report.rows.map(row => row.position === 2 ? { ...row, defaultCurrency: 'RUB', defaultCurrencyAmount: 120 } : row)
    expect(readable(render({ ...statement, diagnostics: { ...report, rows: saved } }))).toContain('transactions-date-divider__total is-income">90 ₽')
    fixture.currencyRates = [{ code: 'RUB', rateToUsd: 90 }]
    expect(readable(render(statement))).toContain('transactions-date-divider__total is-income">30 ₽')
  })

  it('recalculates the bank estimate on selection changes while keeping strict confirmation disabled', async () => {
    const rows = [
      { position: 1, description: 'Без даты', accountId: 'a', accountName: 'Карта', currency: 'RUB', type: 'expense',
        signedAmount: -20, status: 'needs_clarification', selected: true, reasons: ['invalid_date'], matches: [] },
      { position: 2, description: 'Без суммы', accountId: 'a', currency: 'RUB', type: 'expense', status: 'needs_clarification',
        selected: true, reasons: ['invalid_amount'], matches: [] },
    ]
    const statement = { ...draft, bankRowsEditable: true, diagnostics: { schemaVersion: 1, rows } }
    fixture.estimatedBalances = [{ accountId: 'a', accountName: 'Карта', currency: 'RUB', projected: '80' }]
    const initial = readable(render(statement))
    expect(initial).toMatch(/Прогноз<\/dt><dd[^>]*>80 RUB<\/dd>/)
    expect(initial).toMatch(/Расходы<\/dt><dd[^>]*>20 RUB<\/dd>/)
    expect(fixture.estimateVersion).toBe(2)
    expect(fixture.queryEnabled).toBe(false)
    expect(fixture.actions.get('Применить')).toBeUndefined()
    const updated = { ...statement, version: 3, diagnostics: { schemaVersion: 1, rows: [{ ...rows[0], selected: false }, rows[1]] } }
    fixture.bankEdit.mockResolvedValueOnce(updated)
    fixture.checkboxes.get('Выбрать операцию: Без даты')?.({ detail: { checked: false }, target: { checked: false } })
    await fixture.pendingMutation
    expect(fixture.bankEdit).toHaveBeenCalledWith('package', 1, 2, { excluded: true })
    fixture.estimatedBalances = []
    expect(readable(render(updated))).toMatch(/Прогноз<\/dt><dd[^>]*>—<\/dd>/)
    expect(fixture.estimateVersion).toBe(3)
  })

  it('uses strict validation when a previously excluded bank row has complete current fields', () => {
    const statement = { ...draft, diagnostics: { schemaVersion: 1, rows: [{
      position: 1, accountId: 'a', currency: 'RUB', signedAmount: 20, type: 'income', status: 'needs_clarification',
      selected: true, reasons: ['legacy_exclusion_needs_decision'], matches: [],
    }] } }
    expect(readable(render(statement))).toMatch(/После применения<\/dt><dd[^>]*>8 800 RUB<\/dd>/)
    expect(fixture.queryEnabled).toBe(true)
    expect(fixture.estimateVersion).toBeUndefined()
    expect(fixture.actions.get('Применить')).toBeDefined()
  })

  it('marks a bank confirmation conflict on the linked row and keeps confirmation disabled', () => {
    fixture.queryError = { isAxiosError: true, response: { status: 409, data: {
      conflicts: [{ position: 1, reason: 'bank_duplicate' }],
    } } }
    const html = render({ ...draft, diagnostics: { schemaVersion: 1, reconciliation: [], totals: [], rows: [
      { position: 1, proposalPosition: 1, status: 'selected', description: 'Поступление', reasons: [], matches: [] },
    ] } })
    expect(html).toContain('Поступление. Операция с этой строки выписки уже учтена')
    expect(html).toContain('<button disabled="">Применить</button>')
    expect(fixture.actions.get('Отклонить')).toBeDefined()
    expect(fixture.estimateVersion).toBe(2)
  })

  it('shows an automatic base-currency correction as an ordinary transaction without algorithm annotations', () => {
    const html = readable(render(costDraft))
    expect(html).toContain('transaction-item__amount--expense">−1 569,4118 ₽')
    expect(html).toContain('transaction-item__amount-meta">−5 000 ֏')
    expect(html).toContain('draft-amount-before">−2 000 ₽')
    expect(html).not.toContain('FIFO')
    expect(html).not.toContain('Комиссия со счёта')
    expect(html).not.toContain('Разбивка по пополнениям')
    expect(html).not.toContain('Итог предложений')
    expect(html).toContain('summary-strip--values')
  })

  it('shows distinct stale history conflicts and offers to repeat FIFO on current data', () => {
    fixture.queryError = { isAxiosError: true, response: { status: 409, data: { conflicts: [{ proposalId: 'payment', reason: 'stale_cost_basis' }] } } }
    const html = render(costDraft)
    expect(html).toContain('История для расчёта изменилась')
    expect(html).toContain('<button disabled="">Применить</button>')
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

  it('shows the applied amount in history and hides the selection controls', () => {
    const final: TransactionDraft = { ...costDraft, status: 'applied', proposals: [
      { ...costDraft.proposals[0], status: 'applied' }, costDraft.proposals[1],
    ] }
    const html = readable(render(final))
    expect(html).toContain('Пакет применён')
    expect(html).toContain('−1 569,4118 ₽')
    expect(html).not.toContain('Выбрать операцию:')
    expect(html).not.toContain('Итог предложений')
  })

  it('keeps an unpriced correction out of selection without exposing technical provenance', () => {
    const html = render({ ...costDraft, diagnostics: undefined, proposals: [costDraft.proposals[1]] })
    expect(fixture.selection.proposalIds).toEqual([])
    expect(html).not.toContain('FIFO')
    expect(html).not.toContain('Комиссия')
    expect(html).toContain('Выбрано 0 из 1')
  })

  it('shows a possible duplicate even with no prepared proposal and omits the detailed reconciliation', () => {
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
    expect(html).not.toContain('Сверка с выпиской')
    expect(html).not.toContain('Итоги выписки по валютам')
    expect(html).not.toContain('Выбрать все')
    expect(fixture.queryEnabled).toBe(false)
  })

  it('shows a compact summary for the selected amounts and the projected balance of one account', () => {
    const statement: TransactionDraft = { ...draft, bankRowsEditable: true, proposals: [], diagnostics: {
      schemaVersion: 1, totals: [], reconciliation: [], rows: [
        { position: 1, status: 'selected', selected: true, description: 'Покупка', type: 'expense', signedAmount: -110.0123,
          accountId: 'a', accountName: 'Карта', currency: 'RUB', reasons: [], matches: [] },
        { position: 2, status: 'selected', selected: true, description: 'Возврат', type: 'income', signedAmount: 20,
          accountId: 'a', accountName: 'Карта', currency: 'RUB', reasons: [], matches: [] },
        { position: 3, status: 'excluded', selected: false, description: 'Исключённая покупка', type: 'expense', signedAmount: -300,
          accountId: 'a', accountName: 'Карта', currency: 'RUB', reasons: [], matches: [] },
      ],
    } }
    fixture.projectedBalances = [{ accountId: 'a', accountName: 'Карта', currency: 'RUB', projected: '-90.0123' }]
    const html = readable(render(statement))
    expect(html).toMatch(/После применения<\/dt><dd[^>]*>−90,0123 RUB<\/dd>/)
    expect(html).toMatch(/Расходы<\/dt><dd[^>]*>110,0123 RUB<\/dd>/)
    expect(html).toMatch(/Доходы<\/dt><dd[^>]*>20 RUB<\/dd>/)
    expect(html).not.toContain('<select')
    expect(html).not.toContain('Сверка, итоги и остатки')
    expect(html.indexOf('После применения')).toBeLessThan(html.indexOf('Выбрать операцию: Покупка'))

    const report = statement.diagnostics as { rows: { selected: boolean }[] }
    const unselected = { ...statement, version: 3, diagnostics: { ...report, rows: report.rows.map(row => ({ ...row, selected: false })) } }
    expect(readable(render(unselected))).toMatch(/После применения<\/dt><dd[^>]*>—<\/dd>/)
    fixture.currentAccounts = [{ id: 'a', balance: { totalNative: 1000 } }]
    expect(readable(render(unselected))).toMatch(/После применения<\/dt><dd[^>]*>1 000 RUB<\/dd>/)
  })

  it.each([
    [{ type: 'expense', signedAmount: undefined, reasons: ['invalid_amount'] }, '20 RUB'],
    [{ type: 'expense', signedAmount: -20, currency: 'AMD', reasons: ['account_currency_mismatch'] }, '20 RUB'],
    [{ type: 'expense', signedAmount: 20, reasons: ['sign_mismatch'] }, '20 RUB'],
    [{ type: undefined, signedAmount: -20, reasons: ['invalid_type'] }, '20 RUB'],
  ])('keeps unverified amounts out of the summary for an incomplete row %#', (incomplete, income) => {
    const statement: TransactionDraft = { ...draft, bankRowsEditable: true, proposals: [], diagnostics: {
      schemaVersion: 1, rows: [
        { position: 1, status: 'needs_clarification', selected: true, description: 'Неполная строка',
          accountId: 'a', accountName: 'Карта', currency: 'RUB', matches: [], ...incomplete },
        { position: 2, status: 'selected', selected: true, description: 'Поступление', type: 'income', signedAmount: 20,
          accountId: 'a', accountName: 'Карта', currency: 'RUB', reasons: [], matches: [] },
      ],
    } }
    fixture.currentAccounts = [{ id: 'a', balance: { totalNative: 1000 } }]
    const html = readable(render(statement))
    expect(html).toMatch(/Прогноз<\/dt><dd[^>]*>—<\/dd>/)
    expect(html).toMatch(/Расходы<\/dt><dd[^>]*>—<\/dd>/)
    expect(html).toMatch(new RegExp(`Доходы</dt><dd[^>]*>${income}</dd>`))
    expect(fixture.queryEnabled).toBe(false)
  })

  it('switches accounts and shows both sides of a transfer without changing package selection', () => {
    fixture.trackRow = true
    fixture.projectedBalances = [
      { accountId: 'a', accountName: 'Карта', currency: 'RUB', projected: '880' },
      { accountId: 'b', accountName: 'Валютный счёт', currency: 'AMD', projected: '1550' },
      { accountId: 'c', accountName: 'Наличные', currency: 'RUB', projected: '250' },
    ]
    const statement: TransactionDraft = { ...draft, bankRowsEditable: true, proposals: [], diagnostics: {
      schemaVersion: 1, totals: [], reconciliation: [], rows: [
        { position: 1, status: 'selected', selected: true, description: 'Покупка', type: 'expense', signedAmount: -45,
          accountId: 'a', accountName: 'Карта', currency: 'RUB', reasons: [], matches: [] },
        { position: 2, status: 'selected', selected: true, description: 'Поступление', type: 'income', signedAmount: 200,
          accountId: 'b', accountName: 'Валютный счёт', currency: 'AMD', reasons: [], matches: [] },
        { position: 3, status: 'selected', selected: true, description: 'Обмен', type: 'transfer', signedAmount: -75,
          accountId: 'a', accountName: 'Карта', currency: 'RUB', toAccountId: 'b', toAccountName: 'Валютный счёт',
          toCurrency: 'AMD', toAmount: 350, reasons: [], matches: [] },
        { position: 4, status: 'selected', selected: true, description: 'Оплата наличными', type: 'expense', signedAmount: -50,
          accountId: 'c', accountName: 'Наличные', currency: 'RUB', reasons: [], matches: [] },
      ],
    } }
    const allInitially = readable(render(statement))
    for (const title of ['Покупка', 'Поступление', 'Обмен', 'Оплата наличными']) {
      expect(allInitially).toContain(`Выбрать операцию: ${title}`)
    }
    expect(allInitially).toContain('После применения')
    fixture.changeAccount?.({ detail: { value: 'a' } })
    const first = readable(render(statement))
    expect(first).toContain('880 RUB')
    expect(first).not.toContain('Выбрать операцию: Поступление')
    fixture.changeAccount?.({ detail: { value: 'b' } })
    const second = readable(render(statement))
    expect(second).toContain('1 550 AMD')
    expect(second).not.toContain('Выбрать операцию: Покупка')
    expect(second).toContain('Выбрать операцию: Поступление')
    expect(second).toContain('+350 ֏')
    expect(second).toMatch(/Доходы<\/dt><dd[^>]*>550 AMD<\/dd>/)
    expect(second).toContain('<strong>Выбрано 4 из 4</strong>')
    expect(fixture.selection).toEqual({ version: 2 })
    expect(fixture.edited).not.toHaveBeenCalled()
    const report = statement.diagnostics as { rows: { position: number; selected: boolean }[] }
    const rows = report.rows.map(row => row.position === 3 ? { ...row, selected: false } : row)
    fixture.projectedBalances[1].projected = '1200'
    const withoutTransfer = readable(render({ ...statement, version: 3, diagnostics: { ...report, rows } }))
    expect(withoutTransfer).toMatch(/После применения<\/dt><dd[^>]*>1 200 AMD<\/dd>/)
    expect(withoutTransfer).toMatch(/Доходы<\/dt><dd[^>]*>200 AMD<\/dd>/)
    fixture.changeAccount?.({ detail: { value: 'c' } })
    const third = readable(render(statement))
    expect(third).toContain('250 RUB')
    expect(third).not.toContain('Выбрать операцию: Обмен')
    expect(third).toContain('Выбрать операцию: Оплата наличными')
    fixture.changeAccount?.({ detail: { value: '' } })
    fixture.changeAccount?.({ detail: { value: 'a' } })
    render(statement)
    fixture.viewEntries[fixture.viewEntries.length - 1]?.()
    const all = readable(render(statement))
    expect(all).toContain('Выбрать операцию: Покупка')
    expect(all).toContain('Выбрать операцию: Поступление')
    expect(all).toContain('После применения')
  })

  it('shows the original amount as credit on the receiving account for a same-currency transfer', () => {
    fixture.trackRow = true
    const transfer = { position: 1, status: 'selected', selected: true, description: 'Перевод', type: 'transfer', signedAmount: -70,
      accountId: 'a', accountName: 'Карта', currency: 'RUB', toAccountId: 'b', toAccountName: 'Кошелёк', toCurrency: 'RUB',
      reasons: [], matches: [] }
    const statement: TransactionDraft = { ...draft, bankRowsEditable: true, proposals: [], diagnostics: { schemaVersion: 1, rows: [transfer] } }
    render(statement)
    fixture.changeAccount?.({ detail: { value: 'a' } })
    const debit = readable(render(statement))
    expect(debit).toContain('Перевод. Карта → Кошелёк. −70 ₽')
    expect(debit).toMatch(/Расходы<\/dt><dd[^>]*>70 RUB<\/dd>/)
    fixture.changeAccount?.({ detail: { value: 'b' } })
    const credit = readable(render(statement))
    expect(credit).toContain('Перевод. Карта → Кошелёк. +70 ₽')
    expect(credit).toMatch(/Доходы<\/dt><dd[^>]*>70 RUB<\/dd>/)

    const missing = { ...transfer, toCurrency: 'AMD', status: 'needs_clarification', reasons: ['destination_amount_required'] }
    const unknownCredit = readable(render({ ...statement, diagnostics: { schemaVersion: 1, rows: [missing] } }))
    expect(unknownCredit).toContain('Перевод. Карта → Кошелёк. Нужно уточнить')
    expect(unknownCredit).toMatch(/Доходы<\/dt><dd[^>]*>—<\/dd>/)
    const zero = { ...transfer, toAmount: 0, status: 'needs_clarification', reasons: ['destination_invalid_amount'] }
    const zeroCredit = readable(render({ ...statement, diagnostics: { schemaVersion: 1, rows: [zero] } }))
    expect(zeroCredit).toContain('Перевод. Карта → Кошелёк. 0 ₽. Нужно уточнить')
    expect(zeroCredit).toMatch(/Доходы<\/dt><dd[^>]*>—<\/dd>/)

    const signMismatch = { ...transfer, signedAmount: 70, status: 'needs_clarification', reasons: ['sign_mismatch'] }
    const invalidSource = readable(render({ ...statement, diagnostics: { schemaVersion: 1, rows: [signMismatch] } }))
    expect(invalidSource).toMatch(/Доходы<\/dt><dd[^>]*>—<\/dd>/)
  })

  it('saves corrections in the editor and changes the selection only from the list', async () => {
    const statement = (status: string, reasons: string[], version: number): TransactionDraft => ({
      ...draft, bankRowsEditable: true, proposals: [], version, diagnostics: {
        schemaVersion: 1, rows: [{ position: 3, date: '2026-12-02', status, reasons, matches: [] }], totals: [], reconciliation: [],
      },
    })
    fixture.trackRow = true
    const disputed = statement('needs_clarification', ['invalid_date'], 6)
    const html = render(disputed)
    expect(html).toContain('Строка 3')
    expect(html).toContain('2 декабря')
    expect(html).not.toContain('Итоги выписки по валютам')
    fixture.rowActions[0]()
    const editor = render(disputed)
    expect(editor).toContain('role="dialog" data-open="true"')
    expect(editor).not.toContain('Исключить из черновика')
    const correction: BankDraftRowEdit = {
      accountId: 'card', currency: 'RUB', type: 'expense', date: '2026-12-03',
      signedAmount: -100, description: 'Уточнено',
    }
    fixture.saveRow?.(correction)
    await fixture.pendingMutation
    await Promise.resolve()
    expect(fixture.bankEdit).toHaveBeenLastCalledWith('package', 3, 6, { row: correction })
    expect(render(disputed)).toContain('role="dialog" data-open="false"')
    fixture.checkboxes.get('Выбрать операцию: Строка 3')?.({ detail: { checked: false }, target: { checked: false } })
    expect(fixture.bankEdit).toHaveBeenLastCalledWith('package', 3, 6, { excluded: true })
    await fixture.pendingMutation
    fixture.rowState = []
    render(statement('excluded', ['excluded_by_user'], 7))
    fixture.checkboxes.get('Выбрать операцию: Строка 3')?.({ detail: { checked: true }, target: { checked: true } })
    expect(fixture.bankEdit).toHaveBeenLastCalledWith('package', 3, 7, { excluded: false })
    const duplicate = statement('already_accounted', ['exact_duplicate'], 8)
    expect(render(duplicate)).toContain('Точный дубль')
    fixture.rowActions[0]()
    const duplicateEditor = render(duplicate)
    expect(duplicateEditor).toContain('role="dialog" data-open="true"')
    expect(duplicateEditor).not.toContain('Включить в черновик')
    fixture.checkboxes.get('Выбрать операцию: Строка 3')?.({ detail: { checked: true }, target: { checked: true } })
    expect(fixture.bankEdit).toHaveBeenLastCalledWith('package', 3, 8, { excluded: false })
    fixture.rowState = []
    const restored = render(statement('needs_clarification', ['invalid_date'], 9))
    expect(restored).toContain('Нужно уточнить')
    expect(restored).toContain('Выбрано 1 из 1')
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

  it('uses one-based proposal positions and sends an explicit inclusion for an initially unchecked duplicate', async () => {
    const statement: TransactionDraft = { ...draft, bankRowsEditable: true, proposals: [{
      ...draft.proposals[0], id: 'first-proposal',
      after: { type: 'expense', accountId: 'bank', date: '2026-12-08', amount: 100, currency: 'RUB',
        description: 'Первая' } as Transaction,
    }], diagnostics: { schemaVersion: 1, totals: [], reconciliation: [], rows: [
      { position: 1, status: 'already_accounted', selected: false, description: 'Проверенный дубль', reasons: [], matches: [] },
      { position: 2, status: 'selected', selected: true, proposalPosition: 1, reasons: [], matches: [] },
    ] } }
    const html = readable(render(statement))
    expect(html).toMatch(/Расходы<\/dt><dd[^>]*>100 RUB<\/dd>/)
    expect(html).toContain('aria-label="Выбрать операцию: Проверенный дубль" data-checked="false"')
    const updated = { ...statement, version: 3, diagnostics: { ...statement.diagnostics as Record<string, unknown>, rows: [
      { position: 1, status: 'selected', selected: true, description: 'Проверенный дубль', reasons: [], matches: [] },
    ] } }
    fixture.bankEdit.mockResolvedValueOnce(updated)
    fixture.checkboxes.get('Выбрать операцию: Проверенный дубль')?.({ detail: { checked: true }, target: { checked: true } })
    await fixture.pendingMutation
    expect(fixture.bankEdit).toHaveBeenCalledWith('package', 1, 2, { excluded: false })
    expect(fixture.value).toHaveBeenCalledWith(['transaction-draft-packages', 'user', 'detail', 'package'], updated)
    expect(render(updated)).toContain('aria-label="Выбрать операцию: Проверенный дубль" data-checked="true"')
    expect(render({ ...statement, source: 'external' })).not.toContain('Сверка с выпиской')
  })

  it('applies a partial saved selection, returns to active drafts and shows only written operations by direct link', async () => {
    const rows = [
      { position: 1, proposalPosition: 1, status: 'selected', selected: true, description: 'Поступление', type: 'income',
        accountId: 'a', accountName: 'Карта', currency: 'RUB', signedAmount: 100, reasons: [], matches: [] },
      { position: 2, status: 'excluded', selected: false, description: 'Продукты', reasons: [], matches: [] },
      { position: 3, status: 'needs_clarification', selected: false, description: 'Снятие наличных', reasons: ['destination_account_required'], matches: [] },
    ]
    const report = { schemaVersion: 1, rows, totals: [], reconciliation: [] }
    fixture.package = { ...draft, diagnostics: report }
    const applied: TransactionDraft = {
      ...fixture.package, version: 3, status: 'applied',
      proposals: [{ ...draft.proposals[0], status: 'applied' }],
      diagnostics: { ...report, rows: [{ ...rows[0], status: 'applied', selected: false }, ...rows.slice(1)] },
    }
    fixture.runMutation = true
    fixture.confirm.mockResolvedValueOnce(applied)

    const html = readable(renderToStaticMarkup(<TransactionDraftPage />))
    expect(html).toContain('Выбрано 1 из 3')
    expect(html).toContain('8 800 RUB')
    const actions = '<div class="bank-draft__toolbar-actions"><button>Применить</button><button>Отклонить</button></div>'
    expect(html).toContain(actions)
    expect(html.indexOf(actions)).toBeLessThan(html.indexOf('bank-draft__row'))
    fixture.actions.get('Применить')?.()
    const dialog = fixture.alert.mock.calls[0][0]
    expect(dialog.message).toBe('Будет записано операций: 1 из 3. Черновик будет закрыт целиком.')
    dialog.buttons[1].handler()
    await fixture.pendingMutation

    expect(fixture.confirm).toHaveBeenCalledWith('package', { version: 2 })
    expect(fixture.value).toHaveBeenCalledWith(['transaction-draft-packages', 'user', 'detail', 'package'], applied)
    expect(fixture.push).toHaveBeenCalledWith('/transaction-draft-packages', 'back', 'replace')
    const result = render(applied)
    expect(result).toContain('Пакет применён')
    expect(result).toContain('Поступление')
    expect(result).not.toContain('Продукты')
    expect(result).not.toContain('Снятие наличных')
    expect(result).not.toContain('Выбрать операцию')
    expect(fixture.queryEnabled).toBe(false)
  })

  it('confirms rejection and keeps the whole statement in a read-only history entry', async () => {
    const initial: TransactionDraft = { ...draft, bankRowsEditable: true, diagnostics: {
      schemaVersion: 1, totals: [], reconciliation: [], rows: [{
        position: 6, status: 'needs_clarification', selected: true, description: 'Проезд', signedAmount: -42, date: '2026-12-10',
        currency: 'RUB', reasons: ['account_required'], matches: [],
      }],
    } }
    const rejected: TransactionDraft = { ...initial, status: 'rejected', rejectedAt: '2026-12-12', version: 3, bankRowsEditable: false }
    fixture.package = initial
    fixture.reject.mockResolvedValueOnce(rejected)
    fixture.runMutation = true
    renderToStaticMarkup(<TransactionDraftPage />)
    fixture.actions.get('Отклонить')?.()
    expect(fixture.reject).not.toHaveBeenCalled()
    const dialog = fixture.alert.mock.calls[0][0]
    expect(dialog.message).toBe('Черновик будет закрыт без применения изменений.')
    dialog.buttons[1].handler()
    await fixture.pendingMutation
    expect(fixture.reject).toHaveBeenCalledWith('package', 2)
    expect(fixture.push).toHaveBeenCalledWith('/transaction-draft-packages', 'back', 'replace')
    const html = render(rejected)
    expect(html).toContain('Пакет отклонён')
    expect(html).toContain('Проезд')
    expect(html).not.toContain('bank-draft__row--review')
    expect(html).not.toContain('>Отклонить<')
    expect(html).not.toContain('Выбрать операцию')
    expect(fixture.rowActions).toEqual([])
  })

  it('disables bank edits when the linked operation has lost account access', () => {
    fixture.trackRow = true
    const data: TransactionDraft = { ...draft, bankRowsEditable: true, proposals: [
      { ...draft.proposals[0], status: 'conflict', conflict: 'access_changed' },
    ], diagnostics: { schemaVersion: 1, reconciliation: [], totals: [], rows: [{
      position: 1, proposalPosition: 1, status: 'needs_clarification', reasons: ['account_unavailable'], matches: [],
    }] } }
    expect(render(data)).toContain('Доступ к счёту изменился')
    fixture.rowActions[0]()
    const html = render(data)
    expect(html).toContain('role="dialog" data-open="true"')
    expect(html).toContain('Закрыть')
    expect(html).not.toContain('Исключить')
    expect(fixture.saveRow).toBeUndefined()
  })

  it.each(['preview conflict', 'read-only package'] as const)('opens bank row details without an editor for a %s', (restriction) => {
    fixture.trackRow = true
    const canEdit = restriction === 'preview conflict'
    if (canEdit) fixture.queryError = { isAxiosError: true, response: { status: 409, data: {
      conflicts: [{ position: 1, reason: 'access_changed' }],
    } } }
    const proposals = canEdit ? [{ ...draft.proposals[0], after: { type: 'expense', description: 'Покупка', currency: 'RUB',
      amount: 100, date: '2026-12-08' } as Transaction }] : []
    const data: TransactionDraft = { ...draft, bankRowsEditable: canEdit, proposals, diagnostics: { schemaVersion: 1, rows: [{
      position: 1, proposalPosition: canEdit ? 1 : undefined, status: 'selected', description: 'Покупка', reasons: [], matches: [],
    }] } }
    expect(render(data)).not.toContain('Выбрать операцию: Покупка')
    fixture.rowActions[0]()
    expect(render(data)).toContain('>Закрыть<')
    expect(fixture.saveRow).toBeUndefined()
  })

  it('keeps completed packages in history and opens diagnostics at the same route', () => {
    fixture.history = [{ ...costDraft, status: 'applied', appliedAt: '2026-12-11' }, { ...draft, id: 'bank' }]
    const html = renderToStaticMarkup(<TransactionDraftsPage view="history" />)
    expect(html).toContain('История черновиков')
    expect(html).toContain('Правка транзакций')
    expect(html).toContain('11 дек. 2026 г. · Применён')
    expect(html).toContain('href="/transaction-draft-packages/package"')
    expect(html).toContain('Черновик')
    fixture.package = costDraft
    expect(readable(renderToStaticMarkup(<TransactionDraftPage />))).toContain('−1 569,4118 ₽')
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

describe('mixed transaction packages', () => {
  it('shows field changes, explicit deletions, opening-rate assumptions and a destructive confirmation summary', () => {
    const tx = (id: string, amount: number, description: string): Transaction => ({
      id, accountId: 'a', accountName: 'EUR-счёт', toAccountId: null, toAmount: null, type: 'expense', currency: 'EUR', amount,
      defaultCurrency: 'RUB', defaultCurrencyAmount: 100, exchangeRate: null, categoryId: null, description,
      date: '2026-12-10T00:00:00Z', createdAt: '2026-12-10T12:00:00Z', createdBy: 'user', shares: [], tags: [],
    })
    const before = tx('saved', 2, 'Старое описание')
    const statement: TransactionDraft = { ...draft, source: 'transaction_batch', proposals: [
      { id: 'create', kind: 'create', status: 'pending', before: null, after: tx('new', 3, 'Новая покупка') },
      { id: 'update', kind: 'update', status: 'pending', before, after: { ...before, amount: 4, defaultCurrencyAmount: 300, description: 'Новое описание' } },
      { id: 'delete', kind: 'delete', status: 'pending', before: tx('duplicate', 5, 'Лишняя запись'), after: null },
    ], scenarioCost: { baseCurrency: 'RUB', expenses: 1, inputProposalIds: ['create', 'update', 'delete'], openingBalances: [
      { accountId: 'a', accountName: 'EUR-счёт', currency: 'EUR', amount: 10, date: '2026-01-01T00:00:00Z', baseCurrency: 'RUB', rate: 7 },
    ] } }
    const html = readable(render(statement))
    expect(html).not.toContain('>Добавление<')
    expect(html).not.toContain('>Изменение<')
    expect(html).not.toContain('>Удаление<')
    expect(html).not.toContain('Старое описание')
    expect(html).not.toContain('draft-diff')
    expect(html).toContain('Новое описание')
    expect(html).toContain('<del class="draft-amount-before">−100 ₽</del>')
    expect(html).toContain('300 ₽')
    expect(html).toContain('Лишняя запись')
    expect(html).not.toContain('1 EUR = 7 RUB')
    expect(html).not.toContain('FIFO')
    expect(html).toContain('>Отклонить<')
    fixture.actions.get('Применить')?.()
    expect(fixture.alert.mock.calls[0][0].message).toContain('Добавить: 1. Изменить: 1. Удалить: 1.')
  })
})

describe('unified draft transaction list', () => {
  const before: Transaction = {
    id: 'saved', accountId: 'a', accountName: 'Арцах', toAccountId: null, toAmount: null, type: 'expense', currency: 'EUR', amount: 22.58,
    defaultCurrency: 'RUB', defaultCurrencyAmount: 2025.31, exchangeRate: null, categoryId: 'food', categoryName: 'Продукты', description: 'Suica',
    date: '2026-11-25T00:00:00Z', createdAt: '2026-11-25T12:00:00Z', createdBy: 'user', shares: [], tags: [],
  }
  it.each(['transaction_batch', 'transaction_edit', 'expense_cost_recalculation'])('uses the standard row and compact diff for %s', source => {
    const html = readable(render({ ...draft, source, proposals: [{ id: 'edit', kind: 'update', status: 'pending', before, after: { ...before, defaultCurrencyAmount: 2213.089 } }] }))
    expect(html).toContain('draft-operation--update')
    expect(html).toContain('Выбрано 1 из 1')
    expect(html).toContain('Среда, 25 ноября')
    expect(html).toContain('aria-label="Выбрать операцию: Suica"')
    expect(html).toContain('<del class="draft-amount-before">−2 025,31 ₽</del>')
    expect(html).toContain('2 213,089 ₽')
    expect(html).not.toContain('22,58 EUR → 22,58 EUR')
    expect(html).not.toContain('>Исключить<')
  })

  it('keeps duplicate rows distinct from additions in the bank list, including explicitly selected duplicates', () => {
    const html = render({ ...draft, bankRowsEditable: true, proposals: [], diagnostics: { schemaVersion: 1, rows: [
      { position: 1, status: 'selected', selected: true, type: 'expense', signedAmount: -10, currency: 'EUR', date: '2026-11-25', accountId: 'a', description: 'Новая', reasons: [], matches: [] },
      { position: 2, status: 'already_accounted', selected: true, type: 'expense', signedAmount: -10, currency: 'EUR', date: '2026-11-25', accountId: 'a', description: 'Дубль', reasons: [], matches: [{ kind: 'row', reason: 'same_values', position: 1 }] },
    ] } })
    expect(html).toContain('draft-operation--create')
    expect(html).toContain('draft-operation--duplicate')
    expect(html).not.toContain('>Добавление<')
    expect(html).not.toContain('draft-operation__status')
  })
})

describe('shared draft summaries', () => {
  it('totals multiple currencies, excludes internal transfers and includes external incoming transfers', () => {
    fixture.currentAccounts = [{ id: 'a', balance: { totalNative: 0 } }, { id: 'b', balance: { totalNative: 0 } }]
    fixture.currencyRates = [{ code: 'RUB', rateToUsd: 100 }, { code: 'EUR', rateToUsd: 2 }]
    fixture.projectedBalances = [{ accountId: 'a', accountName: 'Карта', currency: 'RUB', projected: '300' }, { accountId: 'b', accountName: 'Евро', currency: 'EUR', projected: '10' }]
    const row = { status: 'selected', selected: true, date: '2026-12-10', reasons: [], matches: [] }
    const statement: TransactionDraft = { ...draft, proposals: [], bankRowsEditable: true, diagnostics: { schemaVersion: 1, rows: [
      { ...row, position: 1, type: 'expense', signedAmount: -10, currency: 'RUB', accountId: 'a' },
      { ...row, position: 2, type: 'income', signedAmount: 20, currency: 'EUR', accountId: 'b' },
      { ...row, position: 3, type: 'transfer', signedAmount: -50, currency: 'RUB', accountId: 'a', toAccountId: 'b', toAmount: 1, toCurrency: 'EUR' },
      { ...row, position: 4, type: 'transfer', signedAmount: -2, currency: 'EUR', accountId: 'foreign', toAccountId: 'b', toAmount: 2, toCurrency: 'EUR' },
      { ...row, position: 5, type: 'expense', signedAmount: -3, currency: 'EUR', accountId: 'b', defaultCurrency: 'RUB', defaultCurrencyAmount: 400 },
    ] } }
    const html = readable(render(statement))
    expect(html).toMatch(/После применения<\/dt><dd[^>]*>800 RUB<\/dd>/)
    expect(html).toMatch(/Расходы<\/dt><dd[^>]*>410 RUB<\/dd>/)
    expect(html).toMatch(/Доходы<\/dt><dd[^>]*>1 100 RUB<\/dd>/)
    fixture.currencyRates = []
    expect(readable(render(statement))).toMatch(/После применения<\/dt><dd[^>]*>—<\/dd>/)
  })

  it('counts one expense when amount and equivalent corrections target the same saved transaction', () => {
    fixture.projectedBalances = [{ accountId: 'a', accountName: 'Евро', currency: 'EUR', projected: '100' }]
    const before: Transaction = { id: 'saved', accountId: 'a', accountName: 'Евро', type: 'expense', currency: 'EUR', amount: 2,
      defaultCurrency: 'RUB', defaultCurrencyAmount: 100, date: '2026-12-10', description: 'Кофе', toAccountId: null, toAmount: null, exchangeRate: null, categoryId: null, shares: [], tags: [], createdAt: '', createdBy: 'user' }
    const amount = { ...before, amount: 4 }
    const html = readable(render({ ...draft, source: 'transaction_batch', proposals: [
      { id: 'native', kind: 'update', status: 'pending', before, after: amount },
      { id: 'equivalent', kind: 'update', status: 'pending', before: amount, after: { ...amount, defaultCurrencyAmount: 300 }, costRecalculation: true },
    ] }))
    expect(html).toMatch(/Расходы<\/dt><dd[^>]*>4 EUR<\/dd>/)
    expect(html).toContain('transactions-date-divider__total is-expense">−300 ₽')
    expect(html).not.toContain('FIFO')
  })
})

it('shows a known credit amount when the bank transaction type still needs clarification', () => {
  const html = readable(render({ ...draft, proposals: [], diagnostics: { schemaVersion: 1, rows: [{
    position: 1, status: 'needs_clarification', selected: false, description: 'Уточнить тип', signedAmount: -1,
    currency: 'EUR', toCurrency: 'RUB', toAmount: 300, reasons: ['invalid_type'], matches: [],
  }] } }))
  expect(html).toContain('transaction-item__amount-meta">300 ₽')
})

it('does not invent a previous base-currency amount when the saved amount was unknown', () => {
  const before: Transaction = { id: 'saved', accountId: 'a', type: 'expense', currency: 'EUR', amount: 2, description: 'Кофе',
    defaultCurrency: null, defaultCurrencyAmount: null, date: '2026-12-10', toAccountId: null, toAmount: null, categoryId: null, exchangeRate: null, shares: [], tags: [], createdAt: '', createdBy: 'user' }
  const html = readable(render({ ...draft, source: 'transaction_edit', proposals: [{ id: 'equivalent', kind: 'update', status: 'pending', before, after: { ...before, defaultCurrency: 'RUB', defaultCurrencyAmount: 300 } }] }))
  expect(html).toContain('transaction-item__amount--expense">−300 ₽')
  expect(html).toContain('transaction-item__amount-meta">−2 €')
  expect(html).not.toContain('draft-amount-before')
})

it('restores an excluded proposal through the main checkbox and saves the explicit choice', async () => {
  const restored: TransactionDraft = { ...draft, version: 3, proposals: draft.proposals.map(p => p.id === 'excluded' ? { ...p, status: 'pending' } : p) }
  fixture.bankEdit.mockResolvedValueOnce(restored)
  render()
  fixture.checkboxes.get('Выбрать операцию: Операция')?.({ detail: { checked: true }, target: { checked: true } })
  await fixture.pendingMutation
  expect(fixture.bankEdit).toHaveBeenCalledWith('package', 'excluded', { version: 2, excluded: false })
  expect(fixture.value).toHaveBeenCalledWith(['transaction-draft-packages', 'user', 'detail', 'package'], restored)
  expect(fixture.confirm).not.toHaveBeenCalled()
})

it.each(['create', 'update', 'delete'] as const)('does not submit an unchecked %s action', kind => {
  const tx = { id: 'saved', accountId: 'a', amount: 10, currency: 'RUB', type: 'expense', date: '2026-12-10', description: 'Операция', tags: [], shares: [] } as unknown as Transaction
  const data: TransactionDraft = { ...draft, source: 'transaction_batch', proposals: [
    { id: 'create', kind: 'create', status: 'pending', before: null, after: { ...tx, id: 'new', description: 'Новая' } },
    { id: 'update', kind: 'update', status: 'pending', before: tx, after: { ...tx, description: 'Правка' } },
    { id: 'delete', kind: 'delete', status: 'pending', before: { ...tx, id: 'deleted', description: 'Удаляемая' }, after: null },
  ] }
  render(data)
  fixture.checkboxes.get(`Выбрать операцию: ${{ create: 'Новая', update: 'Правка', delete: 'Удаляемая' }[kind]}`)?.({ detail: { checked: false }, target: { checked: true } })
  render(data)
  fixture.actions.get('Применить')?.()
  fixture.alert.mock.calls[fixture.alert.mock.calls.length - 1]?.[0].buttons[1].handler()
  expect(fixture.submitted).toHaveBeenLastCalledWith({ version: draft.version, proposalIds: ['create', 'update', 'delete'].filter(id => id !== kind) })
})
