import { ArrowLeft, LogOut } from 'lucide-react'
import { Link, Navigate } from 'react-router'
import { Brand } from '@/components/Brand'
import { Feedback } from '@/components/Feedback'
import { useAccount, useLogout } from '@/features/auth/account'
import { samplePet } from '@/features/growth/sample'
import { PetForm } from '@/features/pet/PetForm'
import { PetSpace } from '@/features/pet/PetSpace'
import { usePet } from '@/features/pet/profile'
import '@/styles/space.css'

function MyPet({ owner }: { owner: number }) {
  const pet = usePet(owner)
  if (pet.isPending) return <p role="status">正在读取档案…</p>
  if (pet.error) return <Feedback error={pet.error} retry={() => void pet.refetch()} />
  return pet.data ? <PetSpace key={pet.data.id} pet={pet.data} /> : <PetForm owner={owner} />
}

export function SpacePage({ demo = false }: { demo?: boolean }) {
  const account = useAccount()
  const logout = useLogout()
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
    if (!account.data) return <Navigate to="/login" replace />
  }
  return (
    <>
      <title>{demo ? '奶糖的示例空间 · Two-To' : '我的空间 · Two-To'}</title>
      <header className="space-header">
        <div>
          <Brand />
          {demo ? (
            <>
              <span className="demo-label">示例空间</span>
              <Link className="back-link" to={account.data ? '/app' : '/login'}>
                <ArrowLeft size={16} aria-hidden />
                {account.data ? '我的空间' : '返回登录'}
              </Link>
            </>
          ) : (
            <>
              <Link className="space-sample" to="/demo">
                查看示例
              </Link>
              <span className="viewer">{account.data?.email}</span>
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
          account.data && <MyPet key={account.data.id} owner={account.data.id} />
        )}
      </main>
    </>
  )
}
