import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import { BankDraftAccountSummary } from './BankDraftAccountSummary'
import { bankDraftEntries, type BankDraftRow } from './BankDraftReview'

const data = vi.hoisted(() => ({ rates: [{ code: 'RUB', rateToUsd: 100 }, { code: 'EUR', rateToUsd: 2 }] }))
vi.mock('@tanstack/react-query', () => ({ useQuery: ({ queryKey }: { queryKey: string[] }) => ({ data: queryKey[0] === 'currencies' ? data.rates : [{ id: 'mine' }, { id: 'other' }] }) }))
vi.mock('@/store/authStore', () => ({ useAuthStore: (select: (s: unknown) => unknown) => select({ user: { defaultCurrency: 'RUB' } }) }))

const row = { status: 'selected' as const, selected: true, reasons: [], matches: [] }
const rows: BankDraftRow[] = [
  { ...row, position: 1, type: 'expense', signedAmount: -3, currency: 'EUR', accountId: 'mine', defaultCurrency: 'RUB', defaultCurrencyAmount: 400 },
  { ...row, position: 2, type: 'income', signedAmount: 20, currency: 'EUR', accountId: 'other' },
  { ...row, position: 3, type: 'transfer', signedAmount: -50, currency: 'RUB', accountId: 'mine', toAccountId: 'other', toAmount: 1, toCurrency: 'EUR' },
  { ...row, position: 4, type: 'transfer', signedAmount: -10, currency: 'USD', accountId: 'foreign', toAccountId: 'other', toAmount: 2, toCurrency: 'EUR' },
]
function render(input = rows) {
  return renderToStaticMarkup(<BankDraftAccountSummary entries={bankDraftEntries(input, [])} balances={[
    { accountId: 'mine', accountName: 'Мой', currency: 'RUB', projected: '300' },
    { accountId: 'other', accountName: 'Другой', currency: 'EUR', projected: '10' },
  ]} userId="user" estimated={false} />).replace(/[\u00a0\u202f]/g, ' ')
}
beforeEach(() => { data.rates = [{ code: 'RUB', rateToUsd: 100 }, { code: 'EUR', rateToUsd: 2 }] })
it('uses stored equivalents, excludes internal transfers and includes only the visible side of external transfers', () => {
  const html = render()
  expect(html).toMatch(/После применения<\/dt><dd[^>]*>800 RUB<\/dd>/)
  expect(html).toMatch(/Расходы<\/dt><dd[^>]*>400 RUB<\/dd>/)
  expect(html).toMatch(/Доходы<\/dt><dd[^>]*>1 100 RUB<\/dd>/)
})
it('retains known manual equivalents when market rates are missing and leaves unknown totals unpriced', () => {
  data.rates = []
  const html = render()
  expect(html).toMatch(/После применения<\/dt><dd[^>]*>—<\/dd>/)
  expect(html).toMatch(/Расходы<\/dt><dd[^>]*>400 RUB<\/dd>/)
  expect(html).toMatch(/Доходы<\/dt><dd[^>]*>—<\/dd>/)
})
it('does not turn missing or invalid source amounts into zero', () => {
  const html = render([{ ...row, position: 1, type: 'expense', currency: 'RUB', accountId: 'mine', reasons: ['invalid_amount'] }])
  expect(html).toMatch(/Расходы<\/dt><dd[^>]*>—<\/dd>/)
})
it('preserves a known zero equivalent instead of replacing it with a market-rate estimate', () => {
  const html = render([{ ...rows[0], defaultCurrencyAmount: 0 }])
  expect(html).toMatch(/Расходы<\/dt><dd[^>]*>0 RUB<\/dd>/)
})

it('keeps totals unknown when the operation type is not recognized', () => {
  const html = render([{ ...row, position: 1, signedAmount: -5, currency: 'RUB', accountId: 'mine', reasons: ['invalid_type'] }])
  expect(html).toMatch(/Расходы<\/dt><dd[^>]*>—<\/dd>/)
  expect(html).toMatch(/Доходы<\/dt><dd[^>]*>—<\/dd>/)
})
