import { useState, type FormEvent } from 'react'
import { UserRound } from 'lucide-react'
import { ApiError } from '@/api/request'
import { Feedback } from '@/components/Feedback'
import { PasswordField, Submit } from './AuthFields'
import { useSetUsername } from './account'
import { usernameFeedback } from './contact'

export function ChooseUsername({ skip }: { skip: () => void }) {
  const update = useSetUsername()
  const [error, setError] = useState<Error | null>(null)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (update.isPending) return
    const data = new FormData(event.currentTarget)
    const username = String(data.get('username') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const issue = usernameFeedback(username)
    if (issue) return setError(new ApiError(issue))
    if (Array.from(password).length < 8) return setError(new ApiError('请输入当前登录密码。'))
    update.mutate({ username, password }, { onError: setError, onSettled: () => update.reset() })
  }
  return (
    <form className="auth-form" onSubmit={submit} noValidate onChange={() => setError(null)}>
      <h1>设置用户名</h1>
      <p className="subtitle">
        已登录原账号。你可以增加一个固定的登录名，也可以继续使用原来的联系方式。
      </p>
      <fieldset disabled={update.isPending}>
        <div>
          <label htmlFor="username">用户名</label>
          <div className="field with-icon">
            <UserRound size={18} aria-hidden />
            <input
              id="username"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              placeholder="3 至 32 位，以英文字母开头"
              maxLength={32}
            />
          </div>
          <p className="username-hint">允许数字和下划线，忽略大小写。设置后不可修改。</p>
        </div>
        <PasswordField />
      </fieldset>
      {error && <Feedback error={error} />}
      <Submit busy={update.isPending} label="确认设置" />
      <p className="switch-mode">
        <button className="link" type="button" onClick={skip} disabled={update.isPending}>
          暂时跳过
        </button>
      </p>
    </form>
  )
}
