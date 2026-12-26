import { ArrowUpRight } from 'lucide-react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { Story } from '@/components/Story'
import { useAccount, type AuthMode } from '@/features/auth/account'
import { AuthForm } from '@/features/auth/AuthForm'
import { authDestination } from '@/features/matching/paths'
import '@/styles/auth.css'
import '@/styles/registration.css'

export function AuthPage({ mode }: { mode: AuthMode }) {
  const viewer = useAccount()
  const [search] = useSearchParams()
  const { after, suffix } = authDestination(search)
  if (viewer.data) {
    if (mode === 'register') return <Navigate to={after} replace />
    const intent = suffix && search.get('breed')
    return <Navigate to="/" replace state={intent ? { owner: viewer.data.id, intent } : null} />
  }
  return (
    <main className="auth-layout">
      <title>{mode === 'login' ? '登录 · Two-To' : '注册 · Two-To'}</title>
      <Story welcome={mode === 'register' && !suffix} />
      <section className="auth-panel">
        <Link to="/demo" className="sample-link">
          体验奶糖的空间 <ArrowUpRight aria-hidden size={16} />
        </Link>
        <div className="auth-content">
          <AuthForm mode={mode} suffix={suffix} />
          <Link to="/match" className="auth-match">
            还没养宠？<span className="link">先做养宠测评</span>
          </Link>
        </div>
      </section>
    </main>
  )
}
