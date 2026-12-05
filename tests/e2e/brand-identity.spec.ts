import { expect, mockSupabase, signIn, test } from './fixtures'
import type { Locator } from '@playwright/test'

const logoAssetSuffix = '/shopeelin-lotus.svg'

function luminance(hex: string) {
  const channels = hex.match(/[\da-f]{2}/gi)?.map((part) => Number.parseInt(part, 16) / 255) ?? []
  const linear = channels.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrastRatio(foreground: string, background: string) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (values[0] + 0.05) / (values[1] + 0.05)
}

async function expectVisibleLotusLogo(image: Locator) {
  await expect(image).toBeVisible()
  await expect(image).toHaveAttribute('src', new RegExp(`${logoAssetSuffix.replaceAll('/', '\\/')}$`))
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true)
}

async function expectSingleLineWordmark(wordmark: Locator) {
  await expect(wordmark).toHaveText('ShopeeLin')
  const box = await wordmark.boundingBox()
  expect(box, 'wordmark should have a rendered box').not.toBeNull()
  expect(box!.height, 'ShopeeLin should stay on one line above its underline').toBeLessThan(32)
}

test('document title and favicon use the ShopeeLin identity', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('ShopeeLin')

  const icon = page.locator('link[rel="icon"]')
  await expect(icon).toHaveAttribute('href', './favicon.svg')
  const href = await icon.evaluate((element) => (element as HTMLLinkElement).href)
  const response = await page.request.get(href)
  expect(response.ok()).toBe(true)
  expect(response.headers()['content-type']).toContain('image/svg+xml')
  expect(await response.text()).toContain('<svg')
})

for (const role of ['admin', 'viewer'] as const) {
  test(`${role} app header renders the selected Sen Vuon wordmark`, async ({ page }) => {
    await page.goto('/')
    await mockSupabase(page, role)
    await signIn(page, role)

    const brand = page.getByRole('button', { name: 'ShopeeLin', exact: true })
    await expect(brand).toBeVisible()
    const mark = brand.locator('.shopeelin-brand__mark')
    await expectVisibleLotusLogo(mark)
    await expectSingleLineWordmark(brand.locator('.shopeelin-brand__wordmark'))
    await expect(page).toHaveTitle('ShopeeLin')
  })
}

test('login form renders the Sen Vuon logo', async ({ page }) => {
  await mockSupabase(page, 'viewer')
  const configuredPort = Number(process.env.PLAYWRIGHT_PORT_BASE) || 4173
  await page.goto(`http://127.0.0.1:${configuredPort + 1}/`)
  await expect(page.getByLabel('Email')).toBeVisible()
  await expectVisibleLotusLogo(page.locator('.login-brand .shopeelin-brand__mark'))
  await expectSingleLineWordmark(page.locator('.login-brand .shopeelin-brand__wordmark'))
  await expect(page).toHaveTitle('ShopeeLin')
})

test('local account picker also renders the Sen Vuon logo', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Chọn Tài Khoản' })).toBeVisible()
  await expectVisibleLotusLogo(page.locator('.auth-card .login-brand .shopeelin-brand__mark'))
  await expectSingleLineWordmark(page.locator('.auth-card .login-brand .shopeelin-brand__wordmark'))
})

test('loading overlay renders the Sen Vuon logo while app data is pending', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', { responseDelays: { billing_cycles: 2_500 } })
  await signIn(page, 'viewer')
  await page.goto('/?tab=orders')

  await expect(page.getByRole('status', { name: 'Đang tải ShopeeLin' })).toBeVisible()
  await expectVisibleLotusLogo(page.locator('.loading-spinner img'))
  await expect(page.getByRole('heading', { name: 'Đơn hàng' })).toHaveCount(0)
})

