import { describe, expect, it } from 'vitest'
import { changes, draftOf, problems } from '@/features/profile/validation'

describe('profile editing', () => {
  it('sends only changed values and explicitly clears removed text', () => {
    const profile = { nickname: '风', bio: '旧的简介' }
    const draft = draftOf(profile)
    expect(changes(draft, profile)).toEqual({})
    expect(changes({ ...draft, nickname: ' 风 ', bio: '  ' }, profile)).toEqual({ bio: null })
  })
  it('uses code points for character limits and calendar dates for birthdays', () => {
    const draft = draftOf({
      nickname: '🌱'.repeat(20),
      bio: '春'.repeat(200),
      birthday: '2024-02-29',
    })
    expect(problems(draft, '2024-02-29')).toEqual({})
    expect(
      Object.keys(
        problems(
          { ...draft, nickname: draft.nickname + '一', bio: draft.bio + '二' },
          '2024-02-28',
        ),
      ).sort(),
    ).toEqual(['bio', 'birthday', 'nickname'])
  })
})
