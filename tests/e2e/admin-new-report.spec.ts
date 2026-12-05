import { test, expect, mockSupabase, signIn } from './fixtures'
import type { MockCycle, MockOrder } from './fixtures'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

const newestCycle: MockCycle = {
  id: 'report-cycle-december-2026',
  label: '12.2026',
  starts_on: '2026-11-21',
  ends_on: '2026-12-20',
  opening_balance: 0,
  status: 'open',
}
const olderCycle: MockCycle = {
  id: 'report-cycle-november-2026',
  label: '11.2026',
  starts_on: '2026-10-21',
  ends_on: '2026-11-20',
  opening_balance: 0,
  status: 'open',
}

test('Admin New Report previews current debt, nonzero cycles, active plans, and app link', async ({ page, expectNoHorizontalOverflow }) => {
  const orders: MockOrder[] = [
    { id: 'report-newest-order', description: 'Newest cycle order', placed_at: '2026-12-01', amount: 100_000, status: 'unpaid', billing_cycle_id: newestCycle.id },
    { id: 'report-older-order', description: 'Older cycle order', placed_at: '2026-11-01', amount: 80_000, status: 'unpaid', billing_cycle_id: olderCycle.id },
  ]
  await mockSupabase(page, 'admin', {
    orders,
    allocations: [{ payment_id: 'report-payment', order_id: 'report-newest-order', amount: 20_000 }],
    cycles: [olderCycle, newestCycle],
    installmentSummary: [
      { id: 'report-s25', name: 'Samsung Galaxy S25 Ultra', total_amount: 21_599_000, total_paid: 3_599_000 },
      { id: 'report-headphones', name: 'Headphones', total_amount: 1_000_000, total_paid: 1_000_000 },
    ],
  })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Báo Cáo', exact: true }).click()

  const email = page.locator('.new-report-email')
  await expect(page.getByRole('heading', { name: 'Báo Cáo', exact: true })).toBeVisible()
  await expect(email).toBeVisible()
  await expect(email.locator('.new-report-shopee strong')).toContainText('160.000')
  await expect(email.getByText(/Số liệu đã tải lúc/)).toBeVisible()
  const cycleRows = email.locator('.new-report-cycle-list li')
  await expect(cycleRows).toHaveCount(2)
  await expect(cycleRows.nth(0)).toContainText('12.2026')
  await expect(cycleRows.nth(0)).toContainText('80.000')
  await expect(cycleRows.nth(1)).toContainText('11.2026')
  await expect(cycleRows.nth(1)).toContainText('80.000')
  await expect(email.getByText('Samsung Galaxy S25 Ultra')).toBeVisible()
  await expect(email.getByText('Tổng góp: 21.599.000 ₫')).toBeVisible()
  await expect(email.getByText('Đã góp: 3.599.000 ₫')).toBeVisible()
  await expect(email.getByText('Còn lại: 18.000.000 ₫')).toBeVisible()
  const installmentProgress = email.getByRole('progressbar', { name: 'Đã góp Samsung Galaxy S25 Ultra' })
  await expect(installmentProgress).toHaveAttribute('aria-valuenow', '17')
  await expect(installmentProgress).toHaveAttribute('aria-valuetext', 'Đã góp 3.599.000 ₫ trên tổng 21.599.000 ₫')
  await expect(email.getByText('Headphones')).toHaveCount(0)
  await expect(email.getByRole('link', { name: 'Mở ShopeeLin để xem chi tiết' })).toHaveAttribute('href', /tab=installments/)
  await expect(page.getByRole('button', { name: 'Xuất Excel' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Lưu PDF' })).toHaveCount(0)
  await expectNoHorizontalOverflow()
})

test('Admin can choose report recipients independently and blocks an empty selection', async ({ page }) => {
  const mock = await mockSupabase(page, 'admin', { cycles: [newestCycle], installmentSummary: [] })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Báo Cáo', exact: true }).click()

  const adminToggle = page.getByRole('switch', { name: 'Gửi báo cáo cho Admin' })
  const viewerToggle = page.getByRole('switch', { name: 'Gửi báo cáo cho Viewer, Bé Lin' })
  await expect(adminToggle).toBeChecked()
  await expect(viewerToggle).toBeChecked()
  await expect(page.locator('.new-report-meta')).toContainText('Admin · Bé Lin')

  await viewerToggle.uncheck()
  await expect(page.locator('.new-report-meta')).toContainText('Admin')
  await expect(page.locator('.new-report-meta')).not.toContainText('Bé Lin')
  await adminToggle.uncheck()
  await expect(page.getByText('Chọn ít nhất một người nhận.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Gửi Báo Cáo' })).toBeDisabled()

  await viewerToggle.check()
  await page.getByRole('button', { name: 'Gửi Báo Cáo' }).click()
  const confirmation = page.getByRole('dialog', { name: 'Xác nhận gửi báo cáo' })
  await expect(confirmation).toBeVisible()
  const recipientList = confirmation.getByRole('list', { name: 'Danh sách người nhận' })
  await expect(recipientList.getByRole('listitem')).toHaveCount(1)
  await expect(recipientList).toContainText('Bé Lin')
  await expect(recipientList).not.toContainText('Admin')
  await expect(confirmation.getByText(/Số liệu chốt lúc/)).toBeVisible()
  await confirmation.getByRole('button', { name: 'Hủy' }).click()
  await expect(confirmation).toHaveCount(0)
  expect(mock.requests.some((request) => request.path.includes('send-report') || request.path.includes('send_email'))).toBe(false)
})

test('Admin confirmation lists both default recipients and remains a no-send preview', async ({ page }) => {
  const mock = await mockSupabase(page, 'admin', { cycles: [newestCycle], installmentSummary: [] })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Báo Cáo', exact: true }).click()

  await page.getByRole('button', { name: 'Gửi Báo Cáo' }).click()
  const confirmation = page.getByRole('dialog', { name: 'Xác nhận gửi báo cáo' })
  await expect(confirmation).toBeVisible()
  const recipientList = confirmation.getByRole('list', { name: 'Danh sách người nhận' })
  await expect(recipientList.getByRole('listitem')).toHaveCount(2)
  await expect(recipientList).toContainText('Admin')
  await expect(recipientList).toContainText('Bé Lin')
  await confirmation.getByRole('button', { name: 'Hủy' }).click()
  await expect(confirmation).toHaveCount(0)

  await page.getByRole('button', { name: 'Gửi Báo Cáo' }).click()
  await confirmation.getByRole('button', { name: 'Gửi Báo Cáo' }).click()
  await expect(page.getByRole('dialog', { name: 'Thông Báo' })).toContainText('Báo cáo chưa được gửi.')
  expect(mock.requests.some((request) => request.path.includes('send-report') || request.path.includes('send_email'))).toBe(false)
})

test('Admin report shows explicit empty states when no outstanding debts remain', async ({ page }) => {
  await mockSupabase(page, 'admin', {
    orders: [],
    cycles: [],
    installmentSummary: [{ id: 'report-paid-plan', name: 'Paid plan', total_amount: 500_000, total_paid: 500_000 }],
  })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Báo Cáo', exact: true }).click()

  const email = page.locator('.new-report-email')
  await expect(email.locator('.new-report-shopee strong')).toContainText('0 ₫')
  await expect(email.getByText('Hiện không còn kỳ Shopee nào có dư nợ.')).toBeVisible()
  await expect(email.getByText('Hiện không còn khoản trả góp nào có dư nợ.')).toBeVisible()
  await expect(email.getByText('Paid plan')).toHaveCount(0)
})
