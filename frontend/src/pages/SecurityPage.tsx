import { useState } from 'react'
import { ChevronRight, Mail, Smartphone, ShieldCheck } from 'lucide-react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { Feedback } from '@/components/Feedback'
import { Story } from '@/components/Story'
import { useAccount } from '@/features/auth/account'
import {
  masked,
  pendingContact,
  remember,
  type Contact,
  type Channel,
} from '@/features/auth/contact'
import { BindingForm } from '@/features/auth/BindingForm'
import { ChooseUsername } from '@/features/auth/ChooseUsername'
import { authDestination } from '@/features/matching/paths'
import type { components } from '@/api/schema'
import '@/styles/auth.css'
import '@/styles/registration.css'
import '@/styles/security.css'

type Account = components['schemas']['AccountData']
const labels = { phone: '手机号', email: '邮箱' }
export function SecurityPage({ guide = false }: { guide?: boolean }) {
  const viewer = useAccount()
  const [search] = useSearchParams()
  const { after, suffix } = authDestination(search)
  if (viewer.isPending)
    return (
      <p role="status" className="session-check">
        正在核对账号…
      </p>
    )
  if (viewer.error)
    return (
      <main className="session-check">
        <Feedback error={viewer.error} retry={() => void viewer.refetch()} />
      </main>
    )
  if (!viewer.data) return <Navigate to={'/login' + suffix} replace />
  return (
    <main className="auth-layout">
      <title>{guide ? '注册成功' : '账号安全'} · Two-To</title>
      <Story />
      <section className="auth-panel">
        <div className="auth-content">
          <SecuritySettings
            key={viewer.data.id}
            account={viewer.data}
            guide={guide}
            after={after}
          />
        </div>
      </section>
    </main>
  )
}

function SecuritySettings({
  account,
  guide,
  after,
}: {
  account: Account
  guide: boolean
  after: string
}) {
  const viewer = useAccount()
  const [target, setTarget] = useState<Contact | null>(() => pendingContact('bind'))
  const [notice, setNotice] = useState('')
  const [choose, setChoose] = useState(false)
  if (choose && !account.username) return <ChooseUsername skip={() => setChoose(false)} />
  if (target)
    return (
      <BindingForm
        initial={target}
        guide={guide}
        onBack={() => setTarget(null)}
        onBound={async () => {
          await viewer.refetch()
          setNotice(labels[target.channel] + '已绑定')
          setTarget(null)
        }}
      />
    )
  const done = guide && (!!notice || account.emailVerified || account.phoneVerified)
  function action(channel: Channel) {
    const value = account[channel]
    const verified = channel === 'phone' ? account.phoneVerified : account.emailVerified
    const Icon = channel === 'phone' ? Smartphone : Mail
    const label = labels[channel]
    const text = channel === 'email' && value ? masked({ channel, value }) : value
    const content = (
      <>
        <Icon size={21} aria-hidden />
        <span>
          {!value ? '绑定' + label : label}
          <small>{text || (channel === 'email' ? '接收邮件验证码' : '接收短信验证码')}</small>
        </span>
      </>
    )
    return verified ? (
      <div className="security-row" key={channel}>
        {content}
        <small>已验证</small>
      </div>
    ) : (
      <button
        className="security-row"
        type="button"
        key={channel}
        aria-label={(value ? '验证' : '绑定') + label}
        onClick={() => {
          setNotice('')
          setTarget({ channel, value: channel === 'email' ? (value ?? '') : '' })
        }}
      >
        {content}
        {value && <small>待验证</small>}
        <ChevronRight size={19} aria-hidden />
      </button>
    )
  }
  return (
    <section className="auth-form security-settings">
      <ShieldCheck size={32} strokeWidth={1.5} className="security-seal" aria-hidden />
      <h1>{done ? '绑定成功' : guide ? '注册成功' : '账号安全'}</h1>
      {guide ? (
        <p className="subtitle">
          {done
            ? '现在可以使用已验证的联系方式登录和找回密码。'
            : '绑定手机号或邮箱，方便验证码登录和找回密码。任选一种即可。'}
        </p>
      ) : (
        <div className="security-id">
          用户名 <bdi>{account.username ?? '尚未设置'}</bdi>
          {!account.username && (
            <button className="link" onClick={() => setChoose(true)}>
              设置用户名
            </button>
          )}
        </div>
      )}
      {notice && (
        <p role="status" className="login-hint">
          {notice}
        </p>
      )}
      {!done && (
        <div className="security-options">
          {action('phone')}
          {action('email')}
        </div>
      )}
      {!account.emailVerified && !account.phoneVerified && !done && (
        <p className="security-warning">未绑定并验证联系方式时，忘记密码将无法自助找回。</p>
      )}
      {guide ? (
        <Link
          to={after}
          replace
          className={done ? 'primary' : 'link security-return'}
          onClick={() => remember(null, 'bind')}
        >
          {done ? '继续' : '暂时跳过'}
        </Link>
      ) : (
        <Link className="link security-return" to="/">
          返回首页
        </Link>
      )}
    </section>
  )
}
