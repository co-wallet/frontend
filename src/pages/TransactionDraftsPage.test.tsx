import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TransactionDraft, TransactionDraftSelection } from '@/api/transactionDrafts'
import { DraftReview, ProjectedBalances } from './TransactionDraftsPage'

const fixture = vi.hoisted(() => ({
  omitted: new Set<string>(),
  queryError: null as unknown,
  queryEnabled: false,
  selection: { version: 0, proposalIds: [] } as TransactionDraftSelection,
  toggle: undefined as ((event: { detail: { checked: boolean } }) => void) | undefined,
  selectAll: undefined as (() => void) | undefined,
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: () => [fixture.omitted, (update: Set<string> | ((value: Set<string>) => Set<string>)) => {
    fixture.omitted = typeof update === 'function' ? update(fixture.omitted) : update
  }] }
})
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({}),
  useQuery: ({ queryKey, enabled }: { queryKey: unknown[]; enabled: boolean }) => {
    fixture.selection = queryKey[queryKey.length - 1] as TransactionDraftSelection
    fixture.queryEnabled = enabled
    const projected = fixture.selection.proposalIds.includes('refund') ? '9000' : '8800'
    return {
      data: [{ accountId: 'a', currency: 'RUB', accountName: 'Карта', projected }],
      isSuccess: enabled && !fixture.queryError, isError: !!fixture.queryError, error: fixture.queryError,
    }
  },
  useMutation: () => ({ reset: vi.fn() }),
}))
vi.mock('@ionic/react', () => ({
  useIonAlert: () => [vi.fn()],
  IonList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonListHeader: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonItem: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  IonButton: ({ children, disabled, onClick }: { children: ReactNode; disabled?: boolean; onClick?: () => void }) => {
    if (children === 'Выбрать все') fixture.selectAll = disabled ? undefined : onClick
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
vi.mock('@/components/layout/AppContent', () => ({ AppContent: () => null }))
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }))
vi.mock('@/store/authStore', () => ({ useAuthStore: vi.fn() }))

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
})
