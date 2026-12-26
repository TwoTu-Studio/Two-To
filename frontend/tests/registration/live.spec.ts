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

for (const { mobile, phone } of [
  { mobile: false, phone: false },
  { mobile: true, phone: true },
  { mobile: true, phone: false },
  { mobile: false, phone: true },
]) {
  const channel = phone ? 'sms' : 'email'
  test.describe((mobile ? 'mobile ' : 'desktop ') + channel, () => {
    test.use({
      viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    })
    test('register, sign in, recover a forgotten password and sign in again against FastAPI', async ({
      page,
    }, testInfo) => {
      inbox.delete(channel)
      const number = mobile ? '13800138000' : '13900139000'
      const contact = phone
        ? mobile
          ? '+86 138-0013-8000'
          : number
        : 'browser-' + randomUUID().slice(0, 8) + '@example.org'
      const password = 'The two of us and a cat'
      const input = page.getByLabel(phone ? '手机号码' : '邮箱地址')
      const reg = mobile ? '/register?next=profile&breed=ragdoll' : '/register'
      async function screenshot(stage: string) {
        await expect(page.locator('.auth-story img')).toHaveJSProperty('complete', true)
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBeTruthy()
        await page.screenshot({ path: testInfo.outputPath(stage + '.png'), fullPage: true })
      }
      await page.goto(reg)
      if (phone) await page.getByRole('button', { name: '手机号注册' }).click()
      await screenshot('entry')
      await input.fill(contact)
      if (phone) await expect(input).toHaveValue(number)
      await screenshot('contact')
      const challenge = page.waitForResponse('/api/v1/auth/registration-captcha')
      await page.getByRole('button', { name: '获取验证码' }).click()
      const payload = (await (await challenge).json()).data
      await expect(page.getByRole('slider')).toBeVisible()
      await screenshot('puzzle')
      await expect.poll(() => answers.has(payload.captchaId)).toBe(true)
      await slide(page, answers.get(payload.captchaId)!, payload.width - payload.pieceSize, mobile)
      const otp = page.getByLabel(phone ? '短信验证码' : '邮箱验证码')
      await expect(otp).toBeVisible()
      await expect.poll(() => inbox.has(channel)).toBeTruthy()
      const code = inbox.get(channel)!
      await page.reload()
      await expect(otp).toBeVisible()
      await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
      await screenshot('code')
      await otp.fill(code === '000000' ? '000001' : '000000')
      await page.getByRole('button', { name: '下一步' }).click()
      await expect(page.getByRole('alert')).toContainText('不正确')
      await otp.fill(code)
      await page.getByRole('button', { name: '下一步' }).click()
      await expect(page.getByRole('heading', { name: '设置密码' })).toBeVisible()
      await page.reload()
      await expect(page.getByRole('heading', { name: '设置密码' })).toBeVisible()
      await screenshot('set-password')
      await page.getByLabel('密码', { exact: true }).fill(password)
      await page.getByLabel('确认密码', { exact: true }).fill(password)
      const submit = page.getByRole('button', { name: '注册', exact: true })
      await submit.click()
      await expect(page.getByRole('alert')).toContainText('协议')
      await page.getByRole('button', { name: '《隐私政策》' }).click()
      await expect(page.getByRole('dialog')).toContainText('注册')
      await screenshot('agreement')
      await page.keyboard.press('Escape')
      await page.getByRole('checkbox').check()
      await expect(page.getByLabel('密码', { exact: true })).toHaveValue(password)
      const storage = await page.evaluate(() => ({
        local: { ...localStorage },
        session: { ...sessionStorage },
      }))
      expect(storage.local).toEqual({})
      expect(Object.keys(storage.session)).toEqual(['two-to.registration'])
      expect(JSON.parse(storage.session['two-to.registration'])).toEqual({
        channel: phone ? 'phone' : 'email',
        value: phone ? number : contact,
        until: expect.any(Number),
      })
      await submit.click()
      await expect(page).toHaveURL(mobile ? /\/app\/new\?breed=ragdoll$/ : /\/app$/)
      if (mobile) await expect(page.getByLabel('品种')).toHaveValue('布偶猫')
      const viewer = page.locator('.viewer')
      await expect(viewer).toBeVisible()
      await expect(viewer).toHaveText(
        phone ? '+86' + number.slice(0, 3) + '****' + number.slice(-4) : contact,
      )
      await expect(page.locator('.space-header')).toBeVisible()
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true)
      await page.screenshot({ path: testInfo.outputPath('space.png') })
      expect(await page.evaluate(() => sessionStorage.getItem('two-to.registration'))).toBeNull()
      await page.reload()
      await page.getByRole('button', { name: '退出登录' }).click()
      await expect(page).toHaveURL(/\/login$/)
      const login = page.getByRole('button', { name: '登录', exact: true })
      const passwordField = page.getByLabel('密码', { exact: true })
      async function finishLoginPuzzle(purpose: 'password' | 'code') {
        const challenge = page.waitForResponse('/api/v1/auth/login-captcha')
        if (purpose === 'password') await login.click()
        else await page.getByRole('button', { name: '获取验证码' }).click()
        const response = await challenge
        expect(response.request().postDataJSON().purpose).toBe(purpose)
        const data = (await response.json()).data
        await expect(page.getByRole('slider')).toBeVisible()
        await screenshot('login-puzzle-' + purpose)
        await expect.poll(() => answers.has(data.captchaId)).toBe(true)
        await slide(page, answers.get(data.captchaId)!, data.width - data.pieceSize, mobile)
      }
      async function checkLoggedIn() {
        await expect(page).toHaveURL('/')
        await expect(page.getByRole('link', { name: '我的空间' })).toBeVisible()
        await page.reload()
        await page.getByRole('link', { name: '我的空间' }).click()
        await expect(viewer).toHaveText(
          phone ? '+86' + number.slice(0, 3) + '****' + number.slice(-4) : contact,
        )
        await page.getByRole('button', { name: '退出登录' }).click()
        await expect(page.getByRole('heading', { name: '欢迎回来' })).toBeVisible()
      }

      if (phone) await page.getByRole('button', { name: '手机号登录' }).click()
      await screenshot('login-password')
      await input.fill(contact)
      if (mobile && phone) {
        for (let attempt = 0; attempt < 3; attempt++) {
          await passwordField.fill('Incorrect sample ' + attempt)
          const rejected = page.waitForResponse('/api/v1/auth/login')
          await login.click()
          expect((await rejected).status()).toBe(401)
          await expect(page.getByRole('alert')).toContainText('账号或密码有误')
        }
        await passwordField.fill(password)
        await finishLoginPuzzle('password')
      } else {
        await passwordField.fill(password)
        await login.click()
      }
      await checkLoggedIn()

      inbox.delete(channel)
      if (phone) await page.getByRole('button', { name: '手机号登录' }).click()
      await page.getByRole('button', { name: '验证码登录' }).click()
      await screenshot('login-code')
      await input.fill(contact)
      await finishLoginPuzzle('code')
      await expect.poll(() => inbox.has(channel)).toBeTruthy()
      await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
      await page.reload()
      await expect(input).toHaveValue(phone ? number : contact)
      await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
      await expect(otp).toHaveValue('')
      await screenshot('login-sent')
      await otp.fill(inbox.get(channel)!)
      await login.click()
      await checkLoggedIn()
      expect(await page.evaluate(() => sessionStorage.getItem('two-to.login'))).toBeNull()

      // Use the same browser for the entire reset. The private test pipe receives
      // the code and then the security notice in place of real email or SMS.
      inbox.delete(channel)
      if (phone) await page.getByRole('button', { name: '手机号登录' }).click()
      await input.fill(contact)
      await passwordField.fill('Never carry this over')
      await page.getByRole('link', { name: '忘记密码？' }).click()
      await expect(page).toHaveURL('/forgot-password')
      await expect(input).toHaveValue(phone ? number : contact)
      await expect(passwordField).toHaveCount(0)
      await screenshot('reset-contact')
      const resetPuzzle = page.waitForResponse('/api/v1/auth/reset-password-captcha')
      await page.getByRole('button', { name: '获取验证码' }).click()
      const resetData = (await (await resetPuzzle).json()).data
      await expect(page.getByRole('slider')).toBeVisible()
      await expect.poll(() => answers.has(resetData.captchaId)).toBe(true)
      await slide(
        page,
        answers.get(resetData.captchaId)!,
        resetData.width - resetData.pieceSize,
        mobile,
      )
      await expect.poll(() => inbox.get(channel)).toMatch(/^\d{6}$/)
      const resetCode = inbox.get(channel)!
      await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
      await page.reload()
      await expect(page.getByRole('button', { name: /秒后重发/ })).toBeDisabled()
      await expect(otp).toHaveValue('')
      await screenshot('reset-sent')
      await otp.fill(resetCode)
      await page.getByRole('button', { name: '下一步' }).click()
      const nextPassword = page.getByLabel('新密码', { exact: true })
      const confirmPassword = page.getByLabel('确认新密码', { exact: true })
      const resetButton = page.getByRole('button', { name: '确认重置' })
      await expect(nextPassword).toBeVisible()
      await page.reload()
      await expect(nextPassword).toHaveValue('')
      await screenshot('reset-password')
      if (!mobile && !phone) {
        await nextPassword.fill(password)
        await confirmPassword.fill(password)
        await resetButton.click()
        await expect(page.getByRole('alert')).toContainText('新密码不能与原密码相同')
        await expect(nextPassword).toHaveValue('')
        await expect(confirmPassword).toHaveValue('')
        await expect(nextPassword).toBeFocused()
      }
      const replacement = 'A bright morning with two cats'
      await nextPassword.fill(replacement)
      await confirmPassword.fill(replacement)
      const stored = await page.evaluate(() => ({
        local: { ...localStorage },
        session: { ...sessionStorage },
      }))
      expect(stored.local).toEqual({})
      expect(Object.keys(stored.session)).toEqual(['two-to.reset'])
      expect(JSON.parse(stored.session['two-to.reset'])).toEqual({
        channel: phone ? 'phone' : 'email',
        value: phone ? number : contact,
        until: expect.any(Number),
      })
      const resetResponse = page.waitForResponse('/api/v1/auth/reset-password')
      await resetButton.click()
      expect((await resetResponse).status()).toBe(200)
      await expect(page.getByRole('heading', { name: '密码重置成功' })).toBeVisible()
      await screenshot('reset-success')
      await expect.poll(() => inbox.get(channel)).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d$/)
      expect((await (await page.request.post('/api/v1/auth/current')).json()).data).toBeNull()
      await page.getByRole('button', { name: '返回登录' }).click()
      await expect(page).toHaveURL('/login')
      await expect(input).toHaveValue(phone ? number : contact)
      await expect(passwordField).toHaveValue('')
      expect(await page.evaluate(() => sessionStorage.getItem('two-to.reset'))).toBeNull()
      if (mobile && phone) {
        await passwordField.fill(password)
        await login.click()
        await expect(page.getByRole('alert')).toContainText('账号或密码有误')
      }
      await passwordField.fill(replacement)
      await login.click()
      await checkLoggedIn()
    })
  })
}
