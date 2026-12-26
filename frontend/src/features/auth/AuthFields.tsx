import { useState, type ReactNode, type Ref } from 'react'
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  Mail,
  Smartphone,
} from 'lucide-react'
import { phoneInput, type Contact } from './contact'
import type { AuthPageMode } from './account'

type ContactProps = {
  contact: Contact
  mode: AuthPageMode | 'bind'
  change: (contact: Contact) => void
}

export function ContactFields({ contact, mode, change }: ContactProps) {
  const phone = contact.channel === 'phone'
  const action = { register: '注册', login: '登录', reset: '找回', bind: '绑定' }[mode]
  return (
    <>
      {mode !== 'bind' && (
        <div className="auth-channels" role="group" aria-label={action + '方式'}>
          {(['email', 'phone'] as const).map((channel) => {
            const isEmail = channel === 'email'
            const Icon = isEmail ? Mail : Smartphone
            const current = contact.channel === channel
            return (
              <button
                key={channel}
                type="button"
                aria-pressed={current}
                onClick={() => {
                  if (!current) change({ channel, value: '' })
                }}
              >
                <Icon size={17} aria-hidden />
                {isEmail ? '邮箱' : '手机号'}
                {action}
              </button>
            )
          })}
        </div>
      )}
      <div>
        <label htmlFor="contact">{phone ? '手机号码' : '邮箱地址'}</label>
        <div className="field with-icon">
          {phone ? <span className="auth-prefix">+86</span> : <Mail size={18} aria-hidden />}
          <input
            id="contact"
            key={contact.channel}
            name={contact.channel}
            type={phone ? 'tel' : 'email'}
            autoComplete={phone ? 'tel' : 'username'}
            maxLength={phone ? 32 : 254}
            placeholder={phone ? '请输入中国大陆手机号' : '请输入邮箱地址'}
            required
            value={contact.value}
            onChange={(e) =>
              change({ ...contact, value: phone ? phoneInput(e.target.value) : e.target.value })
            }
          />
        </div>
      </div>
    </>
  )
}

export function CodeField({
  ref,
  phone,
  code,
  change,
  countdown,
  resend,
  sent = true,
  action,
}: {
  sent?: boolean
  action?: ReactNode
  ref: Ref<HTMLInputElement>
  phone: boolean
  code: string
  change: (value: string) => void
  countdown: number
  resend: () => void
}) {
  return (
    <div>
      <div className="auth-field-heading">
        <label htmlFor="code">{phone ? '短信验证码' : '邮箱验证码'}</label>
        {action}
      </div>
      <div className="field with-icon otp-field">
        <KeyRound size={18} aria-hidden />
        <input
          ref={ref}
          type="text"
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          value={code}
          placeholder="6 位数字"
          onChange={(e) => change(e.target.value.replace(/\D/g, '').slice(0, 6))}
        />
        <button type="button" className="resend link" disabled={!!countdown} onClick={resend}>
          {countdown ? countdown + ' 秒后重发' : sent ? '重新发送' : '获取验证码'}
        </button>
      </div>
      {sent && (
        <details className="code-help">
          <summary>没收到验证码？</summary>
          <p>
            {phone ? '请核对手机号，并检查短信拦截记录。' : '请核对邮箱地址，并检查垃圾邮件。'}
            倒计时结束后可重新发送，请使用最近一次申请的验证码。
          </p>
        </details>
      )}
    </div>
  )
}

export function PasswordField({
  confirm = false,
  register = false,
  reset = false,
  current = false,
  action,
}: {
  action?: ReactNode
  confirm?: boolean
  register?: boolean
  reset?: boolean
  current?: boolean
}) {
  const [visible, setVisible] = useState(false)
  const label = current ? '当前密码' : (confirm ? '确认' : '') + (reset ? '新密码' : '密码')
  const newPassword = register || reset
  const id = current ? 'currentPassword' : confirm ? 'confirm' : 'password'
  return (
    <div>
      <div className="auth-field-heading">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <div className="field with-icon">
        <LockKeyhole aria-hidden size={18} />
        <input
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          required
          minLength={newPassword ? 15 : 8}
          autoComplete={newPassword ? 'new-password' : 'current-password'}
          placeholder={
            confirm
              ? reset
                ? '请再次输入新密码'
                : '请再次输入密码'
              : newPassword
                ? '设置 15 至 128 个字符的密码'
                : current
                  ? '请输入当前登录密码'
                  : '请输入密码'
          }
        />
        <button
          type="button"
          aria-label={(visible ? '隐藏' : '显示') + label}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff aria-hidden size={19} /> : <Eye aria-hidden size={19} />}
        </button>
      </div>
    </div>
  )
}

export function Submit({
  busy,
  label,
  disabled,
}: {
  busy: boolean
  label: string
  disabled?: boolean
}) {
  return (
    <button className="primary" type="submit" disabled={busy || disabled} aria-busy={busy}>
      {label}
      {busy ? (
        <LoaderCircle aria-hidden className="motion-safe:animate-spin" size={18} />
      ) : (
        <ArrowRight aria-hidden size={18} />
      )}
    </button>
  )
}
