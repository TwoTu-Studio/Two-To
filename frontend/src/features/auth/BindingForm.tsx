import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { CodeField, ContactFields, PasswordField, Submit } from './AuthFields'
import { masked, remember, type Contact } from './contact'
import { useVerification } from './useVerification'

type Props = {
  initial: Contact
  guide: boolean
  replace: boolean
  onBack: () => void
  onBound: () => Promise<void>
}

export function BindingForm({ initial, guide, replace, onBack, onBound }: Props) {
  const [contact, change] = useState(initial)
  const [needsPassword, requirePassword] = useState(!guide || replace)
  const [finishing, setFinishing] = useState(false)
  const phone = contact.channel === 'phone'
  const method = phone ? '手机号' : '邮箱'
  const {
    busy,
    code,
    codeInput,
    countdown,
    dialog,
    error,
    getPuzzle,
    progress,
    reset,
    restoring,
    setCode,
    setError,
    verifyCode,
  } = useVerification({
    mode: 'bind',
    contact,
    submitting: finishing,
    onFinish: async () => {
      remember(null, 'bind')
      setFinishing(true)
      await onBound()
    },
  })
  const issue = error instanceof ApiError ? error.code : undefined
  const sent = progress.stage === 'sent'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || dialog || restoring) return
    if (!sent) return getPuzzle()
    const password = String(new FormData(e.currentTarget).get('currentPassword') ?? '')
    if (needsPassword && Array.from(password).length < 8)
      return setError(new ApiError('请输入当前登录密码。'))
    await verifyCode(password || undefined, replace)
  }
  return (
    <>
      <form className="auth-form" onSubmit={(e) => void submit(e)} noValidate>
        <h1>
          {replace ? '换绑' : '绑定'}
          {method}
        </h1>
        {restoring || (
          <>
            <p className="subtitle">
              {sent
                ? '请输入收到的 6 位验证码。'
                : replace
                  ? '验证新的' +
                    method +
                    '后，旧' +
                    method +
                    '将不能再用于登录或找回密码，其他设备需重新登录。'
                  : '验证后可用于登录和找回密码。'}
            </p>
            <fieldset
              disabled={busy}
              onChange={() => {
                if (issue === '11021') requirePassword(true)
                setError(null)
              }}
            >
              {sent ? (
                <>
                  <div className="contact-summary">
                    <span>
                      已发送至 <bdi>{masked(contact)}</bdi>
                    </span>
                    <button type="button" className="link" onClick={reset}>
                      修改
                    </button>
                  </div>
                  <CodeField
                    ref={codeInput}
                    phone={phone}
                    code={code}
                    change={setCode}
                    countdown={countdown}
                    resend={() => void getPuzzle()}
                  />
                  {(needsPassword || issue === '11021') && <PasswordField current />}
                </>
              ) : (
                <ContactFields mode="bind" contact={contact} change={change} />
              )}
            </fieldset>
            {error && !dialog && <Feedback error={error} />}
            {issue === '11003' ? (
              <Link to="/login" className="link">
                重新登录
              </Link>
            ) : (
              <Submit
                busy={busy}
                disabled={!sent && !!countdown}
                label={
                  sent
                    ? replace
                      ? '确认换绑'
                      : '确认绑定'
                    : countdown
                      ? countdown + ' 秒后重新获取'
                      : '获取验证码'
                }
              />
            )}
          </>
        )}
        <p className="switch-mode">
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => {
              reset()
              onBack()
            }}
          >
            返回
          </button>
        </p>
      </form>
      {dialog}
    </>
  )
}
