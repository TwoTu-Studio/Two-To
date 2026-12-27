import { Link, useLocation, useNavigate } from 'react-router'
import { Feedback } from '@/components/Feedback'
import { useAccount, useLogout } from '@/features/auth/account'
import { findBreed } from '@/features/matching/breeds'
import { JourneyChoices } from '@/features/matching/JourneyChoices'
import { Story } from '@/components/Story'
import '@/styles/auth.css'
import '@/styles/matching.css'

export function WelcomePage() {
  const viewer = useAccount()
  const logout = useLogout()
  const navigate = useNavigate()
  const { state } = useLocation()
  const profileBreed =
    viewer.data && state?.owner === viewer.data.id ? findBreed(state.intent) : undefined
  return (
    <main className="auth-layout">
      <title>Two-To · 遇见它，记住它</title>
      <Story welcome />
      <section className="auth-panel flex-col">
        <nav className="sample-link welcome-nav" aria-label="账号">
          {viewer.data ? (
            <>
              <Link className="link" to="/app">
                我的空间
              </Link>
              <Link to="/account/profile">个人资料</Link>
              <Link to="/account/security">账号安全</Link>
              <button
                type="button"
                disabled={logout.isPending}
                onClick={() =>
                  logout.mutate(undefined, {
                    onSuccess: () => void navigate('/login', { replace: true }),
                  })
                }
              >
                退出登录
              </button>
            </>
          ) : (
            <>
              <Link to="/login">登录</Link>
              <Link className="link" to="/register">
                立即注册
              </Link>
            </>
          )}
        </nav>
        {logout.error && <Feedback error={logout.error} />}
        <JourneyChoices owner={viewer.data?.id} profileBreed={profileBreed} />
      </section>
    </main>
  )
}
