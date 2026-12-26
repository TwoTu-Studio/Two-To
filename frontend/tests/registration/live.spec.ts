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

for (const mobile of [false, true]) {
  test.describe(mobile ? 'mobile' : 'desktop', () => {
    test.use({
      viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
    })
    test('register with just a username and password', async ({ page }, testInfo) => {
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
      await expect(page).toHaveURL(mobile ? /\/app\/new\?breed=ragdoll$/ : /\/app$/)
      await page.reload()
      await expect(page.locator('.viewer')).toHaveText(username)
      expect(
        await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
      ).not.toContain(password)
      expect(inbox.size).toBe(0)
      await page.getByRole('button', { name: '退出登录' }).click()
      await expect(page).toHaveURL('/login')
      await page.getByLabel('登录账号').fill(username.toUpperCase())
      await page.getByLabel('密码', { exact: true }).fill(password)
      await page.screenshot({ path: testInfo.outputPath('login.png'), fullPage: true })
      await page.getByRole('button', { name: '登录', exact: true }).click()
      await expect(page).toHaveURL('/')
      await page.getByRole('link', { name: '我的空间' }).click()
      await expect(page.locator('.viewer')).toHaveText(username)
    })
  })
}
