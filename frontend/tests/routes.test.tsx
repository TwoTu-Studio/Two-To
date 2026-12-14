import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import { AppRoutes } from '@/routes'

test('the root route renders without a backend', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={['/']}>
      <AppRoutes />
    </MemoryRouter>,
  )

  expect(html).toContain('Two-To')
})
