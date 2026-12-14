import { expect, test } from '@playwright/test'

const health = '/api/v1/system/health'

test('renders the real FastAPI response through the development proxy', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', (error) => errors.push(error))
  let checks = 0
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === health) checks++
  })

  await page.goto('/system/health')
  await expect(page.getByRole('heading', { name: 'Two-To' })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('后端连接正常')
  await expect(page.getByText('Two-To E2E', { exact: true })).toBeVisible()
  const previousId = await page.getByText(/^[a-f0-9]{32}$/).innerText()

  const next = page.waitForResponse(health)
  await page.getByRole('button', { name: '重新检查' }).click()
  const response = await next
  const body = await response.json()
  expect(response.ok()).toBe(true)
  expect(response.request().method()).toBe('GET')
  expect(body.logId).not.toBe(previousId)
  expect(response.headers()['x-log-id']).toBe(body.logId)
  await expect(page.getByRole('status')).toHaveText(body.message)
  await expect(page.getByText(body.data.serviceName, { exact: true })).toBeVisible()
  await expect(page.locator('time')).toHaveAttribute('datetime', body.data.serverTime)
  await expect(page.getByText(body.code, { exact: true })).toBeVisible()
  await expect(page.getByText(body.logId)).toBeVisible()
  expect(checks).toBe(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})

test('hides stale results on a network failure and retries against the real API', async ({
  page,
}) => {
  await page.goto('/system/health')
  await expect(page.getByRole('status')).toHaveText('后端连接正常')
  await page.route(health, (route) => route.abort())
  await page.getByRole('button', { name: '重新检查' }).click()
  await expect(page.getByRole('status')).toHaveText('连接失败')
  await expect(page.getByRole('alert')).toContainText('无法连接后端')
  await expect(page.locator('time')).toHaveCount(0)
  await page.unroute(health)
  await page.getByRole('button', { name: '重试' }).click()
  await expect(page.getByRole('status')).toHaveText('后端连接正常')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

for (const { status, code, reason } of [
  { status: 200, code: '90000', reason: '服务暂时不可用' },
  { status: 500, code: '90000', reason: '服务暂时不可用' },
  { status: 200, code: '00000', reason: '健康检查响应不完整' },
]) {
  test(`handles HTTP ${status}, code ${code} and missing data`, async ({ page }) => {
    await page.route(health, (route) =>
      route.fulfill({
        status,
        json: { code, message: '服务暂时不可用', data: null, logId: 'test-id' },
      }),
    )
    await page.goto('/system/health')
    await expect(page.getByRole('status')).toHaveText('连接失败')
    await expect(page.getByRole('alert')).toContainText(reason)
    await expect(page.getByRole('alert')).toContainText('test-id')
  })
}
