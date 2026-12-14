import { ArrowUpRight } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { Brand } from '@/components/Brand'
import { useAccount, type AuthMode } from '@/features/auth/account'
import { AuthForm } from '@/features/auth/AuthForm'
import welcome from '@/assets/diary/welcome.jpg'
import '@/styles/auth.css'

export function AuthPage({ mode }: { mode: AuthMode }) {
  const viewer = useAccount()
  if (viewer.data) return <Navigate to="/app" replace />
  return (
    <main className="auth-layout">
      <title>{mode === 'login' ? '登录 · Two-To' : '注册 · Two-To'}</title>
      <aside className="auth-story" aria-label="Two-To">
        <img src={welcome} alt="奶糖刚到家，在纸箱里探出头" fetchPriority="high" />
        <Brand />
        <div className="story-copy">
          <p>
            你还记得，
            <br />
            它刚来
            <span>
              那天
              <svg viewBox="0 0 130 15" aria-hidden="true" preserveAspectRatio="none">
                <path
                  d="M2 11Q63 0 127 5Q75 6 48 13"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            </span>
            吗？
          </p>
        </div>
      </aside>
      <section className="auth-panel">
        <Link to="/demo" className="sample-link">
          体验奶糖的空间 <ArrowUpRight aria-hidden size={16} />
        </Link>
        <AuthForm key={mode} mode={mode} />
      </section>
    </main>
  )
}
