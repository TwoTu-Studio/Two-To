import { useState, type FormEvent } from 'react'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { useAccount, useSecurityChange } from './account'
import { PasswordField, Submit } from './AuthFields'
import { passwordFeedback, type Channel } from './contact'
import { asError, uncertain } from './useVerification'

export type Change = 'password' | Channel

export function SecurityChangeForm({
  action,
  value,
  last,
  onBack,
  onPasswordChanged,
  onRemoved,
}: {
  action: Change
  value?: string
  last: boolean
  onBack: () => void
  onPasswordChanged: () => void
  onRemoved: () => void
}) {
  const update = useSecurityChange(onPasswordChanged)
  const viewer = useAccount()
  const [error, setError] = useState<Error | null>(null)
  const [checking, setChecking] = useState(false)
  const busy = update.isPending || checking
  const password = action === 'password'
  const label = action === 'phone' ? '手机号' : '邮箱'
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const form = new FormData(e.currentTarget)
    const currentPassword = String(form.get('currentPassword') ?? '')
    if (Array.from(currentPassword).length < 8)
      return setError(new ApiError('请输入当前登录密码。'))
    const newPassword = String(form.get('password') ?? '')
    const confirmPassword = String(form.get('confirm') ?? '')
    if (password) {
      const problem = passwordFeedback(newPassword, confirmPassword)
      if (problem) return setError(new ApiError(problem))
      if (newPassword === currentPassword) return setError(new ApiError('新密码不能与原密码相同。'))
    }
    setError(null)
    try {
      if (action === 'password') {
        await update.mutateAsync({ currentPassword, newPassword, confirmPassword })
      } else {
        await update.mutateAsync({ currentPassword, channel: action })
        onRemoved()
      }
    } catch (reason) {
      if (uncertain(reason)) {
        setChecking(true)
        const result = await viewer.refetch()
        setChecking(false)
        if (action !== 'password' && result.data && !result.data[action]) return onRemoved()
        return setError(
          new ApiError(
            '未能确认结果，请刷新核对账号状态后再操作。',
            undefined,
            reason instanceof ApiError ? reason.logId : undefined,
          ),
        )
      }
      setError(asError(reason))
    } finally {
      update.reset()
    }
  }
  return (
    <form
      className="auth-form"
      noValidate
      onSubmit={(e) => void submit(e)}
      onChange={() => setError(null)}
    >
      <h1>{password ? '修改密码' : '解绑' + label}</h1>
      <p className="subtitle">
        {password ? (
          '修改后所有设备将退出登录。'
        ) : (
          <>
            解绑后，<bdi>{value}</bdi> 将不能再用于登录或找回密码。其他设备需重新登录。
          </>
        )}
      </p>
      {!password && last && (
        <p className="security-warning">
          这是最后一种已验证的联系方式。解绑后无法自助找回密码，请记住登录账号和密码。
        </p>
      )}
      <fieldset disabled={busy}>
        <PasswordField current />
        {password && (
          <>
            <PasswordField reset />
            <PasswordField reset confirm />
          </>
        )}
      </fieldset>
      {error && <Feedback error={error} />}
      <Submit busy={busy} label={password ? '确认修改' : '确认解绑'} />
      <p className="switch-mode">
        <button type="button" className="link" disabled={busy} onClick={onBack}>
          取消
        </button>
      </p>
    </form>
  )
}
