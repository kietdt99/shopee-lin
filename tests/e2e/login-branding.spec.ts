import { test, expect, mockSupabase } from './fixtures'

test('hosted login shows Sen Vuon ShopeeLin branding without the obsolete personal intro', async ({ page }) => {
  await mockSupabase(page, 'viewer')
  const configuredPort = Number(process.env.PLAYWRIGHT_PORT_BASE) || 4173
  await page.goto(`http://127.0.0.1:${configuredPort + 1}/`)

  await expect(page).toHaveTitle('ShopeeLin')
  await expect(page.locator('.shopeelin-brand__mark')).toBeVisible()
  await expect(page.locator('.shopeelin-brand__mark')).toHaveAttribute('src', /shopeelin-lotus\.svg$/)
  const wordmark = page.locator('.login-brand .shopeelin-brand__wordmark')
  await expect(wordmark).toHaveText('ShopeeLin')
  const wordmarkBox = await wordmark.boundingBox()
  expect(wordmarkBox).not.toBeNull()
  expect(wordmarkBox!.height, 'ShopeeLin should stay on one line above its underline').toBeLessThan(32)
  await expect.soft(page.getByRole('heading', { name: 'Bé Lin', exact: true })).toHaveCount(0)
  await expect.soft(page.getByText('Đăng nhập bằng email và mật khẩu.', { exact: true })).toHaveCount(0)

  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Mật Khẩu' })).toBeVisible()
})
