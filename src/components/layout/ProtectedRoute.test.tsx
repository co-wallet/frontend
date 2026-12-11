import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import { ProtectedRoute } from './ProtectedRoute'

vi.mock('@/store/authStore', () => ({ useAuthStore: (select: (store: unknown) => unknown) => select({ isAuthenticated: () => false }) }))

it('keeps the linked package as the destination after sign-in', () => {
  const context: { location?: { pathname: string; search: string } } = {}
  const link = '/transaction-draft-packages/bank-statement'
  renderToStaticMarkup(<StaticRouter location={link} context={context}>
    <ProtectedRoute returnAfterLogin><p>Пакет</p></ProtectedRoute>
  </StaticRouter>)
  expect(context.location?.pathname).toBe('/login')
  expect(new URLSearchParams(context.location?.search).get('returnTo')).toBe(link)
})

it('keeps the original sign-in destination while Ionic still has the protected view mounted', () => {
  const context: { url?: string } = {}
  renderToStaticMarkup(<StaticRouter location="/login?returnTo=%2Ftransaction-draft-packages%2Fbank-statement" context={context}>
    <ProtectedRoute returnAfterLogin><p>Пакет</p></ProtectedRoute>
  </StaticRouter>)
  expect(context.url).toBeUndefined()
})

it('keeps the standard sign-in link on routes without a return destination', () => {
  const context: { location?: { pathname: string; search: string } } = {}
  renderToStaticMarkup(<StaticRouter location="/accounts" context={context}>
    <ProtectedRoute><p>Счета</p></ProtectedRoute>
  </StaticRouter>)
  expect(context.location).toMatchObject({ pathname: '/login', search: '' })
})
