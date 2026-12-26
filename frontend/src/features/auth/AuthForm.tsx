import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Feedback } from '@/components/Feedback'
import { useAuthenticate, type AuthMode } from './account'
import {
  type Contact,
  contactBody,
  emptyContact,
  pendingContact,
  remember,
  validateContact,
} from './contact'
import { ContactFields, PasswordField, Submit } from './AuthFields'
import { RegistrationForm } from './RegistrationForm'

type Props = {
  contact: Contact
  change: (value: Contact) => void
  notice: string
  suffix: string
}

function LoginForm({ contact, change, notice, suffix }: Props) {
  const login = useAuthenticate('login')
  const [error, setError] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (login.isPending) return
    const invalid = validateContact(contact)
    if (invalid) return setError(invalid)
    const password = String(new FormData(event.currentTarget).get('password') ?? '')
    if (Array.from(password).length < 8 || Array.from(password).length > 128)
      return setError('请输入 8 至 128 个字符的密码。')
    login.mutate({ ...contactBody(contact), password })
  }
  return (
    <form
      className="auth-form"
      noValidate
      onSubmit={submit}
      onChange={() => {
        setError('')
        login.reset()
      }}
    >
      <h1>欢迎回来</h1>
      <p className="subtitle" role={notice ? 'status' : undefined}>
        {notice || (suffix ? '登录后，继续为它建立档案。' : '登录 Two-To，继续你们的故事。')}
      </p>
      <fieldset disabled={login.isPending}>
        <ContactFields
          contact={contact}
          mode="login"
          change={(value) => {
            if (value.channel !== contact.channel) {
              setError('')
              login.reset()
            }
            change(value)
          }}
        />
        <PasswordField key={contact.channel} />
      </fieldset>
      {error && (
        <p className="feedback" role="alert">
          {error}
        </p>
      )}
      {login.error && <Feedback error={login.error} />}
      <Submit busy={login.isPending} label={login.isPending ? '正在登录' : '登录'} />
    </form>
  )
}

export function AuthForm({ mode, suffix }: { mode: AuthMode; suffix: string }) {
  const register = mode === 'register'
  const navigate = useNavigate()
  const [contact, setContact] = useState(() => (register && pendingContact()) || emptyContact)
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
          suffix={suffix}
          notice={notice}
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
