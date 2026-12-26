import type { components } from '@/api/schema'

export type Channel = 'phone' | 'email'
export type Contact = { channel: Channel; value: string }
export type ContactBody = components['schemas']['Contact']
export const emptyContact: Contact = { channel: 'email', value: '' }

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

const key = 'two-to.registration'

// The server owns the stage and deadlines. Only keep the contact needed for status queries.
export function remember(contact: Contact | null) {
  try {
    if (contact) {
      sessionStorage.setItem(key, JSON.stringify({ ...contact, until: Date.now() + 30 * 60_000 }))
    } else {
      sessionStorage.removeItem(key)
    }
  } catch {
    // Private browsing may disable storage. In-page registration still works.
  }
}

export function pendingContact(): Contact | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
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
