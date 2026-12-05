import { expect, mockSupabase, signIn, test, type MockCycle, type MockOrder } from '../e2e/fixtures'
import { installProductionNetworkGuard } from './network-guard'

const productionBaseURL = process.env.PROD_UI_BASE_URL ?? 'https://kietdt99.github.io/shopee-lin/'
const supabaseOrigin = process.env.VITE_SUPABASE_URL ? new URL(process.env.VITE_SUPABASE_URL).origin : ''

if (!supabaseOrigin || supabaseOrigin === new URL(productionBaseURL).origin) {
  throw new Error('Production UI Smoke requires VITE_SUPABASE_URL to identify the API origin for interception. Production credentials and data are never used.')
}

const cycle: MockCycle = {
  id: 'prod-smoke-cycle-2026-12',
  label: '12.2026',
  starts_on: '2026-11-21',
  ends_on: '2026-12-20',
  opening_balance: 0,
  status: 'open',
}

const orders: MockOrder[] = [
  { id: 'prod-smoke-order-1', description: 'Smoke test order Alpha', placed_at: '2026-11-25', amount: 125000, status: 'unpaid', billing_cycle_id: cycle.id },
  { id: 'prod-smoke-order-2', description: 'Smoke test order Beta', placed_at: '2026-11-27', amount: 245000, status: 'unpaid', billing_cycle_id: cycle.id },
]

test('deployed production UI loads without horizontal overflow', async ({ page, expectNoHorizontalOverflow }) => {
  await installProductionNetworkGuard(page, new URL(productionBaseURL).origin)
  await page.goto('./')
  await expect.poll(() => page.title()).not.toBe('')
  await expect(page.getByLabel('Email')).toBeVisible()
  await expectNoHorizontalOverflow()
})

test('Admin can inspect, filter, sort and fill Add Order without writing production data', async ({ page, expectNoHorizontalOverflow }) => {
  // Register the guard first. The later Supabase mock route handles only the
  // configured API origin; every other external origin is blocked.
  const guard = await installProductionNetworkGuard(page, new URL(productionBaseURL).origin)
  const mock = await mockSupabase(page, 'admin', { orders, cycles: [cycle] }, { additionalOrigins: [supabaseOrigin] })
  await page.goto('./')

  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Đơn Hàng', exact: true }).click()
  const rows = page.locator('.order-row')
  await expect(rows).toHaveCount(2)
  await expectNoHorizontalOverflow()

  await page.locator('.status-filter-select > summary').click()
  await page.getByRole('checkbox', { name: 'Chọn Tất Cả Trạng Thái' }).uncheck()
  await page.getByRole('checkbox', { name: 'Chưa Thanh Toán', exact: true }).check()
  await page.getByRole('button', { name: 'Áp Dụng Bộ Lọc' }).click()
  await expect(rows).toHaveCount(2)

  const search = page.getByLabel('Tìm Kiếm Đơn Hàng')
  await search.fill('Alpha')
  await search.press('Enter')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Smoke test order Alpha')
  await search.fill('')
  await search.press('Enter')
  await expect(rows).toHaveCount(2)

  if ((page.viewportSize()?.width ?? 0) <= 600) {
    await page.getByLabel('Sắp Xếp', { exact: true }).selectOption('amount')
  } else {
    await page.getByRole('button', { name: /Sắp Xếp Theo Số Tiền/ }).click()
  }
  await expect(rows.first()).toContainText('Smoke test order Alpha')

  await page.getByRole('button', { name: 'Thêm Đơn Hàng', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm Đơn Hàng' })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel('Mô Tả Đơn Hàng').fill('Synthetic production smoke order — do not save')
  await dialog.getByLabel('Ngày Giao').fill('2026-12-01')
  await dialog.getByLabel('Số Tiền (VND)').fill('123456')
  await expect(dialog.getByRole('button', { name: 'Lưu Đơn Hàng' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()
  await expect(dialog).toHaveCount(0)

  const writes = mock.requests.filter((request) =>
    ['/auth/v1/', '/rest/v1/', '/functions/v1/', '/storage/v1/'].some((prefix) => request.path.startsWith(prefix))
    && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
    && !(request.path === '/auth/v1/token' && request.method === 'POST'),
  )
  expect(writes, 'Production UI Smoke must never write to Supabase').toEqual([])
  expect(guard.blockedExternalRequests, 'Unexpected third-party network requests were blocked').toEqual([])
  expect(mock.orders).toHaveLength(2)
})