test('mint Shopee card and pink installment card are distinct while Admin balance stays orange', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'viewer', {
    installmentSummary: [
      { id: 'brand-plan-partial', name: 'S25 Ultra', total_amount: 21_599_000, total_paid: 3_599_000, payment_qr_image_path: 'viewer/s25-qr.png' },
      { id: 'brand-plan-missing', name: 'Tablet', total_amount: 2_000_000, total_paid: 0, payment_qr_image_path: null },
      { id: 'brand-plan-paid', name: 'Headphones', total_amount: 1_000_000, total_paid: 1_000_000, payment_qr_image_path: null },
    ],
  })
  await signIn(page, 'viewer')

  const featured = page.locator('.v020-debt-card--featured')
  const installment = page.locator('.v020-debt-card--installment').filter({ hasText: 'S25 Ultra' })
  await expect(featured).toBeVisible()
  await expect(installment).toBeVisible()
  const viewerColors = await page.evaluate(() => {
    const featured = document.querySelector<HTMLElement>('.v020-debt-card--featured')!
    const installment = document.querySelector<HTMLElement>('.v020-debt-card--installment')!
    const read = (card: HTMLElement) => {
      const title = card.querySelector<HTMLElement>('.v020-debt-card__title')!
      const support = card.querySelector<HTMLElement>('.v020-debt-card__support')!
      const amount = card.querySelector<HTMLElement>('.v020-debt-card__amount')!
      const action = card.querySelector<HTMLElement>('.v020-debt-card__action')!
      return {
        background: getComputedStyle(card).backgroundImage,
        title: getComputedStyle(title).color,
        support: getComputedStyle(support).color,
        amount: getComputedStyle(amount).color,
        actionText: getComputedStyle(action).color,
        actionBackground: getComputedStyle(action).backgroundColor,
      }
    }
    return { featured: read(featured), installment: read(installment) }
  })
  expect(viewerColors.featured.background).toContain('232, 247, 238')
  expect(viewerColors.installment.background).toContain('255, 245, 248')
  expect(viewerColors.featured.background).not.toBe(viewerColors.installment.background)
  expect(viewerColors.featured.title).not.toBe(viewerColors.installment.title)
  expect(viewerColors.featured.actionBackground).not.toBe(viewerColors.installment.actionBackground)
  await expect(page.getByText('Admin chưa thiết lập QR cho khoản này.')).toBeVisible()
  await expect(page.locator('.v020-debt-card').filter({ hasText: 'Headphones' })).toHaveCount(0)

  const viewerTextColors = await page.evaluate(() => ({
    shopeeTitle: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--featured .v020-debt-card__title')!).color,
    shopeeSupport: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--featured .v020-debt-card__support')!).color,
    shopeeAmount: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--featured .v020-debt-card__amount')!).color,
    shopeeButton: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--featured .v020-debt-card__action')!).color,
    installmentTitle: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--installment .v020-debt-card__title')!).color,
    installmentSupport: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--installment .v020-debt-card__support')!).color,
    installmentAmount: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--installment .v020-debt-card__amount')!).color,
    installmentButton: getComputedStyle(document.querySelector<HTMLElement>('.v020-debt-card--installment .v020-debt-card__action')!).color,
  }))
  const parseRgb = (rgb: string) => `#${rgb.match(/[\d.]+/g)!.slice(0, 3).map((value) => Number(value).toString(16).padStart(2, '0')).join('')}`
  const greenBackgrounds = ['#e8f7ee', '#d6efdf', '#c4e8d2']
  const pinkBackgrounds = ['#fff5f8', '#ffedf4', '#fbe3ed']
  for (const foreground of [viewerTextColors.shopeeTitle, viewerTextColors.shopeeSupport, viewerTextColors.shopeeAmount]) {
    const color = parseRgb(foreground)
    expect(Math.min(...greenBackgrounds.map((background) => contrastRatio(color, background)))).toBeGreaterThanOrEqual(4.5)
  }
  for (const foreground of [viewerTextColors.installmentTitle, viewerTextColors.installmentSupport, viewerTextColors.installmentAmount]) {
    const color = parseRgb(foreground)
    expect(Math.min(...pinkBackgrounds.map((background) => contrastRatio(color, background)))).toBeGreaterThanOrEqual(4.5)
  }
  expect(contrastRatio(parseRgb(viewerTextColors.shopeeButton), '#146b4a')).toBeGreaterThanOrEqual(4.5)
  expect(contrastRatio(parseRgb(viewerTextColors.installmentButton), '#bd3d77')).toBeGreaterThanOrEqual(4.5)
})

test('Admin debt overview keeps the orange Shopee balance surface', async ({ page }) => {
  await page.goto('/')
  await mockSupabase(page, 'admin', { installmentSummary: [] })
  await signIn(page, 'admin')
  await expect(page.locator('.app-shell-viewer')).toHaveCount(0)
  await expect(page.locator('.v020-debt-card')).toHaveCount(0)
  const balanceBackground = await page.locator('.balance-card').evaluate((card) => getComputedStyle(card).backgroundImage)
  expect(balanceBackground).toContain('238, 77, 45')
})
