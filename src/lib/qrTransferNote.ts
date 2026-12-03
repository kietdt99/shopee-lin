export type QrTransferNoteResult =
  | { status: 'found'; note: string }
  | { status: 'missing' | 'unreadable' | 'ambiguous'; note: '' }

type TlvField = { tag: string; value: Uint8Array; nextOffset: number }

function readTlvField(bytes: Uint8Array, offset: number): TlvField | null {
  if (offset + 4 > bytes.length) return null
  const tag = String.fromCharCode(bytes[offset], bytes[offset + 1])
  const lengthText = String.fromCharCode(bytes[offset + 2], bytes[offset + 3])
  if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lengthText)) return null

  const valueStart = offset + 4
  const valueEnd = valueStart + Number(lengthText)
  if (valueEnd > bytes.length) return null
  return { tag, value: bytes.subarray(valueStart, valueEnd), nextOffset: valueEnd }
}

/** Read only the VietQR/EMVCo additional-data transfer note (62.08). */
export function parseQrTransferNote(payload: string): QrTransferNoteResult {
  const fields = new TextEncoder().encode(payload)
  let offset = 0
  const notes: string[] = []

  while (offset < fields.length) {
    const field = readTlvField(fields, offset)
    if (!field) return { status: 'missing', note: '' }
    offset = field.nextOffset
    if (field.tag !== '62') continue

    let nestedOffset = 0
    while (nestedOffset < field.value.length) {
      const nestedField = readTlvField(field.value, nestedOffset)
      if (!nestedField) return { status: 'missing', note: '' }
      nestedOffset = nestedField.nextOffset
      if (nestedField.tag !== '08') continue

      try {
        const note = new TextDecoder('utf-8', { fatal: true }).decode(nestedField.value).trim()
        if (note) notes.push(note)
      } catch {
        return { status: 'unreadable', note: '' }
      }
    }
  }

  const uniqueNotes = [...new Set(notes)]
  if (uniqueNotes.length > 1) return { status: 'ambiguous', note: '' }
  if (uniqueNotes.length === 1) return { status: 'found', note: uniqueNotes[0] }
  return { status: 'missing', note: '' }
}

export async function decodeQrTransferNote(image: Blob): Promise<QrTransferNoteResult> {
  let bitmap: ImageBitmap | null = null
  try {
    const { default: jsQR } = await import('jsqr')
    bitmap = await createImageBitmap(image)
    const pixelCount = bitmap.width * bitmap.height
    if (bitmap.width < 128 || bitmap.height < 128 || bitmap.width > 4096 || bitmap.height > 4096 || pixelCount > 16_000_000) {
      return { status: 'unreadable', note: '' }
    }

    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return { status: 'unreadable', note: '' }

    const tryDecode = (sourceX: number, sourceY: number, sourceWidth: number, sourceHeight: number) => {
      // Poster screenshots often place the QR away from the center of the full
      // phone screen. Snap crop geometry to whole source pixels so QR modules
      // are not blurred by fractional-pixel resampling. Enlarge small candidate
      // regions slightly so QR modules remain legible on phone captures.
      const cropX = Math.round(sourceX)
      const cropY = Math.round(sourceY)
      const longestSide = Math.max(sourceWidth, sourceHeight)
      const scale = Math.min(1.5, 1200 / longestSide)
      const cropWidth = Math.round(sourceWidth)
      const cropHeight = Math.round(sourceHeight)
      canvas.width = Math.round(cropWidth * scale)
      canvas.height = Math.round(cropHeight * scale)
      context.drawImage(bitmap!, cropX, cropY, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height)
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' })
      return decoded ? parseQrTransferNote(decoded.data) : null
    }

    // Styled VietQR posters contain branding and printed copy around the code.
    // Scan only square image regions that can contain the QR, never OCR or use
    // surrounding text, recipient details, or other QR fields.
    const shortSide = Math.min(bitmap.width, bitmap.height)
    const portrait = bitmap.height > bitmap.width
    const candidateRegions: Array<{ x: number; y: number; side: number }> = []
    const seenRegions = new Set<string>()
    const addSquareRegion = (side: number, centerX: number, centerY: number) => {
      const x = Math.max(0, Math.min(bitmap!.width - side, centerX * bitmap!.width - side / 2))
      const y = Math.max(0, Math.min(bitmap!.height - side, centerY * bitmap!.height - side / 2))
      const region = { x: Math.round(x), y: Math.round(y), side: Math.round(side) }
      const key = `${region.x}:${region.y}:${region.side}`
      if (!seenRegions.has(key)) {
        seenRegions.add(key)
        candidateRegions.push(region)
      }
    }

    candidateRegions.push({ x: 0, y: 0, side: 0 })
    const cropRatios = [1, 0.94, 0.88, 0.82, 0.76, 0.72, 0.70, 0.64, 0.63, 0.58, 0.52, 0.46]
    for (const ratio of cropRatios) {
      const side = shortSide * ratio
      addSquareRegion(side, 0.5, 0.52)
      if (ratio === 0.82 || ratio === 0.70 || ratio === 0.63 || ratio === 0.58) {
        if (portrait) {
          // Phone screenshots can include browser chrome and page margins, so
          // the QR may sit at several points along the tall image axis.
          for (const centerY of [0.36, 0.427, 0.52, 0.66]) addSquareRegion(side, 0.5, centerY)
        } else {
          for (const centerX of [0.36, 0.427, 0.52, 0.66]) addSquareRegion(side, centerX, 0.5)
        }
      }
    }

    let qrWithoutReadableNoteFound = false
    let qrWithUnreadableNoteFound = false
    const decodedNotes = new Set<string>()
    for (const [index, region] of candidateRegions.entries()) {
      // Keep the exhaustive ambiguity check from monopolizing the main thread
      // across many poster crops; allow input, paint, and navigation between tries.
      if (index > 0) await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
      const result = region.side === 0
        ? tryDecode(0, 0, bitmap.width, bitmap.height)
        : tryDecode(region.x, region.y, region.side, region.side)
      if (!result) continue
      if (result.status === 'found') decodedNotes.add(result.note)
      else if (result.status === 'ambiguous') return result
      else if (result.status === 'missing') qrWithoutReadableNoteFound = true
      else if (result.status === 'unreadable') qrWithUnreadableNoteFound = true
    }

    if (decodedNotes.size > 1) return { status: 'ambiguous', note: '' }
    if (decodedNotes.size === 1) return { status: 'found', note: [...decodedNotes][0] }
    if (qrWithUnreadableNoteFound) return { status: 'unreadable', note: '' }
    return qrWithoutReadableNoteFound
      ? { status: 'missing', note: '' }
      : { status: 'unreadable', note: '' }
  } catch {
    return { status: 'unreadable', note: '' }
  } finally {
    bitmap?.close()
  }
}
