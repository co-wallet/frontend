import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Transaction } from '@/api/transactions'
import type { TransactionDraftProposal } from '@/api/transactionDrafts'
import { TransactionChangeReview } from './TransactionChangeReview'

const queries = vi.hoisted(() => vi.fn(() => ({ data: [{ userId: 'owner', username: 'Анна' }] })))
vi.mock('@tanstack/react-query', () => ({ useQuery: queries }))

const render = (element: ReactNode) => renderToStaticMarkup(element).replace(/\s/g, ' ')

const transaction: Transaction = {
  id: 'saved', accountId: 'source', accountName: 'Карта', type: 'transfer', amount: 200,
  currency: 'RUB', toAccountId: 'destination', toAccountName: 'Евро', toCurrency: 'EUR', toAmount: 2,
  exchangeRate: 100, defaultCurrency: 'RUB', defaultCurrencyAmount: 200,
  categoryId: null, description: 'Исходное описание', date: '2026-12-10T00:00:00Z',
  createdBy: 'owner', createdAt: '2026-12-10T00:00:00Z',
  tags: [{ id: 'tag', name: 'поездка' }], shares: [{ userId: 'owner', amount: 200, isCustom: true }],
}
const proposal: TransactionDraftProposal = { id: 'change', kind: 'update', status: 'pending', before: transaction, after: transaction }

describe('TransactionChangeReview', () => {
  it('shows only previous values of changed fields in one paragraph', () => {
    const markup = render(<TransactionChangeReview proposal={{ ...proposal, after: { ...transaction, toAmount: 3, defaultCurrencyAmount: 300, description: null, exchangeRate: null, tags: [], shares: [] } }} />)
    expect(markup).toContain('<p class="draft-change-summary" aria-label="Прежние значения">')
    expect(markup).toContain('Раньше: 2 EUR · Исходное описание · #поездка · 200 RUB · 100 · Анна: 200 RUB · Вручную')
    expect(markup).not.toContain('сумма зачисления')
    expect(markup).not.toContain('описание, теги')
    expect(markup).not.toContain('<dl>')
    expect(markup).not.toContain('дата')
  })

  it('hides a patch with no visible differences', () => {
    expect(render(<TransactionChangeReview proposal={proposal} />)).toBe('')
  })

  it('shows the original transaction when deleting and the future transaction when adding', () => {
    const markup = render(<TransactionChangeReview proposal={{ ...proposal, kind: 'delete', after: null }} />)
    expect(markup).not.toContain('Удаление операции')
    expect(markup).toContain('transaction-drafts__changes--delete')
    expect(markup).toContain('Четверг, 10 декабря')
    expect(markup).toContain('Исходное описание')
    expect(markup).toContain('Евро')
    expect(markup).toContain('Вручную')
    expect(markup).toContain('2 EUR')
    expect(markup).not.toContain(' → ')
    const created = render(<TransactionChangeReview proposal={{ ...proposal, kind: 'create', before: null, after: { ...transaction, type: 'income', toAccountId: null, toAmount: null, accountName: undefined, shares: [{ userId: 'owner', amount: 200, isCustom: false }], tags: [], exchangeRate: null } }} />)
    expect(created).not.toContain('Добавление операции')
    expect(created).toContain('<dd>Счёт</dd>')
    expect(created).toContain('По умолчанию')
    expect(created).not.toContain('<dt>Сумма зачисления</dt>')
  })

  it('does not add algorithm labels to an automatic amount correction', () => {
    const markup = render(<TransactionChangeReview proposal={{ ...proposal, costRecalculation: true }} />)
    expect(markup).not.toContain('FIFO')
    expect(markup).not.toContain('Изменение операции')
  })
})


it('does not request private member names for a recipient or an empty snapshot', () => {
  queries.mockClear()
  render(<TransactionChangeReview proposal={{ ...proposal, before: { ...transaction, readOnly: true }, after: null, kind: 'delete' }} />)
  expect(queries).toHaveBeenNthCalledWith(1, expect.objectContaining({ enabled: false }))
  expect(queries).toHaveBeenNthCalledWith(2, expect.objectContaining({ enabled: false }))
  queries.mockClear()
  render(<TransactionChangeReview proposal={proposal} />)
  expect(queries).toHaveBeenNthCalledWith(1, expect.objectContaining({ enabled: true }))
  queries.mockClear()
  render(<TransactionChangeReview proposal={{ ...proposal, before: { ...transaction, shares: [] }, after: null, kind: 'delete' }} />)
  expect(queries).toHaveBeenNthCalledWith(1, expect.objectContaining({ enabled: false }))
})

it('shows transfer fallback amounts and zero-valued reporting amounts', () => {
  const markup = render(<TransactionChangeReview proposal={{ ...proposal, kind: 'create', before: null, after: { ...transaction, toAmount: null, toCurrency: undefined, defaultCurrencyAmount: 0 } }} />)
  expect(markup).toContain('<dt>Сумма зачисления</dt><dd>200 RUB</dd>')
  expect(markup).toContain('<dt>Сумма в базовой валюте</dt><dd>0 RUB</dd>')
  const unpriced = render(<TransactionChangeReview proposal={{ ...proposal, kind: 'create', before: null, after: { ...transaction, defaultCurrency: null } }} />)
  expect(unpriced).not.toContain('<dt>Сумма в базовой валюте</dt>')
})

it('shows a missing previous value and preserves a zero previous amount', () => {
  const markup = render(<TransactionChangeReview proposal={{ ...proposal, before: { ...transaction, description: null, defaultCurrencyAmount: 0 }, after: { ...transaction, description: 'Новое описание', defaultCurrencyAmount: 10 } }} />)
  expect(markup).toContain('Раньше: — · 0 RUB')
  expect(markup).not.toContain('Новое описание')
  expect(markup).not.toContain('10 RUB')
})
