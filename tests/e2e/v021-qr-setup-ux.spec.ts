import { expect, mockSupabase, signIn, test, type MockInstallmentSummary } from './fixtures'
import { createQrPng, createQrPngWithTransferNote } from './qr-image-fixtures'
import QRCode from 'qrcode'

const plans: MockInstallmentSummary[] = [
  { id: 'qr-ux-plan-s25', name: 'S25 Ultra', total_amount: 21_599_000, total_paid: 3_599_000, payment_qr_image_path: 'admin/s25-current.png' },
  { id: 'qr-ux-plan-tablet', name: 'Tablet', total_amount: 5_000_000, total_paid: 1_000_000, payment_qr_image_path: 'admin/tablet-current.png' },
]

async function makePosterQr(
  page: import('@playwright/test').Page,
  note: string,
  layout: { width?: number; height?: number; qrSideRatio?: number; centerXRatio?: number; centerYRatio?: number } = {},
) {
  const width = layout.width ?? 1104
  const height = layout.height ?? 1643
  const qrSideRatio = layout.qrSideRatio ?? 907 / 1104
  const centerXRatio = layout.centerXRatio ?? 0.5
  const centerYRatio = layout.centerYRatio ?? 0.524
  const tlv = (tag: string, value: string) => `${tag}${String(Buffer.byteLength(value, 'utf8')).padStart(2, '0')}${value}`
  const syntheticMerchantAccount = `${tlv('00', 'A000000000000000')}${tlv('01', `SYNTHETIC-DEMO-${'X'.repeat(32)}`)}`
  const syntheticAdditionalTemplate = `${tlv('00', 'SYNTHETICWALLET')}${tlv('01', `SYNTHETIC-REFERENCE-${'Y'.repeat(38)}`)}`
  const payload = `000201010212${tlv('26', syntheticMerchantAccount)}${tlv('27', syntheticAdditionalTemplate)}${tlv('52', '0000')}${tlv('53', '704')}${tlv('58', 'VN')}${tlv('59', 'SYNTHETIC TEST ONLY')}${tlv('60', 'TEST')}${tlv('62', tlv('08', note))}6304ABCD`
  const qr = await QRCode.toBuffer(payload, { type: 'png', errorCorrectionLevel: 'H', margin: 0, scale: 8 })
  const bytes = await page.evaluate(async ({ qrDataUrl, dimensions }) => {
    const qrImage = new Image()
    qrImage.src = qrDataUrl
    await qrImage.decode()

    // A synthetic portrait VietQR poster: surrounding artwork and copy are
    // decorations only. It contains no real recipient/account/payment data.
    const canvas = document.createElement('canvas')
    canvas.width = dimensions.width
    canvas.height = dimensions.height
    const context = canvas.getContext('2d')!
    const background = context.createLinearGradient(0, 0, dimensions.width, dimensions.height)
    background.addColorStop(0, '#5413d9')
    background.addColorStop(1, '#21102d')
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#1c1027'
    context.beginPath()
    context.roundRect(dimensions.width * 0.035, dimensions.height * 0.015, dimensions.width * 0.93, dimensions.height * 0.97, 44)
    context.fill()
    context.fillStyle = '#f4efff'
    context.font = 'bold 64px sans-serif'
    context.fillText('SYNTHETIC TEST QR', dimensions.width * 0.09, dimensions.height * 0.10)
    context.font = '36px sans-serif'
    context.fillText('poster artwork around a payment code', dimensions.width * 0.09, dimensions.height * 0.14)
    const qrSide = Math.round(Math.min(dimensions.width, dimensions.height) * dimensions.qrSideRatio)
    const qrX = Math.round(dimensions.width * dimensions.centerXRatio - qrSide / 2)
    const qrY = Math.round(dimensions.height * dimensions.centerYRatio - qrSide / 2)
    context.fillStyle = '#ffffff'
    context.fillRect(qrX - 11, qrY - 11, qrSide + 22, qrSide + 22)
    // Poster geometry is configurable so the fixtures can reproduce measured
    // QR placement while keeping every payload synthetic.
    context.drawImage(qrImage, qrX, qrY, qrSide, qrSide)
    // A synthetic center mark mirrors the occlusion in poster QR graphics.
    const markSize = qrSide * 0.145
    context.fillStyle = '#ffffff'
    context.beginPath()
    context.roundRect(dimensions.width * dimensions.centerXRatio - markSize / 2, dimensions.height * dimensions.centerYRatio - markSize / 2, markSize, markSize, markSize * 0.14)
    context.fill()
    context.fillStyle = '#f07c18'
    context.beginPath()
    context.moveTo(dimensions.width * dimensions.centerXRatio - markSize * 0.24, dimensions.height * dimensions.centerYRatio - markSize * 0.28)
    context.lineTo(dimensions.width * dimensions.centerXRatio + markSize * 0.25, dimensions.height * dimensions.centerYRatio)
    context.lineTo(dimensions.width * dimensions.centerXRatio - markSize * 0.18, dimensions.height * dimensions.centerYRatio + markSize * 0.29)
    context.closePath()
    context.fill()
    context.fillStyle = '#f4efff'
    context.font = '36px sans-serif'
    context.fillText('Synthetic fixture only', dimensions.width * 0.09, dimensions.height * 0.88)
    context.fillText('No real account or amount is encoded', dimensions.width * 0.09, dimensions.height * 0.92)
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Could not create synthetic poster')), 'image/png'))
    return [...new Uint8Array(await blob.arrayBuffer())]
  }, { qrDataUrl: `data:image/png;base64,${qr.toString('base64')}`, dimensions: { width, height, qrSideRatio, centerXRatio, centerYRatio } })
  return Buffer.from(bytes)
}

