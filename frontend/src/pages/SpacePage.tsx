import { ArrowLeft, LogOut } from 'lucide-react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { Brand } from '@/components/Brand'
import { Feedback } from '@/components/Feedback'
import { useAccount, useLogout } from '@/features/auth/account'
import { JourneyChoices } from '@/features/matching/JourneyChoices'
import { findBreed } from '@/features/matching/breeds'
import { profileAuthSuffix } from '@/features/matching/paths'
import { samplePet } from '@/features/growth/sample'
import { PetForm } from '@/features/pet/PetForm'
import { PetSpace } from '@/features/pet/PetSpace'
import { usePet } from '@/features/pet/profile'
import '@/styles/space.css'

function MyPet({ owner, create }: { owner: number; create: boolean }) {
  const [search] = useSearchParams()
  const suggested = findBreed(search.get('breed'))
  const pet = usePet(owner)
  if (pet.isPending) return <p role="status">正在读取档案…</p>
  if (pet.error) return <Feedback error={pet.error} retry={() => void pet.refetch()} />
  if (pet.data)
    return create ? <Navigate to="/app" replace /> : <PetSpace key={pet.data.id} pet={pet.data} />
  if (create) return <PetForm owner={owner} suggested={suggested} key={suggested?.id} />
  return (
    <section className="sheet account-journey">
      <JourneyChoices owner={owner} />
    </section>
  )
}

export function SpacePage({ demo = false, create = false }: { demo?: boolean; create?: boolean }) {
  const account = useAccount()
  const logout = useLogout()
  const [search] = useSearchParams()
  if (!demo) {
    if (account.isPending)
      return (
        <main className="session-check" role="status">
          正在打开你的空间…
        </main>
      )
    if (account.error)
      return (
        <main className="session-check">
          <Feedback error={account.error} retry={() => void account.refetch()} />
          <Link to="/login" className="link">
            返回登录
          </Link>
        </main>
      )
    if (!account.data) {
      const suffix =
        create && !logout.isPending && !logout.isSuccess
          ? profileAuthSuffix(findBreed(search.get('breed')))
          : ''
      return <Navigate to={'/login' + suffix} replace />
    }
  }
  return (
    <>
      <title>{demo ? '奶糖的示例空间 · Two-To' : '我的空间 · Two-To'}</title>
      <header className="space-header">
        <div>
          <Brand />
          {demo && <span className="demo-label">示例空间</span>}
          <Link to="/match" className="space-match">
            养宠测评
          </Link>
          {demo ? (
            <>
              <Link className="back-link" to={account.data ? '/app' : '/'}>
                <ArrowLeft size={16} aria-hidden />
                {account.data ? '我的空间' : '回到首页'}
              </Link>
            </>
          ) : (
            <>
              <Link className="space-sample" to="/demo">
                查看示例
              </Link>
              <Link className="viewer" to="/account/security" aria-label="账号安全">
                {account.data?.username ?? account.data?.email ?? account.data?.phone}
              </Link>
              <button
                type="button"
                className="back-link"
                disabled={logout.isPending}
                onClick={() => logout.mutate()}
              >
                <LogOut size={16} aria-hidden />
                退出登录
              </button>
            </>
          )}
        </div>
      </header>
      <main className="space-main">
        {logout.error && <Feedback error={logout.error} />}
        {demo ? (
          <PetSpace demo pet={samplePet} />
        ) : (
          account.data && <MyPet key={account.data.id} owner={account.data.id} create={create} />
        )}
      </main>
    </>
  )
}
