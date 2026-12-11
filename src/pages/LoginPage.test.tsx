import { Children, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'
import { LoginPage } from './LoginPage'

const fixture = vi.hoisted(() => ({
  search: '',
  submit: undefined as ((event: { preventDefault: () => void }) => Promise<void>) | undefined,
  push: vi.fn(),
  setAuth: vi.fn(),
  login: vi.fn(),
  state: [] as unknown[],
  slot: 0,
  input: new Map<string, (event: { detail: { value?: string } }) => void>(),
}))

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useState: (initial: unknown) => {
    const slot = fixture.slot++
    if (slot >= fixture.state.length) fixture.state[slot] = initial
    return [fixture.state[slot], (value: unknown) => { fixture.state[slot] = value }]
  } }
})
vi.mock('react-router-dom', () => ({ useLocation: () => ({ search: fixture.search }) }))
vi.mock('@/api/auth', () => ({ authApi: { login: fixture.login } }))
vi.mock('@/store/authStore', () => ({ useAuthStore: (select: (state: unknown) => unknown) => select({ setAuth: fixture.setAuth }) }))
vi.mock('@ionic/react', () => {
  const Container = ({ children }: { children?: ReactNode }) => <div>{children}</div>
  return {
    useIonRouter: () => ({ push: fixture.push }), IonPage: Container, IonHeader: Container, IonToolbar: Container,
    IonTitle: Container, IonList: Container, IonItem: Container, IonButton: Container,
    IonInput: ({ label, onIonInput }: { label: string; onIonInput: never }) => {
      fixture.input.set(label, onIonInput)
      return <input aria-label={label} />
    },
    IonText: Container, IonSpinner: () => <span role="status">Загрузка</span>,
  }
})
vi.mock('@/components/layout/AppContent', () => {
  function findForm(children: ReactNode) {
    for (const child of Children.toArray(children)) {
      if (!isValidElement(child)) continue
      if (child.type === 'form') fixture.submit = child.props.onSubmit
      findForm(child.props.children)
    }
  }
  return { AppContent: ({ children }: { children: ReactNode }) => { findForm(children); return <div>{children}</div> } }
})

beforeEach(() => {
  fixture.push.mockClear()
  fixture.setAuth.mockClear()
  fixture.login.mockReset().mockResolvedValue({ user: { id: 'user' }, tokens: { accessToken: 'access', refreshToken: 'refresh' } })
  fixture.state = []
  fixture.input.clear()
})

function render() {
  fixture.slot = 0
  return renderToStaticMarkup(<LoginPage />)
}

it.each([
  ['', '/dashboard'],
  ['?returnTo=%2Ftransaction-draft-packages%2Fpackage', '/transaction-draft-packages/package'],
  ['?returnTo=https%3A%2F%2Fother.example', '/dashboard'],
])('navigates to the allowed destination after login with search %s', async (search, expected) => {
  fixture.search = search
  render()
  await fixture.submit?.({ preventDefault: vi.fn() })
  expect(fixture.setAuth).toHaveBeenCalledWith('access', 'refresh', { id: 'user' })
  expect(fixture.push).toHaveBeenCalledWith(expected, 'root', 'replace')
})

it('keeps the sign-in view when authentication fails', async () => {
  fixture.login.mockRejectedValueOnce({ response: { data: { error: 'Ошибка' } } })
  render()
  fixture.input.get('Email')?.({ detail: { value: 'demo@example.test' } })
  fixture.input.get('Пароль')?.({ detail: { value: 'test-password' } })
  render()
  const submit = fixture.submit?.({ preventDefault: vi.fn() })
  expect(render()).toContain('Загрузка')
  await submit
  expect(fixture.login).toHaveBeenCalledWith('demo@example.test', 'test-password')
  expect(render()).toContain('Ошибка')
  expect(fixture.push).not.toHaveBeenCalled()
  expect(fixture.setAuth).not.toHaveBeenCalled()
})
