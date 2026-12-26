import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { AuthMode } from './account'
import { emptyContact, pendingContact, remember } from './contact'
import { LoginForm } from './LoginForm'
import { RegistrationForm } from './RegistrationForm'

export function AuthForm({ mode, suffix }: { mode: AuthMode; suffix: string }) {
  const register = mode === 'register'
  const navigate = useNavigate()
  const [contact, setContact] = useState(() => pendingContact(mode) ?? emptyContact)
  const [notice, setNotice] = useState('')
  function goToLogin(message: string) {
    remember(null)
    setNotice(message)
    void navigate('/login' + suffix, { replace: true })
  }
  return (
    <>
      {register ? (
        <RegistrationForm
          suffix={suffix}
          contact={contact}
          change={setContact}
          goToLogin={goToLogin}
        />
      ) : (
        <LoginForm
          contact={contact}
          change={(value) => {
            setContact(value)
            setNotice('')
          }}
          notice={notice || (suffix ? '登录后，在首页选择「我已经养宠」继续建档。' : '')}
        />
      )}
      <p className="switch-mode">
        {register ? '已有账号？' : '还没有账号？'}
        <Link
          className="link"
          to={(register ? '/login' : '/register') + suffix}
          onClick={() => {
            remember(null)
            setNotice('')
          }}
        >
          {register ? '去登录' : '立即注册'}
        </Link>
      </p>
    </>
  )
}
