import { test, expect, mockSupabase, signIn } from './fixtures'
import type { Locator } from '@playwright/test'

const mayCycle = { id: 'cycle-may-2026', label: '05.2026', starts_on: '2026-04-21', ends_on: '2026-05-20', opening_balance: 0, status: 'open' as const }

async function expectOcrEntryBeforeManualFields(dialog: Locator) {
  const ocrSection = dialog.locator('.order-screenshot-ocr')
  const uploadControl = dialog.getByLabel('Chọn ảnh PNG, JPG hoặc WebP để đọc')
  const description = dialog.getByLabel('Mô Tả Đơn Hàng')

  await expect(ocrSection).toBeVisible()
  await expect(ocrSection.getByRole('heading', { name: 'Đọc ảnh đơn hàng bằng OCR' })).toBeVisible()
  await expect(uploadControl).toBeVisible()
  await expect(ocrSection.getByText(/Ảnh được xử lý ngay trên thiết bị/)).toBeVisible()
  await expect(ocrSection.getByText(/không tải ảnh hoặc văn bản OCR lên máy chủ/)).toBeVisible()
  await expect(description).toBeEditable()

  const [ocrBottom, descriptionTop] = await Promise.all([
    ocrSection.evaluate((element) => element.getBoundingClientRect().bottom),
    description.evaluate((element) => element.getBoundingClientRect().top),
  ])
  expect(ocrBottom, 'OCR upload and privacy guidance should precede editable manual fields').toBeLessThan(descriptionTop)
}

test('mobile Add Order shows OCR entry first and keeps manual fields available', async ({ page, expectNoHorizontalOverflow }, testInfo) => {
  test.skip(testInfo.project.name !== 'chrome-mobile-320', 'Run the 320px OCR-first visual check once; desktop OCR lifecycle tests cover parsing and saving behavior.')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('/')
  await mockSupabase(page, 'admin', { cycles: [mayCycle] })
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Đơn Hàng', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm Đơn Hàng' }).click()

  const dialog = page.getByRole('dialog', { name: 'Thêm Đơn Hàng' })
  await expectOcrEntryBeforeManualFields(dialog)
  await expectNoHorizontalOverflow()

  const uploadLabel = dialog.locator('.order-screenshot-ocr-file')
  const help = dialog.locator('.order-screenshot-ocr').getByText(/Ảnh được xử lý ngay trên thiết bị/)
  await expect(uploadLabel).toBeInViewport()
  await expect(help).toBeInViewport()
  await expect(dialog.getByLabel('Ngày Giao')).toBeEditable()
  await expect(dialog.getByLabel('Số Tiền (VND)')).toBeEditable()
  await expect(dialog.getByLabel('Tên sản phẩm 1')).toBeEditable()
  await expect(dialog.getByLabel('Số lượng sản phẩm 1')).toBeEditable()
  await expect(dialog.getByRole('checkbox', { name: 'Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công' })).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('order-ocr-first-fold-320x568.png') })
})

function createdOrderResponse(payload: Record<string, any>) {
  return {
    result: 'created',
    order: { id: '00000000-0000-4000-8000-000000000091', placed_at: payload.p_delivery_date, description: payload.p_description, amount: payload.p_amount, status: 'unpaid', billing_cycle_id: mayCycle.id, item_snapshot: payload.p_item_snapshot },
    cycle: mayCycle,
  }
}