async function openAdminQrSettings(page: import('@playwright/test').Page, options: { failRpc?: string[] } = {}) {
  const currentS25 = await createQrPngWithTransferNote('synthetic active note s25')
  const currentTablet = await createQrPngWithTransferNote('synthetic active note tablet')
  const mock = await mockSupabase(page, 'admin', {
    installmentSummary: plans,
    signedQrImages: {
      'admin/s25-current.png': currentS25,
      'admin/tablet-current.png': currentTablet,
    },
    failRpc: options.failRpc,
  })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Thanh Toán', exact: true }).click()
  return mock
}

test('Admin extracts a synthetic transfer note from a QR centered in a decorated portrait poster', async ({ page, expectNoHorizontalOverflow }) => {
  await page.goto('/')
  await openAdminQrSettings(page)
  const card = page.locator('.installment-qr-admin-card').filter({ hasText: 'S25 Ultra' })
  const note = 'synthetic poster note for s25 plan'
  const poster = await makePosterQr(page, note)
  await card.getByLabel('Ảnh QR cho S25 Ultra').setInputFiles({ name: 'synthetic-payment-poster.png', mimeType: 'image/png', buffer: poster })

  await expect(card.locator('.installment-qr-transfer-note')).toContainText(note)
  await expect(card.getByRole('button', { name: 'Lưu QR Cho Khoản Này' })).toBeEnabled()
  await expect(card.getByRole('img', { name: 'Xem trước QR S25 Ultra' })).toHaveAttribute('src', /^blob:/)
  await expect(card.getByText('Ảnh xem trước chưa được áp dụng. QR đang dùng chỉ đổi sau khi lưu thành công.')).toBeVisible()

  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport)
    await expectNoHorizontalOverflow()
    await expect(card.getByLabel('Ảnh QR cho S25 Ultra')).toBeVisible()
  }
})

test('Admin extracts a note from a synthetic 1440x3088 full-screen capture with a lower-centered QR', async ({ page }) => {
  await page.goto('/')
  await openAdminQrSettings(page)
  const card = page.locator('.installment-qr-admin-card').filter({ hasText: 'S25 Ultra' })
  const note = 'synthetic full-screen note for s25 plan'
  // Reproduce the customer screenshot geometry with synthetic-only QR data.
  const poster = await makePosterQr(page, note, { width: 1440, height: 3088, qrSideRatio: 0.63, centerXRatio: 0.5, centerYRatio: 0.427 })
  expect(poster.byteLength).toBeLessThanOrEqual(2 * 1024 * 1024)
  await card.getByLabel('Ảnh QR cho S25 Ultra').setInputFiles({ name: 'synthetic-full-screen-poster.png', mimeType: 'image/png', buffer: poster })

  await expect(card.locator('.installment-qr-transfer-note')).toContainText(note)
  await expect(card.getByRole('button', { name: 'Lưu QR Cho Khoản Này' })).toBeEnabled()
})

