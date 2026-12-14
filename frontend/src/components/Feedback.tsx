import { ApiError } from '@/api/request'

export function Feedback({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="feedback">
      <p>{error instanceof ApiError ? error.message : '操作失败，请稍后重试。'}</p>
      {error instanceof ApiError && error.logId && <small>日志 ID {error.logId}</small>}
      {retry && (
        <button type="button" onClick={retry} className="link">
          重新加载
        </button>
      )}
    </div>
  )
}
