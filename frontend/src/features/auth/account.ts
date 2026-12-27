import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'
import { remember } from './contact'

export type AuthMode = 'login' | 'register'
export type AuthPageMode = AuthMode | 'reset'
type Login = components['schemas']['PasswordLogin'] | components['schemas']['VerifyCode']
type Signup = components['schemas']['Registration']
export const accountKey = ['account'] as const

// Only signal changes. Never send account details or tokens to other tabs.
const sessions =
  typeof window !== 'undefined' && window.BroadcastChannel
    ? new BroadcastChannel('two-to:session')
    : null

export function notifyProfileSaved() {
  sessions?.postMessage('profile-saved')
}

export function useSessionChanged(pause: boolean) {
  const client = useQueryClient()
  const [changed, setChanged] = useState(false)
  useEffect(() => {
    function changedElsewhere(event: MessageEvent) {
      if (event.data === 'profile-saved') {
        void client.invalidateQueries({ queryKey: ['profile'] })
        return
      }
      remember(null)
      client.removeQueries({ queryKey: ['space'] })
      client.removeQueries({ queryKey: ['profile'] })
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

function sessionChanged(client: QueryClient) {
  remember(null)
  client.removeQueries({ queryKey: ['space'] })
  client.removeQueries({ queryKey: ['profile'] })
  sessions?.postMessage('changed')
}

async function replaceSession(
  client: QueryClient,
  account: components['schemas']['AccountData'] | null,
) {
  await client.cancelQueries({ queryKey: accountKey })
  client.setQueryData(accountKey, account)
  sessionChanged(client)
}

export function usePasswordResetComplete() {
  const client = useQueryClient()
  return () => {
    sessionChanged(client)
    void client.invalidateQueries({ queryKey: accountKey })
  }
}

// A dropped response can still set a cookie. Other tabs must also recheck their session.
export function useConfirmSession() {
  const client = useQueryClient()
  const { refetch } = useAccount()
  return async () => {
    const current = await refetch()
    if (!current.isSuccess || !current.data) return false
    sessionChanged(client)
    return true
  }
}

export function useAuthenticate<M extends AuthMode>(mode: M) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: [mode],
    mutationFn: (body: M extends 'register' ? Signup : Login) => {
      const signal = AbortSignal.timeout(20000)
      if ('code' in body) return unwrap(api.POST('/api/v1/auth/login-by-code', { body, signal }))
      return unwrap(
        !('agreementVersion' in body)
          ? api.POST('/api/v1/auth/login', { body, signal })
          : api.POST('/api/v1/auth/register', { body, signal }),
      )
    },
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    onSuccess: (account) => replaceSession(client, account),
  })
}

export function useLogout() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/logout')),
    networkMode: 'always',
    onSuccess: () => replaceSession(client, null),
  })
}

export function useRequestDeletion(onScheduled: (deadline: string) => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: components['schemas']['RequestDeletion']) =>
      unwrap(
        api.POST('/api/v1/auth/request-deletion', { body, signal: AbortSignal.timeout(20000) }),
      ),
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    onSuccess: ({ deletionAt }) => {
      onScheduled(deletionAt)
      return replaceSession(client, null)
    },
  })
}

export function useCancelDeletion(onRestored: (id: number) => void | Promise<void>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/auth/cancel-deletion', { signal: AbortSignal.timeout(20000) })),
    retry: false,
    networkMode: 'always',
    onSuccess: async (account) => {
      // Leave the login route before it can redirect the restored account to the home page.
      await onRestored(account.id)
      await replaceSession(client, account)
    },
  })
}

export function useSetUsername() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: components['schemas']['SetUsername']) =>
      unwrap(api.POST('/api/v1/auth/set-username', { body, signal: AbortSignal.timeout(20000) })),
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    onSuccess: async (data) => {
      await client.cancelQueries({ queryKey: accountKey })
      client.setQueryData(accountKey, data)
    },
  })
}

type SecurityChange =
  components['schemas']['ChangePassword'] | components['schemas']['UnbindContact']

export function useSecurityChange(onPasswordChanged: () => void) {
  const client = useQueryClient()
  return useMutation({
    retry: false,
    gcTime: 0,
    networkMode: 'always',
    mutationFn: async (body: SecurityChange) => {
      const signal = AbortSignal.timeout(20000)
      if ('newPassword' in body) {
        await unwrap(api.POST('/api/v1/auth/change-password', { body, signal }))
        return null
      }
      return unwrap(api.POST('/api/v1/auth/unbind-contact', { body, signal }))
    },
    onSuccess: async (account) => {
      await client.cancelQueries({ queryKey: accountKey })
      if (account === null) onPasswordChanged()
      client.setQueryData(accountKey, account)
      sessionChanged(client)
    },
  })
}
