import { defineConfig, devices } from '@playwright/test'

const DEV_SERVER_URL = 'http://localhost:5173'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  timeout: 1_000,
  expect: {
    timeout: 300,
  },
  use: {
    baseURL: DEV_SERVER_URL,
    actionTimeout: 300,
    navigationTimeout: 1_000,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: DEV_SERVER_URL,
    reuseExistingServer: true,
  },
})
