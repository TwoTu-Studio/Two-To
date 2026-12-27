import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { once } from 'node:events'
import type { Readable, Writable } from 'node:stream'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'

let backend: ChildProcessByStdio<Writable, Readable, null>
const answers = new Map<string, number>()
const inbox = new Map<string, string>()
const appName = 'Two-To Test ' + randomUUID()

// Every account lifecycle gets a fresh transaction, Redis prefix and delivery budget.
test.beforeEach(async ({ request }) => {
  answers.clear()
  inbox.clear()
  backend = spawn(
    'uv',
    ['run', '--directory', '../backend', '--locked', 'python', '-m', 'tests.registration_browser'],
    {
      env: { ...process.env, TWO_TO_BROWSER_TEST: '1', TWO_TO_APP_NAME: appName },
      stdio: ['pipe', 'pipe', 'inherit'],
    },
  )
  createInterface({ input: backend.stdout }).on('line', (line) => {
    const event = JSON.parse(line)
    if (event.puzzle) answers.set(event.puzzle, event.x)
    if (event.channel) inbox.set(event.channel, event.code)
  })
  await expect
    .poll(
      async () => {
        const resp = await request
          .get('http://127.0.0.1:8002/api/v1/system/health')
          .catch(() => null)
        return resp?.ok() && (await resp.json()).data.serviceName
      },
      { timeout: 15000 },
    )
    .toEqual(appName)
})

test.afterEach(async () => {
  if (backend.exitCode !== null) return
  const exit = once(backend, 'exit')
  backend.stdin.end()
  await exit
})

async function slide(page: Page, x: number, travel: number, mobile: boolean) {
  const track = await page.getByRole('slider').boundingBox()
  const handle = await page.locator('.puzzle-handle').boundingBox()
  if (!track || !handle) throw new Error('Missing slider')
  const start = handle.x + handle.width / 2
  const y = handle.y + handle.height / 2
  const end = start + ((track.width - handle.width) * x) / travel
  if (mobile) {
    const touch = await page.context().newCDPSession(page)
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: start, y }],
    })
    for (let i = 1; i <= 8; i++) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: start + ((end - start) * i) / 8, y }],
      })
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await touch.detach()
  } else {
    await page.mouse.move(start, y)
    await page.mouse.down()
    await page.mouse.move(end, y, { steps: 10 })
    await page.mouse.up()
  }
}

async function getCode(page: Page, channel: string, mobile: boolean, path: string) {
  inbox.delete(channel)
  const response = page.waitForResponse('/api/v1/auth/' + path)
  await page.getByRole('button', { name: '获取验证码' }).click()
  const data = (await (await response).json()).data
  await expect.poll(() => answers.has(data.captchaId)).toBeTruthy()
  await expect(page.getByRole('slider')).toBeVisible()
  await slide(page, answers.get(data.captchaId)!, data.width - data.pieceSize, mobile)
  await expect.poll(() => inbox.get(channel)).toMatch(/^\d{6}$/)
  return inbox.get(channel)!
}

