import AxeBuilder from '@axe-core/playwright'
import { expect, mockSupabase, signIn, test, type MockInstallmentSummary } from './fixtures'

const plans: MockInstallmentSummary[] = [
  { id: 'v021-plan-partial', name: 'S25 Ultra', total_amount: 21_599_000, total_paid: 3_599_000, payment_qr_image_path: 'viewer/s25-qr.png' },
  { id: 'v021-plan-half', name: 'Laptop', total_amount: 8_000_000, total_paid: 4_000_000, payment_qr_image_path: 'viewer/laptop-qr.png' },
  { id: 'v021-plan-paid', name: 'Headphones', total_amount: 1_000_000, total_paid: 1_000_000, payment_qr_image_path: 'viewer/headphones-qr.png' },
  { id: 'v021-plan-no-qr', name: 'Tablet', total_amount: 2_000_000, total_paid: 0, payment_qr_image_path: null },
]

const cycle = { id: 'v021-cycle', label: '12.2026', starts_on: '2026-11-21', ends_on: '2026-12-20', opening_balance: 0, status: 'open' as const }

test('Viewer installment progress exposes accurate values and payment eligibility', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', { installmentSummary: plans })
  await signIn(page, 'viewer')

  const progress = page.getByRole('progressbar', { name: 'Đã góp' })
  await expect(progress).toHaveCount(4)
  const expected = [
    ['S25 Ultra', '17', '3.599.000 ₫ / 21.599.000 ₫'],
    ['Laptop', '50', '4.000.000 ₫ / 8.000.000 ₫'],
    ['Headphones', '100', '1.000.000 ₫ / 1.000.000 ₫'],
    ['Tablet', '0', '0 ₫ / 2.000.000 ₫'],
  ]
  for (const [name, value, text] of expected) {
    const card = page.locator('.v020-debt-card').filter({ hasText: name })
    const bar = card.getByRole('progressbar', { name: 'Đã góp' })
    await expect(bar).toHaveAttribute('aria-valuemin', '0')
    await expect(bar).toHaveAttribute('aria-valuemax', '100')
    await expect(bar).toHaveAttribute('aria-valuenow', value)
    await expect(bar).toHaveAttribute('aria-valuetext', text)
  }

  const paid = page.locator('.v020-debt-card').filter({ hasText: 'Headphones' })
  await expect(paid.getByRole('button', { name: 'Thanh Toán' })).toHaveCount(0)
  await expect(paid.getByText('Đã góp đủ.')).toBeVisible()
  const noQr = page.locator('.v020-debt-card').filter({ hasText: 'Tablet' })
  await expect(noQr.getByRole('button', { name: 'Thanh Toán' })).toHaveCount(0)
  await expect(noQr.getByText('Admin chưa thiết lập QR cho khoản này.')).toBeVisible()
})

test('Viewer overview has no clipping or overlap across the v0.2.1 viewport matrix', async ({ page, expectNoHorizontalOverflow }, testInfo) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', {
    installmentSummary: plans,
    cycles: [cycle],
    orders: [{ id: 'v021-order', description: 'Synthetic responsive test order', placed_at: '2026-12-01', amount: 25_000, status: 'unpaid', billing_cycle_id: cycle.id }],
  })
  await signIn(page, 'viewer')

  const viewports = [
    { width: 320, height: 568 },
    { width: 384, height: 854 },
    { width: 390, height: 844 },
    { width: 1366, height: 768 },
    { width: 2560, height: 1440 },
  ]
  for (const viewport of viewports) {
    await page.setViewportSize(viewport)
    await expectNoHorizontalOverflow()
    const geometry = await page.locator('.viewer-overview').evaluate((root) => {
      const rect = (element: Element) => {
        const { x, y, width, height, right, bottom } = element.getBoundingClientRect()
        return { x, y, width, height, right, bottom }
      }
      const cards = [...root.querySelectorAll<HTMLElement>('.v020-debt-card')].map(rect)
      const buttons = [...root.querySelectorAll<HTMLElement>('.v020-debt-card__action')].map(rect)
      return { cards, buttons }
    })
    expect(geometry.cards.length).toBeGreaterThanOrEqual(2)
    for (const card of geometry.cards) {
      expect(card.width, `card should fit at ${viewport.width}px`).toBeGreaterThan(0)
      expect(card.x, `card should not extend beyond left edge at ${viewport.width}px`).toBeGreaterThanOrEqual(0)
      expect(card.right, `card should not extend beyond right edge at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width)
    }
    for (const button of geometry.buttons) {
      expect(button.x, `payment action should fit at ${viewport.width}px`).toBeGreaterThanOrEqual(0)
      expect(button.right, `payment action should fit at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width)
    }
    for (let i = 0; i < geometry.cards.length; i += 1) {
      for (let j = i + 1; j < geometry.cards.length; j += 1) {
        const a = geometry.cards[i]
        const b = geometry.cards[j]
        const overlaps = a.x < b.right && a.right > b.x && a.y < b.bottom && a.bottom > b.y
        expect(overlaps, `summary cards ${i} and ${j} overlap at ${viewport.width}x${viewport.height}`).toBe(false)
      }
    }
    await page.screenshot({ path: testInfo.outputPath(`viewer-overview-${viewport.width}x${viewport.height}.png`), fullPage: true })
  }
})

