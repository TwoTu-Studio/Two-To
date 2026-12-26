import { expect, test, type Page } from '@playwright/test'
import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { once } from 'node:events'
import type { Readable, Writable } from 'node:stream'
import { createInterface } from 'node:readline'
import { randomUUID } from 'node:crypto'

let backend: ChildProcessByStdio<Writable, Readable, null>
const answers = new Map<string, number>()
const inbox = new Map<string, string>()
const appName = 'Two-To Test ' + randomUUID()

test.beforeAll(async ({ request }) => {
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

test.afterAll(async () => {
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

for (const mobile of [false, true])
  for (const phone of [false, true]) {
    const channel = phone ? 'sms' : 'email'
    test.describe((mobile ? 'mobile' : 'desktop') + ' ' + channel, () => {
      test.use({
        viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
        isMobile: mobile,
        hasTouch: mobile,
      })
      test('signup, optional verification and login by username and bound contact', async ({
        page,
      }, testInfo) => {
        inbox.clear()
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
        await page.screenshot({ path: testInfo.outputPath('guide.png'), fullPage: true })
        expect(inbox.size).toBe(0)
        if (!skip) await bind()
        await page.getByRole('link', { name: skip ? '暂时跳过' : '继续' }).click()
        await expect(page).toHaveURL(mobile ? /\/app\/new\?breed=ragdoll$/ : /\/app$/)
        await page.reload()
        await expect(page.locator('.viewer')).toHaveText(username)
        expect(
          await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
        ).not.toContain(password)
        if (skip) {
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
      })
    })
  }
