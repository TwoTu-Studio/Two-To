import { expect, test, type Route } from '@playwright/test'

import { mockRegistration, confirmPuzzle } from './registration'

test.beforeEach(async ({ page }) => {
  await page.route('/api/v1/profile/detail', (r) => reply(r, { nickname: null }))
})

function reply(route: Route, data: unknown, status = 200, code = '00000', message = '操作成功') {
  return route.fulfill({ status, json: { code, message, data, logId: 'sample-log' } })
}

test('visitors can try the diary without writing to an account', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/v1/growth')) requests.push(r.url())
  })
  await page.goto('/app')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('link', { name: '体验奶糖的空间' }).click()
  await page.getByRole('button', { name: '那年今日' }).click()
  const slider = page.getByRole('slider')
  await slider.press('End')
  await expect(slider).toHaveValue('100')
  await page.getByRole('button', { name: '写日记' }).click()
  await page.getByLabel('想记住的事').fill('奶糖第一次陪我看月亮。')
  await page.getByText('保存日记').click()
  await page.getByRole('button', { name: '时光轴' }).click()
  await expect(page.getByText('奶糖第一次陪我看月亮。')).toBeVisible()
  await page.reload()
  await expect(page.getByText('奶糖第一次陪我看月亮。')).toHaveCount(0)
  expect(requests).toEqual([])
  await expect(page.getByText('示例空间')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('signed-out profile creation leads to login with only a known breed', async ({ page }) => {
  await page.route('/api/v1/auth/current', (r) => reply(r, null))
  await page.goto('/app/new?breed=unknown&next=https://example.org')
  await expect(page).toHaveURL('/login?next=profile')

  await page.goto('/app/new?breed=ragdoll')
  await expect(page).toHaveURL('/login?next=profile&breed=ragdoll')
  await expect(page.getByRole('heading', { name: '欢迎回来' })).toBeVisible()
  await expect(page.getByRole('link', { name: '立即注册' })).toHaveAttribute(
    'href',
    '/register?next=profile&breed=ragdoll',
  )
})

test('expired session during profile creation requires login and returns to home', async ({
  page,
}) => {
  const viewer = { id: 7, email: 'demo@example.org' }
  let signedIn = true
  await page.route('/api/v1/auth/current', (r) => reply(r, signedIn ? viewer : null))
  await page.route('/api/v1/pet/detail', (r) => reply(r, null))
  await page.route('/api/v1/pet/create', (r) => {
    signedIn = false
    return reply(r, null, 401, '11003', '登录已过期')
  })
  await page.route('/api/v1/auth/login', (r) => {
    signedIn = true
    return reply(r, viewer)
  })

  await page.goto('/app/new?breed=ragdoll')
  await page.getByLabel('它叫什么名字？').fill('汤圆')
  await page.getByRole('button', { name: '创建档案' }).click()
  await expect(page).toHaveURL('/login?next=profile&breed=ragdoll')
  await page.getByLabel('登录账号').fill(viewer.email)
  await page.getByLabel('密码', { exact: true }).fill('Test long pass 123')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page).toHaveURL('/')
  await page.getByRole('link', { name: /我已经养宠/ }).click()
  await expect(page.getByLabel('品种')).toHaveValue('布偶猫')
})

test('register, create a pet, retry saving a note and sign out', async ({ page }) => {
  const email = 'demo@example.org'
  const password = 'Test long pass 123'
  let attempts = 0
  let entries: unknown[] = []
  const viewer = { email, id: 7 }
  const pet = { id: 9, species: 'dog', petName: '汤圆', arrivalDate: '2024-01-02' }
  await mockRegistration(page)
  await page.route('/api/v1/auth/register', (r) => {
    expect(r.request().postDataJSON()).toMatchObject({
      username: 'test_user',
      password,
      agreementVersion: 'test-v1',
    })
    return reply(r, viewer)
  })
  await page.route('/api/v1/pet/detail', (r) => reply(r, null))
  await page.route('/api/v1/pet/create', (r) => {
    expect(r.request().postDataJSON()).toEqual({
      species: 'dog',
      petName: '汤圆',
      arrivalDate: '2024-01-02',
    })
    return reply(r, pet)
  })
  await page.route('/api/v1/growth/list', (r) =>
    reply(r, { pageNum: 1, pageSize: 10, total: entries.length, list: entries }),
  )
  await page.route('/api/v1/growth/create', (r) => {
    attempts++
    if (attempts === 1) return reply(r, null, 503, '90000', '服务暂时不可用')
    const entry = { ...r.request().postDataJSON(), id: 1 }
    entries = [entry]
    return reply(r, entry)
  })
  await page.goto('/')
  await page.getByText('立即注册').click()
  await expect(page.getByRole('heading', { name: '创建账号' })).toBeVisible()
  await page.getByLabel('用户名').fill('test_user')
  await page.getByRole('checkbox').check()
  await page.getByLabel('密码', { exact: true }).fill(password)
  await page.getByLabel('确认密码', { exact: true }).fill('different')
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('不一致')
  await page.getByLabel('确认密码', { exact: true }).fill(password)
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await confirmPuzzle(page)
  await page.getByRole('link', { name: /我已经养宠/ }).click()
  await page.getByLabel('它叫什么名字？').fill(pet.petName)
  await page.getByText('狗狗', { exact: true }).click()
  await page.getByLabel('到家日期').fill(pet.arrivalDate)
  await page.getByRole('button', { name: '创建档案' }).click()
  await expect(page.getByText('还没有日记')).toBeVisible()
  await page.getByRole('button', { name: '写日记' }).click()
  await page.getByLabel('想记住的事').fill('第一次去公园')
  await page.getByText('保存日记').click()
  await expect(page.getByRole('alert')).toContainText('sample-log')
  await expect(page.getByLabel('想记住的事')).toHaveValue('第一次去公园')
  await page.getByText('保存日记').click()
  await expect(page.getByText('第一次去公园')).toBeVisible()
  await page.getByText('退出登录').click()
  await expect(page.getByText('欢迎回来')).toBeVisible()
})

test('login error, password visibility and expired session', async ({ page }) => {
  const email = 'user@example.org'
  await page.goto('/login')
  await page.route('/api/v1/auth/login', (r) => reply(r, null, 401, '11001', '邮箱或密码有误'))
  await page.getByLabel('登录账号').fill(email)
  const password = page.getByLabel('密码', { exact: true })
  await password.fill('test-password')
  await page.getByLabel('显示密码').click()
  await expect(password).toHaveAttribute('type', 'text')
  await page.getByLabel('隐藏密码').click()
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('邮箱或密码有误')
  await page.route('/api/v1/auth/login', (r) => reply(r, { email, id: 3 }))
  await page.route('/api/v1/pet/detail', (r) => reply(r, null, 401, '11003', '登录已过期'))
  const expired = page.waitForResponse('/api/v1/pet/detail')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page).toHaveURL('/')
  await page.getByRole('link', { name: '我的空间' }).click()
  await expired
  await expect(page).toHaveURL(/\/login$/)
})
