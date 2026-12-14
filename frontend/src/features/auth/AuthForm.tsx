import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail } from 'lucide-react'
import { Link } from 'react-router'
import { Feedback } from '@/components/Feedback'
import { useAuthenticate, type AuthMode } from './account'

function PasswordField({
  confirm = false,
  register = false,
}: {
  confirm?: boolean
  register?: boolean
}) {
  const [visible, setVisible] = useState(false)
  const label = confirm ? '确认密码' : '密码'
  const id = confirm ? 'confirm' : 'password'
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="field with-icon">
        <LockKeyhole aria-hidden size={18} />
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          required
          minLength={8}
          maxLength={128}
          autoComplete={register ? 'new-password' : 'current-password'}
          placeholder={
            confirm ? '请再次输入密码' : register ? '设置 8 至 128 位密码' : '请输入密码'
          }
        />
        <button
          type="button"
          aria-label={(visible ? '隐藏' : '显示') + label}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff aria-hidden size={19} /> : <Eye aria-hidden size={19} />}
        </button>
      </div>
    </div>
  )
}

export function AuthForm({ mode, suffix }: { mode: AuthMode; suffix: string }) {
  const register = mode === 'register'
  const auth = useAuthenticate(mode)
  const [validation, setValidation] = useState('')
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (auth.isPending) return
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email')).trim()
    const password = String(fields.get('password'))
    if (!email.split('@')[1]?.includes('.')) {
      setValidation('请填写完整的邮箱地址。')
      return
    }
    if (register && password !== fields.get('confirm')) {
      setValidation('两次输入的密码不一致，请重新确认。')
      return
    }
    auth.mutate({ email, password })
  }
  function clearErrors() {
    if (validation) setValidation('')
    if (auth.isError) auth.reset()
  }
  return (
    <form className="auth-form" onSubmit={submit} onChange={clearErrors}>
      <h1>{register ? '创建账号' : '欢迎回来'}</h1>
      <p className="subtitle">
        {suffix
          ? register
            ? '注册后，就可以为它建立档案。'
            : '登录后，继续为它建立档案。'
          : register
            ? '从寻找合适的伙伴，到记录在一起的每一天。'
            : '登录 Two-To，继续你们的故事。'}
      </p>
      <fieldset disabled={auth.isPending}>
        <div>
          <label htmlFor="email">邮箱地址</label>
          <div className="field with-icon">
            <Mail size={18} aria-hidden />
            <input
              type="email"
              id="email"
              name="email"
              autoComplete="username"
              maxLength={254}
              placeholder="请输入邮箱地址"
              required
            />
          </div>
        </div>
        <PasswordField register={register} />
        {register && <PasswordField register confirm />}
      </fieldset>
      {validation && (
        <p className="feedback" role="alert">
          {validation}
        </p>
      )}
      {auth.error && <Feedback error={auth.error} />}
      <button className="primary" type="submit" disabled={auth.isPending}>
        {auth.isPending ? (
          <>
            <LoaderCircle aria-hidden className="motion-safe:animate-spin" size={18} />
            {register ? '正在注册' : '正在登录'}
          </>
        ) : (
          <>
            {register ? '注册' : '登录'}
            <ArrowRight size={18} aria-hidden />
          </>
        )}
      </button>
      <p className="switch-mode">
        {register ? '已有账号？' : '还没有账号？'}
        <Link className="link" to={(register ? '/login' : '/register') + suffix}>
          {register ? '去登录' : '立即注册'}
        </Link>
      </p>
    </form>
  )
}
