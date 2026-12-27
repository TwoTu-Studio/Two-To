import type { Profile, ProfilePatch } from './profile'

export function today() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function draftOf(profile: Profile) {
  return {
    nickname: profile.nickname ?? '',
    gender: profile.gender ?? ('' as const),
    birthday: profile.birthday ?? '',
    bio: profile.bio ?? '',
    countryCode: profile.countryCode ?? '',
    provinceCode: profile.provinceCode ?? '',
    cityCode: profile.cityCode ?? '',
  }
}

export type Draft = ReturnType<typeof draftOf>

export function changes(draft: Draft, profile: Profile): ProfilePatch {
  const patch: ProfilePatch = {}
  const nickname = draft.nickname.trim() || null
  const bio = draft.bio.trim() || null
  if (nickname !== (profile.nickname ?? null)) patch.nickname = nickname
  if (bio !== (profile.bio ?? null)) patch.bio = bio
  if (draft.gender !== (profile.gender ?? '')) patch.gender = draft.gender || null
  if (draft.birthday !== (profile.birthday ?? '')) patch.birthday = draft.birthday || null
  for (const key of ['countryCode', 'provinceCode', 'cityCode'] as const) {
    if (draft[key] !== (profile[key] ?? '')) patch[key] = draft[key] || null
  }
  return patch
}

export function problems(draft: Draft, maxBirthday: string) {
  const errors: Partial<Record<keyof Draft, string>> = {}
  if (Array.from(draft.nickname.trim()).length > 20) errors.nickname = '昵称最多 20 个字符。'
  if (Array.from(draft.bio.trim()).length > 200) errors.bio = '个人简介最多 200 个字符。'
  if (draft.birthday && (!/^\d{4}-\d\d-\d\d$/.test(draft.birthday) || draft.birthday > maxBirthday))
    errors.birthday = '出生日期不能晚于今天。'
  return errors
}
