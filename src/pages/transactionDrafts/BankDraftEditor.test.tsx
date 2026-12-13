import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import type { Transaction } from '@/api/transactions'
import { BankDraftEditor } from './BankDraftEditor'
import type { BankDraftRow } from './BankDraftReview'

const fixture = vi.hoisted(() => ({
  state: undefined as unknown,
  options: new Map<string, string[]>(),
  ref: { current: '' },
  handlers: new Map<string, (event: { detail: { value?: string; checked?: boolean } }) => void>(),
  pending: false,
  failed: false,
  shared: false,
  submit: undefined as (() => void) | undefined,
  save: vi.fn(),
  dismiss: vi.fn(),
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useRef: () => fixture.ref, useState: (initial: () => unknown) => {
    fixture.state ??= initial()
    return [fixture.state, (update: (current: unknown) => unknown) => { fixture.state = update(fixture.state) }]
  } }
})
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({ data: fixture.failed ? undefined : {
    categories: [{ id: 'food', name: 'Продукты' }],
    'account-members': [{ userId: 'first', username: 'Аня', defaultShare: .6 }, { userId: 'second', username: 'Борис', defaultShare: .4 }],
    'transfer-accounts': [{ id: 'foreign', name: 'Чужой', currency: 'RUB', ownerUsername: 'other' }],
    currencies: [{ code: 'USD', rateToUsd: 1 }, { code: 'RUB', rateToUsd: 80 }],
    accounts: [
    { id: 'rub', name: 'Карта', currency: 'RUB', accessMode: fixture.shared ? 'shared' : 'personal' }, { id: 'amd', name: 'Кошелёк', currency: 'AMD' },
    { id: 'cash', name: 'Наличные', currency: 'RUB' },
  ] }[queryKey[0]], isPending: fixture.pending, isError: fixture.failed }),
}))
vi.mock('@/components/layout/AppContent', () => ({ AppContent: ({ children }: { children: ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/AccountSelect', () => ({ AccountSelect: ({ label, value, invalid, onChange, accounts }: {
  accounts: { id: string }[]; label: string; value: string; invalid?: boolean; onChange: (id: string) => void;
}) => {
  fixture.options.set(label, accounts.map(account => account.id))
  fixture.handlers.set(label, event => onChange(event.detail.value ?? ''))
  return <div aria-label={label} aria-invalid={invalid || undefined} data-selected={value} />
} }))
vi.mock('@/components/CategorySelect', () => ({ CategorySelect: ({ value, onChange }: {
  value: string; onChange: (id: string) => void;
}) => {
  fixture.handlers.set('Категория', event => onChange(event.detail.value ?? ''))
  return <div aria-label="Категория" data-selected={value} />
} }))
vi.mock('@/components/TagInput', () => ({ TagInput: ({ value, onPendingChange }: {
  value: string[]; onPendingChange: (tag: string) => void;
}) => {
  fixture.handlers.set('Теги', event => onPendingChange(event.detail.value ?? ''))
  return <div>{value.join(', ')}</div>
} }))
vi.mock('@/components/EntityForm', () => ({ EntityFormHeader: ({ onSubmit, disabled }: { onSubmit: () => void; disabled: boolean }) => {
  fixture.submit = disabled ? undefined : onSubmit
  return <button disabled={disabled}>Сохранить</button>
} }))
vi.mock('@ionic/react', () => {
  const Container = ({ children }: { children: ReactNode }) => <div>{children}</div>
  return {
    IonButton: Container, IonItem: Container, IonList: Container, IonSelectOption: Container, IonNote: Container, IonLabel: Container,
    IonModal: ({ children, isOpen, canDismiss, onDidDismiss }: {
      children: ReactNode; isOpen: boolean; canDismiss: boolean; onDidDismiss: () => void;
    }) => <div data-open={isOpen} data-dismissable={canDismiss} onClick={onDidDismiss}>{children}</div>,
    IonInput: ({ label, value, onIonInput, className }: { label: string; value: string; onIonInput: never; className?: string }) => {
      fixture.handlers.set(label, onIonInput)
      return <input aria-label={label} aria-invalid={className?.includes('ion-invalid') || undefined} value={value} readOnly />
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
  fixture.ref.current = ''
  fixture.handlers.clear()
  fixture.options.clear()
  fixture.pending = false
  fixture.failed = false
  fixture.shared = false
  fixture.submit = undefined
  fixture.save.mockClear()
})

it('fills the recognized amount and builds a corrected signed row after the missing fields are provided', () => {
  expect(render()).toContain('value="42.5"')
  expect(fixture.submit).toBeUndefined()
  field('Счёт', 'rub')
  field('Дата', '2026-12-06')
  expect(render()).not.toContain('Это отдельная операция')
  render()
  field('Сумма · RUB', '51,13786')
  field('Описание', 'Кофейня')
  render()
  fixture.submit?.()
  expect(fixture.save).toHaveBeenCalledWith({ accountId: 'rub', currency: 'RUB', type: 'expense', date: '2026-12-06',
    signedAmount: -51.1378, description: 'Кофейня', categoryId: null, tags: [] })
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
  field('Сумма зачисления · AMD', '340')
  render({ tx })
  fixture.submit?.()
  expect(fixture.save).toHaveBeenCalledWith(expect.objectContaining({ toAccountId: 'amd', toCurrency: 'AMD', toAmount: 340, signedAmount: -100 }))
  field('Тип операции', 'income')
  render({ tx })
  fixture.submit?.()
  expect(fixture.save.mock.lastCall?.[0]).toEqual({ accountId: 'rub', currency: 'RUB', type: 'income', date: '2026-12-06',
    signedAmount: 100, description: '', categoryId: null, tags: [] })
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
  expect(fixture.save.mock.lastCall?.[0].toAmount).toBeUndefined()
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
  const props = { row: { ...row, status: 'needs_clarification' as const, accountId: 'rub', reasons: ['invalid_date'] } }
  const html = render(props)
  expect(html).toMatch(/aria-label="Дата" aria-invalid="true"/)
  expect(html.match(/aria-invalid="true"/g)).toHaveLength(1)
  expect(fixture.submit).toBeUndefined()
  field('Дата', '2026-12-06')
  expect(render(props)).not.toContain('aria-invalid="true"')
  expect(fixture.submit).toBeDefined()
})

it('shows a recognized zero transfer credit while requiring correction', () => {
  const html = render({ row: { ...row, status: 'needs_clarification', type: 'transfer', accountId: 'rub',
    toAccountId: 'amd', toAmount: 0, date: '2026-12-06', reasons: ['destination_invalid_amount'] } })
  expect(html).toMatch(/aria-label="Сумма зачисления · AMD"[^>]*value="0"/)
  expect(fixture.submit).toBeUndefined()
})

it('keeps editable category, tags, currency amounts and custom shares on a ready row', () => {
  fixture.shared = true
  const props = { row: { ...row, status: 'selected' as const, accountId: 'rub', date: '2026-12-08', categoryId: 'food',
    tags: ['дом'], signedAmount: -100, defaultCurrency: 'USD', defaultCurrencyAmount: 1.25, exchangeRate: .0125,
    shares: [{ userId: 'first', amount: 60 }, { userId: 'second', amount: 40 }], matches: [] } }
  const html = render(props)
  expect(html).toContain('aria-label="Категория" data-selected="food"')
  expect(html).toContain('дом')
  expect(html).not.toContain('aria-invalid="true"')
  field('Категория', '')
  field('Теги', 'Работа')
  field('Сумма в USD', '2.5')
  field('Курс', '0.025')
  field('Аня', '65')
  expect(render(props)).toContain('Сумма долей должна совпадать')
  expect(fixture.submit).toBeUndefined()
  field('Борис', '35')
  render(props)
  fixture.submit?.()
  expect(fixture.save).toHaveBeenCalledWith(expect.objectContaining({
    categoryId: null, tags: ['дом', 'работа'], defaultCurrency: 'USD', defaultCurrencyAmount: 2.5, exchangeRate: .025,
    shares: [{ userId: 'first', amount: 65 }, { userId: 'second', amount: 35 }],
  }))
})

it('allows external transfer sources and destinations with ordinary transfer restrictions', () => {
 render({ row: { ...row, type: 'transfer', accountId: 'rub', toAccountId: 'foreign', date: '2026-12-08' } })
 expect(fixture.options.get('Счёт')).toContain('foreign')
 expect(fixture.options.get('Счёт зачисления')).toContain('foreign')
 expect(fixture.submit).toBeDefined()
 field('Счёт', 'foreign')
 render()
 expect(fixture.options.get('Счёт зачисления')).not.toContain('foreign')
 expect(fixture.submit).toBeUndefined()
 field('Счёт', 'rub')
 render()
 expect(fixture.submit).toBeUndefined()
 field('Счёт', 'foreign')
 render()
 field('Счёт зачисления', 'rub')
 render()
 expect(fixture.submit).toBeDefined()
 fixture.submit?.()
 expect(fixture.save.mock.lastCall?.[0]).toMatchObject({ accountId: 'foreign', toAccountId: 'rub', signedAmount: -42.5 })
 expect(fixture.save.mock.lastCall?.[0]).not.toHaveProperty('tags')
 expect(fixture.save.mock.lastCall?.[0]).not.toHaveProperty('defaultCurrency')
 field('Тип операции', 'expense')
 render()
 expect(fixture.options.get('Счёт')).not.toContain('foreign')
 expect(render()).toContain('aria-label="Счёт" aria-invalid="true" data-selected=""')
 expect(fixture.submit).toBeUndefined()
})

it('prevents external destinations from shared sources', () => {
 fixture.shared = true
 render({ row: { ...row, type: 'transfer', accountId: 'rub', toAccountId: 'foreign', date: '2026-12-08' } })
 expect(fixture.options.get('Счёт зачисления')).not.toContain('foreign')
 expect(fixture.submit).toBeUndefined()
})
