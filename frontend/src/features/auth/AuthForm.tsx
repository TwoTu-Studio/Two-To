import { useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router'
import type { AuthPageMode } from './account'
import { emptyContact, pendingContact, remember } from './contact'
import { LoginForm } from './LoginForm'
import { RegistrationForm } from './RegistrationForm'
import { ResetPasswordForm } from './ResetPasswordForm'
import { formatDeadline } from './AccountDeletion'

export function AuthForm({ mode, suffix }: { mode: AuthPageMode; suffix: string }) {
  const register = mode === 'register'
  const navigate = useNavigate()
  const [contact, setContact] = useState(() => pendingContact(mode) ?? emptyContact)
  const { state } = useLocation()
  const [notice, setNotice] = useState(
    state?.deletionAt
      ? '注销申请已提交，所有设备已退出。如需恢复，请在 ' +
          formatDeadline(state.deletionAt) +
          ' 前重新登录并撤销注销。'
      : state?.restored
        ? '已撤销注销，请重新登录。'
        : state?.passwordChanged
          ? '密码已修改，请使用新密码重新登录。'
          : '',
  )
  function goToLogin(message: string) {
    remember(null)
    setNotice(message)
    void navigate('/login' + suffix, { replace: true })
  }
  if (mode === 'reset') {
    return <ResetPasswordForm contact={contact} change={setContact} goToLogin={goToLogin} />
  }
  return (
    <>
      {register ? (
        <RegistrationForm goToLogin={goToLogin} />
      ) : (
        <LoginForm
          suffix={suffix}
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
