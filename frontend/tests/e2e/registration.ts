import { type Page, type Route } from '@playwright/test'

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
  await page.route('/api/v1/auth/registration-settings', (r) =>
    respond(r, { agreementVersion: 'test-v1' }),
  )
}

export async function confirmPuzzle(page: Page) {
  const slider = page.getByRole('slider')
  await slider.press('End')
  await slider.press('ArrowLeft')
  await slider.press('Enter')
}
