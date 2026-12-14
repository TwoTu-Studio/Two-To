import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5174'

export default defineConfig({
  testDir: './tests/e2e',
  use: { baseURL },
  webServer: {
    command: 'npm run dev -- --port 5174 --strictPort',
    url: baseURL,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true } },
  ],
})
