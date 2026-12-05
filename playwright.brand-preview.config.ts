import { defineConfig, devices } from '@playwright/test'

const origin = 'http://127.0.0.1:4280'

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/lotus-pages-preview.spec.ts',
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR || 'test-results/lotus-pages-preview',
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: { ...devices['Desktop Chrome'], channel: 'chrome', baseURL: origin },
  webServer: {
    command: 'pnpm build && node tests/support/serve-pages-dist.mjs',
    url: `${origin}/shopee-lin/`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_SUPABASE_URL: 'https://playwright-test.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_playwright_test_key',
    },
  },
})
