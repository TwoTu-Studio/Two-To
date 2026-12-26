import { expect, test } from '@playwright/test'
import { confirmPuzzle, mockRegistration, respond, verifyEmail } from './registration'

const address = 'iris@example.org'
const auth = '/api/v1/auth/'
test.beforeEach(async ({ page }) => {
  await page.route(auth + 'current', (r) => respond(r, null))
})

test('input validation, cancel, replace and retry a failed puzzle', async ({ page }) => {
  await mockRegistration(page)
  let sent = 0
  await page.route(auth + 'send-registration-code', (r) => {
    const data = r.request().postDataJSON()
    expect(data.phone).toBe('+8613800138000')
    expect(data.email).toBeUndefined()
    expect(data.offsetX).toBe(263)
    sent++
    return sent === 1
      ? respond(r, null, 400, '11005', '请重新完成滑块拼图。')
      : respond(r, { expiresIn: 300, resendAfter: 0 })
  })
  await page.goto('/register')
  await page.getByRole('button', { name: '手机号注册' }).click()
  const contact = page.getByLabel('手机号码')
  await contact.fill('+852 9020 1020')
  const getCode = page.getByRole('button', { name: '获取验证码' })
  await getCode.click()
  await expect(page.getByRole('alert')).toContainText('中国大陆')
  await contact.fill('+86 138-0013-8000')
  await getCode.click()
  await page.getByRole('button', { name: '换一张' }).click()
  await page.getByRole('button', { name: '关闭' }).click()
  await expect(getCode).toBeFocused()
  await expect(contact).toHaveValue('13800138000')
  expect(sent).toBe(0)
  await getCode.click()
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('registration-log')
  await expect(page.getByRole('slider')).toHaveValue('0')
  await confirmPuzzle(page)
  await page.getByLabel('短信验证码').fill('123 456')
  await page.getByRole('button', { name: '重新发送' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(sent).toBe(2)
  await expect(page.getByLabel('短信验证码')).toHaveValue('123456')
  await page.getByRole('button', { name: '修改' }).click()
  await page.getByRole('button', { name: '邮箱注册' }).click()
  await expect(page.getByLabel('邮箱地址')).toHaveValue('')
  await expect(page.getByLabel('短信验证码')).toHaveCount(0)
})

test('verified existing phone uses original login and keeps breed choice', async ({ page }) => {
  await mockRegistration(page)
  await page.route(auth + 'verify-registration-code', (r) =>
    respond(r, { stage: 'login', expiresIn: 0, resendAfter: 0 }),
  )
  await page.goto('/register?next=profile&breed=ragdoll')
  await page.getByRole('button', { name: '手机号注册' }).click()
  await page.getByLabel('手机号码').fill('13800138000')
  await page.getByRole('button', { name: '获取验证码' }).click()
  await confirmPuzzle(page)
  await page.getByLabel('短信验证码').fill('001122')
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page).toHaveURL(/login\?next=profile&breed=ragdoll$/)
  await expect(page.getByRole('status')).toContainText('原密码')
  await expect(page.getByLabel('手机号码')).toHaveValue('13800138000')
  await expect(page.getByLabel('密码', { exact: true })).toHaveValue('')
})

test('channel unavailable leaves contact editable and displays the log ID', async ({ page }) => {
  await page.route(auth + 'registration-captcha', (r) =>
    respond(r, null, 503, '11010', '当前发送渠道暂不可用，请稍后再试。'),
  )
  await page.goto('/register')
  await page.getByLabel('邮箱地址').fill(address)
  await page.getByRole('button', { name: '获取验证码' }).click()
  await expect(page.getByRole('alert')).toContainText('渠道暂不可用')
  await expect(page.getByRole('alert')).toContainText('registration-log')
  await expect(page.getByLabel('邮箱地址')).toHaveValue(address)
  await page.getByRole('button', { name: '手机号注册' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a lost send response checks status without sending again', async ({ page }) => {
  await mockRegistration(page)
  let sends = 0
  await page.route(auth + 'send-registration-code', (r) => {
    sends++
    return r.abort()
  })
  await page.route(auth + 'registration-status', (r) =>
    respond(r, { stage: 'sent', expiresIn: 263, resendAfter: 23 }),
  )
  await page.goto('/register')
  await page.getByLabel('邮箱地址').fill(address)
  await page.getByRole('button', { name: '获取验证码' }).click()
  await confirmPuzzle(page)
  await expect(page.getByLabel('邮箱验证码')).toBeVisible()
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  expect(sends).toBe(1)
})

test('status failure allows explicit retry after a send timeout, preserving cooldown', async ({
  page,
}) => {
  await mockRegistration(page)
  let queries = 0
  let sends = 0
  await page.route(auth + 'send-registration-code', (r) => {
    sends++
    return respond(r, null, 503, '11011', '发送结果暂时无法确认。')
  })
  await page.route(auth + 'registration-status', (r) => {
    queries++
    if (queries === 1) return respond(r, null, 500, '90000', '暂时不可用。')
    return respond(r, { stage: 'start', expiresIn: 0, resendAfter: 40 })
  })
  await page.goto('/register')
  await page.getByLabel('邮箱地址').fill(address)
  await page.getByRole('button', { name: '获取验证码' }).click()
  await confirmPuzzle(page)
  await expect(page.getByRole('alert')).toContainText('registration-log')
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(page.getByRole('button', { name: /秒后重新获取/ })).toBeDisabled()
  await page.reload()
  await expect(page.getByRole('button', { name: /秒后重新获取/ })).toBeDisabled()
  expect(queries).toBe(3)
  expect(sends).toBe(1)
})

test('agreement changes require new consent, account-created response switches to login', async ({
  page,
}) => {
  let submits = 0
  await page.route(auth + 'registration-status', (r) =>
    respond(r, { stage: 'verified', expiresIn: 550, resendAfter: 0, agreementVersion: 'test-v2' }),
  )
  await page.route(auth + 'register', (r) => {
    submits++
    if (submits === 1) return respond(r, null, 400, '11009', '请重新确认协议。')
    expect(r.request().postDataJSON().agreementVersion).toBe('test-v2')
    return respond(r, null, 503, '11012', '账号已创建，请使用刚设置的密码登录。')
  })
  await page.goto('/register')
  await verifyEmail(page, address)
  for (const label of ['密码', '确认密码'])
    await page.getByLabel(label, { exact: true }).fill('Test consent change 123')
  const submit = page.getByRole('button', { name: '注册', exact: true })
  await submit.click()
  await expect(page.getByRole('alert')).toContainText('确认协议')
  await expect(page.getByRole('checkbox')).not.toBeChecked()
  await page.getByRole('button', { name: '《用户协议》' }).click()
  await expect(page.getByRole('dialog')).toContainText('test-v2')
  await page.getByRole('button', { name: '返回注册' }).click()
  await page.getByRole('checkbox').check()
  await submit.click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('status')).toContainText('账号已创建')
  await expect(page.getByRole('status')).toContainText('registration-log')
  await expect(page.getByLabel('邮箱地址')).toHaveValue(address)
})

test('puzzle, resend and code expiry follow server deadlines', async ({ page }) => {
  await page.clock.install()
  await mockRegistration(page)
  await page.goto('/register')
  await page.getByLabel('邮箱地址').fill(address)
  await page.getByRole('button', { name: '获取验证码' }).click()
  await expect(page.getByRole('slider')).toBeEnabled()
  await page.clock.fastForward(121_000)
  await expect(page.getByRole('slider')).toBeDisabled()
  await page.getByRole('button', { name: /拼图已过期/ }).click()
  await expect(page.getByRole('slider')).toBeEnabled()
  await confirmPuzzle(page)
  await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
  await page.clock.fastForward(61_000)
  await expect(page.getByRole('button', { name: '重新发送' })).toBeEnabled()
  await page.clock.fastForward(240_000)
  await expect(page.getByRole('alert')).toContainText('验证码已过期')
  await expect(page.getByLabel('邮箱地址')).toHaveValue(address)
  await expect(page.getByLabel('邮箱验证码')).toHaveCount(0)
})

test('expired verification drops entered passwords and requires verification again', async ({
  page,
}) => {
  await page.clock.install()
  await page.goto('/register?next=profile')
  await verifyEmail(page, address)
  await page.getByLabel('密码', { exact: true }).fill('Fresh sample password')
  await page.clock.fastForward(550_000)
  await expect(page.getByRole('status')).toContainText('秒后过期')
  await page.clock.fastForward(51_000)
  await expect(page.getByRole('alert')).toContainText('验证已过期')
  await expect(page.getByLabel('密码', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('邮箱地址')).toHaveValue(address)
  await expect(page).toHaveURL(/register\?next=profile$/)
  expect(await page.evaluate(() => sessionStorage.getItem('two-to.registration'))).toBeNull()
})

test('login in another tab pauses registration without carrying over a breed', async ({
  page,
  context,
}) => {
  await page.goto('/register?next=profile&breed=ragdoll')
  await verifyEmail(page, address)
  const other = await context.newPage()
  const account = { email: 'other@example.org', id: 21 }
  await other.route(auth + 'current', (r) => respond(r, null))
  await other.route(auth + 'login', (r) => respond(r, account))
  await other.route('/api/v1/pet/detail', (r) => respond(r, null))
  await other.goto('/login')
  await other.getByLabel('邮箱地址').fill(account.email)
  await other.getByLabel('密码', { exact: true }).fill('Sample login password')
  await other.getByRole('button', { name: '登录', exact: true }).click()
  await expect(other).toHaveURL('/')
  await expect(other.getByRole('link', { name: '我的空间' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('其他标签页')
  await expect(page.getByRole('checkbox')).toHaveCount(0)
  expect(await page.evaluate(() => sessionStorage.getItem('two-to.registration'))).toBeNull()
  await page.route(auth + 'current', (r) => respond(r, account))
  await page.route('/api/v1/pet/detail', (r) => respond(r, null))
  await page.getByRole('link', { name: '核对当前账号' }).click()
  await expect(page).toHaveURL(/\/app$/)
  await expect(page.locator('.viewer')).toHaveText(account.email)
  await other.close()
})

test('a lost registration response checks the created account without resubmitting', async ({
  page,
}) => {
  let submitted = 0
  await page.route(auth + 'register', (r) => {
    submitted++
    return r.abort()
  })
  await page.route(auth + 'registration-status', (r) =>
    respond(r, { stage: 'registered', expiresIn: 550, resendAfter: 0 }),
  )
  await page.goto('/register')
  await verifyEmail(page, address)
  for (const label of ['密码', '确认密码']) {
    await page.getByLabel(label, { exact: true }).fill('Test lost response 123')
  }
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('status')).toContainText('账号已创建')
  expect(submitted).toBe(1)
})
