import { useState } from 'react'
import { BookOpen, CalendarHeart, Cat, Dog, History, PawPrint, PenLine } from 'lucide-react'
import { Feedback } from '@/components/Feedback'
import { Diary } from '@/features/growth/DiaryList'
import { WriteDiary } from '@/features/growth/WriteDiary'
import {
  pageSize,
  useDiary,
  useSaveNote,
  type Entry,
  type Note,
  type Section,
} from '@/features/growth/diary'
import { Photo, MemoryPhotos } from '@/features/growth/MemoryPhotos'
import { sampleDiary } from '@/features/growth/sample'
import { dayNumber, localDate } from '@/utils/dates'
import { speciesNames, type Pet } from './profile'

const tabs = [
  ['diary', '成长日记', BookOpen],
  ['timeline', '时光轴', History],
  ['memories', '那年今日', CalendarHeart],
] as const

export function PetSpace({ pet, demo = false }: { pet: Pet; demo?: boolean }) {
  const [section, setSection] = useState<Section>('diary')
  const [page, setPage] = useState(1)
  const [writing, setWriting] = useState(false)
  const [sample, setSample] = useState<Note[]>(sampleDiary)
  const [notice, setNotice] = useState('')
  const today = localDate()
  const diary = useDiary(pet.id, page, section === 'memories' ? today : undefined)
  const mutation = useSaveNote()
  const Icon = { cat: Cat, dog: Dog, other: PawPrint }[pet.species]
  const days = pet.arrivalDate ? dayNumber(pet.arrivalDate, today) : 0
  const data = demo
    ? {
        pageNum: page,
        pageSize,
        total: sample.length,
        list: sample.slice((page - 1) * pageSize, page * pageSize),
      }
    : diary.data

  function switchView(next: Section) {
    setPage(1)
    setSection(next)
    setNotice('')
  }
  function saved() {
    switchView('diary')
    setWriting(false)
    setNotice(demo ? '已加入示例日记，离开后会恢复原样。' : '日记已保存')
  }
  function save(entry: Entry) {
    if (demo) {
      setSample((previous) =>
        [{ ...entry, id: previous.length + 1 }, ...previous].sort((a, b) =>
          b.eventDate.localeCompare(a.eventDate),
        ),
      )
      saved()
    } else {
      mutation.mutate(entry, { onSuccess: saved })
    }
  }
  return (
    <div className="pet-space">
      <div className="profile">
        <div className="avatar">
          {demo ? <Photo id={1} /> : <Icon aria-hidden size={34} strokeWidth={1.5} />}
        </div>
        <div className="pet-info">
          <h1>{pet.petName}</h1>
          <p>
            {speciesNames[pet.species]}
            {pet.breed && ' · ' + pet.breed}
            {days > 0 && (
              <span className={pet.breed ? 'arrival-days' : undefined}>
                <span> · </span>到家第 {days} 天
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          className="primary"
          onClick={() => {
            mutation.reset()
            setWriting(true)
          }}
        >
          <PenLine aria-hidden size={17} />
          写日记
        </button>
      </div>
      <nav className="sections" aria-label="宠物空间">
        {tabs.map(([value, title, TabIcon]) => (
          <button
            type="button"
            key={value}
            aria-pressed={section === value}
            onClick={() => switchView(value)}
          >
            <TabIcon aria-hidden size={17} />
            {title}
          </button>
        ))}
      </nav>
      {notice && (
        <p role="status" className="mb-4 text-sm text-success">
          {notice}
        </p>
      )}
      {demo && section === 'memories' ? (
        <MemoryPhotos />
      ) : diary.error ? (
        <Feedback error={diary.error} retry={() => void diary.refetch()} />
      ) : data ? (
        <Diary section={section} pet={pet} data={data} demo={demo} setPage={setPage} />
      ) : (
        <p role="status">正在读取日记…</p>
      )}
      {writing && (
        <WriteDiary
          pet={pet}
          demo={demo}
          close={() => setWriting(false)}
          save={save}
          pending={mutation.isPending}
          error={mutation.error}
        />
      )}
    </div>
  )
}
