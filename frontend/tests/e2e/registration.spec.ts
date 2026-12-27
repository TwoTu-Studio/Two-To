import { expect, test, type Page } from '@playwright/test'
import { confirmPuzzle, mockRegistration, respond } from './registration'

const account = { id: 42, username: 'river_12', email: null, phone: null }
const password = 'A walk along the river'
const auth = '/api/v1/auth/'
test.beforeEach(async ({ page }) => {
  await page.route('/api/v1/profile/detail', (r) => respond(r, { nickname: null }))
  await page.route(auth + 'current', (r) => respond(r, null))
  await page.route('/api/v1/pet/detail', (r) => respond(r, null))
  await mockRegistration(page)
})
async function fill(page: Page) {
  await page.goto('/register')
  await page.getByLabel('用户名').fill('River_12')
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByLabel('确认密码', { exact: true }).fill(password)
  await page.getByRole('checkbox').check()
}
function submit(page: Page) {
  return page.getByRole('button', { name: '注册', exact: true }).click()
}

test('reject ambiguous names, validate password and consent, retry the puzzle', async ({
  page,
}) => {
  let calls = 0
  await page.route(auth + 'register', (r) => {
    const body = r.request().postDataJSON()
    expect(body).toEqual({
      username: 'River_12',
      password,
      agreementVersion: 'test-v1',
      captcha: { captchaId: expect.any(String), offsetX: expect.any(Number) },
    })
    return ++calls === 1 ? respond(r, null, 400, '11005', '请重新拼图') : respond(r, account)
  })
  await fill(page)
  for (const value of ['ab', '13800138000', 'name@example.org']) {
    await page.getByLabel('用户名').fill(value)
    await submit(page)
    await expect(page.getByRole('alert')).toContainText('用户名')
  }
  await page.getByLabel('用户名').fill('River_12')
  await page.getByRole('checkbox').uncheck()
  await submit(page)
  await expect(page.getByRole('alert')).toContainText('协议')
  await page.getByRole('checkbox').check()
  await submit(page)
  await expect(page.getByRole('slider')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await submit(page)
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('请重新拼图')
  await confirmPuzzle(page)
  await page.getByRole('link', { name: '暂时跳过' }).click()
  await expect(page).toHaveURL('/app')
  expect(calls).toBe(2)
})

test('consent is versioned, name collisions do not sign in, session failure offers login', async ({
  page,
}) => {
  let version = 'v1'
  await page.route(auth + 'registration-settings', (r) => respond(r, { agreementVersion: version }))
  let attempts = 0
  await page.route(auth + 'register', (r) => {
    attempts++
    if (attempts === 1) {
      version = 'v2'
      return respond(r, null, 400, '11009', '协议已更新')
    }
    expect(r.request().postDataJSON().agreementVersion).toBe('v2')
    if (attempts === 2) return respond(r, null, 409, '11019', '用户名已被使用')
    return respond(r, null, 503, '11012', '账号已创建，请登录')
  })
  await fill(page)
  await submit(page)
  await confirmPuzzle(page)
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await page.getByRole('checkbox').check()
  await submit(page)
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('用户名已被使用')
  await submit(page)
  await confirmPuzzle(page)
  await expect(page).toHaveURL('/login')
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('')
})

test('a lost response rechecks the session and never replays signup', async ({ page }) => {
  let calls = 0
  await page.route(auth + 'current', (r) => respond(r, calls ? account : null))
  await page.route(auth + 'register', (r) => {
    calls++
    return r.abort()
  })
  await fill(page)
  await submit(page)
  await confirmPuzzle(page)
  await page.getByRole('link', { name: '暂时跳过' }).click()
  await expect(page).toHaveURL('/app')
  expect(calls).toBe(1)
})
test('another tab changing session pauses signup', async ({ page }) => {
  await fill(page)
  await page.evaluate(() => new BroadcastChannel('two-to:session').postMessage('changed'))
  await expect(page.getByRole('alert')).toContainText('其他标签页')
  await expect(page.getByLabel('密码', { exact: true })).toHaveCount(0)
})
