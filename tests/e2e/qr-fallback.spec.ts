import { test, expect, mockSupabase, signIn } from './fixtures'

test('Hosted login form rejects an invalid password', async ({ page }) => {
  await mockSupabase(page, 'viewer')
  await page.goto('/')
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Mật Khẩu' })).toBeVisible()
  await page.getByLabel('Email').fill('viewer@example.test')
  await page.getByRole('textbox', { name: 'Mật Khẩu' }).fill('wrong-password')
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page.getByText('Email hoặc mật khẩu chưa đúng.')).toBeVisible()
})

test('Viewer sees the no-QR fallback and cannot open payment without a configured image', async ({ page }) => {
  await mockSupabase(page, 'viewer')
  await page.goto('/')
  await signIn(page, 'viewer')

  const card = page.locator('.v020-debt-card').filter({ hasText: 'Dư nợ Shopee' })
  await expect(card.getByText('Chưa có ảnh QR thanh toán.')).toBeVisible()
  await expect(card.locator('img')).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Thanh Toán' })).toBeDisabled()
  await expect(page.getByRole('dialog', { name: 'Thanh toán' })).toHaveCount(0)
  await expect(page.getByText('Chưa cấu hình tên người nhận')).toHaveCount(0)
  await expect(page.getByText(/Chưa cấu hình số tài khoản/)).toHaveCount(0)
})
