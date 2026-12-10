import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { accountsApi } from '@/api/accounts'
import { apiClient } from '@/api/client'
import { mcpConnectionsApi, type MCPConnection } from '@/api/mcpConnections'
import { useAuthStore } from '@/store/authStore'
import { MCPConnectionsPage } from './MCPConnectionsPage'

const view = vi.hoisted(() => ({
  state: [] as unknown[],
  stateIndex: 0,
  refs: [] as { current: unknown }[],
  refIndex: 0,
  actions: new Map<string, () => void>(),
  input: (() => {}) as (value: string) => void,
  create: async () => {},
  leave: () => {},
  confirm: () => {},
  data: undefined as MCPConnection[] | undefined,
  refreshFailed: false,
  invalidateQueries: vi.fn(),
  refetch: vi.fn(),
}))

vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => {
    const index = view.stateIndex++
    if (!(index in view.state)) view.state[index] = initial
    return [view.state[index], (value: unknown) => { view.state[index] = value }]
  },
  useRef: (initial: unknown) => view.refs[view.refIndex++] ??= { current: initial },
}))

vi.mock('@ionic/react', async (importOriginal) => {
  const ionic = await importOriginal<typeof import('@ionic/react')>()
  return {
    ...ionic,
    useIonViewWillLeave: (callback: () => void) => { view.leave = callback },
    IonInput: (props: ComponentProps<typeof ionic.IonInput>) => {
      view.input = (value) => props.onIonInput?.({ detail: { value } } as Parameters<NonNullable<typeof props.onIonInput>>[0])
      return <ionic.IonInput {...props} />
    },
    IonButton: (props: ComponentProps<typeof ionic.IonButton>) => {
      const label = props['aria-label'] ?? props.children
      if (!props.disabled && typeof label === 'string') {
        view.actions.set(label, () => props.onClick?.({} as Parameters<NonNullable<typeof props.onClick>>[0]))
      }
      return <ionic.IonButton {...props} />
    },
    IonAlert: ({ isOpen, header, buttons, onDidDismiss }: ComponentProps<typeof ionic.IonAlert>) => {
      const confirm = buttons?.find((button) => typeof button !== 'string' && button.role === 'destructive')
      if (!isOpen || !confirm || typeof confirm === 'string') return null
      view.confirm = () => {
        confirm.handler?.(undefined)
        onDidDismiss?.({} as Parameters<NonNullable<typeof onDidDismiss>>[0])
      }
      return <div role="alertdialog">{header}</div>
    },
  }
})

vi.mock('react/jsx-dev-runtime', async (importOriginal) => {
  const runtime = await importOriginal<typeof import('react/jsx-dev-runtime')>()
  return { ...runtime, jsxDEV: (...args: Parameters<typeof runtime.jsxDEV>) => {
    if (args[0] === 'form') {
      const props = args[1] as { onSubmit: (event: { preventDefault: () => void }) => Promise<void> }
      view.create = () => props.onSubmit({ preventDefault() {} })
    }
    return runtime.jsxDEV(...args)
  } }
})

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: view.data, isError: view.refreshFailed, refetch: view.refetch }),
  useQueryClient: () => ({
    cancelQueries: async () => {},
    invalidateQueries: view.invalidateQueries,
    setQueryData: (_key: string[], update: (current?: MCPConnection[]) => MCPConnection[] | undefined) => {
      view.data = update(view.data)
    },
  }),
}))

vi.mock('@/components/layout/AppContent', () => ({ AppContent: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }))
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }))
vi.mock('@/store/authStore', async (importOriginal) => {
  const { useAuthStore: store } = await importOriginal<typeof import('@/store/authStore')>()
  return { useAuthStore: Object.assign((selector: (state: ReturnType<typeof store.getState>) => unknown) => selector(store.getState()), store) }
})

const user = { id: 'user-1', username: 'alice', email: 'alice@example.test', defaultCurrency: 'RUB', isAdmin: false, isActive: true, createdAt: '', updatedAt: '' }
const originalAdapter = apiClient.defaults.adapter
const path = '/users/me/mcp-connections'
const connection = { id: 'connection-1', name: 'Ассистент', scope: 'read', createdAt: '2026-12-01T00:00:00Z', revokedAt: null } satisfies MCPConnection
const token = 'test-mcp-token'

