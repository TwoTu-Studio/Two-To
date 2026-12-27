import { Navigate } from 'react-router'
import { AccountLayout } from '@/components/AccountLayout'
import { Feedback } from '@/components/Feedback'
import { useAccount } from '@/features/auth/account'
import { ProfileForm } from '@/features/profile/ProfileForm'
import { useProfile } from '@/features/profile/profile'
import '@/styles/registration.css'

function MyProfile({ owner }: { owner: number }) {
  const profile = useProfile(owner)
  if (profile.isPending) return <p role="status">正在读取资料…</p>
  if (!profile.data) return <Feedback error={profile.error} retry={() => void profile.refetch()} />
  return <ProfileForm owner={owner} profile={profile.data} />
}

export function ProfilePage() {
  const viewer = useAccount()
  if (viewer.isPending)
    return (
      <p className="session-check" role="status">
        正在核对账号…
      </p>
    )
  if (viewer.error && !viewer.data)
    return (
      <main className="session-check">
        <Feedback error={viewer.error} retry={() => void viewer.refetch()} />
      </main>
    )
  if (!viewer.data) return <Navigate to="/login" replace />
  return (
    <AccountLayout>
      <title>个人资料 · Two-To</title>
      <MyProfile key={viewer.data.id} owner={viewer.data.id} />
    </AccountLayout>
  )
}