test('OCR failure leaves an editable draft and requires delivery confirmation and item details before save', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chrome-desktop', 'Run the local OCR engine once in desktop Chrome; parser and responsive form coverage is handled separately.')
  test.setTimeout(60_000)
  await page.route('https://img.vietqr.io/**', (route) => route.abort())
  await page.route(/\/node_modules\/\.vite\/deps\/tesseract__js\.js/, (route) => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: `export const OEM={LSTM_ONLY:1}; export async function createWorker(){throw new Error('Mock local OCR worker initialization failure')}`,
  }))
  const mock = await mockSupabase(page, 'admin', { cycles: [mayCycle] })
  const createRequests: Array<Record<string, any>> = []
  await page.route('**/rest/v1/rpc/create_order_with_snapshot', async (route) => {
    const payload = route.request().postDataJSON() as Record<string, any>
    createRequests.push(payload)
    await route.fulfill({ status: 200, json: createdOrderResponse(payload) })
  })
  const externalRequests: string[] = []
  const ocrPayloadRequests: string[] = []
  const ocrModuleRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin !== new URL(page.url() || 'http://127.0.0.1').origin && url.hostname !== '127.0.0.1') externalRequests.push(url.href)
    if (/\/assets\/(?:worker\.min-|tesseract-core-lstm)|\/ocr\/vie\.traineddata\.gz/i.test(url.pathname)) ocrPayloadRequests.push(url.href)
    if (/tesseract__js\.js/i.test(url.pathname)) ocrModuleRequests.push(url.href)
  })

  await page.goto('/')
  expect(ocrPayloadRequests).toEqual([])
  await signIn(page, 'admin')
  expect(ocrPayloadRequests).toEqual([])
  await page.getByRole('button', { name: 'Đơn Hàng' }).click()
  await page.getByRole('button', { name: 'Thêm Đơn Hàng' }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm Đơn Hàng' })
  expect(ocrPayloadRequests).toEqual([])
  await expectOcrEntryBeforeManualFields(dialog)

  const blankPngBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 700
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const imageInput = dialog.getByLabel('Chọn ảnh PNG, JPG hoặc WebP để đọc')
  const blankPng = {
    name: 'synthetic-order-screenshot.png',
    mimeType: 'image/png',
    buffer: Buffer.from(blankPngBase64, 'base64'),
  }
  await imageInput.setInputFiles(blankPng)
  await expect.poll(() => ocrModuleRequests.length).toBeGreaterThan(0)
  await expect(dialog.getByRole('checkbox', { name: 'Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công' })).toBeVisible()
  const description = dialog.getByLabel('Mô Tả Đơn Hàng')
  const deliveryDate = dialog.getByLabel('Ngày Giao')
  const amount = dialog.getByLabel('Số Tiền (VND)')
  await expect(description).toBeEditable()
  await expect(deliveryDate).toBeEditable()
  await expect(amount).toBeEditable()
  await expect(dialog.locator('.order-screenshot-ocr').getByRole('alert')).toContainText('Không thể đọc ảnh')
  await expect(description).toHaveValue('')
  await expect(deliveryDate).toHaveValue('')
  await expect(amount).toHaveValue('')
  await description.fill('Synthetic manually reviewed order')
  await deliveryDate.fill('2026-05-19')
  await amount.fill('120000')
  await dialog.getByLabel('Tên sản phẩm 1').fill('Synthetic item')
  await dialog.getByLabel('Số lượng sản phẩm 1').fill('2')

  await dialog.getByRole('button', { name: 'Lưu Đơn Hàng' }).click()
  await expect(dialog.getByRole('checkbox', { name: 'Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công' })).not.toBeChecked()
  expect(await dialog.getByRole('checkbox', { name: 'Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công' }).evaluate((element: HTMLInputElement) => element.validity.valid)).toBe(false)
  expect(createRequests).toHaveLength(0)

  await dialog.getByRole('checkbox', { name: 'Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công' }).check()
  await dialog.getByRole('button', { name: 'Lưu Đơn Hàng' }).click()
  await expect(dialog).toBeHidden()

  expect(createRequests).toHaveLength(1)
  expect(createRequests[0]).toMatchObject({
    p_delivery_date: '2026-05-19',
    p_description: 'Synthetic manually reviewed order',
    p_amount: 120000,
    p_item_snapshot: { schemaVersion: 2, items: [{ name: 'Synthetic item', variant: null, quantity: 2 }] },
  })
  expect(JSON.stringify(createRequests[0])).not.toContain('synthetic-order-screenshot.png')
  expect(mock.requests.some((request) => request.path.startsWith('/storage/v1/'))).toBe(false)
  expect(externalRequests).toEqual([])
})
test('real local OCR worker fills an editable draft from a synthetic image without saving', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chrome-desktop', 'Run the real local OCR engine once in desktop Chrome; other projects cover the surrounding form and responsive behavior.')
  test.setTimeout(45_000)
  const mock = await mockSupabase(page, 'admin', { cycles: [mayCycle] })
  const externalRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin !== new URL(page.url() || 'http://127.0.0.1').origin && url.hostname !== '127.0.0.1') externalRequests.push(url.origin)
  })

  await page.goto('/')
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Đơn Hàng', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm Đơn Hàng' }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm Đơn Hàng' })
  await expectOcrEntryBeforeManualFields(dialog)

  const syntheticPng = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 700
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#111'
    context.font = 'bold 52px Arial'
    ;[
      'Tên sản phẩm: Synthetic Shirt',
      'Số lượng: 2',
      'Đã giao hàng thành công: 19/11/2026',
      'Tổng thanh toán: 120.000 VND',
    ].forEach((line, index) => context.fillText(line, 56, 120 + index * 135))
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const ocrStartedAt = Date.now()
  await dialog.getByLabel('Chọn ảnh PNG, JPG hoặc WebP để đọc').setInputFiles({
    name: 'synthetic-ocr-success.png',
    mimeType: 'image/png',
    buffer: Buffer.from(syntheticPng, 'base64'),
  })

  await expect(dialog.getByRole('status').filter({ hasText: 'Đã tạo nháp từ OCR trên thiết bị.' })).toBeVisible({ timeout: 30_000 })
  expect(Date.now() - ocrStartedAt).toBeLessThanOrEqual(30_000)

  const description = dialog.getByLabel('Mô Tả Đơn Hàng')
  const deliveryDate = dialog.getByLabel('Ngày Giao')
  const amount = dialog.getByLabel('Số Tiền (VND)')
  const itemName = dialog.getByLabel('Tên sản phẩm 1')
  const itemQuantity = dialog.getByLabel('Số lượng sản phẩm 1')
  const expectedDraftWasMapped =
    await description.inputValue() === 'Synthetic Shirt ×2'
    && await deliveryDate.inputValue() === '2026-11-19'
    && await amount.inputValue() === '120000'
    && await itemName.inputValue() === 'Synthetic Shirt'
    && await itemQuantity.inputValue() === '2'
  expect(expectedDraftWasMapped).toBe(true)
  await expect(dialog.getByRole('checkbox', { name: 'Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công' })).not.toBeChecked()
  const databaseWrites = mock.requests.filter((request) =>
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)
    && (request.path.startsWith('/rest/v1/') || request.path.startsWith('/storage/v1/')),
  )
  expect(databaseWrites.length === 0).toBe(true)
  expect(externalRequests).toEqual([])
})

