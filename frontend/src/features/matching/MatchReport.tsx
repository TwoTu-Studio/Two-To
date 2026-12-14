import { useState } from 'react'
import { ArrowRight, ArrowUpRight, Check, Heart, Pencil, RotateCcw } from 'lucide-react'
import { Link } from 'react-router'
import { speciesNames } from '@/features/pet/profile'
import { survey, type Answers } from './quiz'
import { preference, recommend } from './recommend'
import type { Breed } from './breeds'
import { profilePath } from './paths'

function Portrait({ breed }: { breed: Breed }) {
  return <span className="breed-photo" aria-hidden style={{ backgroundPosition: breed.position }} />
}

interface Props {
  answers: Answers
  signedIn: boolean
  canCreate: boolean
  intent?: Breed['id']
  onChoose: (id: Breed['id'] | undefined) => void
  onRestart: () => void
  onEdit: (step: number) => void
}

export function MatchReport({
  answers,
  signedIn,
  canCreate,
  intent,
  onChoose,
  onRestart,
  onEdit,
}: Props) {
  const { ranked, preparations, reasons } = recommend(answers)
  const chosen = ranked.find((b) => b.id === intent)
  const [browsing, setBrowsing] = useState(chosen)
  const breed = browsing ?? ranked[0]!
  const { fits, conflicts } = reasons(breed)
  const selected = chosen?.id === breed.id
  const first = breed === ranked[0]

  return (
    <section className="match-report">
      <div className="report-intro">
        <h1>你的匹配报告</h1>
        <p>{preference(answers)}</p>
      </div>
      {preparations.length > 0 && (
        <div className="prep">
          <h2>建议先缓一缓，做好这些准备</h2>
          <ul>
            {preparations.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="sheet report-sheet">
        <div className="breed-info" aria-live="polite">
          <Portrait breed={breed} />
          <div>
            <p className="recommend-label">
              {first ? '优先了解' : '也可以了解'} · {speciesNames[breed.species]}
            </p>
            <h2>{breed.name}</h2>
            <p>{breed.trait}</p>
            <a href={breed.source} target="_blank" rel="noreferrer" className="link">
              查看 {breed.species === 'cat' ? 'CFA' : 'AKC'} 品种资料{' '}
              <ArrowUpRight aria-hidden size={14} />
            </a>
          </div>
        </div>
        <dl className="breed-details">
          {fits.length > 0 && (
            <>
              <dt>匹配依据</dt>
              <dd>{fits.join('、')}</dd>
            </>
          )}
          {conflicts.length > 0 && (
            <>
              <dt>需要权衡</dt>
              <dd>你选了「{conflicts.join('」「')}」，这一点和它的习性可能有出入。</dd>
            </>
          )}
          <dt>照护难点</dt>
          <dd>{breed.care}</dd>
          <dt>见面时问问</dt>
          <dd>{breed.ask}</dd>
        </dl>
        <p className="breed-note">每一只的性格都不同，建议见面相处后再决定。</p>
        <div className="breed-actions">
          <button
            type="button"
            aria-pressed={selected}
            className={selected ? 'secondary' : 'primary'}
            onClick={() => onChoose(selected ? undefined : breed.id)}
          >
            {selected ? <Check aria-hidden size={17} /> : <Heart aria-hidden size={17} />}
            {selected ? '已选为意向' : '选为意向' + speciesNames[breed.species]}
          </button>
          {chosen && (
            <p role="status">
              你的意向是{chosen.name}。{canCreate ? '等它到家后再建档。' : '已有档案不会改变。'}
            </p>
          )}
        </div>
        <h3>换个品种看看</h3>
        <div className="shortlist">
          {ranked.map((b) => (
            <button
              type="button"
              key={b.id}
              aria-pressed={b === breed}
              onClick={() => setBrowsing(b)}
            >
              <Portrait breed={b} />
              <span>{b.name}</span>
            </button>
          ))}
        </div>
      </div>
      {chosen && canCreate && (
        <div className="report-next">
          <p>建档时会带入{chosen.name}，你可以修改。</p>
          <Link className="primary" to={profilePath(signedIn, chosen)}>
            我已接它回家，去建档
            <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}
      <div className="report-tools">
        <details>
          <summary>
            <Pencil aria-hidden size={15} />
            回看和修改答案
          </summary>
          <ol>
            {survey(answers).map((q, index) => (
              <li key={q.id}>
                <button type="button" onClick={() => onEdit(index)}>
                  <span>
                    {q.title}
                    <strong>{q.options.find(([value]) => value === answers[q.id])?.[1]}</strong>
                  </span>
                  <Pencil size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ol>
        </details>
        <button type="button" className="back-link" onClick={onRestart}>
          <RotateCcw aria-hidden size={15} />
          重新测评
        </button>
      </div>
    </section>
  )
}