test('Viewer Orders and Installments stay within narrow and desktop layouts', async ({ page, expectNoHorizontalOverflow }, testInfo) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', {
    installmentSummary: plans,
    cycles: [cycle],
    orders: [{ id: 'v021-detail-order', description: 'Synthetic responsive test order', placed_at: '2026-12-01', amount: 25_000, status: 'unpaid', billing_cycle_id: cycle.id }],
  })
  await signIn(page, 'viewer')
  const navigation = page.getByRole('navigation', { name: 'Điều hướng' })
  await expect(navigation.getByRole('button', { name: 'Tổng Quan', exact: true })).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Đơn Hàng', exact: true })).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Trả Góp', exact: true })).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Báo Cáo', exact: true })).toHaveCount(0)
  await expect(page.getByText('Xem chi tiết', { exact: true })).toHaveCount(0)

  const cases = [
    { tab: 'Đơn Hàng', heading: 'Đơn hàng', file: 'orders' },
    { tab: 'Trả Góp', heading: 'Trả Góp', file: 'installments' },
  ] as const
  const viewports = [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]

  for (const item of cases) {
    await navigation.getByRole('button', { name: item.tab, exact: true }).click()
    await expect(page.getByRole('heading', { name: item.heading })).toBeVisible()
    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      await expectNoHorizontalOverflow()
      const panel = page.locator('.main-area > section').first()
      const panelRect = await panel.evaluate((element) => {
        const { x, right, width } = element.getBoundingClientRect()
        return { x, right, width }
      })
      expect(panelRect.width, `${item.tab} panel has width at ${viewport.width}px`).toBeGreaterThan(0)
      expect(panelRect.x, `${item.tab} panel starts inside viewport at ${viewport.width}px`).toBeGreaterThanOrEqual(0)
      expect(panelRect.right, `${item.tab} panel ends inside viewport at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width)
      await page.screenshot({ path: testInfo.outputPath(`viewer-${item.file}-${viewport.width}x${viewport.height}.png`), fullPage: true })
    }
  }
})

test('Viewer Installments passes WCAG 2.1 A/AA scans and exposes no write controls', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', { installmentSummary: plans, cycles: [cycle] })
  await signIn(page, 'viewer')
  const violations: string[] = []
  await page.getByRole('button', { name: 'Trả Góp', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Trả Góp' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Tạo Khoản Trả Góp|Ghi Nhận Góp/ })).toHaveCount(0)
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  violations.push(...result.violations.map((item) => `Trả Góp: ${item.id} — ${item.help}: ${item.nodes.map((node) => node.target.join(' ')).join(', ')}`))
  expect(violations, 'WCAG violations on Viewer Installments').toEqual([])
})

test('Viewer Overview and Orders pass automated WCAG 2.1 A/AA scans', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', {
    installmentSummary: plans,
    cycles: [cycle],
    orders: [{ id: 'v021-axe-order', description: 'Synthetic contrast review order', placed_at: '2026-12-01', amount: 25_000, status: 'unpaid', billing_cycle_id: cycle.id }],
  })
  await signIn(page, 'viewer')

  const findings: string[] = []
  const scan = async (surface: string) => {
    await expect.poll(
      () => page.evaluate(() => document.getAnimations({ subtree: true }).filter(({ playState }) => playState === 'running').length),
      { timeout: 1_000 },
    ).toBe(0)
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    findings.push(...result.violations.map((item) => `${surface}: ${item.id} — ${item.help}: ${item.nodes.map((node) => `${node.target.join(' ')} (${node.failureSummary ?? 'no failure summary'})`).join('; ')}`))
  }

  await expect(page.getByRole('heading', { name: 'Dư nợ Shopee' })).toBeVisible()
  await scan('Viewer Overview')
  await page.getByRole('navigation', { name: 'Điều hướng' }).getByRole('button', { name: 'Đơn Hàng', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Đơn hàng' })).toBeVisible()
  await scan('Viewer Orders')
  expect(findings, 'WCAG 2.1 A/AA violations on refreshed Viewer surfaces').toEqual([])
})

test('Viewer has direct Overview, Orders, and Installments navigation; Reports deep links redirect to Orders', async ({ page }) => {
  await mockSupabase(page, 'viewer', { installmentSummary: plans })
  await page.goto('/?tab=reports')
  await signIn(page, 'viewer')
  await expect(page.getByRole('heading', { name: 'Đơn hàng' })).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.searchParams.get('tab') === 'orders')
  const navigation = page.getByRole('navigation', { name: 'Điều hướng' })
  const overviewTab = navigation.getByRole('button', { name: 'Tổng Quan', exact: true })
  const ordersTab = navigation.getByRole('button', { name: 'Đơn Hàng', exact: true })
  const installmentsTab = navigation.getByRole('button', { name: 'Trả Góp', exact: true })
  await expect(overviewTab).toBeVisible()
  await expect(ordersTab).toBeVisible()
  await expect(installmentsTab).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Đơn Hàng', exact: true })).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Báo Cáo', exact: true })).toHaveCount(0)
  await expect(page.getByText('Xem chi tiết', { exact: true })).toHaveCount(0)

  await overviewTab.click()
  await expect(page.getByRole('heading', { name: 'Dư nợ Shopee' })).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === '/' && !url.searchParams.has('tab'))
  await ordersTab.click()
  await expect(page.getByRole('heading', { name: 'Đơn hàng' })).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.searchParams.get('tab') === 'orders')
  await installmentsTab.click()
  await expect(page.getByRole('heading', { name: 'Trả Góp' })).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.searchParams.get('tab') === 'installments')
  await ordersTab.click()

  // Model a legacy browser-history entry from before Reports was removed.
  await page.evaluate(() => window.history.pushState({ legacyTab: 'reports' }, '', '/?tab=reports'))
  await navigation.getByRole('button', { name: 'Trả Góp', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Trả Góp' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Đơn hàng' })).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.searchParams.get('tab') === 'orders')
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Trả Góp' })).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === '/' && url.searchParams.get('tab') === 'installments')
})

test('Reduced motion removes progress and payment-action transitions', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', { installmentSummary: [plans[0]] })
  await signIn(page, 'viewer')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const card = page.locator('.v020-debt-card').filter({ hasText: 'S25 Ultra' })
  const durations = await card.evaluate((element) => ({
    prefersReducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    progress: getComputedStyle(element.querySelector('.v020-debt-card__progress-track span')!).transitionDuration,
    action: getComputedStyle(element.querySelector('.v020-debt-card__action')!).transitionDuration,
  }))
  expect(durations.progress.split(',').every((duration) => Number.parseFloat(duration) <= 0.00001)).toBe(true)
  expect(durations.action.split(',').every((duration) => Number.parseFloat(duration) <= 0.00001)).toBe(true)
})

test('Viewer direct navigation has visible keyboard focus and 44px touch targets', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', { installmentSummary: [plans[0]], orders: [] })
  await signIn(page, 'viewer')

  const navigation = page.getByRole('navigation', { name: 'Điều hướng' })
  const overviewTab = navigation.getByRole('button', { name: 'Tổng Quan', exact: true })
  const ordersTab = navigation.getByRole('button', { name: 'Đơn Hàng', exact: true })
  const installmentsTab = navigation.getByRole('button', { name: 'Trả Góp', exact: true })
  await expect(overviewTab).toBeVisible()
  await expect(ordersTab).toBeVisible()
  await expect(installmentsTab).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Báo Cáo', exact: true })).toHaveCount(0)
  await expect(page.getByText('Xem chi tiết', { exact: true })).toHaveCount(0)
  await overviewTab.focus()
  await expect(overviewTab).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(ordersTab).toBeFocused()
  await expect.poll(() => ordersTab.evaluate((element) => element.matches(':focus-visible'))).toBe(true)
  await page.keyboard.press('Tab')
  await expect(installmentsTab).toBeFocused()
  await expect.poll(() => installmentsTab.evaluate((element) => element.matches(':focus-visible'))).toBe(true)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Trả Góp' })).toBeVisible()
  await page.keyboard.press('Tab')
  const paymentButton = page.locator('.installment-block').filter({ hasText: 'S25 Ultra' }).getByRole('button', { name: /Thanh Toán · QR/ })
  await expect(paymentButton).toBeFocused()
  await expect.poll(() => paymentButton.evaluate((element) => element.matches(':focus-visible'))).toBe(true)

  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport)
    for (const [name, tab] of [['Tổng Quan', overviewTab], ['Đơn Hàng', ordersTab], ['Trả Góp', installmentsTab]] as const) {
      await expect(tab).toBeVisible()
      const rect = await tab.evaluate((element) => {
        const { width, height } = element.getBoundingClientRect()
        return { width, height }
      })
      expect(rect.width, `${name} navigation width at ${viewport.width}px`).toBeGreaterThanOrEqual(44)
      expect(rect.height, `${name} navigation height at ${viewport.width}px`).toBeGreaterThanOrEqual(44)
    }

    await overviewTab.click()
    await expect(page.getByRole('heading', { name: 'Dư nợ Shopee' })).toBeVisible()
    const geometry = await page.locator('.viewer-overview').evaluate((root) => {
      const selectors = [
        '.v020-debt-card--featured .v020-debt-card__action',
        '.v020-debt-card--installment .v020-debt-card__action',
      ]
      return selectors.map((selector) => {
        const element = root.querySelector<HTMLElement>(selector)
        if (!element) return { selector, missing: true, width: 0, height: 0 }
        const { width, height } = element.getBoundingClientRect()
        return { selector, missing: false, width, height }
      })
    })
    for (const target of geometry) {
      expect(target.missing, `${target.selector} should exist at ${viewport.width}px`).toBe(false)
      expect(target.width, `${target.selector} width at ${viewport.width}px`).toBeGreaterThanOrEqual(44)
      expect(target.height, `${target.selector} height at ${viewport.width}px`).toBeGreaterThanOrEqual(44)
    }
  }
})

test('Admin overview and installment controls remain available after Viewer refresh', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'admin', { installmentSummary: plans })
  await signIn(page, 'admin')
  await expect(page.locator('.v020-debt-card')).toHaveCount(0)
  await expect(page.locator('.balance-card')).toBeVisible()
  await page.getByRole('button', { name: 'Trả Góp', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Tạo Khoản Trả Góp' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ghi Nhận Lần Góp' }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Báo Cáo', exact: true }).click()
  await expect(page.getByRole('button', { name: /Khóa sổ kỳ này|Mở khóa kỳ/ })).toHaveCount(0)
})

test('Admin Reports remain accessible and show selected-cycle totals', async ({ page }) => {
  await mockSupabase(page, 'admin', {
    installmentSummary: plans,
    cycles: [cycle],
    orders: [{ id: 'v021-admin-report-order', description: 'Synthetic Admin report order', placed_at: '2026-12-01', amount: 25_000, status: 'unpaid', billing_cycle_id: cycle.id }],
  })
  await page.goto('/')
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Báo Cáo', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Báo cáo kỳ' })).toBeVisible()
  await expect(page.getByText('Synthetic Admin report order')).toBeVisible()
  await expect(page.locator('.metric').filter({ hasText: 'Đơn phát sinh' }).locator('strong')).toHaveText('25.000 ₫')
})
