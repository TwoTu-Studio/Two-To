import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { contactBody, pendingContact, remember, validateContact, type Contact } from './contact'
import { PuzzleDialog } from './PuzzleDialog'
import {
  remaining,
  useClock,
  useVerificationRequests,
  type Puzzle,
  type Stage,
} from './registration'

type Options = {
  mode: 'register' | 'reset'
  contact: Contact
  submitting: boolean
  onFinish: (stage: 'registered' | 'login' | 'completed') => void | Promise<void>
  clearAgreement?: () => void
}
type Progress =
  | { stage: 'start'; resendAt: number }
  | { stage: 'sent'; expiresAt: number; resendAt: number }
  | { stage: 'verified'; expiresAt: number; version: string }
const start: Progress = { stage: 'start', resendAt: 0 }

export function asError(error: unknown) {
  return error instanceof Error ? error : new ApiError('操作失败，请重试。')
}
export function uncertain(error: unknown) {
  return (
    error instanceof ApiError && (!error.code || error.code === '90000' || error.code === '11011')
  )
}

export function useVerification({ mode, contact, submitting, onFinish, clearAgreement }: Options) {
  const { captcha, send, verify, status } = useVerificationRequests(mode)
  const [progress, setProgress] = useState<Progress>(start)
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [resume, setResume] = useState(() => !!pendingContact(mode))
  const [checking, setChecking] = useState(false)
  const body = contactBody(contact)
  const verified = progress.stage === 'verified'
  const busy = checking || captcha.isPending || send.isPending || verify.isPending || submitting
  const deadline = progress.stage === 'start' ? progress.resendAt : progress.expiresAt
  const now = useClock(deadline)
  const seconds = remaining(deadline, now)
  const countdown = verified ? 0 : remaining(progress.resendAt, now)
  const codeInput = useRef<HTMLInputElement>(null)
  const passwordStep = useRef<HTMLHeadingElement>(null)
  const puzzleOpener = useRef<HTMLElement | null>(null)

  function reset() {
    remember(null, mode)
    setCode('')
    setProgress(start)
    setResume(false)
    setPuzzle(null)
    clearAgreement?.()
    setError(null)
  }

  async function showStage(next: Stage) {
    const time = Date.now()
    const expiresAt = time + next.expiresIn * 1000
    setResume(false)
    if (next.stage === 'registered' || next.stage === 'login' || next.stage === 'completed') {
      setCode('')
      await onFinish(next.stage)
    } else if (next.stage === 'verified') {
      const version = 'agreementVersion' in next ? next.agreementVersion : null
      if (mode === 'register' && !version) {
        reset()
        setError(new ApiError('注册协议已更新，请重新验证联系方式。'))
        return
      }
      setCode('')
      clearAgreement?.()
      setProgress({ stage: 'verified', version: version ?? '', expiresAt })
    } else if (next.stage === 'sent') {
      remember(contact, mode)
      setProgress({ stage: 'sent', expiresAt, resendAt: time + next.resendAfter * 1000 })
    } else {
      reset()
      if (next.resendAfter > 0) remember(contact, mode)
      setProgress({ stage: 'start', resendAt: time + next.resendAfter * 1000 })
    }
  }

  // A missing response may follow a successful write. Check the cookie-bound
  // progress before offering another send, verification or password submission.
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
    if (countdown || busy || resume) return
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
    remember(contact, mode)
    setError(null)
    try {
      const sent = await send.mutateAsync({ ...body, captchaId: puzzle.captchaId, offsetX })
      setPuzzle(null)
      setCode('')
      await showStage({ ...sent, stage: 'sent' })
    } catch (reason) {
      if (progress.stage === 'start' && !uncertain(reason)) remember(null, mode)
      if (reason instanceof ApiError && reason.code === '11005') {
        await getPuzzle(reason)
        return
      }
      setPuzzle(null)
      if (reason instanceof ApiError && ['11014', '11015'].includes(reason.code ?? '')) {
        reset()
        setError(reason)
        return
      }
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

  const dialog = puzzle && (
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
  )

  const restoring = resume && (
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
          正在恢复{mode === 'register' ? '注册' : '找回密码'}进度…
        </p>
      )}
    </div>
  )
  return {
    progress,
    verified,
    busy,
    checking,
    loadingPuzzle: captcha.isPending,
    verifying: verify.isPending,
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
  }
}
