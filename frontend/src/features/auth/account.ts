import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'

export type AuthMode = 'login' | 'register'
type Credentials = components['schemas']['Credentials']
export const accountKey = ['account'] as const

export function useAccount() {
  return useQuery({
    queryKey: accountKey,
    queryFn: ({ signal }) => unwrap(api.POST('/api/v1/auth/current', { signal })),
    retry: false,
    staleTime: 15_000,
    networkMode: 'always',
  })
}

export function useAuthenticate(mode: AuthMode) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: Credentials) =>
      unwrap(
        mode === 'login'
          ? api.POST('/api/v1/auth/login', { body })
          : api.POST('/api/v1/auth/register', { body }),
      ),
    gcTime: 0,
    networkMode: 'always',
    onSuccess: async (account) => {
      await client.cancelQueries({ queryKey: accountKey })
      client.removeQueries({ queryKey: ['space'] })
      client.setQueryData(accountKey, account)
    },
  })
}

export function useLogout() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/logout')),
    networkMode: 'always',
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: accountKey })
      client.setQueryData(accountKey, null)
      client.removeQueries({ queryKey: ['space'] })
    },
  })
}
