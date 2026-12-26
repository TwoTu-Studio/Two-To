import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react'
import { Check, CircleCheck, LoaderCircle } from 'lucide-react'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { useAccount, useAuthenticate } from './account'
import { Agreements } from './Agreements'
import { CodeField, ContactFields, PasswordField, Submit } from './AuthFields'
import {
  contactBody,
  masked,
  passwordFeedback,
  pendingContact,
  remember,
  validateContact,
  type Contact,
} from './contact'
import { PuzzleDialog } from './PuzzleDialog'
import {
  remaining,
  useClock,
  useRegistrationRequests,
  type Puzzle,
  type Stage,
} from './registration'

type Props = {
  contact: Contact
  change: (value: Contact) => void
  suffix: string
  goToLogin: (message: string) => void
}
type Progress =
  | { stage: 'start'; resendAt: number }
  | { stage: 'sent'; expiresAt: number; resendAt: number }
  | { stage: 'verified'; expiresAt: number; version: string }
const start: Progress = { stage: 'start', resendAt: 0 }

function asError(error: unknown) {
  return error instanceof Error ? error : new ApiError('操作失败，请重试。')
}
function uncertain(error: unknown) {
  return (
    error instanceof ApiError && (!error.code || error.code === '90000' || error.code === '11011')
  )
}

