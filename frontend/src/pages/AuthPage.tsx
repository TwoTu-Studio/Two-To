import { useState } from 'react'
import { ChooseUsername } from '@/features/auth/ChooseUsername'
import { ArrowUpRight } from 'lucide-react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { Story } from '@/components/Story'
import { useAccount, type AuthPageMode } from '@/features/auth/account'
import { AuthForm } from '@/features/auth/AuthForm'
import { authDestination } from '@/features/matching/paths'
import '@/styles/auth.css'
import '@/styles/registration.css'

export function AuthPage({ mode }: { mode: AuthPageMode }) {
  const viewer = useAccount()
  const reset = mode === 'reset'
  const [search] = useSearchParams()
  const { after, suffix } = authDestination(search)
  const [skipped, setSkipped] = useState(false)
  const chooseName = viewer.data?.username === null && mode === 'login' && !skipped
  if (viewer.data && !chooseName) {
    if (mode === 'register') {
      const guide = viewer.data.username && !viewer.data.email && !viewer.data.phone
      return <Navigate to={guide ? '/account/bind' + suffix : after} replace />
    }
    const intent = suffix && search.get('breed')
    return <Navigate to="/" replace state={intent ? { owner: viewer.data.id, intent } : null} />
  }
  return (
    <main className="auth-layout">
      <title>{{ login: '登录', register: '注册', reset: '找回密码' }[mode] + ' · Two-To'}</title>
      <Story welcome={mode === 'register' && !suffix} />
      <section className="auth-panel">
        {!reset && (
          <Link to="/demo" className="sample-link">
            体验奶糖的空间 <ArrowUpRight aria-hidden size={16} />
          </Link>
        )}
        <div className="auth-content">
          {chooseName ? (
            <ChooseUsername skip={() => setSkipped(true)} />
          ) : (
            <AuthForm mode={mode} suffix={suffix} />
          )}
          {!reset && !chooseName && (
            <Link to="/match" className="auth-match">
              还没养宠？<span className="link">先做养宠测评</span>
            </Link>
          )}
        </div>
      </section>
    </main>
  )
}
