import { beforeEach, expect, it, vi } from 'vitest'
import { transactionDraftsApi } from './transactionDrafts'

const api = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn(), post: vi.fn() }))

vi.mock('./client', () => ({ apiClient: api }))

beforeEach(() => {
  vi.clearAllMocks()
  for (const method of Object.values(api)) method.mockResolvedValue({ data: [] })
})

it('loads active drafts and closed history using separate views', async () => {
  const signal = new AbortController().signal
  await transactionDraftsApi.list(1, signal)
  await transactionDraftsApi.list(2, signal, 'history')
  expect(api.get).toHaveBeenNthCalledWith(1, '/transaction-draft-packages', { params: { view: 'active', page: 1 }, signal })
  expect(api.get).toHaveBeenNthCalledWith(2, '/transaction-draft-packages', { params: { view: 'history', page: 2 }, signal })
})

it('keeps the version when saving a row decision and closing the saved selection', async () => {
  const id = 'draft'
  const base = '/transaction-draft-packages/draft'
  const signal = new AbortController().signal
  await transactionDraftsApi.editBankRow(id, 4, 3, { excluded: false })
  await transactionDraftsApi.balances(id, { version: 4 }, signal)
  await transactionDraftsApi.confirm(id, { version: 4 })
  await transactionDraftsApi.reject(id, 5)
  expect(api.patch).toHaveBeenCalledWith(`${base}/bank-rows/4`, { version: 3, excluded: false })
  expect(api.post).toHaveBeenNthCalledWith(1, `${base}/balance-preview`, { version: 4 }, { signal })
  expect(api.post).toHaveBeenNthCalledWith(2, `${base}/confirm`, { version: 4 })
  expect(api.post).toHaveBeenNthCalledWith(3, `${base}/reject`, { version: 5 })
})
