import { expect, test, type Page } from '@playwright/test'
import { confirmPuzzle, mockPuzzle, respond } from './registration'

const auth = '/api/v1/auth/'
const email = 'iris@example.org'
const password = 'a long walk in the park'
const account = { id: 77, email, phone: null }
const delivery = { expiresIn: 300, resendAfter: 60 }

test.beforeEach(async ({ page }) => {
  await page.route('/api/v1/profile/detail', (r) => respond(r, { nickname: null }))
  await page.route(auth + 'current', (r) => respond(r, null))
  await mockPuzzle(page, auth + 'login-captcha')
})

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

async function requestEmailCode(page: Page) {
  await page.goto('/login')
  await page.getByLabel('登录账号').fill(email)
  await button(page, '验证码登录').click()
  await button(page, '获取验证码').click()
  await confirmPuzzle(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test('switching methods keeps the contact and clears secrets, then SMS login goes home', async ({
  page,
}) => {
  let sent = 0
  await page.route(auth + 'send-login-code', (r) => {
    const data = r.request().postDataJSON()
    expect(data).toEqual({ phone: '+8613800138000', offsetX: 263, captchaId: expect.any(String) })
    return ++sent === 1
      ? respond(r, null, 400, '11005', '拼图未通过，请重试。')
      : respond(r, delivery)
  })
  await page.route(auth + 'login-by-code', (r) => {
    const data = r.request().postDataJSON()
    expect(Object.keys(data).sort()).toEqual(['code', 'phone'])
    expect(data.phone).toBe('+8613800138000')
    return data.code === '001234'
      ? respond(r, { id: 78, phone: '+86138****8000', email: null })
      : respond(r, null, 400, '11006', '验证码不正确，请重新输入。')
  })
  await page.goto('/login?next=profile&breed=ragdoll')
  await page.getByLabel('登录账号').fill(email)
  const secret = page.getByLabel('密码', { exact: true })
  await secret.fill(password)
  await button(page, '验证码登录').click()
  await expect(page.getByLabel('邮箱地址')).toHaveValue(email)
  await page.getByLabel('邮箱验证码').fill('00123')
  await button(page, '登录').click()
  await expect(page.getByRole('alert')).toContainText('6 位数字')
  await button(page, '密码登录').click()
  await expect(secret).toHaveValue('')
  await button(page, '验证码登录').click()
  await expect(page.getByLabel('邮箱验证码')).toHaveValue('')
  await button(page, '手机号登录').click()
  const phone = page.getByLabel('手机号码')
  await expect(phone).toHaveValue('')
  await phone.fill('+852 9020 1020')
  await button(page, '获取验证码').click()
  await expect(page.getByRole('alert')).toContainText('中国大陆')
  await phone.fill('+86 138-0013-8000')
  await button(page, '获取验证码').click()
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('拼图未通过')
  await expect(page.getByRole('slider')).toHaveValue('0')
  await confirmPuzzle(page)
  const code = page.getByLabel('短信验证码')
  await expect(code).toBeFocused()
  expect(sent).toBe(2)
  await code.fill('111111')
  await button(page, '登录').click()
  await expect(page.getByRole('alert')).toContainText('registration-log')
  await code.fill('00 1234')
  await button(page, '登录').click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('link', { name: '我的空间' })).toBeVisible()
  await expect(page.getByRole('link', { name: /我已经养宠/ })).toHaveAttribute(
    'href',
    '/app/new?breed=ragdoll',
  )
})

test('resending requires a new puzzle, cancelling keeps the old code, expiry removes it', async ({
  page,
}) => {
  await page.clock.install()
  const puzzles = new Set<string>()
  await page.route(auth + 'send-login-code', (r) => {
    puzzles.add(r.request().postDataJSON().captchaId)
    return respond(r, delivery)
  })
  await requestEmailCode(page)
  const countdown = page.getByRole('button', { name: /秒后重发/ })
  await expect(countdown).toBeDisabled()
  await button(page, '密码登录').click()
  await button(page, '验证码登录').click()
  await expect(countdown).toBeDisabled()
  const code = page.getByLabel('邮箱验证码')
  await code.fill('112233')
  await page.clock.fastForward(61000)
  await button(page, '重新发送').click()
  await button(page, '关闭').click()
  await expect(code).toHaveValue('112233')
  expect(puzzles.size).toBe(1)
  await button(page, '重新发送').click()
  await confirmPuzzle(page)
  await expect(code).toHaveValue('')
  expect(puzzles.size).toBe(2)
  await code.fill('123456')
  await page.clock.fastForward(301000)
  await expect(page.getByRole('alert')).toContainText('验证码已过期')
  await expect(code).toHaveValue('')
  await expect(button(page, '获取验证码')).toBeEnabled()
})

test('a lost send response is reconciled without resending, exhausted codes are cleared', async ({
  page,
}) => {
  let sends = 0
  let checks = 0
  await page.route(auth + 'send-login-code', (r) => {
    sends++
    return r.abort()
  })
  await page.route(auth + 'login-code-status', (r) => {
    expect(r.request().postDataJSON()).toEqual({ email })
    return respond(r, { expiresIn: ++checks === 1 ? 270 : 0, resendAfter: 32 })
  })
  await page.route(auth + 'login-by-code', (r) =>
    respond(r, null, 400, '11007', '验证码已失效，请重新获取。'),
  )
  await requestEmailCode(page)
  await expect(page.getByText(/请查收登录验证码/)).toBeVisible()
  await page.getByLabel('邮箱验证码').fill('001234')
  await button(page, '登录').click()
  await expect(page.getByRole('alert')).toContainText('已失效')
  await expect(page.getByLabel('邮箱验证码')).toHaveValue('')
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  expect(checks).toBe(2)
  expect(sends).toBe(1)
})

test('password challenges can be dismissed and retried without sending any codes', async ({
  page,
}) => {
  let answers = 0
  await page.route(auth + 'send-login-code', () => {
    throw new Error('Unexpected login code')
  })
  await page.route(auth + 'login-captcha', (r) => {
    expect(r.request().postDataJSON()).toEqual({ email, purpose: 'password' })
    return r.fallback()
  })
  await page.route(auth + 'login', (r) => {
    const data = r.request().postDataJSON()
    if (!data.captcha) {
      expect(data).toEqual({ email, password })
      return respond(r, null, 400, '11013', '登录网络有变化，请先完成滑块验证。')
    }
    expect(data).toEqual({
      email,
      password,
      captcha: { captchaId: expect.any(String), offsetX: 263 },
    })
    return ++answers === 1
      ? respond(r, null, 400, '11005', '拼图未通过，请重试。')
      : respond(r, account)
  })
  await page.goto('/login')
  await page.getByLabel('登录账号').fill(email)
  const secret = page.getByLabel('密码', { exact: true })
  await secret.fill(password)
  await button(page, '登录').click()
  await expect(page.getByRole('dialog')).toContainText('登录网络有变化')
  await button(page, '关闭').click()
  await expect(secret).toHaveValue(password)
  await button(page, '登录').click()
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('拼图未通过')
  await confirmPuzzle(page)
  await expect(page).toHaveURL('/')
  expect(answers).toBe(2)
})

test('if login completed before the connection dropped the session is recovered once', async ({
  page,
}) => {
  const other = await page.context().newPage()
  await other.route(auth + 'current', (r) => respond(r, null))
  await other.goto('/register')
  await expect(other.getByLabel('用户名')).toBeVisible()
  let requests = 0
  await page.route(auth + 'current', (r) => respond(r, requests ? account : null))
  await page.route(auth + 'login-by-code', (r) => {
    requests++
    return r.abort()
  })
  await page.route(auth + 'send-login-code', (r) => respond(r, delivery))
  await requestEmailCode(page)
  await page.getByLabel('邮箱验证码').fill('012345')
  await button(page, '登录').click()
  await expect(page).toHaveURL('/')
  await expect(other.getByRole('alert')).toContainText('其他标签页')
  expect(requests).toBe(1)
})

test('an unavailable login channel leaves the password option usable', async ({ page }) => {
  await page.route(auth + 'login-captcha', (r) =>
    respond(r, null, 503, '11010', '当前发送渠道暂不可用，请稍后再试。'),
  )
  await page.route(auth + 'login', (r) => respond(r, account))
  await page.goto('/login')
  await page.getByLabel('登录账号').fill(email)
  await button(page, '验证码登录').click()
  await button(page, '获取验证码').click()
  await expect(page.getByRole('alert')).toContainText('渠道暂不可用')
  await expect(page.getByRole('alert')).toContainText('registration-log')
  await button(page, '密码登录').click()
  await expect(page.getByLabel('登录账号')).toHaveValue(email)
  await page.getByLabel('密码', { exact: true }).fill(password)
  await button(page, '登录').click()
  await expect(page).toHaveURL('/')
})

test('password accepts username or phone and keeps OTP separate', async ({ page }) => {
  let calls = 0
  await page.route(auth + 'login', (r) => {
    const data = r.request().postDataJSON()
    if (++calls === 1) {
      expect(data).toEqual({ username: 'River_01', password })
      return respond(r, null, 401, '11001', '账号或密码有误')
    }
    expect(data).toEqual({ phone: '+8613800138000', password })
    return respond(r, { ...account, username: 'river_01' })
  })
  await page.goto('/login')
  const input = page.getByLabel('登录账号')
  await input.fill('River_01')
  await button(page, '验证码登录').click()
  await expect(page.getByLabel('邮箱地址')).toHaveValue('')
  await button(page, '密码登录').click()
  await expect(input).toHaveValue('River_01')
  await page.getByLabel('密码', { exact: true }).fill(password)
  await button(page, '登录').click()
  await expect(page.getByRole('alert')).toContainText('有误')
  await input.fill('+86 138-0013-8000')
  await button(page, '登录').click()
  await expect(page).toHaveURL('/')
})
for (const skip of [true, false]) {
  test('legacy account can ' + (skip ? 'skip' : 'choose') + ' a username', async ({ page }) => {
    await page.route(auth + 'login', (r) => respond(r, { ...account, username: null }))
    await page.route(auth + 'set-username', (r) => {
      expect(r.request().postDataJSON()).toEqual({ username: 'river_12', password })
      return respond(r, { ...account, username: 'river_12' })
    })
    await page.goto('/login')
    await page.getByLabel('登录账号').fill(email)
    const field = page.getByLabel('密码', { exact: true })
    await field.fill(password)
    await button(page, '登录').click()
    await expect(page.getByRole('heading', { name: '设置用户名' })).toBeVisible()
    await expect(field).toHaveValue('')
    if (skip) await button(page, '暂时跳过').click()
    else {
      await page.getByLabel('用户名').fill('river_12')
      await field.fill(password)
      await button(page, '确认设置').click()
    }
    await expect(page).toHaveURL('/')
  })
}

test('a legacy account must keep its only login until a username is set', async ({ page }) => {
  const legacy = { ...account, username: null, emailVerified: true, phoneVerified: false }
  await page.route(auth + 'current', (r) => respond(r, legacy))
  await page.route(auth + 'set-username', (r) => respond(r, { ...legacy, username: 'river_12' }))
  await page.goto('/account/security')
  await expect(button(page, '解绑邮箱')).toBeDisabled()
  await expect(page.getByText(/请先设置用户名/)).toBeVisible()
  await expect(button(page, '换绑邮箱')).toBeEnabled()
  await button(page, '设置用户名').click()
  await page.getByLabel('用户名').fill('river_12')
  await page.getByLabel('密码', { exact: true }).fill(password)
  await button(page, '确认设置').click()
  await expect(button(page, '解绑邮箱')).toBeEnabled()
  await expect(page.getByText(/请先设置用户名/)).toHaveCount(0)
})
