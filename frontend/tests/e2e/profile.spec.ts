import { expect, test, type Page } from '@playwright/test'
import { respond } from './registration'

const url = '/account/profile'
const current = '/api/v1/auth/current'
const get = '/api/v1/profile/detail'
const update = '/api/v1/profile/update'
const profile = { nickname: '百合', gender: 'female', birthday: '1999-06-01', bio: '喜欢远足' }
const viewer = { id: 347, username: 'hello_yu', email: null, phone: null }
const save = (page: Page) => page.getByRole('button', { name: '保存修改' })
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true })

test.beforeEach(async ({ page }) => {
  await page.route(current, (r) => respond(r, viewer))
  await page.route(get, (r) => respond(r, profile))
})

test('edit, validate, retain on error, save only changed fields and cancel', async ({
  page,
}, testInfo) => {
  let attempts = 0
  await page.route(update, (r) => {
    const changes = r.request().postDataJSON()
    expect(changes).toEqual({ nickname: '筱雨', gender: 'undisclosed', birthday: null, bio: null })
    if (++attempts === 1) return respond(r, null, 503, '90000', '稍后重试')
    return respond(r, { ...profile, ...changes })
  })
  await page.goto('/')
  await page.getByRole('link', { name: '个人资料' }).click()
  const nickname = field(page, '昵称')
  await expect(nickname).toHaveValue('百合')
  await expect(save(page)).toBeDisabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('profile.png'), fullPage: true })
  await nickname.fill('芳'.repeat(21))
  await expect(page.getByRole('alert')).toContainText('20')
  await expect(save(page)).toBeDisabled()
  await nickname.fill(' 筱雨 ')
  await field(page, '个人简介').fill('新'.repeat(201))
  await expect(page.getByRole('alert')).toContainText('200')
  await field(page, '个人简介').fill('')
  await field(page, '性别').selectOption('undisclosed')
  await field(page, '出生日期').fill('2099-01-03')
  await expect(page.getByRole('alert')).toContainText('不能晚于今天')
  await page.getByRole('button', { name: '清空出生日期' }).click()
  await save(page).click()
  await expect(page.getByRole('alert')).toContainText('registration-log')
  await expect(nickname).toHaveValue(' 筱雨 ')
  await save(page).click()
  await expect(page.getByText('资料已保存')).toBeVisible()
  await expect(nickname).toHaveValue('筱雨')
  await expect(save(page)).toBeDisabled()
  await nickname.fill('临时输入')
  await page.getByRole('button', { name: '取消修改' }).click()
  await expect(nickname).toHaveValue('筱雨')
  expect(attempts).toBe(2)
})

test('confirm leaving edited details, including going back in browser history', async ({
  page,
}) => {
  await page.goto('/account/security')
  await page.getByRole('link', { name: '个人资料' }).click()
  await field(page, '昵称').fill('小雨')
  await page.getByRole('link', { name: '返回首页' }).click()
  await page.getByRole('button', { name: '留在此页' }).click()
  await expect(field(page, '昵称')).toHaveValue('小雨')
  await page.goBack()
  await expect(page.getByRole('dialog')).toContainText('放弃未保存的修改')
  await page.getByRole('button', { name: '放弃并离开' }).click()
  await expect(page).toHaveURL('/account/security')
})

test('guest returns to login and a failed initial read can be retried', async ({ page }) => {
  let signedIn = false
  await page.route(current, (r) => respond(r, signedIn ? viewer : null))
  await page.goto(url)
  await expect(page).toHaveURL('/login')
  signedIn = true
  let failing = true
  await page.route(get, (r) =>
    failing ? respond(r, null, 503, '90000', '服务暂时不可用') : respond(r, profile),
  )
  await page.goto(url)
  await expect(page.getByRole('alert')).toContainText('服务暂时不可用')
  failing = false
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(field(page, '昵称')).toHaveValue('百合')
})

test('changes to the shared login close the current draft', async ({ page }) => {
  await page.goto(url)
  await field(page, '个人简介').fill('仅自己可见的草稿')
  await page.evaluate(() => {
    const channel = new BroadcastChannel('two-to:session')
    channel.postMessage('changed')
    channel.close()
  })
  await expect(page.getByRole('alert')).toContainText('其他标签页')
  await expect(field(page, '个人简介')).toHaveCount(0)
})
