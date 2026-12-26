import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, CircleCheck, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { usePasswordResetComplete } from './account'
import { CodeField, ContactFields, PasswordField, Submit } from './AuthFields'
import {
  contactBody,
  masked,
  passwordFeedback,
  remember,
  validateContact,
  type Contact,
} from './contact'
import { useResetPassword } from './registration'
import { asError, uncertain, useVerification } from './useVerification'

type Props = {
  contact: Contact
  change: (contact: Contact) => void
  suffix: string
  goToLogin: (message: string) => void
}

function ResetSuccess({ login }: { login: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus()
  }, [])
  return (
    <section className="auth-form reset-success" aria-labelledby="reset-success-title">
      <span className="reset-seal">
        <CircleCheck size={36} strokeWidth={1.65} aria-hidden />
      </span>
      <h1 id="reset-success-title" tabIndex={-1} ref={heading}>
        密码重置成功
      </h1>
      <p className="subtitle">所有设备已退出登录，请使用新密码重新登录。</p>
      <button type="button" className="primary" onClick={login}>
        返回登录 <ArrowRight size={18} aria-hidden />
      </button>
    </section>
  )
}

export function ResetPasswordForm({ contact, change, suffix, goToLogin }: Props) {
  const [completed, setCompleted] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const mutation = useResetPassword()
  const notify = usePasswordResetComplete()
  function complete() {
    notify()
    setCompleted(true)
  }

  const {
    progress,
    verified,
    busy,
    checking,
    loadingPuzzle,
    verifying,
    seconds,
    countdown,
    code,
    setCode,
    error,
    setError,
    reset,
    recover,
    getPuzzle,
    verifyCode,
    codeInput,
    passwordStep,
    dialog,
    restoring,
  } = useVerification({
    mode: 'reset',
    contact,
    submitting: mutation.isPending || completed,
    onFinish: (stage) => {
      if (stage === 'completed') complete()
    },
  })
  const issue = error instanceof ApiError ? error.code : undefined

  async function savePassword(fields: FormData) {
    const newPassword = String(fields.get('password') ?? '')
    const confirmPassword = String(fields.get('confirm') ?? '')
    const message = passwordFeedback(newPassword, confirmPassword)
    if (message) return setError(new ApiError(message))
    try {
      const response = await mutation.mutateAsync({
        ...contactBody(contact),
        newPassword,
        confirmPassword,
      })
      if (response.stage === 'completed') complete()
      else await recover()
    } catch (reason) {
      const failure = asError(reason)
      const id = failure instanceof ApiError ? failure.code : undefined
      if (uncertain(reason) || id === '11016' || id === '11018') {
        // The server may have committed a change before the response was lost.
        form.current?.reset()
        await recover(failure)
      } else if (failure instanceof ApiError && id === '10001') {
        setError(new ApiError('请换用更难猜的密码，避免常见密码或重复字符。', id, failure.logId))
      } else {
        if (id === '11017') form.current?.reset()
        setError(failure)
      }
    } finally {
      mutation.reset()
    }
  }

  useEffect(() => {
    if (issue === '11017' && !busy)
      form.current?.querySelector<HTMLInputElement>('#password')?.focus()
  }, [issue, busy])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || dialog || restoring) return
    setError(null)
    if (verified) return void savePassword(new FormData(event.currentTarget))
    const invalid = validateContact(contact)
    if (invalid) return setError(new ApiError(invalid))
    if (!code && progress.stage === 'start') void getPuzzle()
    else void verifyCode()
  }

  function actionLabel() {
    if (checking) return '正在核对重置进度'
    if (loadingPuzzle) return '正在加载拼图'
    if (verifying) return '正在验证'
    if (verified) return mutation.isPending ? '正在重置密码' : '确认重置'
    return '下一步'
  }

  if (completed) return <ResetSuccess login={() => goToLogin('密码已更新，请使用新密码登录。')} />

  return (
    <>
      <form ref={form} className="auth-form reset-form" noValidate onSubmit={submit}>
        <div className="signup-heading">
          <h1 ref={passwordStep} tabIndex={-1}>
            {verified ? '设置新密码' : '找回密码'}
          </h1>
          <span
            className="signup-step"
            aria-label={verified ? '第 2 步，共 2 步' : '第 1 步，共 2 步'}
          >
            {verified ? <Check size={15} aria-hidden /> : '1'}
            <i />2
          </span>
        </div>
        {restoring || (
          <>
            <p className="subtitle">
              {verified ? '请设置一个与原密码不同的新密码。' : '使用注册时的邮箱或手机号验证身份。'}
            </p>
            <fieldset disabled={busy} onChange={() => setError(null)}>
              {verified ? (
                <>
                  <div className="contact-summary">
                    <span>
                      <CircleCheck size={17} aria-hidden />
                      已验证 <bdi>{masked(contact)}</bdi>
                    </span>
                    <button type="button" className="link" onClick={reset}>
                      修改
                    </button>
                  </div>
                  <input type="hidden" autoComplete="username" value={contact.value} readOnly />
                  <PasswordField reset />
                  <PasswordField reset confirm />
                  <p className="reset-warning">
                    <ShieldCheck size={17} aria-hidden /> 重置后，所有设备都需重新登录。
                  </p>
                  {seconds <= 60 && (
                    <p className="expiry-warning" role="status">
                      验证将在 {seconds} 秒后过期，请及时重置密码。
                    </p>
                  )}
                </>
              ) : (
                <>
                  <ContactFields
                    contact={contact}
                    mode="reset"
                    change={(value) => {
                      reset()
                      change(value)
                    }}
                  />
                  <CodeField
                    ref={codeInput}
                    phone={contact.channel === 'phone'}
                    code={code}
                    change={setCode}
                    countdown={countdown}
                    sent={progress.stage === 'sent'}
                    resend={() => void getPuzzle()}
                  />
                </>
              )}
            </fieldset>
            {progress.stage === 'sent' && !error && (
              <p className="login-hint">
                <span role="status">
                  验证码已发至 <bdi>{masked(contact)}</bdi>
                </span>
                <span className="reset-timer" role="timer">
                  {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} 后过期
                </span>
              </p>
            )}
            {!dialog && error && (
              <Feedback
                error={error}
                retry={issue === '11018' ? () => void recover() : undefined}
              />
            )}
            {issue === '11014' ? (
              <Link
                className="primary"
                to={'/register' + suffix}
                replace
                onClick={() => remember(null)}
              >
                前往注册 <ArrowRight aria-hidden size={18} />
              </Link>
            ) : (
              <Submit
                label={actionLabel()}
                busy={busy}
                disabled={(!verified && !code && progress.stage === 'start') || issue === '11018'}
              />
            )}
          </>
        )}
      </form>
      <p className="switch-mode reset-back">
        <button type="button" disabled={busy} className="link" onClick={() => goToLogin('')}>
          <ArrowLeft size={16} aria-hidden />
          返回登录
        </button>
      </p>
      {dialog}
    </>
  )
}
