import { expect, type Page, type Route } from '@playwright/test'

export function respond(
  route: Route,
  data: unknown,
  status = 200,
  code = '00000',
  message = '操作成功',
) {
  return route.fulfill({ status, json: { code, message, data, logId: 'registration-log' } })
}

export async function mockPuzzle(page: Page, path: string) {
  const image =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  let sequence = 0
  await page.route(path, (r) =>
    respond(r, {
      captchaId: String(++sequence).padStart(32, '0'),
      background: image,
      piece: image,
      width: 320,
      height: 160,
      pieceSize: 56,
      pieceY: 20,
      expiresIn: 120,
    }),
  )
}

export async function mockRegistration(page: Page) {
  await mockPuzzle(page, '/api/v1/auth/registration-captcha')
  await page.route('/api/v1/auth/send-registration-code', (r) =>
    respond(r, { expiresIn: 300, resendAfter: 60 }),
  )
  await page.route('/api/v1/auth/verify-registration-code', (r) =>
    respond(r, { stage: 'verified', expiresIn: 600, resendAfter: 0, agreementVersion: 'test-v1' }),
  )
}

export async function confirmPuzzle(page: Page) {
  const slider = page.getByRole('slider')
  await slider.press('End')
  await slider.press('ArrowLeft')
  await slider.press('Enter')
}

export async function verifyEmail(page: Page, email: string) {
  await mockRegistration(page)
  await page.getByLabel('邮箱地址').fill(email)
  await page.getByRole('button', { name: '获取验证码' }).click()
  await confirmPuzzle(page)
  await page.getByLabel('邮箱验证码').fill('012345')
  await page.getByRole('button', { name: '下一步' }).click()
  await expect(page.getByRole('heading', { name: '设置密码' })).toBeVisible()
  await page.getByRole('checkbox').check()
}
