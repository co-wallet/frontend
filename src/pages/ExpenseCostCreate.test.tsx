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

it('fills the base currency field without sending the preview as a manual override', async () => {
  expect(controls.query?.enabled ?? false).toBe(false)
  expect(controls.header!.disabled).toBe(true)
  input('Сумма (AMD)', '5000')
  await expectPreview('amd', '2026-12-05', 5000)
  const markup = show({ data: calculated })
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('1529.4118')
  expect(markup).not.toContain('По истории пополнений')
  expect(markup).not.toContain('Разбивка по пополнениям')
  expect(markup).not.toContain('Укажите сумму, если хотите заменить расчёт вручную.')
  expect(controls.header!.disabled).toBe(false)
  controls.header!.onSubmit()
  expect(controls.mutate.mock.calls[0][0]).not.toHaveProperty('defaultCurrencyAmount')
})

it('starts a fresh calculation for date, amount and account changes', async () => {
  input('Сумма (AMD)', '5000')
  show({ data: calculated })
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('1529.4118')
  input('Дата', '2026-12-03')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('')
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

it('keeps incomplete cost empty and saves an explicitly entered amount', () => {
  input('Сумма (AMD)', '5000')
  const markup = show({ data: {
    ...calculated, storageBaseAmount: undefined, unknownAmount: 1800,
    issues: [{ code: 'insufficient_history' }, { code: 'fee_link_uncertain' }],
  } })
  expect(markup).not.toContain('Недостаточно истории пополнений')
  expect(markup).not.toContain('Нужно уточнить связь комиссии с переводом')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('')
  controls.header!.onSubmit()
  expect(controls.mutate.mock.calls[0][0]).not.toHaveProperty('defaultCurrencyAmount')
  input('Сумма в RUB', '1500,1234')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('1500,1234')
  controls.header!.onSubmit()
  expect(controls.mutate.mock.calls[1][0]).toMatchObject({ defaultCurrency: 'RUB', defaultCurrencyAmount: 1500.1234 })
  expect(input('Сумма в RUB', '')).not.toContain('Используется ручная сумма')
})

it('preserves manual edits while preview refreshes and returns to automatic after clearing', () => {
  input('Сумма (AMD)', '5000')
  show({ data: calculated })
  input('Сумма в RUB', '1500,1234')
  show({ data: { ...calculated, storageBaseAmount: 1569.4118 } })
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('1500,1234')
  expect(input('Сумма в RUB', '')).not.toContain('Используется ручная сумма')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('1569.4118')
  input('Сумма (AMD)', '')
  expect(controls.query!.enabled).toBe(false)
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('')
})

it('lets the server recalculate if preview is loading or fails, while rejecting invalid explicit amounts', () => {
  input('Сумма (AMD)', '0,50')
  expect(controls.query!.enabled).toBe(true)
  const fetching = show({ isFetching: true })
  expect(fetching).not.toContain('Рассчитываем стоимость по истории')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('')
  expect(controls.header!.disabled).toBe(false)
  const failed = show({ isError: true })
  expect(failed).not.toContain('Сервер повторит его при сохранении')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('')
  expect(controls.query!.retry).toBe(false)
  expect(controls.header!.disabled).toBe(false)
  input('Сумма в RUB', '0,50')
  expect(controls.fields.get('Сумма в RUB')!.value).toBe('0,50')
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
