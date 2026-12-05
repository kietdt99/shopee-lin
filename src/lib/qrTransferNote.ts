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
      // are not blurred by fractional-pixel resampling.
      const cropX = Math.round(sourceX)
      const cropY = Math.round(sourceY)
      const cropWidth = Math.round(sourceWidth)
      const cropHeight = Math.round(sourceHeight)
      canvas.width = cropWidth
      canvas.height = cropHeight
      context.drawImage(bitmap!, cropX, cropY, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height)
      const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' })
      return decoded ? parseQrTransferNote(decoded.data) : { status: 'unreadable', note: '' } as const
    }

    const fullImageResult = tryDecode(0, 0, bitmap.width, bitmap.height)
    if (fullImageResult.status === 'found' || fullImageResult.status === 'ambiguous') return fullImageResult

    // Styled payment cards can surround a large QR with text and logos. Try a
    // centered square crop before declaring it unreadable; never read printed text.
    const cropSide = Math.min(bitmap.width, bitmap.height) * 0.72
    const cropX = (bitmap.width - cropSide) / 2
    const centerY = bitmap.height * 0.52
    const cropY = Math.max(0, Math.min(bitmap.height - cropSide, centerY - cropSide / 2))
    const centeredResult = tryDecode(cropX, cropY, cropSide, cropSide)
    if (centeredResult.status === 'found' || centeredResult.status === 'ambiguous') return centeredResult
    let qrWithoutNoteFound = fullImageResult.status === 'missing' || centeredResult.status === 'missing'

    // Full-frame VietQR cards can place the square QR at about 82% of the
    // shorter image dimension. Crops that are slightly larger include nearby
    // artwork and may prevent jsQR from locating the code; try the fitted crop.
    const fittedSide = Math.min(bitmap.width, bitmap.height) * 0.82
    const fittedX = (bitmap.width - fittedSide) / 2
    const fittedCenterY = bitmap.height * 0.52
    const fittedY = Math.max(0, Math.min(bitmap.height - fittedSide, fittedCenterY - fittedSide / 2))
    const fittedResult = tryDecode(fittedX, fittedY, fittedSide, fittedSide)
    if (fittedResult.status === 'found' || fittedResult.status === 'ambiguous') return fittedResult
    qrWithoutNoteFound ||= fittedResult.status === 'missing'

    // A phone screenshot of a VietQR poster can include browser/banking chrome
    // above and below the card. The square QR in the supplied poster sits near
    // 43% of the portrait height and is about 63% of the image width. Try that
    // measured poster crop (mirrored on landscape captures) before the broader
    // centered fallback scans; only the QR payload is decoded.
    const posterSide = Math.min(bitmap.width, bitmap.height) * 0.63
    const isPortrait = bitmap.height > bitmap.width
    const posterCenterX = isPortrait ? 0.5 : 0.427
    const posterCenterY = isPortrait ? 0.427 : 0.5
    const posterX = Math.max(0, Math.min(bitmap.width - posterSide, bitmap.width * posterCenterX - posterSide / 2))
    const posterY = Math.max(0, Math.min(bitmap.height - posterSide, bitmap.height * posterCenterY - posterSide / 2))
    const posterResult = tryDecode(posterX, posterY, posterSide, posterSide)
    if (posterResult.status === 'found' || posterResult.status === 'ambiguous') return posterResult
    qrWithoutNoteFound ||= posterResult.status === 'missing'

    for (const ratio of [0.9, 0.8, 0.75, 0.7, 0.65]) {
      const side = Math.min(bitmap.width, bitmap.height) * ratio
      const x = (bitmap.width - side) / 2
      for (const verticalCenterRatio of [0.5, 0.54]) {
        const y = Math.max(0, Math.min(bitmap.height - side, bitmap.height * verticalCenterRatio - side / 2))
        const cropResult = tryDecode(x, y, side, side)
        if (cropResult.status === 'found' || cropResult.status === 'ambiguous') return cropResult
        qrWithoutNoteFound ||= cropResult.status === 'missing'
      }
    }

    return qrWithoutNoteFound
      ? { status: 'missing', note: '' }
      : { status: 'unreadable', note: '' }
  } catch {
    return { status: 'unreadable', note: '' }
  } finally {
    bitmap?.close()
  }
}
