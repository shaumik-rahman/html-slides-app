import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome', // the browser on the smart board, not Playwright's own build
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: { command: 'npm run build && npm run preview', port: 4173, reuseExistingServer: true },
})
