import { findBreed, type Breed } from './breeds'

export function profilePath(signedIn: boolean, breed?: Breed) {
  const path = signedIn ? '/app/new' : '/register?next=profile'
  return breed ? path + (signedIn ? '?' : '&') + 'breed=' + breed.id : path
}

// Only a known profile destination can survive the sign-in / sign-up switch.
export function authDestination(search: URLSearchParams) {
  if (search.get('next') !== 'profile') return { after: '/app', suffix: '' }
  const breed = findBreed(search.get('breed'))
  return {
    after: profilePath(true, breed),
    suffix: '?next=profile' + (breed ? '&breed=' + breed.id : ''),
  }
}
