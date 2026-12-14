import { useState } from 'react'
import arrival from '@/assets/diary/arrival.jpg'
import days from '@/assets/diary/days.jpg'

const photos = [
  [arrival, '奶糖在纸箱里探出头'],
  [days, '奶糖第一次自己吃饭'],
  [days, '奶糖趴在衣袖上睡着了'],
  [arrival, '长大后的奶糖挤在纸箱里'],
] as const

export function Photo({ id }: { id: number }) {
  const photo = photos[id - 1]
  if (!photo) return null
  const [url, label] = photo
  return (
    <div
      className="photo"
      role="img"
      aria-label={label}
      style={{
        backgroundImage: `url(${url})`,
        backgroundPosition: `${url === arrival ? 78 : 50}% ${id > 2 ? 100 : 0}%`,
      }}
    />
  )
}

export function MemoryPhotos() {
  const [cut, setCut] = useState(25)
  return (
    <section className="sheet compare">
      <h2>一年了，纸箱还是那只纸箱。</h2>
      <p>拖动分隔线，看看奶糖长大了多少。</p>
      <div className="photos">
        <Photo id={1} />
        <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${cut}%)` }}>
          <Photo id={4} />
        </div>
        <div aria-hidden className="handle" style={{ left: `${cut}%` }}>
          <span>↔</span>
        </div>
        <input
          type="range"
          aria-label="对比到家那天和一年后的照片"
          value={cut}
          onChange={(e) => setCut(Number(e.target.value))}
        />
      </div>
      <div className="flex justify-between text-sm text-muted">
        <button type="button" onClick={() => setCut(100)}>
          2025.04.12 · 到家那天
        </button>
        <button type="button" onClick={() => setCut(0)}>
          2026.04.12 · 一年后
        </button>
      </div>
    </section>
  )
}
