import { ArrowLeft, ArrowRight, BookHeart } from 'lucide-react'
import type { Pet } from '@/features/pet/profile'
import { dayNumber } from '@/utils/dates'
import type { DiaryPage, Section } from './diary'
import { Photo } from './MemoryPhotos'

interface Props {
  pet: Pet
  section: Section
  data: DiaryPage
  setPage: (n: number) => void
  demo: boolean
}

export function Diary({ pet, section, data, setPage, demo }: Props) {
  const timeline = section === 'timeline'
  if (data.list.length === 0) {
    return (
      <div className="sheet empty-state" role="status">
        <BookHeart size={34} strokeWidth={1.4} aria-hidden />
        {section === 'memories' ? (
          <>
            <h2>今天还没有往年回忆</h2>
            <p>往年同一天写下的日记会出现在这里。</p>
          </>
        ) : (
          <>
            <h2>还没有日记</h2>
            <p>点「写日记」，记下和{pet.petName}在一起的第一件小事。</p>
          </>
        )}
      </div>
    )
  }
  const pageCount = Math.ceil(data.total / data.pageSize)
  return (
    <>
      <ol className={timeline ? 'timeline' : 'entries'}>
        {data.list.map((note) => {
          const day = pet.arrivalDate ? dayNumber(pet.arrivalDate, note.eventDate) : 0
          return (
            <li key={note.id}>
              <article className={timeline ? '' : 'sheet'}>
                <div>
                  <time dateTime={note.eventDate}>{note.eventDate.replaceAll('-', '.')}</time>
                  {day > 0 && <span className="entry-day">到家第 {day} 天</span>}
                  <p>{note.content}</p>
                </div>
                {demo && <Photo id={note.id} />}
              </article>
            </li>
          )
        })}
      </ol>
      {pageCount > 1 && (
        <nav aria-label="日记翻页" className="flex items-center justify-center gap-5 py-6 text-sm">
          <button
            type="button"
            aria-label="上一页"
            disabled={data.pageNum === 1}
            onClick={() => setPage(data.pageNum - 1)}
            className="icon-btn"
          >
            <ArrowLeft size={18} />
          </button>
          <span>
            {data.pageNum} / {pageCount}
          </span>
          <button
            type="button"
            aria-label="下一页"
            disabled={data.pageNum === pageCount}
            onClick={() => setPage(data.pageNum + 1)}
            className="icon-btn"
          >
            <ArrowRight size={18} />
          </button>
        </nav>
      )}
    </>
  )
}
