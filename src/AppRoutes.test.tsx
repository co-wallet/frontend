import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import { expect, it, vi } from 'vitest'
import App from './App'
import { transactionDraftHistoryPath, transactionDraftsPath } from './api/transactionDrafts'

const fixture = vi.hoisted(() => ({ location: '' }))

vi.mock('@ionic/react-router', () => ({
  IonReactRouter: ({ children }: { children: ReactNode }) => <StaticRouter location={fixture.location}>{children}</StaticRouter>,
}))
vi.mock('@ionic/react', async importOriginal => ({
  ...await importOriginal<typeof import('@ionic/react')>(),
  IonRouterOutlet: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}))
vi.mock('@/components/layout/ProtectedRoute', () => {
  const Protected = ({ children }: { children: ReactNode }) => children
  return { ProtectedRoute: Protected, AdminRoute: Protected }
})
vi.mock('@/components/AppMenu', () => ({ AppMenu: () => null }))
vi.mock('@/store/themeStore', () => ({ useThemeStore: () => 'light' }))
vi.mock('@/pages/TransactionDraftsPage', () => ({
  TransactionDraftsPage: ({ view = 'active' }: { view?: string }) => <h1>{view}</h1>,
  TransactionDraftPage: () => <h1>detail</h1>,
}))

it.each([
  [transactionDraftsPath, 'active'],
  [transactionDraftHistoryPath, 'history'],
  [`${transactionDraftsPath}/6744b0b3-6a8c-4c0c-ab4d-418e867cb2d6`, 'detail'],
])('renders exactly one bank draft screen at %s', (location, page) => {
  fixture.location = location
  expect(renderToStaticMarkup(<App />)).toBe(`<main><h1>${page}</h1></main>`)
})
