import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import type { IonInput } from '@ionic/react'
import type { AccountSelect } from '@/components/AccountSelect'
import type { EntityFormHeader } from '@/components/EntityForm'
import { AddTransactionPage } from './AddTransactionPage'

const controls = vi.hoisted(() => ({
  state: [] as unknown[], cursor: 0,
  fields: new Map<string, ComponentProps<typeof IonInput>>(),
  picker: undefined as ComponentProps<typeof AccountSelect> | undefined,
  header: undefined as ComponentProps<typeof EntityFormHeader> | undefined,
  query: undefined as { enabled: boolean; queryKey: unknown[]; queryFn: (input: { signal: AbortSignal }) => unknown; retry?: boolean } | undefined,
  results: new Map<string, { data?: unknown; isFetching?: boolean; isError?: boolean }>(),
  mutate: vi.fn(), post: vi.fn(), refetch: vi.fn(),
  mutationError: undefined as unknown,
  retryPreview: undefined as (() => void) | undefined,
}))

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => {
    const index = controls.cursor++
    if (!(index in controls.state)) controls.state[index] = typeof initial === 'function' ? initial() : initial
    return [controls.state[index], (value: unknown) => { controls.state[index] = value }]
  },
}))
vi.mock('react-router-dom', () => ({
  useHistory: () => ({ goBack: vi.fn(), replace: vi.fn() }),
  useLocation: () => ({ search: '?type=expense&account_id=amd&date=2026-12-05' }),
}))
vi.mock('@/store/authStore', () => ({
  useAuthStore: (select: (store: unknown) => unknown) => select({ user: { id: 'user', defaultCurrency: 'RUB' } }),
}))
vi.mock('@/api/client', () => ({ apiClient: { post: controls.post } }))
vi.mock('@tanstack/react-query', () => ({
  useQuery: (options: NonNullable<typeof controls.query>) => {
    if (options.queryKey[0] === 'expense-cost-preview') {
      controls.query = options
      return { ...controls.results.get(JSON.stringify(options.queryKey)), refetch: controls.refetch }
    }
    return { data: options.queryKey[0] === 'accounts' ? [
      { id: 'amd', name: 'Драмы', currency: 'AMD', accessMode: 'personal' },
      { id: 'second', name: 'Другие драмы', currency: 'AMD', accessMode: 'personal' },
      { id: 'base', name: 'Рубли', currency: 'RUB', accessMode: 'personal' },
    ] : options.queryKey[0] === 'currencies' ? [
      { code: 'AMD', rateToUsd: 400 }, { code: 'RUB', rateToUsd: 100 },
    ] : [] }
  },
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ mutate: controls.mutate, isPending: false, error: controls.mutationError }),
}))
vi.mock('@/components/AccountSelect', () => ({ AccountSelect: (props: ComponentProps<typeof AccountSelect>) => {
  controls.picker = props
  return <div>{props.label}</div>
} }))
vi.mock('@/components/EntityForm', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/components/EntityForm')>(),
  EntityFormHeader: (props: ComponentProps<typeof EntityFormHeader>) => { controls.header = props; return <div>{props.title}</div> },
}))
vi.mock('@ionic/react', async (importOriginal) => ({
  ...await importOriginal<typeof import('@ionic/react')>(),
  IonInput: (props: ComponentProps<typeof IonInput>) => { controls.fields.set(props.label!, props); return <div>{props.label}</div> },
  IonButton: (props: { children: unknown; onClick: () => void }) => {
    if (props.children === 'Повторить') controls.retryPreview = props.onClick
    return <div />
  },
}))

function render() {
  controls.cursor = 0
  controls.query = undefined
  controls.fields.clear()
  return renderToStaticMarkup(<AddTransactionPage />)
}

function input(label: string, value: string) {
  controls.fields.get(label)!.onIonInput!({ detail: { value } } as never)
  return render()
}

function show(result: { data?: unknown; isFetching?: boolean; isError?: boolean }) {
  controls.results.set(JSON.stringify(controls.query!.queryKey), result)
  return render()
}

async function expectPreview(accountId: string, date: string, amount: number) {
  const { signal } = new AbortController()
  expect(controls.query!.enabled).toBe(true)
  await controls.query!.queryFn({ signal })
  expect(controls.post).toHaveBeenLastCalledWith('/transactions/expense-cost-preview', { accountId, date, amount }, { signal })
}

const calculated = {
  baseCurrency: 'RUB', currency: 'AMD', unknownAmount: 0, knownBaseAmount: 1529.4118, storageBaseAmount: 1529.4118,
  issues: [], parts: [
    { amount: 3200, baseAmount: 1000, sources: [], issues: [] },
    { amount: 1800, baseAmount: 529.4118, sources: [], issues: [] },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  controls.state = []
  controls.results.clear()
  controls.mutationError = undefined
  controls.retryPreview = undefined
  controls.post.mockResolvedValue({ data: calculated })
  render()
})

it('shows FIFO cost and parts without sending a preview as the manual amount', async () => {
  expect(controls.query?.enabled ?? false).toBe(false)
  expect(controls.header!.disabled).toBe(true)
  input('Сумма (AMD)', '5000')
  await expectPreview('amd', '2026-12-05', 5000)
  const markup = show({ data: calculated })
  expect(markup).toContain('По истории пополнений')
  expect(markup).toMatch(/1\s529,41 RUB/)
  expect(markup).not.toContain('Известная стоимость')
  expect(markup).toContain('Разбивка по пополнениям')
  expect(markup).toMatch(/3\s200 AMD.*1\s000 RUB/)
  expect(markup).toMatch(/1\s800 AMD.*529,4118 RUB/)
  expect(markup).not.toContain('текущему курсу')
  expect(markup).not.toContain('1 RUB =')
  expect(controls.header!.disabled).toBe(false)
  controls.header!.onSubmit()
  expect(controls.mutate.mock.calls[0][0]).not.toHaveProperty('defaultCurrencyAmount')
})

