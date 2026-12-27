import { useState } from 'react'
import { KeyRound, ChevronRight, Mail, Smartphone, ShieldCheck, UserRoundMinus } from 'lucide-react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router'
import { AccountLayout } from '@/components/AccountLayout'
import { Feedback } from '@/components/Feedback'
import { Story } from '@/components/Story'
import { SecurityChangeForm, type Change } from '@/features/auth/SecurityChangeForm'
import { useAccount, useConfirmSession } from '@/features/auth/account'
import {
  masked,
  pendingContact,
  remember,
  type Contact,
  type Channel,
} from '@/features/auth/contact'
import { BindingForm } from '@/features/auth/BindingForm'
import { ChooseUsername } from '@/features/auth/ChooseUsername'
import { DeletionForm } from '@/features/auth/AccountDeletion'
import { authDestination } from '@/features/matching/paths'
import type { components } from '@/api/schema'
import '@/styles/auth.css'
import '@/styles/registration.css'
import '@/styles/security.css'

type Account = components['schemas']['AccountData']
const labels = { phone: '手机号', email: '邮箱' }
export function SecurityPage({ guide = false }: { guide?: boolean }) {
  const viewer = useAccount()
  const [passwordChanged, setPasswordChanged] = useState(false)
  const [deletionAt, setDeletionAt] = useState<string>()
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
  if (!viewer.data)
    return <Navigate to={'/login' + suffix} replace state={{ passwordChanged, deletionAt }} />
  const settings = (
    <SecuritySettings
      key={viewer.data.id}
      account={viewer.data}
      guide={guide}
      after={after}
      onPasswordChanged={() => setPasswordChanged(true)}
      onScheduled={setDeletionAt}
    />
  )
  if (!guide)
    return (
      <AccountLayout>
        <title>账号安全 · Two-To</title>
        {settings}
      </AccountLayout>
    )
  return (
    <main className="auth-layout">
      <title>注册成功 · Two-To</title>
      <Story />
      <section className="auth-panel">
        <div className="auth-content">{settings}</div>
      </section>
    </main>
  )
}

function SecuritySettings({
  account,
  guide,
  after,
  onPasswordChanged,
  onScheduled,
}: {
  account: Account
  guide: boolean
  after: string
  onPasswordChanged: () => void
  onScheduled: (deadline: string) => void
}) {
  const refresh = useConfirmSession()
  const { state } = useLocation()
  const [editing, setEditing] = useState<Change | 'delete' | null>(null)
  const [target, setTarget] = useState<Contact | null>(() => pendingContact('bind'))
  const [notice, setNotice] = useState(
    state?.restored === account.id ? '已撤销注销，账号已恢复使用。' : '',
  )
  const [choose, setChoose] = useState(false)
  if (choose && !account.username) return <ChooseUsername skip={() => setChoose(false)} />
  if (editing === 'delete') {
    return (
      <DeletionForm account={account} onBack={() => setEditing(null)} onScheduled={onScheduled} />
    )
  }
  if (editing) {
    const display =
      editing === 'email' && account.email
        ? masked({ channel: 'email', value: account.email })
        : (account.phone ?? '')
    return (
      <SecurityChangeForm
        action={editing}
        onPasswordChanged={onPasswordChanged}
        value={display}
        last={editing === 'email' ? !account.phoneVerified : !account.emailVerified}
        onBack={() => setEditing(null)}
        onRemoved={() => {
          setNotice((editing === 'phone' ? '手机号' : '邮箱') + '已解绑')
          setEditing(null)
        }}
      />
    )
  }
  if (target) {
    const replace = target.channel === 'phone' ? !!account.phoneVerified : !!account.emailVerified
    return (
      <BindingForm
        initial={target}
        replace={replace}
        guide={guide && !account.email && !account.phone}
        onBack={() => setTarget(null)}
        onBound={async () => {
          await refresh()
          setNotice(labels[target.channel] + (replace ? '已换绑' : '已绑定'))
          setTarget(null)
        }}
      />
    )
  }
  const done = guide && (!!notice || account.emailVerified || account.phoneVerified)
  const onlyLogin = !account.username && (!account.email || !account.phone)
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
      <div className="security-row bound-channel" key={channel}>
        {content}
        <div className="security-actions">
          <small>已验证</small>
          <button
            className="link"
            aria-label={'换绑' + label}
            onClick={() => {
              setNotice('')
              setTarget({ channel, value: '' })
            }}
          >
            换绑
          </button>
          <button
            className="link"
            aria-label={'解绑' + label}
            disabled={onlyLogin}
            onClick={() => {
              setNotice('')
              setEditing(channel)
            }}
          >
            解绑
          </button>
        </div>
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
            : '绑定一种联系方式，即可用验证码登录或找回密码。'}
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
      {(!guide || !account.emailVerified || !account.phoneVerified) && (
        <div className="security-options">
          {(!guide || !account.phoneVerified) && action('phone')}
          {(!guide || !account.emailVerified) && action('email')}
          {!guide && (
            <button
              className="security-row"
              onClick={() => {
                setNotice('')
                setEditing('password')
              }}
            >
              <KeyRound size={21} aria-hidden />
              <span>修改密码</span>
              <ChevronRight size={19} aria-hidden />
            </button>
          )}
        </div>
      )}
      {!guide && onlyLogin && (
        <p className="security-warning">请先设置用户名或绑定另一种联系方式，再解绑。</p>
      )}
      {!account.emailVerified && !account.phoneVerified && !done && (
        <p className="security-warning">未验证联系方式时，无法自助找回密码。</p>
      )}
      {!guide && (
        <button
          type="button"
          className="deletion-entry"
          onClick={() => {
            setNotice('')
            setEditing('delete')
          }}
        >
          <UserRoundMinus size={19} aria-hidden />
          注销账号
          <ChevronRight size={17} aria-hidden />
        </button>
      )}
      {guide && (
        <Link
          to={after}
          replace
          className={done ? 'primary' : 'link security-return'}
          onClick={() => remember(null, 'bind')}
        >
          {done ? '继续' : '暂时跳过'}
        </Link>
      )}
    </section>
  )
}
