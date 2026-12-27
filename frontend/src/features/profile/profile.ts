import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { accountKey, notifyProfileSaved } from '@/features/auth/account'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'

export type Profile = components['schemas']['ProfileData']
export type ProfilePatch = components['schemas']['ProfileUpdate']

const profileKey = (owner: number) => ['profile', owner] as const

export function useProfile(owner: number) {
  return useQuery({
    queryKey: profileKey(owner),
    queryFn: ({ signal }) => unwrap(api.POST('/api/v1/profile/detail', { signal })),
    networkMode: 'always',
    retry: false,
    staleTime: 15000,
  })
}

export function useSaveProfile(owner: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: ProfilePatch) =>
      unwrap(
        api.POST('/api/v1/profile/update', {
          body,
          signal: AbortSignal.timeout(15000),
        }),
      ),
    gcTime: 0,
    retry: false,
    networkMode: 'always',
    onSuccess: async (saved) => {
      const queryKey = profileKey(owner)
      await client.cancelQueries({ queryKey })
      if (client.getQueryData<components['schemas']['AccountData']>(accountKey)?.id !== owner)
        return
      client.setQueryData(queryKey, saved)
      notifyProfileSaved()
    },
  })
}
