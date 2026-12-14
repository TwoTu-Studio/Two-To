import { Navigate, Route, Routes } from 'react-router'
import { AuthPage } from '@/pages/AuthPage'
import { SpacePage } from '@/pages/SpacePage'
import { SystemPage } from '@/pages/SystemPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/app" element={<SpacePage />} />
      <Route path="/demo" element={<SpacePage demo />} />
      <Route path="/system/health" element={<SystemPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
