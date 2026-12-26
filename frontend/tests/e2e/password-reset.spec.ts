import { expect, test, type Page } from '@playwright/test'
import { confirmPuzzle, mockPuzzle, respond } from './registration'

const auth = '/api/v1/auth/'
const email = 'iris@example.org'
const password = 'An autumn day out with two cats'
const suffix = '?next=profile&breed=ragdoll'
const sent = { expiresIn: 300, resendAfter: 60 }
const verified = { stage: 'verified', expiresIn: 600, resendAfter: 0 }
const completed = { stage: 'completed', expiresIn: 0, resendAfter: 0 }

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true })
}

test.beforeEach(async ({ page }) => {
  await page.route(auth + 'current', (r) => respond(r, null))
  await mockPuzzle(page, auth + 'reset-password-captcha')
  await page.route(auth + 'send-reset-password-code', (r) => respond(r, sent))
  await page.route(auth + 'verify-reset-password-code', (r) => respond(r, verified))
})

async function requestCode(page: Page) {
  await page.goto('/login' + suffix)
  await page.getByLabel('邮箱地址').fill(email)
  await page.getByRole('link', { name: '忘记密码？' }).click()
  await expect(page).toHaveURL('/forgot-password' + suffix)
  await expect(page.getByLabel('邮箱地址')).toHaveValue(email)
  await button(page, '获取验证码').click()
  await confirmPuzzle(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function toPassword(page: Page) {
  await requestCode(page)
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  await page.getByLabel('邮箱验证码').fill('012 345')
  await button(page, '下一步').click()
  await expect(page.getByLabel('新密码', { exact: true })).toBeVisible()
}

async function reset(page: Page, confirm = password) {
  await page.getByLabel('新密码', { exact: true }).fill(password)
  await page.getByLabel('确认新密码', { exact: true }).fill(confirm)
  await button(page, '确认重置').click()
}

test('checks mainland numbers and offers registration only after a solved puzzle', async ({
  page,
}) => {
  let sends = 0
  await page.route(auth + 'send-reset-password-code', (r) => {
    sends++
    expect(r.request().postDataJSON()).toEqual({
      phone: '+8613800138000',
      captchaId: expect.any(String),
      offsetX: 263,
    })
    return respond(r, null, 404, '11014', '该手机号尚未注册，请检查手机号码或前往注册。')
  })
  await page.goto('/forgot-password' + suffix)
  await button(page, '手机号找回').click()
  const input = page.getByLabel('手机号码')
  await input.fill('+852 12345678')
  await button(page, '获取验证码').click()
  await expect(page.getByRole('alert')).toContainText('中国大陆')
  await input.fill('+86 138-0013-8000')
  await button(page, '获取验证码').click()
  await button(page, '关闭').click()
  expect(sends).toBe(0)
  await button(page, '获取验证码').click()
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('手机号尚未注册')
  await expect(page.getByRole('alert')).toContainText('registration-log')
  expect(sends).toBe(1)
  await page.getByRole('link', { name: '前往注册' }).click()
  await expect(page).toHaveURL('/register' + suffix)
  await expect(input).toHaveValue('13800138000')
  await expect(button(page, '手机号注册')).toHaveAttribute('aria-pressed', 'true')
})

test('unverified contacts cannot reset, and going back only carries the contact', async ({
  page,
}) => {
  await page.route(auth + 'send-reset-password-code', (r) =>
    respond(r, null, 403, '11015', '该联系方式尚未验证，暂时无法用于找回密码。'),
  )
  await requestCode(page)
  await expect(page.getByRole('alert')).toContainText('尚未验证')
  await expect(page.getByRole('link', { name: '前往注册' })).toHaveCount(0)
  await expect(page.getByLabel('新密码', { exact: true })).toHaveCount(0)
  await button(page, '返回登录').click()
  await expect(page).toHaveURL('/login' + suffix)
  await expect(page.getByLabel('邮箱地址')).toHaveValue(email)
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('')
})

test('wrong puzzle, resend, exhausted code and channel switch follow the server state', async ({
  page,
}) => {
  await page.clock.install()
  const ids = new Set<string>()
  await page.route(auth + 'send-reset-password-code', (r) => {
    ids.add(r.request().postDataJSON().captchaId)
    return ids.size === 1
      ? respond(r, null, 400, '11005', '拼图未通过或已失效，请重试。')
      : respond(r, sent)
  })
  await page.route(auth + 'verify-reset-password-code', (r) =>
    respond(r, null, 400, '11007', '验证码已失效，请重新获取。'),
  )
  await page.route(auth + 'reset-password-status', (r) =>
    respond(r, { stage: 'start', expiresIn: 0, resendAfter: 25 }),
  )
  await page.goto('/forgot-password')
  await page.getByLabel('邮箱地址').fill(email)
  await button(page, '获取验证码').click()
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('拼图未通过')
  await confirmPuzzle(page)
  const otp = page.getByLabel('邮箱验证码')
  await expect(otp).toBeFocused()
  const countdown = page.getByRole('button', { name: /秒后重发/ })
  await expect(countdown).toBeDisabled()
  await otp.fill('001122')
  await page.clock.fastForward(61000)
  await button(page, '重新发送').click()
  await button(page, '关闭').click()
  await expect(otp).toHaveValue('001122')
  await button(page, '重新发送').click()
  await confirmPuzzle(page)
  await expect(otp).toHaveValue('')
  expect(ids.size).toBe(3)
  await otp.fill('012345')
  await button(page, '下一步').click()
  await expect(page.getByRole('alert')).toContainText('验证码已失效')
  await expect(otp).toHaveValue('')
  await expect(countdown).toBeDisabled()
  await button(page, '手机号找回').click()
  await expect(page.getByLabel('手机号码')).toHaveValue('')
  await expect(button(page, '获取验证码')).toBeEnabled()
})

test('validates strength and confirmation, then removes both password fields at expiry', async ({
  page,
}) => {
  await page.clock.install()
  let submits = 0
  await page.route(auth + 'reset-password', (r) => {
    submits++
    return respond(r, completed)
  })
  await toPassword(page)
  const next = page.getByLabel('新密码', { exact: true })
  await next.fill('abc'.repeat(6))
  await button(page, '确认重置').click()
  await expect(page.getByRole('alert')).toContainText('过于简单')
  await reset(page, 'Another new password')
  await expect(page.getByRole('alert')).toContainText('不一致')
  await button(page, '显示新密码').click()
  await expect(next).toHaveAttribute('type', 'text')
  await page.clock.fastForward(550000)
  await expect(page.getByText(/验证将在/)).toBeVisible()
  await page.clock.fastForward(51000)
  await expect(next).toHaveCount(0)
  await expect(page.getByRole('alert')).toContainText('验证已过期')
  await expect(page.getByLabel('邮箱地址')).toHaveValue(email)
  expect(submits).toBe(0)
})

test('recovers lost send, verify and password responses without replaying writes', async ({
  page,
}) => {
  const writes: string[] = []
  const results = [{ stage: 'sent', ...sent }, verified, completed]
  for (const endpoint of [
    'send-reset-password-code',
    'verify-reset-password-code',
    'reset-password',
  ]) {
    await page.route(auth + endpoint, (r) => {
      writes.push(endpoint)
      const payload = r.request().postDataJSON()
      if (endpoint === 'verify-reset-password-code')
        expect(payload).toEqual({ email, code: '012345' })
      if (endpoint === 'reset-password')
        expect(payload).toEqual({ email, newPassword: password, confirmPassword: password })
      return r.abort()
    })
  }
  await page.route(auth + 'reset-password-status', (r) => {
    expect(r.request().postDataJSON()).toEqual({ email })
    return respond(r, results.shift())
  })
  await toPassword(page)
  await reset(page)
  await expect(page.getByRole('heading', { name: '密码重置成功' })).toBeFocused()
  await expect(page.getByText(/所有设备已退出登录/)).toBeVisible()
  await expect(page).toHaveURL('/forgot-password' + suffix)
  expect(writes).toEqual([
    'send-reset-password-code',
    'verify-reset-password-code',
    'reset-password',
  ])
  expect(results).toHaveLength(0)
  await button(page, '返回登录').click()
  await expect(page).toHaveURL('/login' + suffix)
  await expect(page.getByLabel('邮箱地址')).toHaveValue(email)
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('')
})

test('a concurrent reset offers a status retry and does not resubmit the password', async ({
  page,
}) => {
  let writes = 0,
    checks = 0
  await page.route(auth + 'reset-password', (r) => {
    writes++
    return respond(r, null, 409, '11018', '正在重置密码，请稍后查看进度。')
  })
  await page.route(auth + 'reset-password-status', (r) =>
    respond(r, ++checks === 1 ? verified : completed),
  )
  await toPassword(page)
  await reset(page)
  await expect(page.getByRole('alert')).toContainText('正在重置密码')
  await expect(button(page, '确认重置')).toBeDisabled()
  await expect(page.getByLabel('新密码', { exact: true })).toHaveValue('')
  await button(page, '重新加载').click()
  await expect(page.getByRole('heading', { name: '密码重置成功' })).toBeVisible()
  expect(writes).toBe(1)
  expect(checks).toBe(2)
})
