import { api } from '@/api/client'

export const healthPath = '/api/v1/system/health'

export class HealthError extends Error {
  readonly logId?: string

  constructor(message: string, logId?: string) {
    super(message)
    this.logId = logId
  }
}

export async function checkHealth() {
  const { data, error, response } = await api.GET(healthPath, {
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  })

  const body = data ?? error
  const logId = typeof body?.logId === 'string' ? body.logId : undefined
  const message = typeof body?.message === 'string' ? body.message.trim() : ''

  if (!response.ok || data?.code !== '00000') {
    throw new HealthError(message || '请确认后端服务已启动，再重新检查。', logId)
  }

  if (
    !logId ||
    !message ||
    data.data?.status !== 'ok' ||
    typeof data.data.serviceName !== 'string' ||
    !data.data.serviceName.trim() ||
    typeof data.data.serverTime !== 'string' ||
    !Number.isFinite(Date.parse(data.data.serverTime))
  ) {
    throw new HealthError('健康检查响应不完整，请检查接口返回值。', logId)
  }
  return data
}
