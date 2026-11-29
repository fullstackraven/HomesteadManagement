import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 2,
  use: {
    baseURL: 'http://localhost:4173/HomesteadManagement/',
    launchOptions: { executablePath: process.env.HOMESTEAD_CHROMIUM },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --host localhost --port 4173 --strictPort',
    url: 'http://localhost:4173/HomesteadManagement/',
    reuseExistingServer: !process.env.CI,
  },
})