test('replacing a successful OCR image clears untouched suggestions and keeps Admin edits after unreadable OCR', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chrome-desktop', 'Run the two-image local OCR lifecycle once in desktop Chrome; other projects cover the surrounding form and responsive behavior.')
  test.setTimeout(75_000)
  const mock = await mockSupabase(page, 'admin', { cycles: [mayCycle] })
  const externalRequests: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin !== new URL(page.url() || 'http://127.0.0.1').origin && url.hostname !== '127.0.0.1') externalRequests.push(url.origin)
  })

  await page.goto('/')
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Đơn Hàng', exact: true }).click()
  await page.getByRole('button', { name: 'Thêm Đơn Hàng' }).click()
  const dialog = page.getByRole('dialog', { name: 'Thêm Đơn Hàng' })
  await expectOcrEntryBeforeManualFields(dialog)

  const imageInput = dialog.getByLabel('Chọn ảnh PNG, JPG hoặc WebP để đọc')
  const firstImageBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1800
    canvas.height = 700
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#111'
    context.font = 'bold 52px Arial'
    ;[
      'Tên sản phẩm: Synthetic Shirt',
      'Số lượng: 2',
      'Đã giao hàng thành công: 19/11/2026',
      'Tổng thanh toán: 120.000 VND',
    ].forEach((line, index) => context.fillText(line, 56, 120 + index * 135))
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await imageInput.setInputFiles({
    name: 'synthetic-first-ocr-success.png',
    mimeType: 'image/png',
    buffer: Buffer.from(firstImageBase64, 'base64'),
  })
  await expect(dialog.getByRole('status').filter({ hasText: 'Đã tạo nháp từ OCR trên thiết bị.' })).toBeVisible({ timeout: 30_000 })

  const description = dialog.getByLabel('Mô Tả Đơn Hàng')
  const deliveryDate = dialog.getByLabel('Ngày Giao')
  const amount = dialog.getByLabel('Số Tiền (VND)')
  await amount.fill('130000')
  const firstDraftWasApplied =
    await description.inputValue() === 'Synthetic Shirt ×2'
    && await deliveryDate.inputValue() === '2026-11-19'
    && await dialog.getByLabel('Tên sản phẩm 1').inputValue() === 'Synthetic Shirt'
    && await dialog.getByLabel('Số lượng sản phẩm 1').inputValue() === '2'
  expect(firstDraftWasApplied).toBe(true)

  const blankImageBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1000
    canvas.height = 500
    const context = canvas.getContext('2d')!
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await imageInput.setInputFiles({
    name: 'synthetic-unreadable-ocr.png',
    mimeType: 'image/png',
    buffer: Buffer.from(blankImageBase64, 'base64'),
  })
  await expect(dialog.locator('.order-screenshot-ocr').getByRole('alert')).toContainText('Không đọc được chữ rõ ràng', { timeout: 30_000 })

  await expect(description).toHaveValue('')
  await expect(deliveryDate).toHaveValue('')
  await expect(amount).toHaveValue('130000')
  await expect(dialog.getByLabel('Tên sản phẩm 1')).toHaveValue('')
  const databaseWrites = mock.requests.filter((request) =>
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)
    && (request.path.startsWith('/rest/v1/') || request.path.startsWith('/storage/v1/')),
  )
  expect(databaseWrites.length === 0).toBe(true)
  expect(externalRequests).toEqual([])
})

