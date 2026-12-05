export type ShopeeOrderOcrItem = {
  name: string
  variant: string | null
  quantity: number
}

export type ShopeeOrderOcrMapping = {
  description: string | null
  deliveryDate: string | null
  payableAmountVnd: number | null
  items: ShopeeOrderOcrItem[] | null
  ambiguous: {
    deliveryDate: boolean
    payableAmountVnd: boolean
    items: boolean
  }
}

function normalizeLabel(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase('vi-VN')
    .replace(/\s+/g, ' ')
    .trim()
}

function validDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function dateValues(line: string) {
  const matches = [...line.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/g)]
  return matches.map((match) => validDate(Number(match[3]), Number(match[2]), Number(match[1]))).filter((value): value is string => Boolean(value))
}

const deliveredLabels = [
  'da giao hang',
  'da giao hang thanh cong',
  'da giao thanh cong',
  'don hang da giao thanh cong',
  'don hang da duoc giao',
  'don hang da nhan hang',
  'giao hang thanh cong',
  'da nhan hang',
  'da nhan duoc hang',
  'don hang da nhan duoc hang',
  'ngay giao hang thanh cong',
  'ngay nhan hang',
]

function isDeliveredAnchor(line: string) {
  const normalized = normalizeLabel(line).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
  if (/\b(?:chua|khong|dang|cho|se)\b/u.test(normalized)) return false
  return deliveredLabels.some((label) => normalized.includes(label))
}

function findDeliveryDate(lines: string[]) {
  const candidates = new Set<string>()
  for (let index = 0; index < lines.length; index += 1) {
    if (!isDeliveredAnchor(lines[index])) continue
    const adjacent = [lines[index]]
    for (const neighbor of [lines[index + 1] ?? '', lines[index - 1] ?? '']) {
      if (/^\s*(?:\d{1,2}:\d{2}\s+)?(?:ngay\s*[:：]?\s*)?\d{1,2}[./-]\d{1,2}[./-]\d{4}(?:\s+\d{1,2}:\d{2})?\s*$/iu.test(normalizeLabel(neighbor))) adjacent.push(neighbor)
    }
    for (const line of adjacent) {
      for (const date of dateValues(line)) candidates.add(date)
    }
  }
  return {
    value: candidates.size === 1 ? [...candidates][0] : null,
    ambiguous: candidates.size > 1,
  }
}

function parseVndAmount(value: string) {
  const candidates = [...value.matchAll(/(?<!\d)(\d{1,3}(?:[.,\s]\d{3})+|\d+)(?:\s*(?:₫|đ|d|vnd))?/giu)]
  const amounts: number[] = []
  for (const candidate of candidates) {
    const raw = candidate[1]
    const hasCurrency = /(?:₫|đ|d|vnd)\s*$/iu.test(candidate[0])
    const hasVndGrouping = /\d{1,3}(?:[.,\s]\d{3})+/u.test(raw)
    if (!hasCurrency && !hasVndGrouping) continue
    const digits = raw.replace(/[.,\s]/g, '')
    if (!digits || !/^\d+$/.test(digits)) continue
    const amount = Number(digits)
    if (Number.isSafeInteger(amount) && amount > 0) amounts.push(amount)
  }
  return amounts
}

