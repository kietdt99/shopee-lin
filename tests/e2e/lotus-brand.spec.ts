import { expect, mockSupabase, signIn, test } from './fixtures'

test('login uses the exact ShopeeLin browser title and fits narrow viewports', async ({ page, expectNoHorizontalOverflow }) => {
  await mockSupabase(page, 'viewer')
  const configuredPort = Number(process.env.PLAYWRIGHT_PORT_BASE) || 4173
  await page.goto(`http://127.0.0.1:${configuredPort + 1}/`)
  await expect(page).toHaveTitle('ShopeeLin')
  await expect(page.getByRole('heading', { name: 'ShopeeLin' })).toBeVisible()
  const loginMark = page.locator('.login-brand img.brand-mark')
  await expect(loginMark).toBeVisible()
  await expect.poll(() => loginMark.evaluate((image: HTMLImageElement) => image.naturalWidth > 0 && image.complete)).toBe(true)

  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    await expectNoHorizontalOverflow()
  }
})

for (const role of ['admin', 'viewer'] as const) {
  test(`${role} sees a loaded, accessible ShopeeLin lotus brand and can return to Overview by keyboard`, async ({ page, expectNoHorizontalOverflow }) => {
    await mockSupabase(page, role)
    await page.goto('/')
    await signIn(page, role)
    await expect(page).toHaveTitle('ShopeeLin')

    const brand = page.getByRole('button', { name: 'ShopeeLin', exact: true })
    const mark = brand.locator('img.brand-mark')
    await expect(brand).toBeVisible()
    await expect(mark).toBeVisible()
    await expect.poll(() => mark.evaluate((image: HTMLImageElement) => image.naturalWidth > 0 && image.complete)).toBe(true)

    for (const width of [320, 390, 1366]) {
      await page.setViewportSize({ width, height: 844 })
      await expectNoHorizontalOverflow()
      await expect(brand).toBeVisible()
    }

    await page.getByRole('button', { name: 'Đơn Hàng', exact: true }).click()
    const firstControlAfterBrand = role === 'admin'
      ? page.getByRole('button', { name: 'Tổng Quan', exact: true })
      : page.locator('.viewer-account-control summary')
    await firstControlAfterBrand.focus()
    await page.keyboard.press('Shift+Tab')
    await expect(brand).toBeFocused()
    await expect.poll(() => brand.evaluate((button) => button.matches(':focus-visible'))).toBe(true)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: 'Tổng Quan', exact: true })).toHaveClass(/active/)
  })
}

test('initial authenticated loading remains observable while mocked data is delayed', async ({ page }) => {
  await mockSupabase(page, 'viewer', { responseDelays: { orders: 700 } })
  await page.goto('/')
  await page.getByTestId('local-login-tester').click()
  await expect(page.getByRole('status', { name: 'Đang tải ShopeeLin' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'ShopeeLin', exact: true })).toBeVisible()
})
