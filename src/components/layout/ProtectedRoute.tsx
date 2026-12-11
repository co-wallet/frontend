import { Redirect, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'

export function ProtectedRoute({ children, returnAfterLogin = false }: { children: React.ReactNode; returnAfterLogin?: boolean }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated())
  const location = useLocation()
  if (isAuthenticated) return <>{children}</>
  if (location.pathname === '/login') return null
  return <Redirect to={{
    pathname: '/login', search: returnAfterLogin ? new URLSearchParams({ returnTo: location.pathname }).toString() : '',
  }} />
}

export function AdminRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated())
  const user = useAuthStore((s) => s.user)
  if (!isAuthenticated) return <Redirect to="/login" />
  if (!user?.isAdmin) return <Redirect to="/dashboard" />
  return <>{children}</>
}
