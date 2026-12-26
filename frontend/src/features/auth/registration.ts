import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'
import type { ContactBody } from './contact'

type Schema = components['schemas']
export type Puzzle = Schema['CaptchaData']
export type Stage = Schema['ResetStatus'] | Schema['BindingStatus']

const options = { gcTime: 0, retry: false, networkMode: 'always' } as const

export function useSignupPuzzle() {
  return useMutation({
    ...options,
    mutationFn: (username: string) =>
      unwrap(
        api.POST('/api/v1/auth/registration-captcha', {
          body: { username },
          signal: AbortSignal.timeout(12000),
        }),
      ),
  })
}

export function useVerificationRequests(mode: 'bind' | 'reset') {
  const binding = mode === 'bind'
  const captcha = useMutation({
    ...options,
    mutationFn: (body: ContactBody) =>
      unwrap(
        api.POST(binding ? '/api/v1/auth/binding-captcha' : '/api/v1/auth/reset-password-captcha', {
          body,
          signal: AbortSignal.timeout(12000),
        }),
      ),
  })
  const send = useMutation({
    ...options,
    mutationFn: (body: Schema['SendCode']) =>
      unwrap(
        api.POST(
          binding ? '/api/v1/auth/send-binding-code' : '/api/v1/auth/send-reset-password-code',
          {
            body,
            signal: AbortSignal.timeout(30000),
          },
        ),
      ),
  })
  const verify = useMutation({
    ...options,
    mutationFn: async (body: Schema['BindContact'] | Schema['VerifyCode']) => {
      const signal = AbortSignal.timeout(12000)
      if ('replace' in body) return unwrap(api.POST('/api/v1/auth/bind-contact', { body, signal }))
      return unwrap(api.POST('/api/v1/auth/verify-reset-password-code', { body, signal }))
    },
  })
  const status = useMutation({
    ...options,
    mutationFn: (body: ContactBody) =>
      unwrap(
        api.POST(binding ? '/api/v1/auth/binding-status' : '/api/v1/auth/reset-password-status', {
          body,
          signal: AbortSignal.timeout(12000),
        }),
      ),
  })
  return { captcha, send, verify, status }
}

export function useResetPassword() {
  return useMutation({
    ...options,
    mutationFn: (body: Schema['ResetPassword']) =>
      unwrap(api.POST('/api/v1/auth/reset-password', { body, signal: AbortSignal.timeout(20000) })),
  })
}

export function useClock(until: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!until) return
    function tick() {
      setNow(Date.now())
    }
    const frame = requestAnimationFrame(tick)
    const timer = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [until])
  return now
}

export function remaining(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000))
}
