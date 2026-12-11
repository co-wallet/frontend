import { AppContent } from '@/components/layout/AppContent'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  IonPage,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonList,
  IonItem,
  IonInput,
  IonButton,
  IonText,
  IonSpinner,
  useIonRouter,
} from '@ionic/react'
import { authApi } from '@/api/auth'
import { transactionDraftsPath } from '@/api/transactionDrafts'
import { useAuthStore } from '@/store/authStore'

function loginDestination(search: string) {
  const returnTo = new URLSearchParams(search).get('returnTo')
  return returnTo?.startsWith(`${transactionDraftsPath}/`) ? returnTo : '/dashboard'
}

function useLogin() {
  const router = useIonRouter()
  const location = useLocation()
  const setAuth = useAuthStore((s) => s.setAuth)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const { user, tokens } = await authApi.login(email, password)
      setAuth(tokens.accessToken, tokens.refreshToken, user)
      router.push(loginDestination(location.search), 'root', 'replace')
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      setError(msg ?? 'Ошибка входа')
    } finally {
      setLoading(false)
    }
  }

  return { email, setEmail, password, setPassword, error, loading, handleSubmit }
}

export function LoginPage() {
  const { email, setEmail, password, setPassword, error, loading, handleSubmit } = useLogin()

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>Вход</IonTitle>
        </IonToolbar>
      </IonHeader>
      <AppContent>
        <div className="app-auth-intro">
          <h1 style={{ textAlign: 'center', fontSize: '1.5rem', fontWeight: 700, marginBottom: 24 }}>
            co-wallet
          </h1>

          {error && (
            <IonText color="danger">
              <p style={{ marginBottom: 16 }}>{error}</p>
            </IonText>
          )}

          <form onSubmit={handleSubmit}>
            <IonList>
              <IonItem>
                <IonInput
                  label="Email"
                  labelPlacement="stacked"
                  type="email"
                  value={email}
                  onIonInput={(e) => setEmail(e.detail.value ?? '')}
                  required
                  autocomplete="email"
                />
              </IonItem>
              <IonItem>
                <IonInput
                  label="Пароль"
                  labelPlacement="stacked"
                  type="password"
                  value={password}
                  onIonInput={(e) => setPassword(e.detail.value ?? '')}
                  required
                  autocomplete="current-password"
                />
              </IonItem>
            </IonList>

            <IonButton
              expand="block"
              type="submit"
              disabled={loading}
              style={{ marginTop: 16 }}
            >
              {loading ? <IonSpinner name="crescent" /> : 'Войти'}
            </IonButton>
          </form>

          <IonText color="medium">
            <p style={{ textAlign: 'center', marginTop: 16, fontSize: '0.875rem' }}>
              Доступ предоставляется по приглашению администратора.
            </p>
          </IonText>
        </div>
      </AppContent>
    </IonPage>
  )
}
