import { defineConfig, devices } from '@playwright/test'

const baseURL = process.env.PROD_UI_BASE_URL ?? 'https://kietdt99.github.io/shopee-lin/'
const productionOrigin = new URL(baseURL).origin

export default defineConfig({
  testDir: './tests/prod-smoke',
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? 'test-results/prod-smoke',
  fullyParallel: false,
  forbidOnly: true,
  retries: 1,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'production-desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
    {
      name: 'production-mobile-390',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
    },
  ],
  metadata: { productionOrigin },
})
