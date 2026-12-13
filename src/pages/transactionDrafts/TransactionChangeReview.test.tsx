import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Transaction } from '@/api/transactions'
import type { TransactionDraft, TransactionDraftProposal } from '@/api/transactionDrafts'
import { ScenarioCostAssumptions, TransactionChangeReview } from './TransactionChangeReview'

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
  it('shows changed fields and explicit clearing, hiding unchanged values and omitted fields', () => {
    const markup = render(<TransactionChangeReview proposal={{ ...proposal, after: { ...transaction, toAmount: 3, defaultCurrencyAmount: 300, description: null, exchangeRate: null, tags: [], shares: [] } }} omitFields={['Описание']} />)
    expect(markup).toContain('Изменение операции')
    expect(markup).toContain('2 EUR → 3 EUR')
    expect(markup).toContain('200 RUB → 300 RUB')
    expect(markup).toContain('#поездка → —')
    expect(markup).toContain('100 → —')
    expect(markup).toContain('Анна: 200 RUB → —')
    expect(markup).not.toContain('<dt>Описание</dt>')
    expect(markup).not.toContain('<dt>Дата</dt>')
  })

  it('hides a patch with no visible differences', () => {
    expect(render(<TransactionChangeReview proposal={proposal} />)).toBe('')
  })

  it('shows the original transaction when deleting and the future transaction when adding', () => {
    const markup = render(<TransactionChangeReview proposal={{ ...proposal, kind: 'delete', after: null }} />)
    expect(markup).toContain('Удаление операции')
    expect(markup).toContain('transaction-drafts__changes--delete')
    expect(markup).toContain('Четверг, 10 декабря')
    expect(markup).toContain('Исходное описание')
    expect(markup).toContain('Евро')
    expect(markup).toContain('Вручную')
    expect(markup).toContain('2 EUR')
    expect(markup).not.toContain(' → ')
    const created = render(<TransactionChangeReview proposal={{ ...proposal, kind: 'create', before: null, after: { ...transaction, type: 'income', toAccountId: null, toAmount: null, accountName: undefined, shares: [{ userId: 'owner', amount: 200, isCustom: false }], tags: [], exchangeRate: null } }} />)
    expect(created).toContain('Добавление операции')
    expect(created).toContain('<dd>Счёт</dd>')
    expect(created).toContain('По умолчанию')
    expect(created).not.toContain('<dt>Сумма зачисления</dt>')
  })

  it('labels an automatic cost proposal separately from manual changes', () => {
    const markup = render(<TransactionChangeReview proposal={{ ...proposal, costRecalculation: true }} />)
    expect(markup).toContain('Пересчёт FIFO')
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

it('shows stored opening assumptions with their currency, date and rate', () => {
  const draft: TransactionDraft = { id: 'batch', source: 'transaction_batch', version: 1, status: 'draft', createdAt: '2026-12-10', proposals: [], scenarioCost: { baseCurrency: 'RUB', expenses: 1, inputProposalIds: [], openingBalances: [{ accountId: 'euro', accountName: 'Евро', currency: 'EUR', amount: 10, date: '2026-12-01', baseCurrency: 'RUB', rate: 7 }] } }
  const markup = render(<ScenarioCostAssumptions draft={draft} />)
  expect(markup).toContain('Стартовый остаток · Евро: 10 EUR · Вторник, 1 декабря. Курс: 1 EUR = 7 RUB.')
  expect(render(<ScenarioCostAssumptions draft={{ ...draft, scenarioCost: undefined }} />)).toBe('')
})
