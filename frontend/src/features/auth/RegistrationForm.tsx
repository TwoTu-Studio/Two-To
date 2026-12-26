import { useState, type FormEvent } from 'react'
import { Check, CircleCheck } from 'lucide-react'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { useAuthenticate, useConfirmSession } from './account'
import { Agreements } from './Agreements'
import { CodeField, ContactFields, PasswordField, Submit } from './AuthFields'
import { contactBody, masked, passwordFeedback, type Contact } from './contact'
import { asError, uncertain, useVerification } from './useVerification'

type Props = {
  contact: Contact
  change: (value: Contact) => void
  suffix: string
  goToLogin: (message: string) => void
}

export function RegistrationForm({ contact, change, suffix, goToLogin }: Props) {
  const register = useAuthenticate('register')
  const confirmSession = useConfirmSession()
  const [accepted, setAccepted] = useState(false)
  const body = contactBody(contact)
  const phone = contact.channel === 'phone'
  const method = phone ? '短信' : '邮件'
  const destination = masked(contact)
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
    mode: 'register',
    contact,
    submitting: register.isPending,
    clearAgreement: () => setAccepted(false),
    onFinish: async (stage) => {
      if (stage === 'registered') {
        if (!(await confirmSession())) goToLogin('账号已创建，请使用刚设置的密码登录。')
      } else if (stage === 'login') {
        goToLogin('这个' + (phone ? '手机号' : '邮箱') + '已有账号，请使用原密码登录。')
      }
    },
  })

  async function createAccount(fields: FormData, agreementVersion: string) {
    const password = String(fields.get('password') ?? '')
    const invalid = passwordFeedback(password, String(fields.get('confirm') ?? ''))
    if (invalid) return setError(new ApiError(invalid))
    if (!accepted) return setError(new ApiError('请先阅读并同意用户协议和隐私政策。'))
    try {
      await register.mutateAsync({ ...body, password, agreementVersion })
    } catch (reason) {
      const failure = asError(reason)
      const code = failure instanceof ApiError ? failure.code : undefined
      if (failure instanceof ApiError && (code === '11002' || code === '11012'))
        goToLogin(failure.message + (failure.logId ? ' 日志 ID ' + failure.logId : ''))
      else if (code === '11008' || code === '11009' || uncertain(failure)) await recover(failure)
      else if (failure instanceof ApiError && code === '10001') {
        setError(new ApiError('请换用更难猜的密码，避免常见密码或重复字符。', code, failure.logId))
      } else setError(failure)
    } finally {
      register.reset()
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || dialog || restoring) return
    setError(null)
    if (progress.stage === 'start') void getPuzzle()
    else if (progress.stage === 'sent') void verifyCode()
    else void createAccount(new FormData(event.currentTarget), progress.version)
  }

  function actionLabel() {
    if (checking) return '正在核对注册进度'
    if (verified) return register.isPending ? '正在注册' : '注册'
    if (progress.stage === 'sent') return verifying ? '正在验证' : '下一步'
    if (countdown) return countdown + ' 秒后重新获取'
    return loadingPuzzle ? '正在加载拼图' : '获取验证码'
  }

  return (
    <>
      <form className="auth-form" noValidate onSubmit={submit}>
        <div className="signup-heading">
          <h1 ref={passwordStep} tabIndex={-1}>
            {verified ? '设置密码' : '创建账号'}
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
              {verified
                ? '下次登录时，用这个密码回到你的空间。'
                : suffix
                  ? '注册后，继续为它建立档案。'
                  : '从寻找合适的伙伴，到记录在一起的每一天。'}
            </p>
            <fieldset disabled={busy} onChange={() => setError(null)}>
              {progress.stage === 'start' ? (
                <ContactFields
                  contact={contact}
                  mode="register"
                  change={(value) => {
                    reset()
                    change(value)
                  }}
                />
              ) : (
                <>
                  <div className="contact-summary">
                    <span>
                      {verified && <CircleCheck size={17} aria-hidden />}
                      {verified ? '已验证' : method + '已发至'} <bdi>{destination}</bdi>
                    </span>
                    <button type="button" className="link" onClick={reset}>
                      修改
                    </button>
                  </div>
                  {progress.stage === 'sent' ? (
                    <CodeField
                      ref={codeInput}
                      phone={phone}
                      code={code}
                      change={setCode}
                      countdown={countdown}
                      resend={() => void getPuzzle()}
                    />
                  ) : (
                    <>
                      <input type="hidden" autoComplete="username" value={contact.value} readOnly />
                      <PasswordField register />
                      <PasswordField register confirm />
                      <Agreements
                        version={progress.version}
                        accepted={accepted}
                        change={setAccepted}
                      />
                      {seconds <= 60 && (
                        <p role="status" className="expiry-warning">
                          验证将在 {seconds} 秒后过期，请及时完成注册。
                        </p>
                      )}
                    </>
                  )}
                </>
              )}
            </fieldset>
            {!dialog && error && <Feedback error={error} />}
            <Submit
              label={actionLabel()}
              busy={busy}
              disabled={progress.stage === 'start' && !!countdown}
            />
          </>
        )}
      </form>
      {dialog}
    </>
  )
}
