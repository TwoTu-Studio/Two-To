import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/api/client'
import { unwrap } from '@/api/request'
import type { components } from '@/api/schema'

export type Note = components['schemas']['EntryData']
export type Entry = components['schemas']['NewEntry']
export type DiaryPage = components['schemas']['EntryPage']
export type Section = 'diary' | 'timeline' | 'memories'

export const pageSize = 10
const diaryKey = (petId: number) => ['space', 'diary', petId] as const

export function useDiary(petId: number, pageNum: number, anniversary?: string) {
  return useQuery({
    queryKey: [...diaryKey(petId), pageNum, anniversary],
    enabled: petId > 0,
    queryFn: ({ signal }) =>
      unwrap(
        api.POST('/api/v1/growth/list', {
          body: { petId, pageNum, pageSize, anniversary },
          signal,
        }),
      ),
    retry: false,
  })
}

export function useSaveNote() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: Entry) => unwrap(api.POST('/api/v1/growth/create', { body })),
    onSuccess: (entry) => client.invalidateQueries({ queryKey: diaryKey(entry.petId) }),
  })
}