function stripVndAmounts(value: string) {
  return value
    .replace(/(?<!\d)\d{1,3}(?:[.,]\d{3})+(?:\s*(?:₫|đ|d|vnd))?/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const payableLabels = [
  /^tong thanh toan\s*[:\-]?\s*(.*)$/,
  /^tong tien thanh toan\s*[:\-]?\s*(.*)$/,
  /^so tien thanh toan\s*[:\-]?\s*(.*)$/,
  /^thanh tien\s*[:\-]?\s*(.*)$/,
]

function findPayableAmount(lines: string[]) {
  const candidates = new Set<number>()
  for (let index = 0; index < lines.length; index += 1) {
    const normalized = normalizeLabel(lines[index]).replace(/[^a-z0-9:.,₫đ\-\s]/giu, ' ').replace(/\s+/g, ' ').trim()
    const pattern = payableLabels.find((candidate) => candidate.test(normalized))
    if (!pattern) continue
    const labelValue = normalized.replace(pattern, '$1').trim()
    const sameLineAmounts = parseVndAmount(labelValue)
    if (sameLineAmounts.length) {
      sameLineAmounts.forEach((amount) => candidates.add(amount))
      continue
    }
    const nextLine = lines[index + 1] ?? ''
    const nextLineIsOnlyAmount = /^\s*[\d.,\s]+\s*(?:₫|đ|d|vnd)?\s*$/iu.test(nextLine)
    if (nextLineIsOnlyAmount) parseVndAmount(nextLine).forEach((amount) => candidates.add(amount))
  }
  return {
    value: candidates.size === 1 ? [...candidates][0] : null,
    ambiguous: candidates.size > 1,
  }
}

function parseItems(lines: string[]) {
  const quantityRows = lines.flatMap((line, index) => {
    const normalized = normalizeLabel(line)
    const labeled = normalized.match(/^so luong\s*[:：]\s*([1-9]\d*)\s*$/i)
    const compact = normalized.match(/^x\s*([1-9]\d*)\s*$/i)
    const match = labeled ?? compact
    if (!match) return []
    const quantity = Number(match[1])
    return Number.isSafeInteger(quantity) ? [{ index, quantity }] : []
  })
  if (!quantityRows.length) return { items: null, ambiguous: false }

  const ignoredLinePrefixes = [
    'chat', 'xem shop', 'sieu thi', 'cua hang', 'ma don hang', 'ngay dat hang', 'ngay giao hang du kien',
    'da giao hang', 'don hang da giao', 'trang thai don hang', 'dia chi nhan hang',
    'nguoi nhan', 'phuong thuc thanh toan', 'thong tin thanh toan', 'tong tien hang',
    'tong thanh toan', 'tong tien thanh toan', 'so tien thanh toan', 'thanh tien',
    'phi van chuyen', 'voucher', 'giam gia', 'su dung xu', 'shop',
  ]
  const isIgnoredProductLine = (line: string) => {
    const normalized = normalizeLabel(line).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
    const isStandaloneTimestamp = /^\s*(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}\s+\d{1,2}:\d{2}|\d{1,2}:\d{2}\s+\d{1,2}[./-]\d{1,2}[./-]\d{4})\s*$/u.test(line)
    return isStandaloneTimestamp
      || normalized === 'shopee'
      || ignoredLinePrefixes.some((prefix) => normalized === prefix || normalized.startsWith(`${prefix} `))
      || deliveredLabels.some((label) => normalized.includes(label))
      || /^\d{1,2}[./-]\d{1,2}[./-]\d{4}$/u.test(normalized)
      || /^https?:\/\//iu.test(line)
      || stripVndAmounts(line).length === 0
  }
  const items: ShopeeOrderOcrItem[] = []
  let blockStart = 0
  for (const quantityRow of quantityRows) {
    const block = lines.slice(blockStart, quantityRow.index)
    blockStart = quantityRow.index + 1
    const explicitTitleIndex = block.findIndex((row) => /^ten san pham\s*[:：]/i.test(normalizeLabel(row)))
    const productRows = explicitTitleIndex >= 0 ? block.slice(explicitTitleIndex) : block
    const variants = productRows.flatMap((row) => {
      if (!/^phan loai hang\s*[:：]/i.test(normalizeLabel(row))) return []
      const value = stripVndAmounts(row.replace(/^[^:：]+[:：]\s*/, ''))
      return value ? [value] : []
    })
    const titles = productRows
      .filter((row) => !/^phan loai hang\s*[:：]/i.test(normalizeLabel(row)))
      .filter((row) => !isIgnoredProductLine(row))
      .map((row) => stripVndAmounts(/^ten san pham\s*[:：]/i.test(normalizeLabel(row)) ? row.replace(/^[^:：]+[:：]\s*/, '') : row))
      .filter(Boolean)
    const name = titles.join(' ').replace(/\s+/g, ' ').trim()
    if (!name || variants.length > 1) return { items: null, ambiguous: true }
    items.push({ name, variant: variants[0] ?? null, quantity: quantityRow.quantity })
  }

  const description = items.map((item) => `${item.name}${item.variant ? ` (${item.variant})` : ''} ×${item.quantity}`).join('; ')
  return { items, description, ambiguous: false }
}

/**
 * Maps only explicit, high-certainty Vietnamese OCR labels. Results are draft
 * candidates only: this parser cannot establish delivery or financial truth.
 */
export function mapShopeeOrderOcrText(text: string): ShopeeOrderOcrMapping {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const deliveryDate = findDeliveryDate(lines)
  const payableAmount = findPayableAmount(lines)
  const parsedItems = parseItems(lines)
  return {
    description: parsedItems.items ? parsedItems.description ?? null : null,
    deliveryDate: deliveryDate.value,
    payableAmountVnd: payableAmount.value,
    items: parsedItems.items,
    ambiguous: {
      deliveryDate: deliveryDate.ambiguous,
      payableAmountVnd: payableAmount.ambiguous,
      items: parsedItems.ambiguous,
    },
  }
}
