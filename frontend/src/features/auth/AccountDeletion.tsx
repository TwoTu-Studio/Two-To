import { useState, type FormEvent } from 'react'
import { CalendarClock, LogOut, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import type { components } from '@/api/schema'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { Story } from '@/components/Story'
import { useAccount, useCancelDeletion, useLogout, useRequestDeletion } from './account'
import { PasswordField } from './AuthFields'
import { masked } from './contact'
import { asError, uncertain } from './useVerification'
import '@/styles/security.css'

type Account = components['schemas']['AccountData']

function identity(account: Account) {
  if (account.username) return account.username
  if (account.email) return masked({ channel: 'email', value: account.email })
  return account.phone
}

export function formatDeadline(value: string) {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  })
}

export function DeletionForm({
  account,
  onBack,
  onScheduled,
}: {
  account: Account
  onBack: () => void
  onScheduled: (deadline: string) => void
}) {
  const request = useRequestDeletion(onScheduled)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const busy = request.isPending
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!confirmed || busy) return
    const currentPassword = String(new FormData(event.currentTarget).get('currentPassword') ?? '')
    const length = Array.from(currentPassword).length
    if (length < 8 || length > 128) return setError(new ApiError('请输入当前登录密码。'))
    setError(null)
    try {
      await request.mutateAsync({ currentPassword, confirmed })
    } catch (reason) {
      setError(
        uncertain(reason)
          ? new ApiError(
              '暂时无法确认是否提交成功，请刷新页面核对登录状态。',
              undefined,
              reason instanceof ApiError ? reason.logId : undefined,
            )
          : asError(reason),
      )
    } finally {
      request.reset()
    }
  }
  return (
    <form
      className="auth-form deletion-form"
      noValidate
      onSubmit={(event) => void submit(event)}
      onChange={() => setError(null)}
    >
      <h1>注销账号</h1>
      <p className="subtitle">
        注销 <bdi>{identity(account)}</bdi> 前，请先保存所需资料。
      </p>
      <div className="deletion-terms">
        <section>
          <LogOut size={19} aria-hidden />
          <h2>提交后立即退出所有设备</h2>
          <p>账号暂停使用，用户名、手机号和邮箱仍为你保留。</p>
        </section>
        <section>
          <CalendarClock size={19} aria-hidden />
          <h2>30 天内可以撤销</h2>
          <p>重新登录后，选择「撤销注销」即可恢复账号和资料。</p>
        </section>
        <section>
          <Trash2 size={19} aria-hidden />
          <h2>到期后永久删除</h2>
          <p>账号、个人资料、档案和日记将一并删除。原用户名和联系方式可重新使用。</p>
        </section>
      </div>
      <fieldset disabled={busy}>
        <PasswordField current />
        <label className="deletion-confirm">
          <input
            type="checkbox"
            checked={confirmed}
            required
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          我已了解，注销完成后数据无法恢复
        </label>
      </fieldset>
      {error && <Feedback error={error} />}
      <div className="deletion-actions">
        <button type="button" className="secondary" disabled={busy} onClick={onBack}>
          取消
        </button>
        <button type="submit" className="primary" disabled={!confirmed || busy} aria-busy={busy}>
          {busy ? '正在提交…' : '确认申请注销'}
        </button>
      </div>
    </form>
  )
}

export function PendingDeletion({ account, deadline }: { account: Account; deadline: string }) {
  const logout = useLogout()
  const viewer = useAccount()
  const navigate = useNavigate()
  const cancel = useCancelDeletion((id) =>
    navigate('/account/security', { replace: true, state: { restored: id } }),
  )
  const [error, setError] = useState<Error | null>(null)
  const busy = cancel.isPending || logout.isPending

  async function act(restore: boolean) {
    if (busy) return
    setError(null)
    try {
      if (restore) {
        await cancel.mutateAsync()
      } else {
        await logout.mutateAsync()
        void navigate('/login', { replace: true })
      }
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === '11028') {
        void navigate('/login', { replace: true, state: { restored: true } })
        await viewer.refetch()
        return
      }
      setError(asError(reason))
      if (uncertain(reason) || (reason instanceof ApiError && reason.code === '11027')) {
        await viewer.refetch()
      }
    }
  }
  return (
    <main className="auth-layout">
      <title>账号注销中 · Two-To</title>
      <Story />
      <section className="auth-panel">
        <div className="auth-form pending-deletion">
          <h1>账号注销中</h1>
          <p className="subtitle">
            <bdi>{identity(account)}</bdi> 已暂停使用。登录不会撤销申请。
          </p>
          <div className="deletion-deadline">
            <span>
              <CalendarClock size={18} aria-hidden />
              撤销截止时间
            </span>
            <time dateTime={deadline}>{formatDeadline(deadline)}</time>
          </div>
          <p className="security-warning">
            在此之前撤销，账号和资料会立即恢复。到期后，账号、个人资料、档案和日记将永久删除。
          </p>
          {error && <Feedback error={error} />}
          <button type="button" className="primary" disabled={busy} onClick={() => void act(true)}>
            {cancel.isPending ? '正在恢复账号…' : '撤销注销'}
          </button>
          <button
            type="button"
            className="link security-return"
            disabled={busy}
            onClick={() => void act(false)}
          >
            {logout.isPending ? '正在退出…' : '保留申请并退出登录'}
          </button>
        </div>
      </section>
    </main>
  )
}
