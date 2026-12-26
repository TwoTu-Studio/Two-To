import { useMutation } from '@tanstack/react-query'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'
import type { ContactBody } from './contact'

type Schema = components['schemas']
export type LoginMethod = Schema['LoginCaptcha']['purpose']
export type Answer = Schema['PuzzleAnswer']
export type CodeStatus = Schema['SentCode']

// A puzzle answer can be used only once. Ambiguous results are recovered via status.
const options = { retry: false, gcTime: 0, networkMode: 'always' } as const

export function useLoginRequests() {
  const captcha = useMutation({
    ...options,
    mutationFn: (body: Schema['LoginCaptcha']) =>
      unwrap(api.POST('/api/v1/auth/login-captcha', { body, signal: AbortSignal.timeout(12000) })),
  })
  const send = useMutation({
    ...options,
    mutationFn: (body: Schema['SendCode']) =>
      unwrap(
        api.POST('/api/v1/auth/send-login-code', { body, signal: AbortSignal.timeout(30000) }),
      ),
  })
  const status = useMutation({
    ...options,
    mutationFn: (body: ContactBody) =>
      unwrap(
        api.POST('/api/v1/auth/login-code-status', { body, signal: AbortSignal.timeout(12000) }),
      ),
  })
  return { captcha, send, status }
}
