import { useState } from 'react'
import { ChevronsRight, LoaderCircle, RefreshCw } from 'lucide-react'
import { Feedback } from '@/components/Feedback'
import { AuthDialog } from './AuthDialog'
import { useClock, type Puzzle } from './registration'

type Props = {
  puzzle: Puzzle
  message: Error | null
  refreshing: boolean
  sending: boolean
  submittingLabel?: string
  instruction?: string
  onRefresh: () => void
  onClose: () => void
  onSubmit: (offsetX: number) => void
}

export function PuzzleDialog({
  puzzle,
  message,
  refreshing,
  sending,
  submittingLabel = '正在发送',
  instruction,
  onRefresh,
  onClose,
  onSubmit,
}: Props) {
  const [offset, setOffset] = useState(0)
  const [broken, setBroken] = useState(false)
  const [keyboard, setKeyboard] = useState(false)
  const [deadline] = useState(() => Date.now() + puzzle.expiresIn * 1000)
  const expired = useClock(deadline) >= deadline
  const { width, height, pieceY, pieceSize, background, piece } = puzzle
  const travel = width - pieceSize
  const busy = refreshing || sending
  const blocked = busy || broken || expired
  const percent = (offset / travel) * 100
  function submit(value: number) {
    if (!blocked && value > 0) onSubmit(value)
  }
  return (
    <AuthDialog title="滑块验证" onClose={onClose} busy={busy}>
      <p className="dialog-intro">{instruction ?? '向右拖动滑块，让拼图对准缺口。'}</p>
      <div className="puzzle-art" style={{ aspectRatio: width + '/' + height }}>
        <img
          src={background}
          alt="带有拼图缺口的背景"
          draggable={false}
          onError={() => setBroken(true)}
        />
        <img
          src={piece}
          alt=""
          draggable={false}
          onError={() => setBroken(true)}
          style={{
            width: (pieceSize / width) * 100 + '%',
            left: (offset / width) * 100 + '%',
            top: (pieceY / height) * 100 + '%',
          }}
        />
        {blocked && (
          <div className="puzzle-overlay" role="status">
            {busy ? (
              <>
                <LoaderCircle size={18} className="motion-safe:animate-spin" />
                {sending ? submittingLabel : '正在换图'}
              </>
            ) : (
              <button type="button" onClick={onRefresh}>
                {broken ? '图片加载失败，重新加载' : '拼图已过期，点击刷新'}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="puzzle-track">
        <div className="puzzle-rail" aria-hidden>
          <div className="puzzle-fill" style={{ width: percent + '%' }} />
          <span className="puzzle-handle" style={{ left: percent + '%' }}>
            <ChevronsRight size={23} />
          </span>
        </div>
        {offset === 0 && <span className="puzzle-instruction">向右滑动</span>}
        <input
          type="range"
          min={0}
          max={travel}
          step={1}
          disabled={blocked}
          aria-label="拖动滑块完成拼图"
          aria-describedby="puzzle-help"
          value={offset}
          onChange={(e) => setOffset(e.currentTarget.valueAsNumber)}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            setKeyboard(false)
          }}
          onPointerUp={(e) => submit(e.currentTarget.valueAsNumber)}
          onPointerCancel={() => setOffset(0)}
          onKeyDown={(e) => {
            setKeyboard(true)
            if (e.key === 'Enter') {
              e.preventDefault()
              submit(e.currentTarget.valueAsNumber)
            }
          }}
        />
      </div>
      <div className="puzzle-foot">
        <span id="puzzle-help">可用方向键调整，回车确认</span>
        <button type="button" className="link" disabled={busy} onClick={onRefresh}>
          <RefreshCw size={14} />
          换一张
        </button>
      </div>
      {keyboard && (
        <button
          className="primary confirm-piece"
          type="button"
          disabled={blocked || !offset}
          onClick={() => submit(offset)}
        >
          确认位置
        </button>
      )}
      {message && <Feedback error={message} />}
    </AuthDialog>
  )
}
