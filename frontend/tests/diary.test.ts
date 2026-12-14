import { expect, test } from 'vitest'
import { localDate, dayNumber } from '@/utils/dates'
import { unwrap } from '@/api/request'

test('diary dates count the arrival day and include the leap day', () => {
  expect(localDate(new Date(2024, 2, 1, 0, 5))).toBe('2024-03-01')
  expect(dayNumber('2024-02-28', '2024-02-28')).toBe(1)
  expect(dayNumber('2024-02-28', '2024-03-01')).toBe(3)
})
test('accepts explicit null for a new user, rejects a missing data field or a failed code', async () => {
  const body = { code: '00000', message: 'ok', logId: 'test-log' }
  const response = new Response()
  await expect(
    unwrap(Promise.resolve({ data: { ...body, data: null }, response })),
  ).resolves.toBeNull()
  await expect(unwrap(Promise.resolve({ data: body, response }))).rejects.toMatchObject({
    logId: 'test-log',
  })
  await expect(
    unwrap(Promise.resolve({ data: { ...body, code: '11003', data: null }, response })),
  ).rejects.toMatchObject({ code: '11003', logId: 'test-log' })
  await expect(
    unwrap(Promise.resolve({ error: body, response: new Response(null, { status: 500 }) })),
  ).rejects.toMatchObject({ logId: 'test-log' })
})
