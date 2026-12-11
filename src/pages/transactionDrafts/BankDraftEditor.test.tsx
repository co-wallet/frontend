import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Transaction } from '@/api/transactions'
import { BankDraftEditor } from './BankDraftEditor'
import type { BankDraftRow } from './BankDraftReview'

const fixture = vi.hoisted(() => ({
  state: undefined as unknown,
  handlers: new Map<string, (event: { detail: { value?: string; checked?: boolean } }) => void>(),
  pending: false,
  failed: false,
  submit: undefined as (() => void) | undefined,
  save: vi.fn(),
  dismiss: vi.fn(),
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: (initial: () => unknown) => {
    fixture.state ??= initial()
    return [fixture.state, (update: (current: unknown) => unknown) => { fixture.state = update(fixture.state) }]
  } }
})
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: fixture.failed ? undefined : [
    { id: 'rub', name: 'Карта', currency: 'RUB' }, { id: 'amd', name: 'Кошелёк', currency: 'AMD' },
    { id: 'cash', name: 'Наличные', currency: 'RUB' },
  ], isPending: fixture.pending, isError: fixture.failed }),
}))
vi.mock('@/components/layout/AppContent', () => ({ AppContent: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/AccountSelect', () => ({ AccountSelect: ({ label, value, onChange }: {
  label: string; value: string; onChange: (id: string) => void;
}) => {
  fixture.handlers.set(label, event => onChange(event.detail.value ?? ''))
  return <div aria-label={label} data-selected={value} />
} }))
vi.mock('@/components/EntityForm', () => ({ EntityFormHeader: ({ onSubmit, disabled }: { onSubmit: () => void; disabled: boolean }) => {
  fixture.submit = disabled ? undefined : onSubmit
  return <button disabled={disabled}>Сохранить</button>
} }))
vi.mock('@ionic/react', () => {
  const Container = ({ children }: { children: ReactNode }) => <div>{children}</div>
  return {
    IonButton: Container, IonItem: Container, IonList: Container, IonSelectOption: Container,
    IonModal: ({ children, isOpen, canDismiss, onDidDismiss }: {
      children: ReactNode; isOpen: boolean; canDismiss: boolean; onDidDismiss: () => void;
    }) => <div data-open={isOpen} data-dismissable={canDismiss} onClick={onDidDismiss}>{children}</div>,
    IonInput: ({ label, value, onIonInput }: { label: string; value: string; onIonInput: never }) => {
      fixture.handlers.set(label, onIonInput)
      return <input aria-label={label} value={value} readOnly />
    },
    IonSelect: ({ children, label, value, onIonChange }: { children: ReactNode; label: string; value: string; onIonChange: never }) => {
      fixture.handlers.set(label, onIonChange)
      return <div aria-label={label} data-selected={value}>{children}</div>
    },
    IonCheckbox: ({ checked, children, onIonChange }: { checked: boolean; children: string; onIonChange: never }) => {
      fixture.handlers.set(children, onIonChange)
      return <input type="checkbox" aria-label={children} checked={checked} readOnly />
    },
  }
})

const row: BankDraftRow = {
  position: 2, status: 'possible_duplicate', type: 'expense', currency: 'RUB', description: 'Кофе', signedAmount: -42.5,
  reasons: [], matches: [{ kind: 'transaction', reason: 'same_details' }],
}

const field = (label: string, value: string | boolean) => fixture.handlers.get(label)?.({
  detail: typeof value === 'boolean' ? { checked: value } : { value },
})
const render = (props: Partial<Parameters<typeof BankDraftEditor>[0]> = {}) => renderToStaticMarkup(<BankDraftEditor
  row={row} userId="user" open saving={false} save={fixture.save} close={() => {}} dismiss={fixture.dismiss} {...props} />)

beforeEach(() => {
  fixture.state = undefined
  fixture.handlers.clear()
  fixture.pending = false
  fixture.failed = false
  fixture.submit = undefined
  fixture.save.mockClear()
})

it('fills the recognized amount and builds a corrected signed row after the missing fields are provided', () => {
  expect(render()).toContain('value="42.5"')
  expect(fixture.submit).toBeUndefined()
  field('Счёт', 'rub')
  field('Дата', '2026-12-06')
  field('Это отдельная операция', true)
  render()
  field('Сумма · RUB', '51,13786')
  field('Описание', 'Кофейня')
  render()
  fixture.submit?.()
  expect(fixture.save).toHaveBeenCalledWith({ accountId: 'rub', currency: 'RUB', type: 'expense', date: '2026-12-06',
    signedAmount: -51.1378, description: 'Кофейня', includePossibleDuplicate: true })
  const closing = render({ open: false })
  expect(closing).toContain('data-open="false"')
})

