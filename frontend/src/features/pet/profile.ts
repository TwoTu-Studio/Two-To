import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'

export type Pet = components['schemas']['PetData']
export type NewPet = components['schemas']['NewPet']
export const speciesNames = { cat: '猫咪', dog: '狗狗', other: '其他' } satisfies Record<
  Pet['species'],
  string
>
const petKey = (owner: number) => ['space', owner, 'pet'] as const

export function usePet(owner: number | undefined) {
  return useQuery({
    queryKey: petKey(owner ?? 0),
    enabled: owner !== undefined,
    queryFn: ({ signal }) => unwrap(api.POST('/api/v1/pet/detail', { signal })),
    retry: false,
  })
}

export function useCreatePet(owner: number) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: NewPet) => unwrap(api.POST('/api/v1/pet/create', { body })),
    onSuccess: (pet) => client.setQueryData(petKey(owner), pet),
  })
}
