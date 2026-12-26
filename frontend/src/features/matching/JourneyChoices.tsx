import { ArrowRight, ArrowUpRight, Compass, PawPrint } from 'lucide-react'
import { Link } from 'react-router'
import { profilePath } from './paths'
import { readDraft } from './draft'
import { questions } from './quiz'
import { findBreed, type Breed } from './breeds'

export function JourneyChoices({ owner, profileBreed }: { owner?: number; profileBreed?: Breed }) {
  const { step, intent } = readDraft(owner)
  const selected = findBreed(intent)
  const complete = step === questions.length
  return (
    <div className="journey">
      <h1>你现在养宠了吗？</h1>
      <p className="subtitle">从你的生活出发，找到适合彼此的陪伴。</p>
      <div className="journey-options">
        <Link to="/match">
          <Compass aria-hidden size={25} strokeWidth={1.65} />
          <span>
            <strong>我还没养宠</strong>
            <small>
              {complete
                ? '查看匹配报告' + (selected ? ' · 意向是' + selected.name : '')
                : step
                  ? '继续测评 · 第 ' + (step + 1) + ' 题，共 ' + questions.length + ' 题'
                  : '养宠测评 · ' + questions.length + ' 题匹配猫狗品种'}
            </small>
          </span>
          <ArrowRight aria-hidden size={19} />
        </Link>
        <Link to={profilePath(!!owner, profileBreed ?? selected)}>
          <PawPrint aria-hidden size={25} strokeWidth={1.65} />
          <span>
            <strong>我已经养宠</strong>
            <small>直接为它建档，记录在一起的日子</small>
          </span>
          <ArrowRight aria-hidden size={19} />
        </Link>
      </div>
      <Link to="/demo" className="journey-demo">
        体验奶糖的空间 <ArrowUpRight aria-hidden size={16} />
      </Link>
    </div>
  )
}
