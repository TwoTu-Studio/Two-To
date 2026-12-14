import { Link, Navigate } from 'react-router'
import { useAccount } from '@/features/auth/account'
import { JourneyChoices } from '@/features/matching/JourneyChoices'
import { Story } from '@/components/Story'
import '@/styles/auth.css'
import '@/styles/matching.css'

export function WelcomePage() {
  const viewer = useAccount()
  if (viewer.data) return <Navigate to="/app" replace />
  return (
    <main className="auth-layout">
      <title>Two-To · 遇见它，记住它</title>
      <Story welcome />
      <section className="auth-panel">
        <nav className="sample-link welcome-nav" aria-label="账号">
          <Link to="/login">登录</Link>
          <Link className="link" to="/register">
            立即注册
          </Link>
        </nav>
        <JourneyChoices />
      </section>
    </main>
  )
}
