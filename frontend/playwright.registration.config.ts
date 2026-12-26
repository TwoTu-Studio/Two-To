import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/registration',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5175' },
  webServer: {
    command: 'npm run dev -- --mode e2e --port 5175 --strictPort',
    url: 'http://127.0.0.1:5175',
    env: { API_PROXY_TARGET: 'http://127.0.0.1:8002' },
  },
})
