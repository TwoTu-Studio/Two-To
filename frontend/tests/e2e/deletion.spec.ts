import { expect, test } from '@playwright/test'
import { respond } from './registration'

const owner = { id: 17, username: 'long_username_for_testing_layout', email: null, phone: null }
const password = 'Quiet evening by the river'
const pending = { ...owner, deletionAt: new Date(Date.now() + 86_400_000).toISOString() }

test('cancel before submitting and do not retry a lost deletion response', async ({ page }) => {
  let requests = 0
  await page.route('/api/v1/auth/current', (route) => respond(route, owner))
  await page.route('/api/v1/auth/request-deletion', (route) => {
    requests++
    expect(route.request().postDataJSON()).toEqual({ currentPassword: password, confirmed: true })
    return route.abort()
  })
  await page.goto('/account/security')
  const open = page.getByRole('button', { name: '注销账号' })
  await open.click()
  await page.getByRole('button', { name: '取消' }).click()
  expect(requests).toBe(0)
  await open.click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('checkbox').check()
  const submit = page.getByRole('button', { name: '确认申请注销' })
  const cancel = page.getByRole('button', { name: '取消', exact: true })
  expect((await cancel.boundingBox())?.height).toBe((await submit.boundingBox())?.height)
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('请输入当前登录密码')
  await page.getByLabel('当前密码', { exact: true }).fill(password)
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('暂时无法确认')
  expect(requests).toBe(1)
  expect(await page.evaluate(() => JSON.stringify([sessionStorage, localStorage]))).not.toContain(
    password,
  )
})

test('a limited session cannot open private pages or silently undo deletion', async ({ page }) => {
  let count = 0
  let restored = false
  await page.route('/api/v1/auth/current', (route) => respond(route, restored ? null : pending))
  await page.route('/api/v1/auth/cancel-deletion', (route) => {
    if (++count === 1) return respond(route, null, 503, '90000', '请稍后重试')
    restored = true
    return respond(route, null, 503, '11028', '已撤销注销，请重新登录。')
  })
  for (const route of ['/account/profile', '/app', '/account/security']) {
    await page.goto(route)
    await expect(page.getByRole('heading', { name: '账号注销中' })).toBeVisible()
    await expect(page.locator('time')).toHaveAttribute('datetime', pending.deletionAt)
  }
  expect(count).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const undo = page.getByRole('button', { name: '撤销注销', exact: true })
  await undo.click()
  await expect(page.getByRole('alert')).toContainText('registration-log')
  await undo.click()
  await expect(page).toHaveURL('/login')
  await expect(page.getByText('已撤销注销，请重新登录。')).toBeVisible()
  expect(count).toBe(2)
})
