import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { checkHealth, HealthError, healthPath } from './health'

const formatTime = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  hour12: false,
})

export function ConnectionCheck() {
  const {
    data: result,
    error,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['system', 'health'],
    queryFn: checkHealth,
    retry: false,
    networkMode: 'always',
    refetchOnWindowFocus: false,
  })

  const data = error ? undefined : result
  const failed = !isFetching && !!error
  const title = isFetching ? '正在检查连接' : failed ? '连接失败' : data?.message
  const dot = isFetching ? 'bg-accent' : failed ? 'bg-failure' : 'bg-success'

  return (
    <section
      aria-label="连接检查"
      className="rounded-3xl border border-line bg-white p-4 shadow-sm min-[380px]:p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p
          role="status"
          className="flex items-center gap-3 font-semibold min-[380px]:text-lg sm:text-xl"
        >
          <span
            aria-hidden="true"
            className={`size-2.5 shrink-0 rounded-full ring-4 ring-current/5 ${dot}`}
          />
          {title}
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-ink px-3.5 text-sm font-medium text-white transition-colors hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-70"
        >
          <RefreshCw
            aria-hidden="true"
            size={15}
            className={isFetching ? 'motion-safe:animate-spin' : ''}
          />
          {failed ? '重试' : '重新检查'}
        </button>
      </div>
      <p className="mt-3 flex items-center gap-2 font-mono text-sm text-muted">
        <span className="font-semibold text-accent">GET</span>
        {healthPath}
      </p>
      <div className="mt-5 border-t border-line pt-5">
        {failed ? (
          <div role="alert" className="text-sm leading-6">
            <p>
              {error instanceof HealthError ? error.message : '无法连接后端，请确认服务已启动。'}
            </p>
            {error instanceof HealthError && error.logId && (
              <p className="mt-2 break-all font-mono text-xs text-muted">日志 ID {error.logId}</p>
            )}
          </div>
        ) : (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 gap-y-4 text-right text-sm [&_dt]:text-left [&_dt]:text-muted">
            <dt>服务名称</dt>
            <dd className="break-all font-medium">{data?.data.serviceName ?? '—'}</dd>
            <dt>服务器时间</dt>
            <dd className="tabular-nums">
              {data ? (
                <time dateTime={data.data.serverTime}>
                  {formatTime.format(new Date(data.data.serverTime))}
                </time>
              ) : (
                '—'
              )}
            </dd>
            <dt>响应码</dt>
            <dd className="font-mono">{data?.code ?? '—'}</dd>
            <dt className="max-[380px]:col-span-full">日志 ID</dt>
            <dd className="font-mono text-xs tracking-tight break-all select-all max-[380px]:col-span-full max-[380px]:-mt-2 max-[380px]:text-left">
              {data?.logId ?? '—'}
            </dd>
          </dl>
        )}
      </div>
    </section>
  )
}
