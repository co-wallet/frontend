import { useHistory, useLocation } from 'react-router-dom'
import {
  IonMenu,
  IonHeader,
  IonToolbar,
  IonTitle,
  IonContent,
  IonList,
  IonItem,
  IonIcon,
  IonLabel,
  IonMenuToggle,
  IonItemDivider,
} from '@ionic/react'
import {
  homeOutline,
  personOutline,
  downloadOutline,
  documentsOutline,
  walletOutline,
  swapHorizontalOutline,
  folderOutline,
  pricetagOutline,
  shieldCheckmarkOutline,
  peopleOutline,
  cashOutline,
  mailOutline,
  logOutOutline,
  sunnyOutline,
  moonOutline,
  phonePortraitOutline,
} from 'ionicons/icons'
import { useAuthStore } from '@/store/authStore'
import { useThemeStore } from '@/store/themeStore'
import { isMenuPathActive } from '@/lib/navigation'
import { transactionDraftsPath } from '@/api/transactionDrafts'

import './AppMenu.css'

const mainItems = [
  { label: 'Главная', icon: homeOutline, path: '/dashboard' },
  { label: 'Счета', icon: walletOutline, path: '/accounts' },
  { label: 'Транзакции', icon: swapHorizontalOutline, path: '/transactions' },
  { label: 'Черновики', icon: documentsOutline, path: transactionDraftsPath },
  { label: 'Категории', icon: folderOutline, path: '/categories' },
  { label: 'Теги', icon: pricetagOutline, path: '/tags' },
]

const adminItems = [
  { label: 'Админ-панель', icon: shieldCheckmarkOutline, path: '/admin', exact: true },
  { label: 'Пользователи', icon: peopleOutline, path: '/admin/users' },
  { label: 'Валюты', icon: cashOutline, path: '/admin/currencies' },
  { label: 'Приглашения', icon: mailOutline, path: '/admin/invites' },
]

const themeModes = [
  { mode: 'light' as const, icon: sunnyOutline, label: 'Светлая' },
  { mode: 'dark' as const, icon: moonOutline, label: 'Тёмная' },
  { mode: 'system' as const, icon: phonePortraitOutline, label: 'Системная' },
]

export function AppMenu() {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)
  const history = useHistory()
  const location = useLocation()
  const themeMode = useThemeStore((s) => s.mode)
  const setThemeMode = useThemeStore((s) => s.setMode)

  const handleLogout = () => {
    logout()
    history.replace('/login')
  }

  const cycleTheme = () => {
    const idx = themeModes.findIndex((t) => t.mode === themeMode)
    const next = themeModes[(idx + 1) % themeModes.length]
    setThemeMode(next.mode)
  }

  const currentTheme = themeModes.find((t) => t.mode === themeMode) ?? themeModes[0]

  return (
    <IonMenu contentId="main-content" type="overlay" side="start" swipeGesture={false}>
      <IonHeader>
        <IonToolbar>
          <IonTitle>co-wallet</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonList lines="none">
          {mainItems.map((item) => {
            const active = isMenuPathActive(location.pathname, item.path)
            return (
              <IonMenuToggle key={item.path} autoHide={false}>
                <IonItem
                  routerLink={item.path}
                  routerDirection="root"
                  detail={false}
                  className={`app-menu-item${active ? ' app-menu-item--active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <IonIcon slot="start" icon={item.icon} />
                  <IonLabel>{item.label}</IonLabel>
                </IonItem>
              </IonMenuToggle>
            )
          })}
        </IonList>

        {user?.isAdmin && (
          <>
            <IonItemDivider>
              <IonLabel>Администрирование</IonLabel>
            </IonItemDivider>
            <IonList lines="none">
              {adminItems.map((item) => {
                const active = isMenuPathActive(location.pathname, item.path, item.exact)
                return (
                  <IonMenuToggle key={item.path} autoHide={false}>
                    <IonItem
                      routerLink={item.path}
                      routerDirection="root"
                      detail={false}
                      className={`app-menu-item${active ? ' app-menu-item--active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                    >
                      <IonIcon slot="start" icon={item.icon} />
                      <IonLabel>{item.label}</IonLabel>
                    </IonItem>
                  </IonMenuToggle>
                )
              })}
            </IonList>
          </>
        )}

        <IonList lines="none" className="app-menu-settings">
          <IonMenuToggle autoHide={false}>
            <IonItem routerLink="/profile" routerDirection="root" detail={false}
              className={`app-menu-item${isMenuPathActive(location.pathname, '/profile') ? ' app-menu-item--active' : ''}`}
              aria-current={isMenuPathActive(location.pathname, '/profile') ? 'page' : undefined}>
              <IonIcon slot="start" icon={personOutline} />
              <IonLabel>Профиль</IonLabel>
            </IonItem>
          </IonMenuToggle>
          <IonMenuToggle autoHide={false}>
            <IonItem routerLink="/imports/monefy" routerDirection="root" detail={false}
              className={`app-menu-item${isMenuPathActive(location.pathname, '/imports/monefy') ? ' app-menu-item--active' : ''}`}
              aria-current={isMenuPathActive(location.pathname, '/imports/monefy') ? 'page' : undefined}>
              <IonIcon slot="start" icon={downloadOutline} />
              <IonLabel>Импорт Monefy</IonLabel>
            </IonItem>
          </IonMenuToggle>
          <IonItem button onClick={cycleTheme} detail={false} className="app-menu-item">
            <IonIcon slot="start" icon={currentTheme.icon} />
            <IonLabel>Тема: {currentTheme.label}</IonLabel>
          </IonItem>
          <IonMenuToggle autoHide={false}>
            <IonItem button onClick={handleLogout} detail={false} className="app-menu-item app-menu-item--logout">
              <IonIcon slot="start" icon={logOutOutline} color="danger" />
              <IonLabel color="danger">Выйти</IonLabel>
            </IonItem>
          </IonMenuToggle>
        </IonList>
      </IonContent>
    </IonMenu>
  )
}
