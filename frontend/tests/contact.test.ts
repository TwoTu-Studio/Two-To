import { expect, test } from 'vitest'
import { contactBody, masked, validateContact, passwordFeedback } from '@/features/auth/contact'
import { remaining } from '@/features/auth/registration'

test('registration and login send exactly one normalized contact', () => {
  expect(contactBody({ channel: 'phone', value: '+86 138-0013-8000' })).toEqual({
    phone: '+8613800138000',
  })
  expect(contactBody({ channel: 'email', value: ' cat@example.org ' })).toEqual({
    email: 'cat@example.org',
  })
  for (const value of ['+85213800138000', '010-12345678', '1380013800', '+86 00000000000']) {
    expect(validateContact({ channel: 'phone', value })).toBeTruthy()
  }
  expect(validateContact({ channel: 'email', value: 'cat@example' })).toBeTruthy()
  expect(masked({ channel: 'phone', value: '13800138000' })).toBe('138****8000')
  expect(masked({ channel: 'email', value: 'cat@example.org' })).toBe('c***@example.org')
})

test('password checks count Unicode characters and preserve spaces', () => {
  const pw = 'Two cats at home '
  expect(passwordFeedback(pw, pw)).toBe('')
  expect(passwordFeedback(pw, pw.trim())).toContain('不一致')
  expect(passwordFeedback('short pass', 'short pass')).toContain('15')
  expect(passwordFeedback('abcde'.repeat(3), 'abcde'.repeat(3))).toContain('简单')
  expect(passwordFeedback('x'.repeat(129), '')).toContain('128')
})

test('countdowns derive from absolute deadlines even after tab suspension', () => {
  expect(remaining(61000, 1000)).toBe(60)
  expect(remaining(61000, 60999)).toBe(1)
  expect(remaining(61000, 90000)).toBe(0)
})
