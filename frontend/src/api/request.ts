interface Envelope<T> {
  code: string
  message: string
  data?: T
  logId: string
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly logId?: string,
  ) {
    super(message)
  }
}

export async function unwrap<T>(
  request: Promise<{
    response: Response
    data?: Envelope<T>
    error?: unknown
  }>,
): Promise<T> {
  const { response, data, error } = await request.catch(() => {
    throw new ApiError('连接失败，请检查网络后重试。')
  })
  if (response.ok && data?.code === '00000' && data.data !== undefined) return data.data
  const failure = (data ?? error) as Partial<Envelope<unknown>> | undefined
  const message = failure?.code === '10001' ? '请检查填写的内容后重试。' : failure?.message
  throw new ApiError(
    typeof message === 'string' && failure?.code !== '00000'
      ? message
      : '服务暂时不可用，请稍后重试。',
    failure?.code,
    failure?.logId ?? response.headers.get('X-Log-Id') ?? undefined,
  )
}
