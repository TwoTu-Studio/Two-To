import { Link } from 'react-router'
import type { components } from '@/api/schema'
import { useProfile } from './profile'

export function ProfileLink({ account }: { account: components['schemas']['AccountData'] }) {
  const profile = useProfile(account.id)
  const display = profile.data?.nickname || account.username || '我的账号'
  return (
    <Link className="viewer" to="/account/profile" title={display} aria-label="个人资料">
      <bdi>{display}</bdi>
    </Link>
  )
}