it('starts a fresh calculation for date, amount and account changes', async () => {
  input('Сумма (AMD)', '5000')
  expect(show({ data: calculated })).toMatch(/1\s529,41 RUB/)
  expect(input('Дата', '2026-12-03')).not.toContain('529,41 RUB')
  await expectPreview('amd', '2026-12-03', 5000)
  input('Сумма (AMD)', '3000')
  await expectPreview('amd', '2026-12-03', 3000)
  input('Сумма в RUB', '900')
  controls.picker!.onChange('second')
  expect(render()).not.toContain('Используется ручная сумма')
  await expectPreview('second', '2026-12-03', 3000)
  controls.picker!.onChange('base')
  expect(render()).not.toContain('Сумма в RUB')
  expect(controls.query?.enabled ?? false).toBe(false)
})

it('shows missing history and ambiguous fees and saves only an explicitly entered amount', () => {
  input('Сумма (AMD)', '5000')
  const markup = show({ data: {
    ...calculated, storageBaseAmount: undefined, unknownAmount: 1800,
    issues: [{ code: 'insufficient_history' }, { code: 'fee_link_uncertain' }],
  } })
  expect(markup).toContain('Недостаточно истории пополнений')
  expect(markup).toContain('Нужно уточнить связь комиссии с переводом')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('')
  controls.header!.onSubmit()
  expect(controls.mutate.mock.calls[0][0]).not.toHaveProperty('defaultCurrencyAmount')
  expect(input('Сумма в RUB', '1500,1234')).toContain('Используется ручная сумма')
  controls.header!.onSubmit()
  expect(controls.mutate.mock.calls[1][0]).toMatchObject({ defaultCurrency: 'RUB', defaultCurrencyAmount: 1500.1234 })
  expect(input('Сумма в RUB', '')).not.toContain('Используется ручная сумма')
})

it('shows once the separate fee included in a priced lot', () => {
  input('Сумма (AMD)', '5000')
  const markup = show({ data: {
    ...calculated, storageBaseAmount: 1569.4118,
    parts: [{ ...calculated.parts[0], baseAmount: 1040, sources: [{
      transferId: 'transfer', date: '2026-12-02', feesConfirmed: false,
      fees: [{ expenseId: 'fee', amount: 40, currency: 'RUB', side: 'debit' }],
    }] }, calculated.parts[1]],
  } })
  expect(markup).toMatch(/1\s569,41 RUB/)
  expect(markup.match(/Комиссия со счёта списания · 40 RUB/g)).toHaveLength(1)
  expect(markup).not.toContain('Без отдельной комиссии')
})

it('distinguishes confirmed no-fee sources from unknown portions', () => {
  input('Сумма (AMD)', '5000')
  const markup = show({ data: {
    ...calculated, unknownAmount: 1, storageBaseAmount: undefined,
    parts: [{ ...calculated.parts[0], sources: [
      { transferId: 'transfer-1', date: '2026-12-02T00:00:00Z', feesConfirmed: true, fees: [] },
      { transferId: 'transfer-2', date: '2026-12-04T00:00:00Z', feesConfirmed: false, fees: [] },
    ] }],
  } })
  expect(markup).toContain('Перевод от 2026-12-02')
  expect(markup).toContain('Перевод от 2026-12-04')
  expect(markup.match(/Без отдельной комиссии/g)).toHaveLength(1)
  expect(markup).toContain('Без расчёта 1 AMD')
})

it('lets the server recalculate if preview is loading or fails, while rejecting invalid explicit amounts', () => {
  input('Сумма (AMD)', '0,50')
  expect(controls.query!.enabled).toBe(true)
  const fetching = show({ isFetching: true })
  expect(fetching).toContain('Рассчитываем стоимость по истории')
  expect(fetching).toContain('aria-busy="true"')
  expect(controls.header!.disabled).toBe(false)
  const failed = show({ isError: true })
  expect(failed).toContain('Сервер повторит его при сохранении')
  expect(failed).toContain('aria-busy="false"')
  expect(controls.query!.retry).toBe(false)
  controls.retryPreview!()
  expect(controls.refetch).toHaveBeenCalledOnce()
  expect(controls.header!.disabled).toBe(false)
  expect(input('Сумма в RUB', '0,50')).toContain('Используется ручная сумма')
  expect(controls.header!.disabled).toBe(false)
  input('Сумма в RUB', '.')
  expect(controls.header!.disabled).toBe(true)
  controls.header!.onSubmit()
  expect(controls.mutate).not.toHaveBeenCalled()
  input('Сумма в RUB', '')
  input('Дата', '')
  expect(controls.query!.enabled).toBe(false)
  expect(controls.header!.disabled).toBe(true)
})

it('asks to retry saving after a concurrent history update', () => {
  input('Сумма (AMD)', '5000')
  controls.mutationError = { isAxiosError: true, response: { status: 409 } }
  expect(render()).toContain('История операций обновляется. Повторите сохранение.')
  controls.mutationError = { isAxiosError: true }
  expect(render()).toContain('Проверьте данные')
})
