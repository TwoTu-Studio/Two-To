import { afterEach, expect, test, vi } from 'vitest'
import { authDestination, profilePath } from '@/features/matching/paths'
import { readDraft, saveDraft } from '@/features/matching/draft'
import { recommend } from '@/features/matching/recommend'
import { survey, type Answers } from '@/features/matching/quiz'

const ready: Answers = {
  kind: 'cat',
  company: 'quiet',
  voice: 'quiet',
  time: 'regular',
  coat: 'simple',
  home: 'yes',
  budget: 'yes',
  backup: 'yes',
}

test('cat questions and recommendations reflect companionship, coat and noise preferences', () => {
  const cat = survey(ready)
  expect(cat).toHaveLength(8)
  expect(cat[3]?.id).toBe('voice')
  expect(survey({ kind: 'either' })[3]?.id).toBe('walks')
  const { ranked, preparations, reasons } = recommend(ready)
  expect(ranked.map((b) => b.species)).toEqual(['cat', 'cat', 'cat'])
  expect(ranked[0]?.id).toBe('british')
  expect(preparations).toEqual([])
  expect(reasons(ranked[0]!).fits).toContain('各自自在')
  expect(reasons(ranked.find((b) => b.id === 'siamese')!).conflicts).toContain('希望家里安静一些')
  expect(recommend({ ...ready, company: 'close', coat: 'often' }).ranked[0]?.id).toBe('ragdoll')
  const lively = { ...ready, company: 'play', time: 'plenty' } as const
  expect(recommend({ ...lively, voice: 'fine' }).ranked[0]?.id).toBe('siamese')
  expect(recommend(lively).ranked[0]?.id).not.toBe('siamese')
})

test('ability to go outdoors changes the species shortlist and the breed order', () => {
  const sporty: Answers = {
    ...ready,
    kind: 'either',
    company: 'play',
    time: 'plenty',
    walks: 'sport',
  }
  const { ranked } = recommend(sporty)
  expect(ranked[0]?.id).toBe('labrador')
  expect(new Set(ranked.map((b) => b.species))).toEqual(new Set(['dog', 'cat']))
  expect(recommend({ ...sporty, walks: 'home' }).ranked.every((b) => b.species === 'cat')).toBe(
    true,
  )
  expect(recommend({ ...sporty, kind: 'dog', walks: 'walk', coat: 'often' }).ranked[0]?.id).toBe(
    'poodle',
  )
  expect(recommend({ ...ready, kind: 'dog', walks: 'walk' }).ranked[0]?.id).toBe('whippet')
})

test('a preference for dogs is respected while unresolved care needs are listed separately', () => {
  const { ranked, preparations } = recommend({
    ...ready,
    kind: 'dog',
    walks: 'home',
    time: 'unsure',
    home: 'no',
    budget: 'pending',
    backup: 'no',
  })
  expect(ranked.every((b) => b.species === 'dog')).toBe(true)
  expect(preparations).toHaveLength(5)
  for (const item of ['住处', '应急', '照护人', '陪伴时间', '遛狗'])
    expect(preparations.join('')).toContain(item)
})

test('only known breeds and the profile route survive authentication', () => {
  const b = recommend(ready).ranked[0]!
  expect(profilePath(true, b)).toBe('/app/new?breed=british')
  expect(profilePath(false, b)).toBe('/register?next=profile&breed=british')
  expect(authDestination(new URLSearchParams('next=profile&breed=unknown'))).toEqual({
    after: '/app/new',
    suffix: '?next=profile',
  })
  expect(authDestination(new URLSearchParams('next=https://example.org&breed=british'))).toEqual({
    after: '/app',
    suffix: '',
  })
})

afterEach(() => vi.unstubAllGlobals())
test('stored answers are scoped by owner and corrupted progress cannot produce a report', () => {
  const items = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => items.get(k),
    setItem: (k: string, v: string) => items.set(k, v),
  })
  saveDraft(undefined, { step: 8, answers: ready, intent: 'ragdoll' })
  expect(readDraft().intent).toBe('ragdoll')
  expect(readDraft(7).step).toBe(0)
  saveDraft(7, { step: 8, answers: { kind: 'cat', company: 'close' } })
  expect(readDraft(7).step).toBe(2)
  expect(readDraft(8).step).toBe(0)
  vi.stubGlobal('sessionStorage', {
    getItem: () => '{',
    setItem: () => {
      throw Error()
    },
  })
  expect(readDraft().step).toBe(0)
  expect(() => saveDraft(7, { step: 1, answers: ready })).not.toThrow()
})
