import { expect, mockSupabase, signIn, test, type MockInstallmentSummary, type MockOrder } from './fixtures'
import { createQrPng, createQrPngWithTransferNote, payloadWithNoTransferNote } from './qr-image-fixtures'

const planFixtures: MockInstallmentSummary[] = [
  { id: 'plan-amber-01', name: 'Khoản màu hổ phách', total_amount: 3_600_000, total_paid: 1_800_000, payment_qr_image_path: 'viewer/qr-amber.png' },
  { id: 'plan-cobalt-02', name: 'Khoản màu lam', total_amount: 3_599_999, total_paid: 1_800_000, payment_qr_image_path: 'viewer/qr-cobalt.png' },
  { id: 'plan-jade-03', name: 'Khoản màu ngọc', total_amount: 1, total_paid: 0, payment_qr_image_path: 'viewer/qr-jade.png' },
  { id: 'plan-ivory-04', name: 'Khoản màu ngà', total_amount: 1_000_000, total_paid: 1_000_000, payment_qr_image_path: 'viewer/qr-paid.png' },
  { id: 'plan-violet-05', name: 'Khoản màu tím', total_amount: 1_800_000, total_paid: 0, payment_qr_image_path: null },
]
const overageWarning = 'Số tiền QR cố định 1.800.000 ₫ cao hơn số còn lại'

test.beforeEach(async ({ page }) => {
  await page.route('https://img.vietqr.io/**', (route) => route.abort())
  await page.goto('/')
})

test('Viewer gets compact detail navigation and each eligible plan opens its own QR and fixed amount', async ({ page }) => {
  await mockSupabase(page, 'viewer', { installmentSummary: planFixtures })
  await signIn(page, 'viewer')

  await expect(page.getByRole('heading', { name: 'Dư nợ Shopee' })).toBeVisible()
  await expect(page.getByText('Còn trả góp · Khoản màu hổ phách')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tài Khoản' })).toHaveCount(0)
  const navigation = page.getByRole('navigation', { name: 'Điều hướng' })
  await expect(navigation.getByRole('button', { name: 'Thanh Toán', exact: true })).toHaveCount(0)
  await expect(page.locator('.v020-debt-card').filter({ hasText: 'Khoản màu hổ phách' }).locator('.installment-qr-overage-warning')).toHaveCount(0)
  await expect(page.locator('.v020-debt-card').filter({ hasText: 'Khoản màu lam' }).locator('.v020-debt-card__support')).toContainText(overageWarning)
  await expect(page.locator('.v020-debt-card').filter({ hasText: 'Khoản màu ngọc' }).locator('.v020-debt-card__support')).toContainText('không tự đối soát phần chênh lệch')
  await expect(page.locator('.v020-debt-card').filter({ hasText: 'Khoản màu ngà' }).locator('.installment-qr-overage-warning')).toHaveCount(0)
  await expect(navigation.getByRole('button', { name: 'Đơn Hàng' })).toBeHidden()
  await page.getByText('Xem chi tiết').click()
  await expect(navigation.getByRole('button', { name: 'Đơn Hàng' })).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Trả Góp' })).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Báo Cáo' })).toBeVisible()
  await navigation.getByRole('button', { name: 'Trả Góp' }).click()
  const installmentList = page.locator('.installment-block')
  await expect(installmentList.filter({ hasText: 'Khoản màu hổ phách' }).locator('.installment-qr-overage-warning')).toHaveCount(0)
  await expect(installmentList.filter({ hasText: 'Khoản màu lam' }).locator('.installment-qr-overage-warning')).toContainText(overageWarning)
  await expect(installmentList.filter({ hasText: 'Khoản màu ngọc' }).locator('.installment-qr-overage-warning')).toContainText('không tự đối soát phần chênh lệch')
  await expect(installmentList.filter({ hasText: 'Khoản màu ngà' }).locator('.installment-qr-overage-warning')).toHaveCount(0)

  const cases = [
    { id: 'plan-amber-01', name: 'Khoản màu hổ phách', remaining: '1.800.000 ₫', qr: 'qr-amber.png' },
    { id: 'plan-cobalt-02', name: 'Khoản màu lam', remaining: '1.799.999 ₫', qr: 'qr-cobalt.png' },
    { id: 'plan-jade-03', name: 'Khoản màu ngọc', remaining: '1 ₫', qr: 'qr-jade.png' },
  ]
  for (const item of cases) {
    const card = page.locator('.installment-block').filter({ has: page.getByText(item.name, { exact: true }) })
    await expect(card.locator('.installment-row > strong')).toContainText(item.remaining.replace(' ₫', ''))
    await card.getByRole('button', { name: /Thanh Toán · QR/ }).click()
    const dialog = page.getByRole('dialog', { name: `Thanh Toán · ${item.name}` })
    await expect(dialog.getByRole('img', { name: `Ảnh QR thanh toán ${item.name}` })).toHaveAttribute('src', new RegExp(item.qr))
    const remainingRow = dialog.locator('.v020-qr-dialog__detail').filter({ hasText: 'Còn lại của khoản này' })
    const fixedAmountRow = dialog.locator('.v020-qr-dialog__detail').filter({ hasText: 'Số tiền theo QR (cố định)' })
    await expect(remainingRow.getByRole('definition')).toHaveText(item.remaining)
    await expect(fixedAmountRow.getByRole('definition')).toHaveText('1.800.000 ₫')
    const dialogWarning = dialog.locator('.v020-qr-dialog__warning')
    if (item.id === 'plan-amber-01') await expect(dialogWarning).toHaveCount(0)
    else await expect(dialogWarning).toContainText(overageWarning)
    await expect(dialog.getByRole('button', { name: 'Tải ảnh QR' })).toBeVisible()
    await dialog.getByRole('button', { name: 'Đóng' }).click()
  }

  const paidCard = page.locator('.installment-block').filter({ has: page.getByText('Khoản màu ngà', { exact: true }) })
  await expect(paidCard.getByText('Đã góp đủ.')).toBeVisible()
  await expect(paidCard.getByRole('button', { name: /Thanh Toán/ })).toHaveCount(0)
  const missingQrCard = page.locator('.installment-block').filter({ has: page.getByText('Khoản màu tím', { exact: true }) })
  await expect(missingQrCard.getByText('Admin chưa thiết lập QR cho khoản này.')).toBeVisible()
  await expect(missingQrCard.getByRole('button', { name: /Thanh Toán/ })).toHaveCount(0)
})

