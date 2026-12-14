import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Brand } from '@/components/Brand'
import { useAccount } from '@/features/auth/account'
import { usePet } from '@/features/pet/profile'
import { MatchQuiz } from '@/features/matching/MatchQuiz'
import { MatchReport } from '@/features/matching/MatchReport'
import { findBreed } from '@/features/matching/breeds'
import { emptyDraft, readDraft, saveDraft } from '@/features/matching/draft'
import { profilePath } from '@/features/matching/paths'
import { questions } from '@/features/matching/quiz'
import '@/styles/space.css'
import '@/styles/matching.css'

export function MatchPage() {
  const account = useAccount()
  const owner = account.data?.id
  if (account.isPending)
    return (
      <main className="session-check" role="status">
        正在打开测评…
      </main>
    )
  return <MatchSession key={owner ?? 'guest'} owner={owner} />
}

function MatchSession({ owner }: { owner?: number }) {
  const pet = usePet(owner)
  const [draft, setDraft] = useState(() => readDraft(owner))
  const { step, answers, intent } = draft
  const main = useRef<HTMLElement>(null)
  const canCreate = !owner || pet.data === null
  useEffect(() => {
    saveDraft(owner, draft)
  }, [owner, draft])
  useEffect(() => {
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [step])
  return (
    <>
      <title>养宠测评 · Two-To</title>
      <header className="space-header">
        <div>
          <Brand />
          <Link className="back-link" to="/">
            {owner ? '我的空间' : '回到首页'}
          </Link>
          {canCreate && (
            <Link className="space-match" to={profilePath(!!owner, findBreed(intent))}>
              已养宠，直接建档
            </Link>
          )}
        </div>
      </header>
      <main ref={main} tabIndex={-1} className="space-main match-main">
        {step < questions.length ? (
          <MatchQuiz draft={draft} onChange={setDraft} />
        ) : (
          <MatchReport
            answers={answers}
            intent={intent}
            signedIn={!!owner}
            canCreate={canCreate}
            onEdit={(index) => setDraft({ answers, step: index, editing: true })}
            onRestart={() => setDraft(emptyDraft)}
            onChoose={(id) => setDraft({ ...draft, intent: id })}
          />
        )}
        <p className="quiz-note">
          {owner ? '答案和意向仅保留在当前标签页。' : '无需登录，答案和意向仅保留在当前标签页。'}
        </p>
      </main>
    </>
  )
}
