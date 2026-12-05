import { expect, type Page } from '@playwright/test'

/** Supports the current nested navigation and the direct-navigation candidate. */
export async function openViewerTab(page: Page, label: 'Đơn Hàng' | 'Trả Góp') {
  const navigation = page.getByRole('navigation', { name: 'Điều hướng' })
  const tab = navigation.getByRole('button', { name: label, exact: true })

  if (!(await tab.isVisible())) {
    const detailsToggle = page.getByText('Xem chi tiết', { exact: true })
    await expect(detailsToggle).toBeVisible()
    await detailsToggle.click()
    await expect(tab).toBeVisible()
  }

  await tab.click()
}
