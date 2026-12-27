import type { ReactNode } from 'react'
import { ArrowLeft, ShieldCheck, UserRound } from 'lucide-react'
import { Link, NavLink } from 'react-router'
import { Brand } from './Brand'
import '@/styles/account.css'

export function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="account-layout">
      <header className="account-header">
        <Brand />
        <Link to="/">
          <ArrowLeft size={16} aria-hidden />
          返回首页
        </Link>
      </header>
      <div className="account-body">
        <aside>
          <h2>个人中心</h2>
          <nav aria-label="个人中心">
            <NavLink to="/account/profile">
              <UserRound size={19} aria-hidden />
              个人资料
            </NavLink>
            <NavLink to="/account/security">
              <ShieldCheck size={19} aria-hidden />
              账号安全
            </NavLink>
          </nav>
        </aside>
        <main className="account-sheet">{children}</main>
      </div>
    </div>
  )
}