async function verifyProfile(page: Page, username: string, testInfo: TestInfo) {
  const second = await page.context().newPage()
  try {
    await second.goto('/account/profile')
    const input = (name: string) => second.getByLabel(name, { exact: true })
    const save = second.getByRole('button', { name: '保存修改' })
    const name = '烟雨江南'
    await expect(input('昵称')).toHaveValue('')
    await expect(save).toBeDisabled()
    await input('昵称').fill(name)
    await expect(input('性别')).toHaveValue('')
    const gender = second.viewportSize()!.width < 760 ? 'female' : 'male'
    await input('性别').selectOption(gender)
    await input('出生日期').fill('2000-02-29')
    await input('国家或地区').selectOption('CN')
    await input('省份').selectOption('330000')
    await input('城市').selectOption('330100')
    await input('个人简介').fill('喜欢雨后的山，也喜欢傍晚的湖。')
    await save.click()
    await expect(second.getByText('资料已保存')).toBeVisible()
    await expect(page.locator('.viewer')).toHaveText(name)
    await second.reload()
    await expect(input('昵称')).toHaveValue(name)
    await expect(input('性别')).toHaveValue(gender)
    await expect(input('出生日期')).toHaveValue('2000-02-29')
    await expect(input('城市')).toHaveValue('330100')
    await expect(input('城市')).toHaveAttribute('title', '杭州市')
    await expect(input('个人简介')).toHaveValue('喜欢雨后的山，也喜欢傍晚的湖。')
    await expect(save).toBeDisabled()
    expect(
      await second.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
    ).not.toContain(name)
    await second.screenshot({ path: testInfo.outputPath('profile.png'), fullPage: true })
    await input('昵称').fill('')
    await second.getByRole('button', { name: '清空性别' }).click()
    await second.getByRole('button', { name: '清空出生日期' }).click()
    await second.getByRole('button', { name: '清空所在地区' }).click()
    await input('个人简介').fill('')
    await save.click()
    await expect(second.getByText('资料已保存')).toBeVisible()
    await expect(page.locator('.viewer')).toHaveText(username)
    await second.reload()
    for (const label of ['昵称', '性别', '出生日期', '国家或地区', '个人简介']) {
      await expect(input(label)).toHaveValue('')
    }
    await expect(save).toBeDisabled()
  } finally {
    await second.close()
  }
}