test('Android QR dialog explains Downloads and shares the original image when file sharing is supported', async ({ page, expectNoHorizontalOverflow }) => {
  const imagePath = 'viewer/android-share-plan.png'
  const qrImage = await createQrPngWithTransferNote('android share fixture note')
  await mockSupabase(page, 'viewer', {
    installmentSummary: [{ id: 'plan-android-share', name: 'Android Share Plan', total_amount: 4_000_000, total_paid: 2_000_000, payment_qr_image_path: imagePath }],
    signedQrImages: { [imagePath]: qrImage },
  })
  await signIn(page, 'viewer')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36' })
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true })
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: ({ files }: { files?: File[] }) => Array.isArray(files) && files.every((file) => file instanceof File) })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ title, files }: { title?: string; files?: File[] }) => {
        Object.defineProperty(window, '__lastQrShare', {
          configurable: true,
          value: { title, files: files?.map((file) => ({ name: file.name, type: file.type })) },
        })
      },
    })
  })

  await page.getByText('Xem chi tiết').click()
  await page.getByRole('navigation', { name: 'Điều hướng' }).getByRole('button', { name: 'Trả Góp' }).click()
  const card = page.locator('.installment-block').filter({ hasText: 'Android Share Plan' })
  await card.getByRole('button', { name: /Thanh Toán · QR/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Thanh Toán · Android Share Plan' })
  await expect(dialog).toContainText('Trên Android, Tải ảnh QR lưu tệp trong Tệp của tôi > Tải xuống')
  await expect(dialog).toContainText('ảnh có thể không hiện trong Bộ sưu tập')
  await expect(dialog.getByRole('button', { name: 'Tải ảnh QR' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Chia sẻ ảnh QR' })).toBeVisible()
  await expectNoHorizontalOverflow()

  await dialog.getByRole('button', { name: 'Chia sẻ ảnh QR' }).click()
  await expect.poll(() => page.evaluate(() => (window as Window & { __lastQrShare?: unknown }).__lastQrShare)).toEqual({
    title: 'QR thanh toán Android Share Plan',
    files: [{ name: 'ShopeeLin-QR-Tra-Gop.png', type: 'image/png' }],
  })
})

test('Viewer decodes distinct transfer notes from each plan QR in overview, details, and its payment dialog', async ({ page }) => {
  const noteA = 'be Lin tra gop s25u'
  const noteB = 'different plan QR note 02'
  const pathA = 'viewer/projector-plan-qr.png'
  const pathB = 'viewer/camera-plan-qr.png'
  const imageA = await createQrPngWithTransferNote(noteA)
  const imageB = await createQrPngWithTransferNote(noteB)
  await mockSupabase(page, 'viewer', {
    installmentSummary: [
      { id: 'plan-projector-01', name: 'Projector Plan', total_amount: 4_000_000, total_paid: 2_000_000, payment_qr_image_path: pathA },
      { id: 'plan-camera-02', name: 'Camera Plan', total_amount: 3_000_000, total_paid: 1_000_000, payment_qr_image_path: pathB },
    ],
    signedQrImages: { [pathA]: imageA, [pathB]: imageB },
  })
  await signIn(page, 'viewer')

  const projectorSummary = page.locator('.v020-debt-card').filter({ hasText: 'Projector Plan' })
  const cameraSummary = page.locator('.v020-debt-card').filter({ hasText: 'Camera Plan' })
  await expect(projectorSummary.locator('.v020-debt-card__support')).toContainText(noteA)
  await expect(projectorSummary.locator('.v020-debt-card__support')).not.toContainText(noteB)
  await expect(cameraSummary.locator('.v020-debt-card__support')).toContainText(noteB)
  await expect(cameraSummary.locator('.v020-debt-card__support')).not.toContainText(noteA)
  await expect(page.getByText(/TPBank|0389 2649 401/)).toHaveCount(0)

  await page.getByText('Xem chi tiết').click()
  await page.getByRole('navigation', { name: 'Điều hướng' }).getByRole('button', { name: 'Trả Góp' }).click()
  const projectorCard = page.locator('.installment-block').filter({ hasText: 'Projector Plan' })
  const cameraCard = page.locator('.installment-block').filter({ hasText: 'Camera Plan' })
  await expect(projectorCard.locator('.installment-qr-transfer-note')).toContainText(noteA)
  await expect(cameraCard.locator('.installment-qr-transfer-note')).toContainText(noteB)

  await projectorCard.getByRole('button', { name: /Thanh Toán · QR/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Thanh Toán · Projector Plan' })
  await expect(dialog).toContainText(noteA)
  await expect(dialog).not.toContainText(noteB)
})

test('Viewer missing plan QR has an explicit unavailable dialog state', async ({ page }) => {
  await mockSupabase(page, 'viewer', {
    installmentSummary: [{ id: 'plan-unconfigured', name: 'Khoản chưa cài QR', total_amount: 50_000, total_paid: 0, payment_qr_image_path: null }],
  })
  await signIn(page, 'viewer')
  const card = page.locator('.v020-debt-card').filter({ hasText: 'Khoản chưa cài QR' })
  await expect(card.getByText('Admin chưa thiết lập QR cho khoản này.')).toBeVisible()
  await expect(card.getByRole('button', { name: 'Thanh Toán' })).toHaveCount(0)
  await page.getByText('Xem chi tiết').click()
  await page.getByRole('navigation', { name: 'Điều hướng' }).getByRole('button', { name: 'Trả Góp' }).click()
  await expect(page.getByText('Admin chưa thiết lập QR cho khoản này.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Thanh Toán · QR/ })).toHaveCount(0)
})

test('configured QR signed-URL failures are retriable and never misreported as missing', async ({ page }) => {
  const transientPath = 'viewer/qr-transient.png'
  const persistentPath = 'viewer/qr-persistent-failure.png'
  const emptyPath = 'viewer/qr-empty-url.png'
  const mock = await mockSupabase(page, 'viewer', {
    installmentSummary: [
      { id: 'plan-transient', name: 'Khoản cần thử lại', total_amount: 3_000_000, total_paid: 1_000_000, payment_qr_image_path: transientPath },
      { id: 'plan-persistent', name: 'Khoản lỗi liên tục', total_amount: 3_000_000, total_paid: 1_000_000, payment_qr_image_path: persistentPath },
      { id: 'plan-empty-url', name: 'Khoản URL rỗng', total_amount: 3_000_000, total_paid: 1_000_000, payment_qr_image_path: emptyPath },
    ],
    signedUrlFailures: { [transientPath]: 1, [persistentPath]: 10 },
    emptySignedUrls: [emptyPath],
  })
  await signIn(page, 'viewer')

  const transientCard = page.locator('.v020-debt-card').filter({ hasText: 'Khoản cần thử lại' })
  await expect(transientCard.getByText(/QR đã được thiết lập nhưng hiện chưa tải được/)).toBeVisible()
  await expect(transientCard.getByText('Admin chưa thiết lập QR cho khoản này.')).toHaveCount(0)
  const countSignRequests = (path: string) => mock.requests.filter((request) => request.method === 'POST' && request.path === `/storage/v1/object/sign/payment-qr/${path}`).length
  expect(countSignRequests(transientPath)).toBe(1)
  await transientCard.getByRole('button', { name: 'Thử tải lại QR' }).click()
  await expect.poll(() => countSignRequests(transientPath)).toBe(2)
  const dialog = page.getByRole('dialog', { name: 'Thanh Toán · Khoản cần thử lại' })
  await expect(dialog.getByRole('img', { name: 'Ảnh QR thanh toán Khoản cần thử lại' })).toHaveAttribute('src', /qr-transient\.png/)
  await expect(dialog.getByText('Khoản này chưa có ảnh QR thanh toán.')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Đóng' }).click()

  for (const [name, path] of [['Khoản lỗi liên tục', persistentPath], ['Khoản URL rỗng', emptyPath]] as const) {
    const card = page.locator('.v020-debt-card').filter({ hasText: name })
    await expect(card.getByText(/QR đã được thiết lập nhưng hiện chưa tải được/)).toBeVisible()
    await expect(card.getByText('Admin chưa thiết lập QR cho khoản này.')).toHaveCount(0)
    const beforeRetry = countSignRequests(path)
    await card.getByRole('button', { name: 'Thử tải lại QR' }).click()
    await expect.poll(() => countSignRequests(path)).toBe(beforeRetry + 1)
    const retryDialog = page.getByRole('dialog', { name: `Thanh Toán · ${name}` })
    await expect(retryDialog.getByRole('alert')).toContainText('QR đã được cấu hình')
    await expect(retryDialog.getByText('Khoản này chưa có ảnh QR thanh toán.')).toHaveCount(0)
    await expect(retryDialog.getByRole('button', { name: 'Thử tải lại' })).toBeVisible()
    const beforeDialogRetry = countSignRequests(path)
    await retryDialog.getByRole('button', { name: 'Thử tải lại' }).click()
    await expect.poll(() => countSignRequests(path)).toBe(beforeDialogRetry + 1)
    await expect(retryDialog.locator('.v020-qr-dialog__note')).toContainText('Không lấy được ảnh QR mới')
    await expect(retryDialog.getByText('Khoản này chưa có ảnh QR thanh toán.')).toHaveCount(0)
    await expect(retryDialog.getByRole('button', { name: 'Thử tải lại' })).toBeVisible()
    await retryDialog.getByRole('button', { name: 'Đóng' }).click()
  }
})

test('Viewer QR dialog supports keyboard focus, Escape restore, and reduced motion', async ({ page }) => {
  await mockSupabase(page, 'viewer', { installmentSummary: [planFixtures[0]] })
  await signIn(page, 'viewer')
  const card = page.locator('.v020-debt-card').filter({ hasText: 'Khoản màu hổ phách' })
  const payButton = card.getByRole('button', { name: 'Thanh Toán' })
  await payButton.focus()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await payButton.click()

  const dialog = page.getByRole('dialog', { name: 'Thanh Toán · Khoản màu hổ phách' })
  const closeButton = dialog.getByRole('button', { name: 'Đóng' })
  await expect(closeButton).toBeFocused()
  await expect.poll(() => closeButton.evaluate((button) => Number.parseFloat(getComputedStyle(button).transitionDuration))).toBeLessThanOrEqual(0.00001)
  await page.keyboard.press('Shift+Tab')
  await expect(dialog.locator('.v020-qr-dialog__action').last()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(payButton).toBeFocused()
})

test('Viewer overview and QR fit target mobile and desktop viewports without horizontal overflow', async ({ page, expectNoHorizontalOverflow }) => {
  await mockSupabase(page, 'viewer', { installmentSummary: planFixtures })
  await signIn(page, 'viewer')

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 384, height: 854 },
    { width: 390, height: 844 },
    { width: 1366, height: 768 },
    { width: 2560, height: 1440 },
  ]) {
    await page.setViewportSize(viewport)
    await expectNoHorizontalOverflow()
    const card = page.locator('.v020-debt-card').filter({ hasText: 'Khoản màu hổ phách' })
    await expect(card).toBeVisible()
    await card.getByRole('button', { name: 'Thanh Toán' }).click()
    const dialog = page.getByRole('dialog', { name: 'Thanh Toán · Khoản màu hổ phách' })
    await expect(dialog).toBeVisible()
    await expectNoHorizontalOverflow()
    await dialog.getByRole('button', { name: 'Đóng' }).click()
  }
})

test('Viewer sees both debt cards and their payment actions in the first viewport at target sizes', async ({ page, expectNoHorizontalOverflow }) => {
  const order: MockOrder = { id: 'first-screen-order', description: 'First-screen Shopee debt', placed_at: '2026-12-01', amount: 5_000, status: 'unpaid', billing_cycle_id: null }
  await mockSupabase(page, 'viewer', {
    orders: [order],
    installmentSummary: [planFixtures[0]],
    paymentSettings: { singleton: true, note: 'Shopee note', qr_image_path: 'admin/payment-qr.png', updated_at: '', updated_by: null },
    signedQrImages: {
      'admin/payment-qr.png': await createQrPngWithTransferNote('Shopee payment note'),
      'viewer/qr-amber.png': await createQrPngWithTransferNote('Amber plan payment note'),
    },
  })
  await signIn(page, 'viewer')

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 384, height: 854 },
    { width: 390, height: 844 },
    { width: 1366, height: 768 },
    { width: 2560, height: 1440 },
  ]) {
    await page.setViewportSize(viewport)
    await expectNoHorizontalOverflow()
    const cards = [
      page.locator('.v020-debt-card').filter({ has: page.getByRole('heading', { name: 'Dư nợ Shopee' }) }),
      page.locator('.v020-debt-card').filter({ has: page.getByRole('heading', { name: 'Còn trả góp · Khoản màu hổ phách' }) }),
    ]
    for (const card of cards) {
      const action = card.getByRole('button', { name: /Thanh Toán/ })
      await expect(card).toBeVisible()
      await expect(action).toBeVisible()
      const bounds = await card.evaluate((element) => {
        const card = element.getBoundingClientRect()
        const action = element.querySelector('button')!.getBoundingClientRect()
        return { cardTop: card.top, cardBottom: card.bottom, actionTop: action.top, actionBottom: action.bottom, viewportHeight: window.innerHeight }
      })
      expect(bounds.cardTop, `${viewport.width}x${viewport.height}: debt card must start in the first viewport`).toBeGreaterThanOrEqual(0)
      expect(bounds.cardBottom, `${viewport.width}x${viewport.height}: debt card must fit in the first viewport`).toBeLessThanOrEqual(bounds.viewportHeight)
      expect(bounds.actionTop, `${viewport.width}x${viewport.height}: payment action must start in the first viewport`).toBeGreaterThanOrEqual(0)
      expect(bounds.actionBottom, `${viewport.width}x${viewport.height}: payment action must fit in the first viewport`).toBeLessThanOrEqual(bounds.viewportHeight)
    }
  }
})

test('Admin assigns a QR to the selected plan and failed save keeps the active QR unchanged', async ({ page }) => {
  const initialPath = 'admin/plan-cobalt-current.png'
  const mock = await mockSupabase(page, 'admin', {
    installmentSummary: [
      { ...planFixtures[0], payment_qr_image_path: 'admin/plan-amber-current.png' },
      { ...planFixtures[1], payment_qr_image_path: initialPath },
    ],
    signedQrImages: {
      'admin/plan-amber-current.png': await createQrPngWithTransferNote('amber plan current note'),
      [initialPath]: await createQrPngWithTransferNote('cobalt plan current note'),
    },
    failRpc: ['update_installment_plan_qr'],
  })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Thanh Toán', exact: true }).click()

  const selectedCard = page.locator('.installment-qr-admin-card').filter({ hasText: 'Khoản màu lam' })
  await expect(selectedCard.getByText('Số tiền theo QR')).toBeVisible()
  await expect(selectedCard.getByText('1.800.000 ₫')).toBeVisible()
  await expect(selectedCard.locator('.installment-qr-transfer-note')).toContainText('cobalt plan current note')
  await expect(selectedCard.getByRole('textbox')).toHaveCount(0)
  await expect(selectedCard.getByRole('img', { name: 'Xem trước QR Khoản màu lam' })).toHaveAttribute('src', /plan-cobalt-current\.png/)

  const replacementNote = 'replacement QR note 2030'
  const file = { name: 'plan-specific-qr.png', mimeType: 'image/png', buffer: await createQrPngWithTransferNote(replacementNote) }
  await selectedCard.getByLabel('Ảnh QR cho Khoản màu lam').setInputFiles(file)
  await expect(selectedCard.getByText('Ảnh xem trước chưa được áp dụng; QR hiện tại chỉ đổi sau khi lưu thành công.')).toBeVisible()
  await expect(selectedCard.locator('.installment-qr-transfer-note')).toContainText(replacementNote)
  await selectedCard.getByRole('button', { name: 'Lưu QR Cho Khoản Này' }).click()

  await expect(selectedCard.getByRole('alert')).toHaveText('Không lưu được QR cho khoản này. Hãy thử lại.')
  const update = mock.requests.find((request) => request.path === '/rest/v1/rpc/update_installment_plan_qr')
  expect(update?.body).toEqual({ p_plan_id: 'plan-cobalt-02', p_qr_image_path: expect.stringMatching(/^00000000-0000-4000-8000-000000000001\/[\w-]+\.png$/) })
  expect(mock.installmentSummary.find((plan) => plan.id === 'plan-cobalt-02')?.payment_qr_image_path).toBe(initialPath)
  expect(mock.installmentSummary.find((plan) => plan.id === 'plan-amber-01')?.payment_qr_image_path).toBe('admin/plan-amber-current.png')

  mock.failedRpcs.delete('update_installment_plan_qr')
  await selectedCard.getByRole('button', { name: 'Lưu QR Cho Khoản Này' }).click()
  await expect(selectedCard.getByRole('img', { name: 'Xem trước QR Khoản màu lam' })).toHaveAttribute('src', /^blob:/)
  await expect(selectedCard.locator('.installment-qr-transfer-note')).toContainText(replacementNote)
  expect(mock.installmentSummary.find((plan) => plan.id === 'plan-cobalt-02')?.payment_qr_image_path).toMatch(/^00000000-0000-4000-8000-000000000001\/[\w-]+\.png$/)
})

test('Admin rejects unreadable and no-note QR replacements without uploading or changing the configured path', async ({ page }) => {
  const currentPath = 'admin/current-plan-qr.png'
  const plan: MockInstallmentSummary = { id: 'plan-current-qr', name: 'Projector Plan', total_amount: 4_000_000, total_paid: 1_000_000, payment_qr_image_path: currentPath }
  const mock = await mockSupabase(page, 'admin', {
    installmentSummary: [plan],
    signedQrImages: { [currentPath]: await createQrPngWithTransferNote('current QR note stays') },
  })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Thanh Toán', exact: true }).click()
  const planSettings = page.locator('.installment-qr-admin-card').filter({ hasText: 'Projector Plan' })
  await expect(planSettings.locator('.installment-qr-transfer-note')).toContainText('current QR note stays')
  const upload = planSettings.getByLabel('Ảnh QR cho Projector Plan')

  await upload.setInputFiles({ name: 'qr-without-transfer-note.png', mimeType: 'image/png', buffer: await createQrPng(payloadWithNoTransferNote) })
  await expect(planSettings.getByRole('alert')).toContainText('QR không có nội dung chuyển khoản')
  await expect(planSettings.getByRole('alert')).toContainText('Ảnh QR hiện tại vẫn được giữ nguyên.')
  await expect(planSettings.getByRole('button', { name: 'Lưu QR Cho Khoản Này' })).toBeDisabled()
  expect(mock.requests.some((request) => request.method === 'POST' && request.path.includes('/object/payment-qr/'))).toBe(false)
  expect(mock.requests.some((request) => request.path === '/rest/v1/rpc/update_installment_plan_qr')).toBe(false)
  expect(mock.installmentSummary.find((item) => item.id === plan.id)?.payment_qr_image_path).toBe(currentPath)

  const unreadableDataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 256
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  })
  await upload.setInputFiles({ name: 'unreadable-image.png', mimeType: 'image/png', buffer: Buffer.from(unreadableDataUrl.split(',')[1], 'base64') })
  await expect(planSettings.getByRole('alert')).toContainText('Không đọc được nội dung chuyển khoản từ QR.')
  await expect(planSettings.getByRole('alert')).toContainText('Ảnh QR hiện tại vẫn được giữ nguyên.')
  await expect(planSettings.getByRole('button', { name: 'Lưu QR Cho Khoản Này' })).toBeDisabled()
  expect(mock.requests.some((request) => request.method === 'POST' && request.path.includes('/object/payment-qr/'))).toBe(false)
  expect(mock.requests.some((request) => request.path === '/rest/v1/rpc/update_installment_plan_qr')).toBe(false)
  expect(mock.installmentSummary.find((item) => item.id === plan.id)?.payment_qr_image_path).toBe(currentPath)
})