export function RegistrationForm({ contact, change, suffix, goToLogin }: Props) {
  const { captcha, send, verify, status } = useRegistrationRequests()
  const register = useAuthenticate('register')
  const viewer = useAccount()
  const [progress, setProgress] = useState<Progress>(start)
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [code, setCode] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const [resume, setResume] = useState(() => !!pendingContact())
  const [checking, setChecking] = useState(false)
  const body = contactBody(contact)
  const verified = progress.stage === 'verified'
  const busy =
    checking || captcha.isPending || send.isPending || verify.isPending || register.isPending
  const deadline = progress.stage === 'start' ? progress.resendAt : progress.expiresAt
  const now = useClock(deadline)
  const seconds = remaining(deadline, now)
  const countdown = verified ? 0 : remaining(progress.resendAt, now)
  const phone = contact.channel === 'phone'
  const method = phone ? '短信' : '邮件'
  const destination = masked(contact)
  const codeInput = useRef<HTMLInputElement>(null)
  const passwordStep = useRef<HTMLHeadingElement>(null)
  const puzzleOpener = useRef<HTMLElement | null>(null)

  function reset() {
    remember(null)
    setCode('')
    setProgress(start)
    setResume(false)
    setPuzzle(null)
    setAccepted(false)
    setError(null)
  }

  async function showStage(next: Stage) {
    const time = Date.now()
    const expiresAt = time + next.expiresIn * 1000
    setResume(false)
    if (next.stage === 'registered') {
      const current = await viewer.refetch()
      remember(null)
      if (!current.data) goToLogin('账号已创建，请使用刚设置的密码登录。')
    } else if (next.stage === 'login') {
      goToLogin('这个' + (phone ? '手机号' : '邮箱') + '已有账号，请使用原密码登录。')
    } else if (next.stage === 'verified' && next.agreementVersion) {
      setCode('')
      setAccepted(false)
      setProgress({ stage: 'verified', version: next.agreementVersion, expiresAt })
    } else if (next.stage === 'sent') {
      remember(contact)
      setProgress({ stage: 'sent', expiresAt, resendAt: time + next.resendAfter * 1000 })
    } else {
      reset()
      if (next.resendAfter > 0) remember(contact)
      setProgress({ stage: 'start', resendAt: time + next.resendAfter * 1000 })
    }
  }

  // A missing response may follow a successful write. Check the cookie-bound
  // progress before offering another send, verification or registration.
  async function recover(original?: Error) {
    setChecking(true)
    setError(null)
    try {
      const next = await status.mutateAsync(body)
      await showStage(next)
      if (
        original &&
        (next.stage === 'start' ||
          next.stage === progress.stage ||
          (original instanceof ApiError && original.code === '11009'))
      ) {
        setError(original)
      }
    } catch (reason) {
      setResume(true)
      setError(asError(reason))
    } finally {
      setChecking(false)
    }
  }

  const restore = useEffectEvent(() => {
    void recover()
  })
  const restoreOnMount = useRef(resume)
  useEffect(() => {
    if (restoreOnMount.current) {
      restoreOnMount.current = false
      restore()
    }
  }, [])

  useEffect(() => {
    if (puzzle) return
    puzzleOpener.current?.focus()
    puzzleOpener.current = null
    if (progress.stage === 'sent') codeInput.current?.focus()
    if (progress.stage === 'verified') passwordStep.current?.focus()
  }, [progress.stage, puzzle])

  const expire = useEffectEvent(() => {
    reset()
    setError(
      new ApiError(verified ? '验证已过期，请重新验证联系方式。' : '验证码已过期，请重新获取。'),
    )
  })
  useEffect(() => {
    if (progress.stage === 'start' || busy || puzzle || resume) return
    const alarm = window.setTimeout(() => expire(), Math.max(0, deadline - Date.now()))
    return () => clearTimeout(alarm)
  }, [deadline, busy, progress.stage, puzzle, resume])

  async function getPuzzle(previous?: Error) {
    const invalid = validateContact(contact)
    if (invalid) return setError(new ApiError(invalid))
    if (countdown || captcha.isPending || send.isPending) return
    if (!puzzle && document.activeElement instanceof HTMLElement)
      puzzleOpener.current = document.activeElement
    setError(previous ?? null)
    try {
      setPuzzle(await captcha.mutateAsync(body))
    } catch (reason) {
      setPuzzle(null)
      if (reason instanceof ApiError && reason.code === '11004') await recover(reason)
      else setError(asError(reason))
    }
  }

  async function sendCode(offsetX: number) {
    if (!puzzle || busy) return
    remember(contact)
    setError(null)
    try {
      const sent = await send.mutateAsync({ ...body, captchaId: puzzle.captchaId, offsetX })
      setPuzzle(null)
      setCode('')
      await showStage({ ...sent, stage: 'sent' })
    } catch (reason) {
      if (progress.stage === 'start' && !uncertain(reason)) remember(null)
      if (reason instanceof ApiError && reason.code === '11005') {
        await getPuzzle(reason)
        return
      }
      setPuzzle(null)
      if (uncertain(reason) || (reason instanceof ApiError && reason.code === '11004'))
        await recover(asError(reason))
      else setError(asError(reason))
    }
  }

  async function verifyCode() {
    if (!/^\d{6}$/.test(code)) return setError(new ApiError('请输入收到的 6 位数字验证码。'))
    try {
      const next = await verify.mutateAsync({ ...body, code })
      await showStage(next)
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === '11007') {
        setCode('')
        await recover(reason)
      } else if (uncertain(reason)) await recover(asError(reason))
      else {
        setError(asError(reason))
        codeInput.current?.select()
      }
    } finally {
      verify.reset()
    }
  }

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
    if (busy || puzzle || resume) return
    setError(null)
    if (progress.stage === 'start') void getPuzzle()
    else if (progress.stage === 'sent') void verifyCode()
    else void createAccount(new FormData(event.currentTarget), progress.version)
  }

  function actionLabel() {
    if (checking) return '正在核对注册进度'
    if (verified) return register.isPending ? '正在注册' : '注册'
    if (progress.stage === 'sent') return verify.isPending ? '正在验证' : '下一步'
    if (countdown) return countdown + ' 秒后重新获取'
    return captcha.isPending ? '正在加载拼图' : '获取验证码'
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
        {resume ? (
          <div className="resume-registration">
            {error ? (
              <>
                <Feedback error={error} retry={() => void recover()} />
                <button type="button" className="link" onClick={reset}>
                  重新填写联系方式
                </button>
              </>
            ) : (
              <p role="status">
                <LoaderCircle size={18} className="motion-safe:animate-spin" />
                正在恢复注册进度…
              </p>
            )}
          </div>
        ) : (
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
            {!puzzle && error && <Feedback error={error} />}
            <Submit
              label={actionLabel()}
              busy={busy}
              disabled={progress.stage === 'start' && !!countdown}
            />
          </>
        )}
      </form>
      {puzzle && (
        <PuzzleDialog
          key={puzzle.captchaId}
          puzzle={puzzle}
          message={error}
          refreshing={captcha.isPending}
          sending={send.isPending}
          onClose={() => {
            setPuzzle(null)
            setError(null)
          }}
          onSubmit={(offset) => void sendCode(offset)}
          onRefresh={() => void getPuzzle()}
        />
      )}
    </>
  )
}
