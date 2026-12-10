import { useRef, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IonAlert, IonBadge, IonButton, IonInput, IonItem, IonLabel, IonList, IonPage, IonText,
  useIonViewWillLeave,
} from '@ionic/react'
import { mcpConnectionsApi, type MCPConnection } from '@/api/mcpConnections'
import { EntityFormError } from '@/components/EntityForm'
import { AppContent } from '@/components/layout/AppContent'
import { PageHeader } from '@/components/layout/PageHeader'
import { useAuthStore } from '@/store/authStore'
import './MCPConnectionsPage.css'

function ConnectionCredentials({ token, onDismiss }: { token: string; onDismiss: () => void }) {
  const [copyMessage, setCopyMessage] = useState('')
  const url = new URL('/api/mcp', window.location.origin).href

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopyMessage(`${label} скопирован`)
    } catch {
      setCopyMessage('Не удалось скопировать. Выделите и скопируйте значение вручную.')
    }
  }

  return (
    <section aria-labelledby="mcp-credentials-title">
      <h2 id="mcp-credentials-title" role="status">Подключение создано</h2>
      <p>Укажите адрес сервера и токен доступа (Bearer) в MCP-клиенте ассистента. Сохраните токен сейчас, он показывается один раз.</p>
      <dl className="mcp-connections__credentials">
        <dt>Адрес сервера</dt>
        <dd><code>{url}</code><IonButton fill="clear" onClick={() => void copy(url, 'Адрес')}>Копировать адрес</IonButton></dd>
        <dt>Токен доступа</dt>
        <dd><code>{token}</code><IonButton fill="clear" onClick={() => void copy(token, 'Токен')}>Копировать токен</IonButton></dd>
      </dl>
      {copyMessage && <p role="status">{copyMessage}</p>}
      <IonButton fill="outline" onClick={onDismiss}>Скрыть токен</IonButton>
    </section>
  )
}

