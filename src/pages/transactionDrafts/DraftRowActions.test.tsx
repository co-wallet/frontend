import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import type { BankDraftRowEdit, TransactionDraftProposal } from '@/api/transactionDrafts'
import { DraftRowActions } from './DraftRowActions'

const fixture = vi.hoisted(() => ({
  state: [] as unknown[],
  index: 0,
  open: undefined as (() => void) | undefined,
  submit: undefined as ((row: BankDraftRowEdit) => void) | undefined,
  dismiss: undefined as (() => void) | undefined,
  cancel: undefined as (() => void) | undefined,
  buttons: new Map<string, () => void>(),
  save: vi.fn(),
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: (initial: unknown) => {
    const slot = fixture.index++
    if (slot >= fixture.state.length) fixture.state[slot] = initial
    return [fixture.state[slot], (value: unknown) => { fixture.state[slot] = value }]
  } }
})
vi.mock('@ionic/react', () => ({
  IonButton: ({ children, onClick }: { children: ReactNode; onClick: () => void }) => {
    if (children === 'Исправить') fixture.open = onClick
    if (typeof children === 'string') fixture.buttons.set(children, onClick)
    return <button>{children}</button>
  },
}))
vi.mock('./BankDraftEditor', () => ({
  BankDraftEditor: ({ save, dismiss, close, open, error }: {
    save: (row: BankDraftRowEdit) => void; dismiss: () => void; close: () => void; open: boolean; error?: string;
  }) => {
    fixture.submit = save
    fixture.dismiss = dismiss
    fixture.cancel = close
    return <section data-open={open}>{error ?? 'Редактор строки'}</section>
  },
}))

const proposal: TransactionDraftProposal = { id: 'legacy', kind: 'create', status: 'pending', before: null,
  after: { id: '', type: 'expense', categoryId: 'groceries', tags: [{ id: 'tag', name: 'дом' }] } as TransactionDraftProposal['after'],
}
const corrected: BankDraftRowEdit = {
  accountId: 'rub', currency: 'RUB', signedAmount: -42.50, date: '2026-12-05', type: 'expense', description: 'Кофе',
}

function render(props: Partial<Parameters<typeof DraftRowActions>[0]> = {}) {
  fixture.index = 0
  return renderToStaticMarkup(<DraftRowActions userId="owner" busy={false} bankEditable={false} proposal={proposal} save={fixture.save} {...props} />)
}

beforeEach(() => {
  fixture.state = []
  fixture.open = undefined
  fixture.submit = undefined
  fixture.dismiss = undefined
  fixture.cancel = undefined
  fixture.buttons.clear()
  fixture.save.mockReset().mockResolvedValue(undefined)
})

it('saves a corrected legacy proposal using the regular transaction request', async () => {
  expect(render()).toContain('Исправить')
  fixture.open?.()
  expect(render()).toContain('data-open="true"')
  fixture.submit?.(corrected)
  await Promise.resolve()
  expect(fixture.save).toHaveBeenCalledWith({ proposalId: 'legacy', change: { create: {
    accountId: 'rub', amount: 42.50, currency: 'RUB', date: '2026-12-05T00:00:00Z', type: 'expense',
    description: 'Кофе', categoryId: 'groceries', tags: ['дом'],
  } } })
  expect(render()).toContain('data-open="false"')
  fixture.dismiss?.()
  expect(render()).not.toContain('Редактор строки')
})

it('submits corrections by position and keeps the editor open on error', async () => {
  const props: Partial<Parameters<typeof DraftRowActions>[0]> = { bankEditable: true, proposal: undefined,
    row: { position: 4, status: 'possible_duplicate', reasons: [], matches: [] },
    children: ({ open }) => { fixture.open = open; return null },
  }
  fixture.save.mockRejectedValueOnce(new Error('Network failure'))
  render(props)
  fixture.open?.()
  render(props)
  fixture.submit?.(corrected)
  await Promise.resolve()
  expect(fixture.save).toHaveBeenCalledWith({ position: 4, change: { row: corrected } })
  const html = render(props)
  expect(html).toContain('data-open="true"')
  expect(html).toContain('Не удалось сохранить строку')
  fixture.cancel?.()
  expect(render(props)).toContain('data-open="false"')
})

it('limits editing to eligible rows and allows rejected proposals to be restored', () => {
  expect(render({ proposal: { ...proposal, kind: 'update' } })).toContain('Исправить')
  expect(render({ proposal: { ...proposal, kind: 'delete' } })).not.toContain('Исправить')
  expect(render({ proposal: { ...proposal, status: 'pending', after: null } })).not.toContain('Исправить')
  const rejected = render({ proposal: { ...proposal, status: 'excluded' } })
  expect(rejected).toContain('Исправить')
  expect(rejected).not.toContain('Исключить')
  expect(rejected).toContain('Вернуть')
  expect(render({ proposal: undefined, bankEditable: false,
    row: { position: 2, status: 'needs_clarification', reasons: [], matches: [] },
  })).not.toContain('Исправить')
})

it('excludes and restores proposals in drafts that use proposal actions', () => {
  render()
  fixture.buttons.get('Исключить')?.()
  render({ proposal: { ...proposal, status: 'excluded' } })
  fixture.buttons.get('Вернуть')?.()
  expect(fixture.save).toHaveBeenNthCalledWith(1, { proposalId: 'legacy', change: { excluded: true } })
  expect(fixture.save).toHaveBeenNthCalledWith(2, { proposalId: 'legacy', change: { excluded: false } })
})

it('saves every field of an updated proposal without changing its operation kind', async () => {
  const props = { proposal: { ...proposal, kind: 'update' as const } }
  render(props)
  fixture.open?.()
  render(props)
  fixture.submit?.({ ...corrected, categoryId: null, tags: [], exchangeRate: 2 })
  await Promise.resolve()
  expect(fixture.save).toHaveBeenCalledWith({ proposalId: 'legacy', change: { update: {
    accountId: 'rub', amount: 42.5, currency: 'RUB', type: 'expense', date: '2026-12-05T00:00:00Z',
    description: 'Кофе', tags: [], exchangeRate: 2,
    clearFields: ['toAccountId', 'toAmount', 'categoryId', 'defaultCurrency', 'defaultCurrencyAmount'],
  } } })
})
