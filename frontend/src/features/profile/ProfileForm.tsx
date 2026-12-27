import { useEffect, useState, type FormEvent } from 'react'
import { useBlocker } from 'react-router'
import { Check, ChevronDown, LockKeyhole, X } from 'lucide-react'
import { Feedback } from '@/components/Feedback'
import { RegionPicker } from './RegionPicker'
import { AuthDialog } from '@/features/auth/AuthDialog'
import { useSaveProfile, type Profile } from './profile'
import { changes, draftOf, problems, today, type Draft } from './validation'

function LeavePrompt({ dirty, busy }: { dirty: boolean; busy: boolean }) {
  const blocker = useBlocker(dirty || busy)
  useEffect(() => {
    if (!dirty && !busy) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, busy])
  if (blocker.state !== 'blocked') return null
  return (
    <AuthDialog
      title={busy ? '正在保存' : dirty ? '放弃未保存的修改？' : '资料已保存'}
      onClose={blocker.reset}
    >
      <p className="subtitle">
        {busy
          ? '请等保存完成后再离开。'
          : dirty
            ? '离开后，本次修改将丢失。'
            : '现在可以离开此页。'}
      </p>
      <div className="profile-buttons">
        <button className="secondary" type="button" onClick={blocker.reset}>
          留在此页
        </button>
        <button className="primary" type="button" disabled={busy} onClick={blocker.proceed}>
          {dirty ? '放弃并离开' : '离开'}
        </button>
      </div>
    </AuthDialog>
  )
}

export function ProfileForm({ owner, profile }: { owner: number; profile: Profile }) {
  const save = useSaveProfile(owner)
  const [edits, setEdits] = useState<Partial<Draft>>({})
  const draft = { ...draftOf(profile), ...edits }
  const patch = changes(draft, profile)
  const dirty = Object.keys(patch).length > 0
  const maxBirthday = today()
  const errors = problems(draft, maxBirthday)

  function edit(fields: Partial<Draft>) {
    if (save.isPending) return
    if (!save.isIdle) save.reset()
    setEdits((old) => ({ ...old, ...fields }))
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dirty || save.isPending || Object.keys(errors).length) return
    save.mutate(patch, { onSuccess: () => setEdits({}) })
  }
  return (
    <>
      <form className="profile-form" onSubmit={submit}>
        <div className="profile-heading">
          <h1>个人资料</h1>
          <span>
            <LockKeyhole size={14} aria-hidden />
            仅自己可见
          </span>
        </div>
        <p className="subtitle">所有资料均为选填，可以随时修改或清空。</p>
        <fieldset disabled={save.isPending}>
          <div>
            <div className="profile-label">
              <label htmlFor="nickname">昵称</label>
              <span>{Array.from(draft.nickname.trim()).length} / 20</span>
            </div>
            <input
              id="nickname"
              autoComplete="nickname"
              className="field"
              value={draft.nickname}
              placeholder="想让我们怎么称呼你？"
              onChange={(e) => edit({ nickname: e.target.value })}
              aria-invalid={!!errors.nickname}
              aria-describedby={errors.nickname ? 'nickname-error' : undefined}
            />
            {errors.nickname && (
              <p role="alert" id="nickname-error">
                {errors.nickname}
              </p>
            )}
          </div>
          <div className="profile-pair">
            <div>
              <div className="profile-label">
                <label htmlFor="gender">性别</label>
                {draft.gender && (
                  <button
                    type="button"
                    className="link"
                    aria-label="清空性别"
                    onClick={() => edit({ gender: '' })}
                  >
                    清空
                  </button>
                )}
              </div>
              <div className="profile-select">
                <select
                  className="field"
                  id="gender"
                  value={draft.gender}
                  onChange={(e) => edit({ gender: e.target.value as Draft['gender'] })}
                >
                  <option value="" disabled hidden>
                    请选择
                  </option>
                  <option value="male">男</option>
                  <option value="female">女</option>
                </select>
                <ChevronDown size={17} aria-hidden />
              </div>
            </div>
            <div>
              <label htmlFor="birthday">出生日期</label>
              <div className="profile-date field">
                <input
                  id="birthday"
                  type="date"
                  max={maxBirthday}
                  autoComplete="bday"
                  value={draft.birthday}
                  aria-invalid={!!errors.birthday}
                  aria-describedby={errors.birthday ? 'birthday-error' : undefined}
                  onChange={(e) => edit({ birthday: e.target.value })}
                />
                {draft.birthday && (
                  <button
                    type="button"
                    aria-label="清空出生日期"
                    onClick={() => edit({ birthday: '' })}
                  >
                    <X size={16} aria-hidden />
                  </button>
                )}
              </div>
              {errors.birthday && (
                <p role="alert" id="birthday-error">
                  {errors.birthday}
                </p>
              )}
            </div>
          </div>
          <RegionPicker value={draft} change={edit} />
          <div>
            <div className="profile-label">
              <label htmlFor="bio">个人简介</label>
              <span>{Array.from(draft.bio.trim()).length} / 200</span>
            </div>
            <textarea
              id="bio"
              className="field"
              rows={4}
              value={draft.bio}
              placeholder="写几句介绍自己吧"
              aria-invalid={!!errors.bio}
              aria-describedby={errors.bio ? 'bio-error' : undefined}
              onChange={(e) => edit({ bio: e.target.value })}
            />
            {errors.bio && (
              <p role="alert" id="bio-error">
                {errors.bio}
              </p>
            )}
          </div>
        </fieldset>
        {save.error && <Feedback error={save.error} />}
        <div className="profile-footer">
          {save.isSuccess && (
            <p role="status">
              <Check size={17} aria-hidden />
              资料已保存
            </p>
          )}
          <div className="profile-buttons">
            <button
              type="button"
              className="secondary"
              disabled={save.isPending || !Object.keys(edits).length}
              onClick={() => {
                setEdits({})
                save.reset()
              }}
            >
              取消修改
            </button>
            <button
              type="submit"
              className="primary"
              disabled={!dirty || save.isPending || !!Object.keys(errors).length}
            >
              {save.isPending ? '正在保存…' : '保存修改'}
            </button>
          </div>
        </div>
      </form>
      <LeavePrompt dirty={dirty} busy={save.isPending} />
    </>
  )
}