test('Admin extracts a note from a synthetic poster with a tightly framed QR near the measured S25 poster geometry', async ({ page }) => {
  await page.goto('/')
  await openAdminQrSettings(page)
  const card = page.locator('.installment-qr-admin-card').filter({ hasText: 'S25 Ultra' })
  const note = 'synthetic measured poster note s25'
  const poster = await makePosterQr(page, note, { width: 1256, height: 1757, qrSideRatio: 0.723, centerXRatio: 0.5, centerYRatio: 0.523 })
  expect(poster.byteLength).toBeLessThanOrEqual(2 * 1024 * 1024)
  await card.getByLabel('Ảnh QR cho S25 Ultra').setInputFiles({ name: 'synthetic-measured-poster.png', mimeType: 'image/png', buffer: poster })

  await expect(card.locator('.installment-qr-transfer-note')).toContainText(note)
  await expect(card.getByRole('button', { name: 'Lưu QR Cho Khoản Này' })).toBeEnabled()
})

test('Admin rejects an ambiguous synthetic note and keeps the existing QR active', async ({ page }) => {
  await page.goto('/')
  const mock = await openAdminQrSettings(page)
  const card = page.locator('.installment-qr-admin-card').filter({ hasText: 'S25 Ultra' })
  const original = card.getByRole('img', { name: 'Xem trước QR S25 Ultra' })
  await expect(original).toHaveAttribute('src', /s25-current\.png/)
  const tlv = (tag: string, value: string) => `${tag}${String(Buffer.byteLength(value, 'utf8')).padStart(2, '0')}${value}`
  const ambiguousPayload = `000201010212${tlv('62', tlv('08', 'synthetic note one'))}${tlv('62', tlv('08', 'synthetic note two'))}`
  const ambiguousQr = await createQrPng(ambiguousPayload)
  await card.getByLabel('Ảnh QR cho S25 Ultra').setInputFiles({ name: 'synthetic-ambiguous.png', mimeType: 'image/png', buffer: ambiguousQr })

  await expect(page.getByRole('alert')).toContainText('QR có nhiều nội dung chuyển khoản khác nhau')
  await expect(card.getByRole('img', { name: 'Xem trước QR S25 Ultra' })).toHaveAttribute('src', /s25-current\.png/)
  await expect(card.locator('.installment-qr-transfer-note')).toContainText('synthetic active note s25')
  await expect(card.getByRole('button', { name: 'Lưu QR Cho Khoản Này' })).toBeDisabled()
  expect(mock.requests.some((request) => request.method === 'POST' && request.path.includes('/object/payment-qr/'))).toBe(false)
  expect(mock.installmentSummary.find((plan) => plan.id === 'qr-ux-plan-s25')?.payment_qr_image_path).toBe('admin/s25-current.png')
})

test('Admin QR settings show one accessible tooltip with unique copy across plans and layouts', async ({ page, expectNoHorizontalOverflow }) => {
  await page.goto('/')
  await openAdminQrSettings(page)
  const cards = page.locator('.installment-qr-admin-card')
  await expect(cards).toHaveCount(2)
  const info = page.getByRole('button', { name: 'Giải thích về QR trả góp' })
  await expect(info).toHaveCount(1)
  await expect(info).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await info.click()
  await expect(info).toHaveAttribute('aria-expanded', 'true')
  const controlledTooltipId = await info.getAttribute('aria-controls')
  await expect(info).toHaveAttribute('aria-describedby', controlledTooltipId ?? '')
  const tooltip = page.getByRole('tooltip')
  await expect(tooltip).toBeVisible()
  await expect(tooltip).toHaveText('Mỗi QR gắn riêng với một khoản trả góp. Ảnh được giữ nguyên; ứng dụng chỉ đọc nội dung chuyển khoản để hiển thị, không xác minh ngân hàng, người nhận, đích nhận tiền hay trạng thái thanh toán.')
  await expect(page.getByRole('tooltip')).toHaveCount(1)
  await expect(cards.getByText(/Mỗi QR gắn/)).toHaveCount(0)
  for (const viewport of [{ width: 320, height: 568 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(viewport)
    await expectNoHorizontalOverflow()
  }
})

test('Admin QR help opens on the first touch tap on mobile', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.includes('mobile'), 'Touch activation is covered by mobile browser projects.')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await openAdminQrSettings(page)

  const info = page.getByRole('button', { name: 'Giải thích về QR trả góp' })
  const tooltip = page.getByRole('tooltip')
  await expect(info).toHaveAttribute('aria-expanded', 'false')
  await expect(tooltip).toHaveCount(0)

  await info.tap()

  await expect(info).toHaveAttribute('aria-expanded', 'true')
  await expect(tooltip).toBeVisible()
  await expect(tooltip).toContainText('Mỗi QR gắn riêng với một khoản trả góp')
})

