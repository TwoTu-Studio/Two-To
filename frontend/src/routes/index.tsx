import { createRoutesFromElements, Navigate, Outlet, Route, useLocation } from 'react-router'
import { useSessionChanged } from '@/features/auth/account'
import { ProfilePage } from '@/pages/ProfilePage'
import { SecurityPage } from '@/pages/SecurityPage'
import { WelcomePage } from '@/pages/WelcomePage'
import { MatchPage } from '@/pages/MatchPage'
import { AuthPage } from '@/pages/AuthPage'
import { SpacePage } from '@/pages/SpacePage'
import { SystemPage } from '@/pages/SystemPage'

function SessionGuard() {
  const { pathname } = useLocation()
  const changed = useSessionChanged(
    [
      '/login',
      '/register',
      '/forgot-password',
      '/app',
      '/app/new',
      '/account/bind',
      '/account/security',
      '/account/profile',
    ].includes(pathname),
  )
  if (changed)
    return (
      <main className="session-check">
        <h1 className="text-2xl font-semibold">登录状态已变更</h1>
        <p role="alert">其他标签页已登录、退出或重置密码。请先核对当前账号，再继续操作。</p>
        <a className="primary justify-self-center" href="/app">
          核对当前账号
        </a>
      </main>
    )
  return <Outlet />
}

export const routes = createRoutesFromElements(
  <Route element={<SessionGuard />}>
    <Route path="/" element={<WelcomePage />} />
    <Route path="/match" element={<MatchPage />} />
    <Route path="/app/new" element={<SpacePage create />} />
    <Route path="/account/bind" element={<SecurityPage guide />} />
    <Route path="/account/profile" element={<ProfilePage />} />
    <Route path="/account/security" element={<SecurityPage />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/register" element={<AuthPage mode="register" />} />
    <Route path="/forgot-password" element={<AuthPage mode="reset" />} />
    <Route path="/app" element={<SpacePage />} />
    <Route path="/demo" element={<SpacePage demo />} />
    <Route path="/system/health" element={<SystemPage />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route>,
)