function response(config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse {
  return { config, data, status, statusText: String(status), headers: {} }
}

function render() {
  view.stateIndex = 0
  view.refIndex = 0
  view.actions.clear()
  return renderToStaticMarkup(<MCPConnectionsPage />)
}

beforeEach(() => {
  vi.stubGlobal('window', { location: { origin: 'https://wallet.example.test' } })
  view.state = []
  view.refs = []
  view.data = []
  view.refreshFailed = false
  vi.clearAllMocks()
  useAuthStore.setState({ user, token: 'session-access', refreshToken: 'session-refresh' })
})

afterEach(() => {
  apiClient.defaults.adapter = originalAdapter
  vi.unstubAllGlobals()
})

describe('MCPConnectionsPage', () => {
  it('issues read access using the current session and shows the secret only until dismissal', async () => {
    apiClient.defaults.adapter = async (config) => {
      expect(config.url).toBe(path)
      expect(config.headers.Authorization).toBe('Bearer session-access')
      if (config.method === 'get') return response(config, [connection])
      expect(config.method).toBe('post')
      expect(JSON.parse(config.data)).toEqual({ name: 'Ассистент', scope: 'read' })
      return response(config, { ...connection, token }, 201)
    }

    expect(render()).toContain('ко всем счетам, которые доступны вам')
    view.input('  Ассистент  ')
    render()
    await view.create()
    expect(view.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['mcp-connections', user.id] })
    view.data = await mcpConnectionsApi.list()

    const issued = render()
    expect(issued).toContain('https://wallet.example.test/api/mcp')
    expect(issued).toContain(token)
    expect(issued).toContain('Активно')
    view.actions.get('Скрыть токен')!()
    const afterDismissal = render()
    expect(afterDismissal).toContain(connection.name)
    expect(afterDismissal).not.toContain(token)
    expect(useAuthStore.getState().token).toBe('session-access')
  })

  it('discards an issued secret if the user leaves while creation is pending', async () => {
    let finish!: () => void
    apiClient.defaults.adapter = (config) => new Promise((resolve) => {
      finish = () => resolve(response(config, { ...connection, token }, 201))
    })
    render()
    view.input(connection.name)
    render()
    const creation = view.create()
    await vi.waitFor(() => expect(finish).toBeDefined())
    view.leave()
    finish()
    await creation
    expect(render()).not.toContain(token)
  })

  it('revokes only the selected connection and keeps the ordinary accounts API accessible', async () => {
    view.data = [connection, { ...connection, id: 'another', name: 'Второе подключение' }]
    const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => {
      expect(config.headers.Authorization).toBe('Bearer session-access')
      if (config.url === '/accounts') return response(config, [{ id: 'account-1' }])
      expect(config.method).toBe('delete')
      expect(config.url).toBe(`${path}/${connection.id}`)
      return response(config, undefined, 204)
    })
    apiClient.defaults.adapter = adapter
    render()
    view.actions.get('Отозвать доступ для Ассистент')!()
    expect(render()).toContain('Отозвать доступ?')
    expect(adapter).not.toHaveBeenCalled()
    view.confirm()

    await vi.waitFor(() => expect(render()).toContain('Доступ для «Ассистент» отозван.'))
    expect(render()).toContain('Отозвано')
    expect(view.actions.has('Отозвать доступ для Ассистент')).toBe(false)
    expect(view.actions.has('Отозвать доступ для Второе подключение')).toBe(true)
    await expect(accountsApi.list()).resolves.toEqual([{ id: 'account-1' }])
    expect(useAuthStore.getState().refreshToken).toBe('session-refresh')
  })

  it('shows actionable list, issue and revoke errors without dropping the session or active connection', async () => {
    view.data = [connection]
    view.refreshFailed = true
    apiClient.defaults.adapter = async () => { throw new Error('network error') }

    expect(render()).toContain('Не удалось обновить список подключений.')
    view.actions.get('Обновить список')!()
    expect(view.refetch).toHaveBeenCalled()
    view.input(connection.name)
    render()
    await view.create()
    expect(render()).toContain('Не удалось создать подключение.')
    expect(render()).not.toContain(token)
    view.actions.get('Отозвать доступ для Ассистент')!()
    render()
    view.confirm()
    await vi.waitFor(() => expect(render()).toContain('Не удалось отозвать доступ для «Ассистент».'))
    expect(render()).toContain('Активно')
    expect(useAuthStore.getState().token).toBe('session-access')
  })
})
