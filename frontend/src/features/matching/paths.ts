import { findBreed, type Breed } from './breeds'

export function profileAuthSuffix(breed?: Breed) {
  return '?next=profile' + (breed ? '&breed=' + breed.id : '')
}

export function profilePath(signedIn: boolean, breed?: Breed) {
  if (!signedIn) return '/register' + profileAuthSuffix(breed)
  return breed ? '/app/new?breed=' + breed.id : '/app/new'
}

// Only a known profile destination can survive the sign-in / sign-up switch.
export function authDestination(search: URLSearchParams) {
  if (search.get('next') !== 'profile') return { after: '/app', suffix: '' }
  const breed = findBreed(search.get('breed'))
  return {
    after: profilePath(true, breed),
    suffix: profileAuthSuffix(breed),
  }
}
