import type { components } from '@/api/schema'
import type { AuthPageMode } from './account'

export type Channel = 'phone' | 'email'
export type Contact = { channel: Channel; value: string }
export type ContactBody = components['schemas']['Contact']
export const emptyContact: Contact = { channel: 'email', value: '' }

export function loginContact(input: string): Contact | null {
  const value = input.trim()
  if (value.includes('@')) return { channel: 'email', value }
  if (/^[+\d]/.test(value)) return { channel: 'phone', value: phoneInput(value) }
  return null
}

export function usernameFeedback(value: string) {
  return /^[a-zA-Z][a-zA-Z0-9_]{2,31}$/.test(value.trim())
    ? ''
    : '用户名为 3 至 32 位，以英文字母开头，可含数字和下划线。'
}

export function phoneInput(raw: string) {
  return raw.trim().replace(/[ -]/g, '').replace(/^\+86/, '')
}

export function validateContact({ channel, value }: Contact) {
  if (channel === 'phone') {
    return /^1[3-9]\d{9}$/.test(phoneInput(value)) ? '' : '请输入中国大陆 11 位手机号码。'
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? '' : '请填写完整的邮箱地址。'
}

export function contactBody({ channel, value }: Contact): ContactBody {
  return channel === 'email' ? { email: value.trim() } : { phone: '+86' + phoneInput(value) }
}

export function masked({ channel, value }: Contact) {
  if (channel === 'phone') return phoneInput(value).replace(/^(\d{3})\d{4}/, '$1****')
  return value.trim().replace(/^(.).*(@.*)$/, '$1***$2')
}

export function passwordFeedback(password: string, confirm: string) {
  const length = Array.from(password).length
  if (length < 15 || length > 128) return '密码需要 15 至 128 个字符，可以试试一句好记的长句。'
  const lower = password.trim().toLowerCase()
  if (new Set(lower).size < 4 || /^(.{1,8})\1+$/.test(lower))
    return '密码过于简单，请减少重复的字符。'
  return password === confirm ? '' : '两次输入的密码不一致，请重新确认。'
}

type VerificationMode = AuthPageMode | 'bind'
const keys = {
  bind: 'two-to.binding',
  register: 'two-to.registration',
  login: 'two-to.login',
  reset: 'two-to.reset',
}

// The server owns the stage and deadlines. Only keep the contact needed for status queries.
export function remember(contact: Contact | null, mode?: VerificationMode) {
  try {
    if (contact) {
      sessionStorage.setItem(
        keys[mode ?? 'register'],
        JSON.stringify({ ...contact, until: Date.now() + (mode === 'login' ? 5 : 30) * 60_000 }),
      )
    } else if (mode) {
      sessionStorage.removeItem(keys[mode])
    } else {
      for (const key of Object.values(keys)) sessionStorage.removeItem(key)
    }
  } catch {
    // Private browsing may disable storage. The current form still works.
  }
}

export function pendingContact(mode: VerificationMode = 'register'): Contact | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(keys[mode]) ?? 'null')
    if (
      saved &&
      (saved.channel === 'phone' || saved.channel === 'email') &&
      typeof saved.value === 'string' &&
      saved.until > Date.now() &&
      !validateContact(saved)
    ) {
      return { channel: saved.channel, value: saved.value }
    }
  } catch {
    return null
  }
  return null
}
