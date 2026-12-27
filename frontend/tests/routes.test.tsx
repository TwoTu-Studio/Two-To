import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { expect, test } from 'vitest'
import { routes } from '@/routes'

function render(route: string) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [route] })} />
    </QueryClientProvider>,
  )
}

test('public pages render without a backend', () => {
  const login = render('/login')
  expect(login).toContain('欢迎回来')
  expect(login).toContain('current-password')
  expect(login).toContain('验证码登录')
  expect(login).toContain('用户名 / 手机号 / 邮箱')
  expect(login).toContain('/register')
  expect(login).toContain('/forgot-password')
  const reset = render('/forgot-password')
  expect(reset).toContain('找回密码')
  expect(reset).toContain('邮箱找回')
  expect(reset).toContain('手机号找回')
  expect(reset).toContain('获取验证码')
  expect(reset).not.toContain('new-password')
  const register = render('/register')
  expect(register).toContain('用户名')
  expect(register).toContain('确认密码')
  expect(register).not.toContain('获取验证码')
  expect(register).toContain('new-password')
  expect(render('/demo')).toContain('纸箱')
  expect(render('/system/health')).toContain('正在检查连接')
})

test('no diary or account information while opening a protected page', () => {
  const html = render('/app')
  expect(html).toContain('正在打开你的空间')
  expect(html).not.toContain('奶糖')
})
