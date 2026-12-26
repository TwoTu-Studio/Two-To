import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react'
import { ArrowLeftRight, UserRound } from 'lucide-react'
import { Link } from 'react-router'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { useAuthenticate, useConfirmSession } from './account'
import { CodeField, ContactFields, PasswordField, Submit } from './AuthFields'
import {
  loginContact,
  usernameFeedback,
  emptyContact,
  contactBody,
  pendingContact,
  remember,
  validateContact,
  type Contact,
} from './contact'
import { useLoginRequests, type Answer, type CodeStatus, type LoginMethod } from './login'
import { PuzzleDialog } from './PuzzleDialog'
import { remaining, useClock, type Puzzle } from './registration'

type Props = {
  contact: Contact
  change: (value: Contact) => void
  notice: string
  suffix: string
}

function failure(reason: unknown) {
  return reason instanceof ApiError ? reason : new ApiError('操作未完成，请稍后重试。')
}

const idle = { expiresAt: 0, resendAt: 0 }

export function LoginForm({ contact, change, notice, suffix }: Props) {
  const login = useAuthenticate('login')
  const confirmSession = useConfirmSession()
  const { captcha, send, status } = useLoginRequests()
  const [identifier, setIdentifier] = useState(contact.value)
  const [method, setMethod] = useState<LoginMethod>(() =>
    pendingContact('login') ? 'code' : 'password',
  )
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [code, setCode] = useState('')
  const [timing, setTiming] = useState(idle)
  const [confirming, setConfirming] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const codeField = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const byCode = method === 'code'
  const now = useClock(Math.max(timing.expiresAt, timing.resendAt))
  const countdown = remaining(timing.resendAt, now)
  const sent = timing.expiresAt > now
  const busy =
    captcha.isPending || send.isPending || status.isPending || login.isPending || confirming
  const target = byCode ? contact : loginContact(identifier)
  const body = contactBody(contact)
  const loginBody = target ? contactBody(target) : { username: identifier.trim() }
  const inputError = target ? validateContact(target) : usernameFeedback(identifier)

  function reset() {
    remember(null, 'login')
    setTiming(idle)
    setError(null)
    setCode('')
  }

  function setStatus(result: CodeStatus) {
    const time = Date.now()
    const { expiresIn, resendAfter } = result
    setTiming({
      expiresAt: expiresIn ? time + expiresIn * 1000 : 0,
      resendAt: time + resendAfter * 1000,
    })
    remember(expiresIn || resendAfter ? contact : null, 'login')
  }

  // Query the server after a reload or ambiguous response. Never resend automatically.
  async function recover(original?: ApiError) {
    try {
      const result = await status.mutateAsync(body)
      setStatus(result)
      if (!result.expiresIn || original?.code === '11011') setError(original ?? null)
      else setError(null)
    } catch (reason) {
      setError(failure(reason))
    }
  }

  const resume = useEffectEvent(() => void recover())
  const restoreOnMount = useRef(byCode)
  useEffect(() => {
    if (restoreOnMount.current) {
      restoreOnMount.current = false
      resume()
    }
  }, [])

  useEffect(() => {
    if (puzzle || busy) return
    opener.current?.focus()
    opener.current = null
  }, [puzzle, busy])

  const expire = useEffectEvent(() => {
    if (byCode) {
      reset()
      setError(new ApiError('验证码已过期，请重新获取。'))
    } else {
      setTiming(idle)
    }
  })
  useEffect(() => {
    if (!timing.expiresAt || busy || puzzle) return
    const timer = window.setTimeout(() => expire(), Math.max(0, timing.expiresAt - Date.now()))
    return () => clearTimeout(timer)
  }, [timing.expiresAt, busy, puzzle])

  async function openPuzzle(previous?: ApiError) {
    const invalid = inputError
    if (invalid) return setError(new ApiError(invalid))
    if (byCode && countdown) return
    if (!puzzle && document.activeElement instanceof HTMLElement)
      opener.current = document.activeElement
    setError(previous ?? null)
    try {
      setPuzzle(await captcha.mutateAsync({ ...loginBody, purpose: method }))
    } catch (reason) {
      const issue = failure(reason)
      setPuzzle(null)
      if (byCode && issue.code === '11004') await recover(issue)
      else setError(issue)
    }
  }

  async function sendCode(answer: Answer) {
    remember(contact, 'login')
    setError(null)
    try {
      const result = await send.mutateAsync({ ...body, ...answer })
      setCode('')
      setStatus(result)
      opener.current = codeField.current
      setPuzzle(null)
    } catch (reason) {
      const issue = failure(reason)
      if (!sent && issue.code) remember(null, 'login')
      if (issue.code === '11005') return openPuzzle(issue)
      setPuzzle(null)
      if (!issue.code || ['11004', '11011', '90000'].includes(issue.code)) await recover(issue)
      else setError(issue)
    }
  }

  async function signIn(answer?: Answer) {
    if (busy || !form.current) return
    const invalid = inputError
    if (invalid) return setError(new ApiError(invalid))
    const password = String(new FormData(form.current).get('password') ?? '')
    if (byCode) {
      if (!/^\d{6}$/.test(code)) return setError(new ApiError('请输入收到的 6 位数字验证码。'))
    } else {
      const length = Array.from(password).length
      if (length < 8 || length > 128)
        return setError(new ApiError('请输入 8 至 128 个字符的密码。'))
    }
    setError(null)
    try {
      await login.mutateAsync(
        byCode ? { ...body, code } : { ...loginBody, password, captcha: answer },
      )
    } catch (reason) {
      const issue = failure(reason)
      if (!byCode && (issue.code === '11013' || issue.code === '11005')) {
        await openPuzzle(issue)
        return
      }
      setPuzzle(null)
      if (byCode && issue.code === '11007') {
        reset()
        await recover(issue)
        return
      }
      if (!issue.code || issue.code === '90000') {
        setConfirming(true)
        const signedIn = await confirmSession()
        setConfirming(false)
        if (signedIn) return
      }
      setError(issue)
    } finally {
      login.reset()
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!puzzle) void signIn()
  }

  const switchMethod = (
    <button
      type="button"
      className="link"
      onClick={() => {
        setCode('')
        setError(null)
        remember(!byCode && (sent || countdown) ? contact : null, 'login')
        if (byCode && contact.value) setIdentifier(contact.value)
        change(contact)
        setMethod(byCode ? 'password' : 'code')
      }}
    >
      <ArrowLeftRight size={15} aria-hidden />
      {byCode ? '密码登录' : '验证码登录'}
    </button>
  )

  return (
    <>
      <form
        ref={form}
        className="auth-form"
        noValidate
        onSubmit={submit}
        onChange={() => setError(null)}
      >
        <h1>欢迎回来</h1>
        <p className="subtitle" role={notice ? 'status' : undefined}>
          {notice || '使用用户名、手机号或邮箱登录 Two-To。'}
        </p>
        <fieldset disabled={busy}>
          {byCode ? (
            <ContactFields
              contact={contact}
              mode="login"
              change={(value) => {
                reset()
                change(value)
              }}
            />
          ) : (
            <div>
              <label htmlFor="identifier">登录账号</label>
              <div className="field with-icon">
                <UserRound size={18} aria-hidden />
                <input
                  id="identifier"
                  name="identifier"
                  value={identifier}
                  onChange={(e) => {
                    const value = e.target.value
                    reset()
                    setIdentifier(value)
                    change(loginContact(value) ?? emptyContact)
                  }}
                  placeholder="用户名 / 手机号 / 邮箱"
                  maxLength={254}
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </div>
          )}
          {byCode ? (
            <CodeField
              ref={codeField}
              phone={contact.channel === 'phone'}
              code={code}
              change={setCode}
              countdown={countdown}
              sent={sent}
              resend={() => void openPuzzle()}
              action={switchMethod}
            />
          ) : (
            <PasswordField action={switchMethod} />
          )}
        </fieldset>
        {!byCode && (
          <div className="forgot-password">
            <Link
              to={'/forgot-password' + suffix}
              className="link"
              onClick={(event) => {
                if (busy) event.preventDefault()
                else remember(null)
              }}
              aria-disabled={busy}
            >
              忘记密码？
            </Link>
          </div>
        )}
        {byCode && sent && !error && (
          <p role="status" className="login-hint">
            如该{contact.channel === 'phone' ? '手机号' : '邮箱'}已绑定并验证，请查收登录验证码。
          </p>
        )}
        {!puzzle && error && <Feedback error={error} />}
        <Submit
          busy={busy}
          label={
            confirming
              ? '正在确认登录状态'
              : login.isPending
                ? '正在登录'
                : status.isPending
                  ? '正在核对验证码状态'
                  : captcha.isPending
                    ? '正在加载拼图'
                    : '登录'
          }
        />
      </form>
      {puzzle && (
        <PuzzleDialog
          key={puzzle.captchaId}
          puzzle={puzzle}
          instruction={error?.code === '11013' ? error.message : undefined}
          message={error?.code === '11013' ? null : error}
          refreshing={captcha.isPending}
          sending={send.isPending || login.isPending}
          submittingLabel={byCode ? '正在发送' : '正在登录'}
          onClose={() => {
            setPuzzle(null)
            setError(null)
          }}
          onRefresh={() => void openPuzzle()}
          onSubmit={(offsetX) => {
            if (busy) return
            const answer = { captchaId: puzzle.captchaId, offsetX }
            if (byCode) void sendCode(answer)
            else void signIn(answer)
          }}
        />
      )}
    </>
  )
}
