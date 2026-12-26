import { useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { UserRound } from 'lucide-react'
import { api } from '@/api/client'
import { ApiError, unwrap } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { useAuthenticate, useConfirmSession } from './account'
import { Agreements } from './Agreements'
import { PasswordField, Submit } from './AuthFields'
import { passwordFeedback, usernameFeedback } from './contact'
import { asError, uncertain } from './useVerification'
import { PuzzleDialog } from './PuzzleDialog'
import { useSignupPuzzle, type Puzzle } from './registration'

export function RegistrationForm({ goToLogin }: { goToLogin: (message: string) => void }) {
  const form = useRef<HTMLFormElement>(null)
  const [username, setUsername] = useState('')
  const [consent, setConsent] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [checking, setChecking] = useState(false)
  const register = useAuthenticate('register')
  const confirmSession = useConfirmSession()
  const captcha = useSignupPuzzle()
  const settings = useQuery({
    queryKey: ['registration-settings'],
    queryFn: ({ signal }) => unwrap(api.POST('/api/v1/auth/registration-settings', { signal })),
    retry: false,
    refetchOnWindowFocus: false,
  })
  const version = settings.data?.agreementVersion
  const busy = captcha.isPending || register.isPending || checking
  async function getPuzzle(previous?: Error) {
    setError(previous ?? null)
    try {
      setPuzzle(await captcha.mutateAsync(username.trim()))
    } catch (reason) {
      setPuzzle(null)
      setError(asError(reason))
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy || puzzle) return
    const data = new FormData(e.currentTarget)
    const invalid =
      usernameFeedback(username) ||
      passwordFeedback(String(data.get('password') ?? ''), String(data.get('confirm') ?? ''))
    if (invalid) return setError(new ApiError(invalid))
    if (!version || consent !== version)
      return setError(new ApiError('请先阅读并同意用户协议和隐私政策。'))
    void getPuzzle()
  }
  async function create(offsetX: number) {
    if (!puzzle || busy || !form.current || !version || version !== consent) return
    const password = (form.current.elements.namedItem('password') as HTMLInputElement).value
    setError(null)
    try {
      await register.mutateAsync({
        username: username.trim(),
        password,
        agreementVersion: consent,
        captcha: { captchaId: puzzle.captchaId, offsetX },
      })
    } catch (reason) {
      const failure = asError(reason)
      const code = failure instanceof ApiError ? failure.code : undefined
      if (code === '11005') return await getPuzzle(failure)
      setPuzzle(null)
      if (code === '11012') return goToLogin(failure.message)
      if (code === '11009') {
        setConsent('')
        void settings.refetch()
      }
      if (uncertain(failure)) {
        setChecking(true)
        if (await confirmSession()) return
        setChecking(false)
        setError(
          new ApiError(
            '未能确认注册结果，请先尝试使用刚设置的用户名和密码登录。',
            code,
            failure instanceof ApiError ? failure.logId : undefined,
          ),
        )
        return
      }
      setError(failure)
    } finally {
      register.reset()
    }
  }
  return (
    <>
      <form className="auth-form" noValidate onSubmit={submit} ref={form}>
        <h1>创建账号</h1>
        <p className="subtitle">先设置用户名和密码，注册后可选择绑定手机或邮箱。</p>
        <fieldset disabled={busy} onChange={() => setError(null)}>
          <div>
            <label htmlFor="username">用户名</label>
            <div className="field with-icon">
              <UserRound size={18} aria-hidden />
              <input
                id="username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={32}
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="3 至 32 位，以英文字母开头"
                aria-describedby="username-help"
              />
            </div>
            <p id="username-help" className="username-hint">
              可用英文字母、数字和下划线。忽略大小写，设置后不可修改。
            </p>
          </div>
          <PasswordField register />
          <PasswordField register confirm />
          {version && (
            <Agreements
              version={version}
              accepted={consent === version}
              change={(accepted) => setConsent(accepted ? version : '')}
            />
          )}
        </fieldset>
        {settings.error && (
          <Feedback error={settings.error} retry={() => void settings.refetch()} />
        )}
        {!puzzle && error && <Feedback error={error} />}
        <Submit
          busy={busy}
          disabled={!version || settings.isFetching}
          label={
            checking
              ? '正在确认账号'
              : register.isPending
                ? '正在注册'
                : captcha.isPending
                  ? '正在加载拼图'
                  : '注册'
          }
        />
      </form>
      {puzzle && (
        <PuzzleDialog
          key={puzzle.captchaId}
          puzzle={puzzle}
          message={error}
          refreshing={captcha.isPending}
          sending={register.isPending}
          submittingLabel="正在注册"
          onRefresh={() => void getPuzzle()}
          onClose={() => {
            setPuzzle(null)
            setError(null)
          }}
          onSubmit={(x) => void create(x)}
        />
      )}
    </>
  )
}
