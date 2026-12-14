import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5174'
const apiURL = 'http://127.0.0.1:8001'

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  webServer: [
    {
      command:
        'uv run --directory ../backend --locked uvicorn app.main:app --host 127.0.0.1 --port 8001',
      url: `${apiURL}/openapi.json`,
      env: { TWO_TO_APP_NAME: 'Two-To E2E' },
    },
    {
      command: 'npm run dev -- --mode e2e --port 5174 --strictPort',
      url: baseURL,
      env: { API_PROXY_TARGET: apiURL },
    },
  ],
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true } },
  ],
})