test('Admin QR help opens and closes with keyboard activation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await openAdminQrSettings(page)

  const info = page.getByRole('button', { name: 'Giải thích về QR trả góp' })
  const tooltip = page.getByRole('tooltip')
  await info.focus()
  await expect(info).toBeFocused()
  await expect(info).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Enter')
  await expect(info).toHaveAttribute('aria-expanded', 'true')
  await expect(tooltip).toBeVisible()
  await expect(tooltip).toContainText('Mỗi QR gắn riêng với một khoản trả góp')

  await page.keyboard.press('Escape')
  await expect(info).toHaveAttribute('aria-expanded', 'false')
  await expect(tooltip).toHaveCount(0)
})

test('Admin API save failure is announced and does not replace the active QR or extracted note', async ({ page }) => {
  await page.goto('/')
  const mock = await openAdminQrSettings(page, { failRpc: ['update_installment_plan_qr'] })
  const card = page.locator('.installment-qr-admin-card').filter({ hasText: 'S25 Ultra' })
  const candidateNote = 'synthetic replacement note on failed save'
  const candidate = await createQrPngWithTransferNote(candidateNote)
  await card.getByLabel('Ảnh QR cho S25 Ultra').setInputFiles({ name: 'synthetic-replacement.png', mimeType: 'image/png', buffer: candidate })
  await expect(card.locator('.installment-qr-transfer-note')).toContainText(candidateNote)
  await card.getByRole('button', { name: 'Lưu QR Cho Khoản Này' }).click()

  await expect(page.getByRole('alert')).toContainText('Không lưu được QR cho khoản này. Hãy thử lại.')
  await expect(card.getByRole('img', { name: 'Xem trước QR S25 Ultra' })).toHaveAttribute('src', /^blob:/)
  await expect(card.getByText('Ảnh xem trước chưa được áp dụng. QR đang dùng chỉ đổi sau khi lưu thành công.')).toBeVisible()
  expect(mock.installmentSummary.find((plan) => plan.id === 'qr-ux-plan-s25')?.payment_qr_image_path).toBe('admin/s25-current.png')
  expect(mock.requests.filter((request) => request.path.includes('/rest/v1/rpc/update_installment_plan_qr'))).toHaveLength(1)
})

test('Admin upload validation errors are announced while the currently configured QR remains active', async ({ page }) => {
  await page.goto('/')
  const mock = await openAdminQrSettings(page)
  const card = page.locator('.installment-qr-admin-card').filter({ hasText: 'S25 Ultra' })
  const original = card.getByRole('img', { name: 'Xem trước QR S25 Ultra' })
  await expect(original).toHaveAttribute('src', /s25-current\.png/)
  const upload = card.getByLabel('Ảnh QR cho S25 Ultra')

  await upload.setInputFiles({ name: 'synthetic-unsupported.gif', mimeType: 'image/gif', buffer: Buffer.from('synthetic-not-a-payment-image') })
  await expect(page.getByRole('alert')).toContainText('Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.')
  await expect(original).toHaveAttribute('src', /s25-current\.png/)

  await upload.setInputFiles({ name: 'synthetic-too-large.png', mimeType: 'image/png', buffer: Buffer.alloc(2 * 1024 * 1024 + 1) })
  await expect(page.getByRole('alert')).toContainText('Ảnh QR không được vượt quá 2 MB.')
  await expect(original).toHaveAttribute('src', /s25-current\.png/)
  expect(mock.requests.some((request) => request.method === 'POST' && request.path.includes('/object/payment-qr/'))).toBe(false)
  expect(mock.installmentSummary.find((plan) => plan.id === 'qr-ux-plan-s25')?.payment_qr_image_path).toBe('admin/s25-current.png')
})
