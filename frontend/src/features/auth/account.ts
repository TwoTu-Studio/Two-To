import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'
import { remember } from './contact'

export type AuthMode = 'login' | 'register'
type Login = components['schemas']['Credentials']
type Signup = components['schemas']['Registration'] & { agreementVersion: string }
export const accountKey = ['account'] as const

// Only signal that the shared cookie changed. Never send account details or tokens.
const sessions =
  typeof window !== 'undefined' && window.BroadcastChannel
    ? new BroadcastChannel('two-to:session')
    : null

export function useSessionChanged(pause: boolean) {
  const client = useQueryClient()
  const [changed, setChanged] = useState(false)
  useEffect(() => {
    function changedElsewhere() {
      remember(null)
      client.removeQueries({ queryKey: ['space'] })
      if (pause) setChanged(true)
      void client.invalidateQueries({ queryKey: accountKey })
    }
    sessions?.addEventListener('message', changedElsewhere)
    return () => sessions?.removeEventListener('message', changedElsewhere)
  }, [client, pause])
  return changed
}

export function useAccount() {
  return useQuery({
    queryKey: accountKey,
    queryFn: ({ signal }) => unwrap(api.POST('/api/v1/auth/current', { signal })),
    retry: false,
    staleTime: 15_000,
    networkMode: 'always',
  })
}

export function useAuthenticate<M extends AuthMode>(mode: M) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: M extends 'register' ? Signup : Login) =>
      unwrap(
        mode === 'login'
          ? api.POST('/api/v1/auth/login', { body })
          : api.POST('/api/v1/auth/register', { body, signal: AbortSignal.timeout(20000) }),
      ),
    gcTime: 0,
    networkMode: 'always',
    onSuccess: async (account) => {
      remember(null)
      await client.cancelQueries({ queryKey: accountKey })
      client.removeQueries({ queryKey: ['space'] })
      client.setQueryData(accountKey, account)
      sessions?.postMessage('changed')
    },
  })
}

export function useLogout() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/logout')),
    networkMode: 'always',
    onSuccess: async () => {
      remember(null)
      await client.cancelQueries({ queryKey: accountKey })
      client.setQueryData(accountKey, null)
      sessions?.postMessage('changed')
      client.removeQueries({ queryKey: ['space'] })
    },
  })
}