for (const mobile of [false, true])
  for (const phone of [false, true]) {
    const channel = phone ? 'sms' : 'email'
    test.describe((mobile ? 'mobile' : 'desktop') + ' ' + channel, () => {
      test.use({
        viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
        isMobile: mobile,
        hasTouch: mobile,
      })
      test('sign up, manage credentials, request deletion and restore the account', async ({
        page,
      }, testInfo) => {
        test.setTimeout(60000)
        const username = 'river_' + randomUUID().slice(0, 8)
        const password = 'A quiet afternoon in the park'
        await page.goto(mobile ? '/register?next=profile&breed=ragdoll' : '/register')
        await page.getByLabel('用户名').fill(username)
        await page.getByLabel('密码', { exact: true }).fill(password)
        await page.getByLabel('确认密码', { exact: true }).fill(password)
        await page.getByRole('button', { name: '《隐私政策》' }).click()
        await expect(page.getByRole('dialog')).toContainText('用户名')
        await page.keyboard.press('Escape')
        await page.getByRole('checkbox').check()
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true)
        await page.screenshot({ path: testInfo.outputPath('register.png'), fullPage: true })
        const response = page.waitForResponse('/api/v1/auth/registration-captcha')
        await page.getByRole('button', { name: '注册', exact: true }).click()
        const data = (await (await response).json()).data
        await expect.poll(() => answers.has(data.captchaId)).toBeTruthy()
        await expect(page.getByRole('slider')).toBeVisible()
        await slide(page, answers.get(data.captchaId)!, data.width - data.pieceSize, mobile)
        const skip = mobile !== phone
        const value = phone ? (mobile ? '13800138000' : '13900139000') : username + '@example.org'
        const contact = page.getByLabel(phone ? '手机号码' : '邮箱地址')
        const method = phone ? '手机号' : '邮箱'
        const otp = page.getByLabel(phone ? '短信验证码' : '邮箱验证码')
        async function bind() {
          await page.getByRole('button', { name: '绑定' + method }).click()
          await contact.fill(value)
          const code = await getCode(page, channel, mobile, 'binding-captcha')
          await page.reload()
          await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
          await expect(otp).toHaveValue('')
          await page.screenshot({ path: testInfo.outputPath('verify.png'), fullPage: true })
          await otp.fill(code === '000000' ? '000001' : '000000')
          if (skip) await page.getByLabel('当前密码', { exact: true }).fill(password)
          await page.getByRole('button', { name: '确认绑定' }).click()
          await expect(page.getByRole('alert')).toContainText('验证码不正确')
          await otp.fill(code)
          await page.getByRole('button', { name: '确认绑定' }).click()
          await expect(page.getByText(method + '已绑定', { exact: true })).toBeVisible()
          expect(await page.evaluate(() => sessionStorage.getItem('two-to.binding'))).toBeNull()
        }
        await expect(page.getByRole('heading', { name: '注册成功' })).toBeVisible()
        await expect(page.getByRole('button', { name: '注销账号' })).toHaveCount(0)
        await page.screenshot({ path: testInfo.outputPath('guide.png'), fullPage: true })
        expect(inbox.size).toBe(0)
        if (!skip) {
          await bind()
          const other = phone ? '邮箱' : '手机号'
          await expect(page.getByRole('button', { name: '绑定' + other })).toBeVisible()
          await page.screenshot({ path: testInfo.outputPath('bound.png'), fullPage: true })
        }
        await page.getByRole('link', { name: skip ? '暂时跳过' : '继续' }).click()
        await expect(page).toHaveURL(mobile ? /\/app\/new\?breed=ragdoll$/ : /\/app$/)
        await page.reload()
        await expect(page.locator('.viewer')).toHaveText(username)
        expect(
          await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
        ).not.toContain(password)
        await test.step('save, reload, sync across tabs and clear all five personal details', () =>
          verifyProfile(page, username, testInfo))
        if (skip) {
          await page.getByRole('link', { name: '个人资料' }).click()
          await page.getByRole('link', { name: '账号安全' }).click()
          await bind()
          await page.getByRole('link', { name: '返回首页' }).click()
        }
        await page.getByRole('button', { name: '退出登录' }).click()
        await expect(page).toHaveURL('/login')
        await page.getByLabel('登录账号').fill(username.toUpperCase())
        await page.getByLabel('密码', { exact: true }).fill(password)
        await page.screenshot({ path: testInfo.outputPath('login.png'), fullPage: true })
        await page.getByRole('button', { name: '登录', exact: true }).click()
        await expect(page).toHaveURL('/')
        await page.getByRole('link', { name: '我的空间' }).click()
        await expect(page.locator('.viewer')).toHaveText(username)
        await page.getByRole('link', { name: '个人资料' }).click()
        await page.getByRole('link', { name: '账号安全' }).click()
        await expect(page.getByText('已验证', { exact: true })).toBeVisible()
        await page.screenshot({ path: testInfo.outputPath('security.png'), fullPage: true })
        await page.getByRole('link', { name: '返回首页' }).click()
        const signOut = page.getByRole('button', { name: '退出登录' })
        await signOut.click()
        const login = page.getByRole('button', { name: '登录', exact: true })
        await page.getByLabel('登录账号').fill(value)
        await page.getByLabel('密码', { exact: true }).fill(password)
        await login.click()
        await expect(page).toHaveURL('/')
        await signOut.click()
        await page.getByRole('button', { name: '验证码登录' }).click()
        if (phone) await page.getByRole('button', { name: '手机号登录' }).click()
        await contact.fill(value)
        const loginCode = await getCode(page, channel, mobile, 'login-captcha')
        await page.reload()
        await expect(contact).toHaveValue(value)
        await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
        await otp.fill(loginCode)
        await login.click()
        await expect(page).toHaveURL('/')
        await page.getByRole('link', { name: '我的空间' }).click()
        await expect(page.locator('.viewer')).toHaveText(username)
        const identifier = page.getByLabel('登录账号')
        const current = page.getByLabel('当前密码', { exact: true })
        const next = page.getByLabel('新密码', { exact: true })
        const confirm = page.getByLabel('确认新密码', { exact: true })
        const recovered = 'After a morning walk by the river'
        const updated = 'Long afternoon by the lakeside'
        async function enterPassword(secret: string) {
          await identifier.fill(username)
          await page.getByLabel('密码', { exact: true }).fill(secret)
          await login.click()
        }
        await test.step('recover using the verified contact, including across refreshes', async () => {
          await signOut.click()
          await identifier.fill(value)
          await page.getByRole('link', { name: '忘记密码？' }).click()
          await expect(contact).toHaveValue(value)
          const code = await getCode(page, channel, mobile, 'reset-password-captcha')
          await page.reload()
          await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
          await otp.fill(code)
          await page.getByRole('button', { name: '下一步' }).click()
          await expect(next).toBeVisible()
          await page.reload()
          await next.fill(recovered)
          await confirm.fill(recovered)
          await page.getByRole('button', { name: '确认重置' }).click()
          await expect(page.getByRole('heading', { name: '密码重置成功' })).toBeVisible()
          await expect.poll(() => inbox.get(channel)).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/)
          await page.getByRole('button', { name: '返回登录' }).click()
          await enterPassword(password)
          await expect(page.getByRole('alert')).toContainText('账号或密码有误')
          await enterPassword(recovered)
          await expect(page).toHaveURL('/')
        })
        await test.step('replace, cancel an unlink, then unlink the final contact', async () => {
          await page.getByRole('link', { name: '账号安全' }).click()
          await page.getByRole('button', { name: '换绑' + method }).click()
          await contact.fill(phone ? '13700137000' : 'another_' + value)
          const code = await getCode(page, channel, mobile, 'binding-captcha')
          await otp.fill(code)
          await current.fill(recovered)
          await page.getByRole('button', { name: '确认换绑' }).click()
          await expect(page.getByText(method + '已换绑', { exact: true })).toBeVisible()
          const unlink = page.getByRole('button', { name: '解绑' + method })
          await unlink.click()
          await expect(page.getByText(/这是最后一种/)).toBeVisible()
          await page.screenshot({ path: testInfo.outputPath('unlink.png'), fullPage: true })
          await page.getByRole('button', { name: '取消' }).click()
          await unlink.click()
          await current.fill(recovered)
          await page.getByRole('button', { name: '确认解绑' }).click()
          await expect(page.getByText(method + '已解绑', { exact: true })).toBeVisible()
          await page.reload()
          await expect(page.getByText(/未验证联系方式时/)).toBeVisible()
        })
        await test.step('change password without a contact and sign in again', async () => {
          await page.getByRole('button', { name: '修改密码' }).click()
          await current.fill(recovered)
          await next.fill(updated)
          await confirm.fill(updated)
          await page.screenshot({ path: testInfo.outputPath('change.png'), fullPage: true })
          await page.getByRole('button', { name: '确认修改' }).click()
          await expect(page).toHaveURL('/login')
          await expect(page.getByText(/密码已修改/)).toBeVisible()
          await enterPassword(updated)
          await expect(page).toHaveURL('/')
        })
        await test.step('request deletion, keep it pending across logins, then withdraw it', async () => {
          await page.getByRole('link', { name: '账号安全' }).click()
          const button = (name: string) => page.getByRole('button', { name, exact: true })
          await button('注销账号').click()
          const confirm = button('确认申请注销')
          await expect(confirm).toBeDisabled()
          await expect(page.getByText('30 天内可以撤销')).toBeVisible()
          await page.screenshot({ path: testInfo.outputPath('deletion.png'), fullPage: true })
          await current.fill('wrong-password')
          await page.getByRole('checkbox').check()
          await confirm.click()
          await expect(page.getByRole('alert')).toContainText('当前密码有误')
          await current.fill(updated)
          await confirm.click()
          await expect(page).toHaveURL('/login')
          await expect(page.getByText(/注销申请已提交/)).toBeVisible()
          await page.screenshot({ path: testInfo.outputPath('submitted.png'), fullPage: true })
          await enterPassword(updated)
          const pending = page.getByRole('heading', { name: '账号注销中' })
          await expect(pending).toBeVisible()
          const deadline = await page.locator('time').getAttribute('datetime')
          expect(Date.parse(deadline!) - Date.now()).toBeGreaterThan(29 * 86_400_000)
          await page.goto('/account/profile')
          await expect(pending).toBeVisible()
          await expect(page.getByLabel('昵称')).toHaveCount(0)
          await button('保留申请并退出登录').click()
          await expect(page).toHaveURL('/login')
          await enterPassword(updated)
          await expect(pending).toBeVisible()
          await page.reload()
          await expect(pending).toBeVisible()
          await expect(page.locator('time')).toHaveAttribute('datetime', deadline!)
          await page.screenshot({ path: testInfo.outputPath('pending.png'), fullPage: true })
          await button('撤销注销').click()
          await expect(page).toHaveURL('/account/security')
          await expect(page.getByRole('status')).toContainText('已撤销注销')
          await page.getByRole('link', { name: '个人资料' }).click()
          await expect(page.getByLabel('昵称')).toBeVisible()
        })
      })
    })
  }
