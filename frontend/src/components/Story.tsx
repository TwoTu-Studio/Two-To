import { Brand } from './Brand'
import meet from '@/assets/matching/meet.jpg'
import box from '@/assets/diary/welcome.jpg'

export function Story({ welcome = false }: { welcome?: boolean }) {
  return (
    <aside className={welcome ? 'auth-story meet-story' : 'auth-story'} aria-label="Two-To">
      <img
        src={welcome ? meet : box}
        alt={welcome ? '小狗和小猫好奇地看着彼此' : '奶糖刚到家，在纸箱里探出头'}
        fetchPriority="high"
      />
      <Brand />
      <div className="story-copy">
        <p>
          {welcome ? '你想和谁，' : '你还记得，'}
          <br />
          {welcome ? '一起' : '它刚来'}
          <span>
            {welcome ? '生活' : '那天'}
            <svg viewBox="0 0 130 15" aria-hidden="true" preserveAspectRatio="none">
              <path
                d="M2 11Q63 0 127 5Q75 6 48 13"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </span>
          {welcome ? '？' : '吗？'}
        </p>
      </div>
    </aside>
  )
}