it('prefills an existing transfer and requires two different accounts and an amount in the credited currency', () => {
  const tx = { type: 'transfer', accountId: 'rub', toAccountId: 'amd', amount: 100, toAmount: 320,
    date: '2026-12-06T00:00:00Z', description: null } as Transaction
  const initial = render({ tx, row: undefined })
  expect(initial).toContain('value="320"')
  expect(initial).toContain('Сумма зачисления · AMD')
  field('Сумма зачисления · AMD', '')
  render({ tx })
  expect(fixture.submit).toBeUndefined()
  field('Сумма зачисления · AMD', '340')
  field('Счёт зачисления', 'rub')
  render({ tx })
  expect(fixture.submit).toBeUndefined()
  field('Счёт зачисления', 'amd')
  render({ tx })
  fixture.submit?.()
  expect(fixture.save).toHaveBeenCalledWith(expect.objectContaining({ toAccountId: 'amd', toCurrency: 'AMD', toAmount: 340, signedAmount: -100 }))
  field('Тип операции', 'income')
  render({ tx })
  fixture.submit?.()
  expect(fixture.save.mock.lastCall?.[0]).toEqual({ accountId: 'rub', currency: 'RUB', type: 'income', date: '2026-12-06',
    signedAmount: 100, description: '', includePossibleDuplicate: false })
})

it('reports account loading and errors and disables dismissal during a save', () => {
  fixture.pending = true
  expect(render()).toContain('Загружаем счета')
  fixture.pending = false
  fixture.failed = true
  const html = render({ row: undefined, saving: true, error: 'Ошибка сохранения' })
  expect(html).toContain('Не удалось загрузить счета')
  expect(html).toContain('<p role="alert">Ошибка сохранения</p>')
  expect(html).toContain('data-dismissable="false"')
})

it('accepts fractional amounts, rejects zero, and leaves the transfer credit optional within one currency', () => {
  render()
  field('Дата', '2026-12-06')
  field('Тип операции', 'transfer')
  field('Сумма', '0,5')
  render()
  field('Счёт зачисления', 'amd')
  expect(render()).toContain('Сумма зачисления · AMD')
  expect(fixture.submit).toBeUndefined()
  field('Счёт', 'rub')
  render()
  field('Сумма зачисления · AMD', '0,4')
  render()
  fixture.submit?.()
  expect(fixture.save).toHaveBeenLastCalledWith(expect.objectContaining({ signedAmount: -0.5, toAmount: 0.4 }))

  field('Счёт зачисления', 'cash')
  expect(render()).not.toContain('Сумма зачисления · RUB')
  fixture.submit?.()
  expect(fixture.save).toHaveBeenLastCalledWith(expect.objectContaining({ toAccountId: 'cash', signedAmount: -0.5 }))
  expect(fixture.save.mock.lastCall?.[0]).not.toHaveProperty('toAmount')
  field('Сумма · RUB', '0')
  render()
  expect(fixture.submit).toBeUndefined()
})

it('prefills the recognized account and date and requires an unknown amount and type', () => {
  const html = render({ row: { position: 1, status: 'needs_clarification', date: '2026-12-05T00:00:00Z',
    accountId: 'rub', reasons: ['invalid_amount', 'invalid_type'], matches: [] } })
  expect(html).toMatch(/aria-label="Сумма · RUB"[^>]*value=""/)
  expect(html).toContain('value="2026-12-05"')
  expect(html).toContain('aria-label="Счёт" data-selected="rub"')
  expect(html).toContain('aria-label="Тип операции" data-selected=""')
  expect(html).toMatch(/aria-label="Описание"[^>]*value=""/)
})

it('requires a calendar date even when the remaining row fields are known', () => {
  render({ row: { ...row, status: 'needs_clarification', accountId: 'rub', reasons: ['invalid_date'] } })
  expect(fixture.submit).toBeUndefined()
  field('Дата', '2026-12-06')
  render()
  expect(fixture.submit).toBeDefined()
})

it('shows a recognized zero transfer credit while requiring correction', () => {
  const html = render({ row: { ...row, status: 'needs_clarification', type: 'transfer', accountId: 'rub',
    toAccountId: 'amd', toAmount: 0, date: '2026-12-06', reasons: ['destination_invalid_amount'] } })
  expect(html).toMatch(/aria-label="Сумма зачисления · AMD"[^>]*value="0"/)
  expect(fixture.submit).toBeUndefined()
})
