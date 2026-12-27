import { expect, test, type Page, type Route } from '@playwright/test'

import { mockRegistration, confirmPuzzle } from './registration'

test.beforeEach(async ({ page }) => {
  await page.route('/api/v1/profile/detail', (r) => reply(r, { nickname: null }))
})

function reply(route: Route, data: unknown) {
  return route.fulfill({ json: { code: '00000', data, message: '操作成功', logId: 'match-test' } })
}
const viewer = { email: 'match@example.org', id: 42 }
const emptyDiary = { list: [], pageSize: 10, pageNum: 1, total: 0 }

async function complete(page: Page, values: string[]) {
  for (const [index, value] of values.entries()) {
    const next = page.getByRole('button', { name: index === 7 ? '查看匹配报告' : '下一题' })
    await expect(next).toBeDisabled()
    await page.getByRole('radio', { name: new RegExp('^' + value) }).check()
    await next.click()
  }
  await expect(page.getByRole('heading', { name: '你的匹配报告' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
}

test('guests can finish from the home page, compare breeds, then choose when to create the real profile', async ({
  page,
}) => {
  const writes: unknown[] = []
  let pet: unknown = null
  await mockRegistration(page)
  await page.route('/api/v1/auth/register', (r) => reply(r, viewer))
  await page.route('/api/v1/pet/detail', (r) => reply(r, pet))
  await page.route('/api/v1/pet/create', (r) => {
    const payload = r.request().postDataJSON()
    writes.push(payload)
    pet = { ...payload, id: 12 }
    return reply(r, pet)
  })
  await page.route('/api/v1/growth/list', (r) => reply(r, emptyDiary))
  await page.goto('/')
  await page.getByRole('link', { name: /我还没养宠/ }).click()
  await complete(page, [
    '猫咪',
    '各自自在',
    '每天有固定',
    '希望家里安静',
    '希望日常打理',
    '还要商量',
    '两部分都有安排',
    '有确定的照护人',
  ])
  await expect(page.getByRole('heading', { name: '英国短毛猫' })).toBeVisible()
  await expect(page.getByText(/和房东/)).toBeVisible()
  await page.getByRole('button', { name: '布偶猫' }).click()
  await expect(page.getByRole('heading', { name: '布偶猫' })).toBeVisible()
  await page.getByRole('button', { name: '选为意向猫咪' }).click()
  await page.reload()
  await expect(page.getByRole('link', { name: '已养宠，直接建档' })).toHaveAttribute(
    'href',
    '/register?next=profile&breed=ragdoll',
  )
  await expect(page.getByRole('button', { name: '已选为意向' })).toBeVisible()
  await expect(page.getByText(/你的意向是布偶猫/)).toBeVisible()
  await page.getByRole('link', { name: '回到首页' }).click()
  await expect(page.getByText(/查看匹配报告/)).toBeVisible()
  await page.getByRole('link', { name: /我已经养宠/ }).click()
  await page.getByText('去登录').click()
  await expect(page).toHaveURL(/login\?next=profile&breed=ragdoll$/)
  await page.getByText('立即注册').click()
  await expect(page.getByRole('heading', { name: '创建账号' })).toBeVisible()
  await page.getByLabel('用户名').fill('test_user')
  await page.getByRole('checkbox').check()
  await page.getByLabel('密码', { exact: true }).fill('match-password-123')
  await page.getByLabel('确认密码', { exact: true }).fill('match-password-123')
  await page.getByRole('button', { name: '注册', exact: true }).click()
  await confirmPuzzle(page)
  await expect(page.getByLabel('品种')).toHaveValue('布偶猫')
  await expect(page.getByRole('radio', { name: '猫咪' })).toBeChecked()
  expect(writes).toEqual([])
  await page.getByText('狗狗', { exact: true }).click()
  await expect(page.getByLabel('品种')).toHaveValue('')
  await page.getByLabel('品种').fill(' 金毛寻回犬 ')
  await page.getByLabel('它叫什么名字？').fill('毛球')
  await page.getByRole('button', { name: '创建档案' }).click()
  await expect(page.getByText('狗狗 · 金毛寻回犬')).toBeVisible()
  expect(writes).toEqual([
    { species: 'dog', petName: '毛球', breed: '金毛寻回犬', arrivalDate: null },
  ])
})

test('the demo links to the quiz, progress survives reload, edits change the question and the result', async ({
  page,
}) => {
  await page.goto('/demo')
  await page.getByRole('link', { name: '养宠测评' }).click()
  await page.getByRole('radio', { name: /猫咪/ }).check()
  await page.getByRole('button', { name: '下一题' }).click()
  await page.reload()
  await expect(page.getByText('第 2 / 8 题')).toBeVisible()
  await page.getByRole('button', { name: '上一题' }).click()
  await expect(page.getByRole('radio', { name: /猫咪/ })).toBeChecked()
  await page.getByRole('radio', { name: /狗狗/ }).check()
  await page.getByRole('button', { name: '下一题' }).click()
  for (const choice of [
    '热热闹闹',
    '每天能陪',
    '能一起充分',
    '希望日常',
    '已经确认',
    '两部分都有安排',
    '有确定的照护人',
  ]) {
    await page.getByRole('radio', { name: new RegExp('^' + choice) }).check()
    await page.getByRole('button', { name: /下一题|查看匹配报告/ }).click()
  }
  await expect(page.getByRole('heading', { name: '拉布拉多寻回犬' })).toBeVisible()
  await page.getByText('回看和修改答案').click()
  await page.getByRole('button', { name: /你更想和谁/ }).click()
  await page.getByRole('radio', { name: /猫咪/ }).check()
  await page.getByRole('button', { name: '下一题' }).click()
  await page.getByRole('radio', { name: /不介意它/ }).check()
  await page.getByRole('button', { name: '更新报告' }).click()
  await expect(page.getByRole('heading', { name: '暹罗猫' })).toBeVisible()
  await page.getByRole('button', { name: '重新测评' }).click()
  await expect(page.getByRole('button', { name: '下一题' })).toBeDisabled()
  await page.reload()
  await expect(page.getByText('第 1 / 8 题')).toBeVisible()
})

test('signed-in users without a pet can take the quiz and go straight to an editable profile', async ({
  page,
}) => {
  await page.route('/api/v1/auth/current', (r) => reply(r, viewer))
  await page.route('/api/v1/pet/detail', (r) => reply(r, null))
  await page.goto('/')
  await page.getByRole('link', { name: /我还没养宠/ }).click()
  await complete(page, [
    '还没想好',
    '安静地黏',
    '每天有固定',
    '更适合在家',
    '愿意花时间',
    '已经确认',
    '两部分都有安排',
    '有确定的照护人',
  ])
  await expect(page.getByRole('heading', { name: '布偶猫' })).toBeVisible()
  await page.getByRole('button', { name: '选为意向猫咪' }).click()
  await page.getByRole('link', { name: /我已接它回家/ }).click()
  await expect(page.getByLabel('品种')).toHaveValue('布偶猫')
  await page.getByText('返回选择').click()
  await expect(page.getByText(/查看匹配报告/)).toBeVisible()
})

test('owners can bypass the quiz and existing pets cannot be replaced by a recommendation', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('link', { name: /我已经养宠/ }).click()
  await expect(page).toHaveURL(/register\?next=profile$/)
  await page.route('/api/v1/auth/current', (r) => reply(r, viewer))
  await page.route('/api/v1/pet/detail', (r) =>
    reply(r, { id: 12, petName: '团子', species: 'cat', arrivalDate: null }),
  )
  await page.route('/api/v1/growth/list', (r) => reply(r, emptyDiary))
  for (const url of ['/', '/app/new?breed=whippet']) {
    await page.goto(url)
    if (url === '/') await page.getByRole('link', { name: '我的空间' }).click()
    await expect(page.getByRole('heading', { name: '团子' })).toBeVisible()
    await expect(page).toHaveURL(/\/app$/)
  }
  await page.getByRole('link', { name: '养宠测评' }).click()
  await expect(page.getByText('第 1 / 8 题')).toBeVisible()
  await expect(page.getByText('已养宠，直接建档')).toHaveCount(0)
})