test('retries an uncertain save after reload with the same UUID and rejects changed payload under that UUID', async ({ page }) => {
  test.setTimeout(45_000)
  await mockSupabase(page, 'admin', { cycles: [mayCycle] })
  const submissions: Array<Record<string, any>> = []
  let mode: 'retry' | 'conflict' = 'retry'
  await page.route('**/rest/v1/rpc/create_order_with_snapshot', async (route) => {
    const payload = route.request().postDataJSON() as Record<string, any>
    submissions.push(payload)
    if (submissions.length === 1) {
      await route.abort('failed')
      return
    }
    if (mode === 'conflict' && payload.p_amount !== submissions[0].p_amount) {
      await route.fulfill({ status: 409, json: { code: '23505', message: 'Idempotency key was already used with a different order payload' } })
      return
    }
    await route.fulfill({ status: 200, json: createdOrderResponse(payload) })
  })

  const openNewOrder = async () => {
    await page.goto('/')
    const appNavigation = page.getByRole('navigation', { name: 'Điều hướng' })
    const localLoginShortcut = page.getByTestId('local-login-admin')
    const emailField = page.getByLabel('Email')
    await expect.poll(async () =>
      await appNavigation.isVisible().catch(() => false)
        || await localLoginShortcut.isVisible().catch(() => false)
        || await emailField.isVisible().catch(() => false),
    ).toBe(true)
    if (!(await appNavigation.isVisible().catch(() => false))) await signIn(page, 'admin')
    await expect(appNavigation).toBeVisible()
    await page.getByRole('button', { name: 'Đơn Hàng', exact: true }).click()
    await page.getByRole('button', { name: 'Thêm Đơn Hàng' }).click()
    return page.getByRole('dialog', { name: 'Thêm Đơn Hàng' })
  }
  const fillOrder = async (dialog: Awaited<ReturnType<typeof openNewOrder>>, amount: string) => {
    await dialog.getByLabel('Mô Tả Đơn Hàng').fill('Synthetic retry order')
    await dialog.getByLabel('Ngày Giao').fill('2026-05-19')
    await dialog.getByLabel('Số Tiền (VND)').fill(amount)
    await dialog.getByLabel('Tên sản phẩm 1').fill('Synthetic item')
    await dialog.getByLabel('Số lượng sản phẩm 1').fill('2')
    await dialog.getByRole('checkbox', { name: 'Tôi đã tự kiểm tra trên Shopee và xác nhận đơn đã giao thành công' }).check()
  }

  let dialog = await openNewOrder()
  await fillOrder(dialog, '120000')
  await dialog.getByRole('button', { name: 'Lưu Đơn Hàng' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Chưa xác định được kết quả lần lưu')
  const firstKey = submissions[0].p_idempotency_key
  expect(firstKey).toMatch(/^[0-9a-f-]{36}$/i)

  await page.reload()
  dialog = await openNewOrder()
  await expect(dialog.getByRole('region', { name: 'Khôi phục lần lưu đơn hàng trước' })).toBeVisible()
  await fillOrder(dialog, '120000')
  await dialog.getByRole('button', { name: 'Lưu Đơn Hàng' }).click()
  await expect(dialog).toBeHidden()
  expect(submissions[1].p_idempotency_key).toBe(firstKey)

  mode = 'conflict'
  await page.evaluate(() => sessionStorage.setItem('shopeelin.pending-add-order-idempotency.v1', '00000000-0000-4000-8000-000000000092'))
  await page.reload()
  dialog = await openNewOrder()
  await fillOrder(dialog, '130000')
  await dialog.getByRole('button', { name: 'Lưu Đơn Hàng' }).click()
  await expect(page.getByRole('alert')).toContainText('Dữ liệu đã thay đổi sau một lần lưu chưa xác định')
  expect(submissions[2].p_idempotency_key).toBe('00000000-0000-4000-8000-000000000092')
  expect(submissions[2].p_amount).not.toBe(submissions[0].p_amount)
})

test('snapshot-backed order description is read-only while legacy description remains editable', async ({ page }) => {
  const snapshotOrder = {
    id: 'snapshot-edit-order', description: 'Saved snapshot product ×2', placed_at: '2026-05-12', amount: 12_000,
    status: 'unpaid' as const, billing_cycle_id: mayCycle.id,
    item_snapshot: { schemaVersion: 2 as const, items: [{ name: 'Saved snapshot product', variant: 'Blue, M', quantity: 2 }] },
  }
  const legacyOrder = {
    id: 'legacy-edit-order', description: 'Legacy freeform description', placed_at: '2026-05-13', amount: 13_000,
    status: 'unpaid' as const, billing_cycle_id: mayCycle.id,
  }
  await mockSupabase(page, 'admin', { cycles: [mayCycle], orders: [snapshotOrder as any, legacyOrder] })
  await page.goto('/')
  await signIn(page, 'admin')
  await page.getByRole('button', { name: 'Đơn Hàng', exact: true }).click()

  const snapshotRow = page.locator('.order-row').filter({ hasText: 'Saved snapshot product' })
  await snapshotRow.getByRole('button', { name: 'Sửa Đơn' }).click()
  let dialog = page.getByRole('dialog', { name: 'Sửa Đơn Hàng' })
  await expect(dialog.getByLabel('Mô Tả Đơn Hàng')).toHaveAttribute('readonly', '')
  await expect(dialog.getByText('Mô tả được tạo từ chi tiết sản phẩm đã lưu nên chỉ xem để tránh lệch dữ liệu.')).toBeVisible()
  await expect(dialog.getByLabel('Ngày Giao')).toBeEnabled()
  await expect(dialog.getByLabel('Số Tiền (VND)')).toBeEnabled()
  await dialog.getByRole('button', { name: 'Đóng' }).click()

  const legacyRow = page.locator('.order-row').filter({ hasText: legacyOrder.description })
  await legacyRow.getByRole('button', { name: 'Sửa Đơn' }).click()
  dialog = page.getByRole('dialog', { name: 'Sửa Đơn Hàng' })
  await expect(dialog.getByLabel('Mô Tả Đơn Hàng')).toBeEditable()
  await expect(dialog.getByLabel('Ngày Giao')).toBeEnabled()
  await expect(dialog.getByLabel('Số Tiền (VND)')).toBeEnabled()
})
