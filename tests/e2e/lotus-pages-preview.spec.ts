import { expect, test } from '@playwright/test'

test('built GitHub Pages preview serves the SVG favicon at the repository base path', async ({ page, request }) => {
  const origin = 'http://127.0.0.1:4280'
  await page.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
  await page.goto(`${origin}/shopee-lin/`)

  await expect(page).toHaveTitle('ShopeeLin')
  const icon = page.locator('link[rel="icon"]')
  await expect(icon).toHaveAttribute('type', 'image/svg+xml')
  const iconUrl = new URL(await icon.getAttribute('href') ?? '', page.url())
  expect(iconUrl.pathname).toBe('/shopee-lin/favicon.svg')

  const response = await request.get(iconUrl.toString())
  expect(response.status()).toBe(200)
  expect(response.headers()['content-type']).toContain('image/svg+xml')
  expect(await response.text()).toMatch(/<svg\b[^>]*viewBox=["']0 0 16 16["']/)
})