export function MCPConnectionsPage() {
  const userId = useAuthStore((state) => state.user?.id)
  const queryClient = useQueryClient()
  const queryKey = ['mcp-connections', userId]
  const connections = useQuery({ queryKey, queryFn: ({ signal }) => mcpConnectionsApi.list(signal), enabled: !!userId })
  const [name, setName] = useState('')
  const [token, setToken] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [revokeTarget, setRevokeTarget] = useState<MCPConnection | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  const [revokeFeedback, setRevokeFeedback] = useState<{ text: string; error?: boolean } | null>(null)
  const viewVersion = useRef(0)

  // Ionic keeps pages mounted when navigating. Discard the token, including a pending response.
  useIonViewWillLeave(() => {
    viewVersion.current += 1
    setToken(null)
  })

  const trimmedName = name.trim()
  const invalidName = Array.from(trimmedName).length > 100 || /\p{Cc}/u.test(trimmedName)

  const create = async (event: FormEvent) => {
    event.preventDefault()
    if (!userId || !trimmedName || invalidName || creating || token) return
    setCreating(true)
    setCreateError('')
    const version = viewVersion.current
    try {
      const { token: newToken } = await mcpConnectionsApi.create(trimmedName)
      if (viewVersion.current === version && useAuthStore.getState().user?.id === userId) {
        setToken(newToken)
      }
      setName('')
      void queryClient.invalidateQueries({ queryKey })
    } catch {
      setCreateError('Не удалось создать подключение. Попробуйте ещё раз.')
    } finally {
      setCreating(false)
    }
  }

  const revoke = async (connection: MCPConnection) => {
    setRevokingId(connection.id)
    setRevokeFeedback(null)
    try {
      await mcpConnectionsApi.revoke(connection.id)
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<MCPConnection[]>(queryKey, (current) => current?.map((item) => (
        item.id === connection.id ? { ...item, revokedAt: new Date().toISOString() } : item
      )))
      setRevokeFeedback({ text: `Доступ для «${connection.name}» отозван.` })
    } catch {
      setRevokeFeedback({ text: `Не удалось отозвать доступ для «${connection.name}». Попробуйте ещё раз.`, error: true })
    } finally {
      setRevokingId(null)
      void queryClient.invalidateQueries({ queryKey })
    }
  }

  return (
    <IonPage>
      <PageHeader title="MCP-подключения" />
      <AppContent backHref="/profile">
        <div className="mcp-connections">
          <p>Подключение даёт ассистенту доступ на чтение ко всем счетам, которые доступны вам в co-wallet, включая совместные. Ассистент не может изменять данные.</p>

          {token ? <ConnectionCredentials token={token} onDismiss={() => setToken(null)} /> : (
            <form onSubmit={create} aria-labelledby="mcp-create-title">
              <h2 id="mcp-create-title">Новое подключение</h2>
              <IonList>
                <IonItem>
                  <IonInput label="Название" labelPlacement="stacked" placeholder="Например, мой ассистент"
                    value={name} required disabled={creating} onIonInput={(event) => setName(event.detail.value ?? '')} />
                </IonItem>
              </IonList>
              <EntityFormError>{invalidName ? 'Введите не более 100 символов без управляющих знаков.' : createError}</EntityFormError>
              <IonButton expand="block" type="submit" disabled={!trimmedName || invalidName || creating}>
                {creating ? 'Создаём подключение…' : 'Создать подключение'}
              </IonButton>
            </form>
          )}

          <section aria-labelledby="mcp-list-title">
            <h2 id="mcp-list-title">Мои подключения</h2>
            {connections.isLoading && <p role="status">Загружаем подключения…</p>}
            {connections.isError && <>
              <EntityFormError>Не удалось обновить список подключений.</EntityFormError>
              <IonButton fill="outline" disabled={connections.isFetching} onClick={() => void connections.refetch()}>
                Обновить список
              </IonButton>
            </>}
            {revokeFeedback && <IonText color={revokeFeedback.error ? 'danger' : 'success'}>
              <p role={revokeFeedback.error ? 'alert' : 'status'}>{revokeFeedback.text}</p>
            </IonText>}
            {connections.data?.length === 0 && <p>У вас пока нет подключений.</p>}
            {!!connections.data?.length && <IonList role="list">
              {connections.data.map((connection) => (
                <IonItem key={connection.id} role="listitem">
                  <IonLabel className="ion-text-wrap">
                    <h3>{connection.name}</h3>
                    <p id={`mcp-created-${connection.id}`}>
                      Создано <time dateTime={connection.createdAt}>{new Date(connection.createdAt).toLocaleString('ru-RU')}</time>
                    </p>
                    <p><IonBadge color={connection.revokedAt ? 'medium' : 'success'}>
                      {connection.revokedAt ? 'Отозвано' : 'Активно'}
                    </IonBadge></p>
                  </IonLabel>
                  {!connection.revokedAt && <IonButton color="danger" fill="clear" slot="end"
                    aria-label={`Отозвать доступ для ${connection.name}`} aria-describedby={`mcp-created-${connection.id}`}
                    disabled={revokingId !== null}
                    onClick={() => setRevokeTarget(connection)}>
                    {revokingId === connection.id ? 'Отзываем…' : 'Отозвать'}
                  </IonButton>}
                </IonItem>
              ))}
            </IonList>}
          </section>
        </div>
        <IonAlert isOpen={revokeTarget !== null} header="Отозвать доступ?"
          message="Ассистент потеряет доступ к счетам через это подключение."
          onDidDismiss={() => setRevokeTarget(null)}
          buttons={[
            { text: 'Отмена', role: 'cancel' },
            { text: 'Отозвать', role: 'destructive', handler: () => { if (revokeTarget) void revoke(revokeTarget) } },
          ]} />
      </AppContent>
    </IonPage>
  )
}
