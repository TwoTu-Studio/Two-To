import { expect, test } from '@playwright/test'

test('the frontend starts and fits the viewport', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', (error) => errors.push(error))

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Two-To' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})
