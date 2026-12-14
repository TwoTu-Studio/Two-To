import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { localDate } from '@/utils/dates'
import { Feedback } from '@/components/Feedback'
import type { Pet } from '@/features/pet/profile'
import type { Entry } from './diary'

interface Props {
  pet: Pet
  demo: boolean
  close: () => void
  save: (data: Entry) => void
  pending: boolean
  error: Error | null
}

export function WriteDiary({ pet, demo, close, save, pending, error }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [content, setContent] = useState('')
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !content.trim()) return
    const fields = new FormData(event.currentTarget)
    save({ petId: pet.id, content: content.trim(), eventDate: String(fields.get('eventDate')) })
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="write-title"
      onCancel={(e) => {
        e.preventDefault()
        if (!pending) close()
      }}
    >
      <form onSubmit={submit}>
        <div className="flex items-center justify-between gap-3">
          <h2 id="write-title">写日记</h2>
          <button
            className="icon-btn"
            disabled={pending}
            type="button"
            aria-label="关闭"
            onClick={close}
          >
            <X aria-hidden size={21} />
          </button>
        </div>
        {demo && (
          <p className="text-sm text-muted">这里是奶糖的示例空间，刷新或离开后会恢复原样。</p>
        )}
        <div>
          <label htmlFor="eventDate">发生日期</label>
          <input
            type="date"
            name="eventDate"
            id="eventDate"
            className="field"
            defaultValue={localDate()}
            max={localDate()}
            required
          />
        </div>
        <div>
          <label htmlFor="content">想记住的事</label>
          <textarea
            rows={5}
            className="field"
            id="content"
            placeholder={`写下你和${pet.petName}的故事…`}
            maxLength={1000}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
        </div>
        {error && <Feedback error={error} />}
        <div className="flex justify-end gap-3">
          <button className="secondary" type="button" onClick={close} disabled={pending}>
            取消
          </button>
          <button type="submit" className="primary" disabled={pending || !content.trim()}>
            {pending ? '保存中…' : '保存日记'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
