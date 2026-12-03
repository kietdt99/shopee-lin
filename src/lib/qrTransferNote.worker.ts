import jsQR from 'jsqr'
import { getQrCandidateRegions, parseQrTransferNote, type QrTransferNoteResult } from './qrTransferNote'

const qrWorkerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ImageBitmap>) => void) | null
  postMessage: (message: QrTransferNoteResult) => void
}

qrWorkerScope.onmessage = (event) => {
  const bitmap = event.data
  let result: QrTransferNoteResult | null = null
  try {
    const canvas = new OffscreenCanvas(1, 1)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) {
      result = { status: 'unreadable', note: '' }
    } else {
      const tryDecode = (sourceX: number, sourceY: number, sourceWidth: number, sourceHeight: number) => {
        // Bound canvas work for large captures while retaining enough pixels
        // for dense banking QR codes. Small candidates are enlarged slightly.
        const longestSide = Math.max(sourceWidth, sourceHeight)
        const scale = Math.min(1.5, 1200 / longestSide)
        canvas.width = Math.round(sourceWidth * scale)
        canvas.height = Math.round(sourceHeight * scale)
        context.drawImage(bitmap, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height)
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'attemptBoth' })
        return decoded ? parseQrTransferNote(decoded.data) : null
      }

      const candidateRegions = getQrCandidateRegions(bitmap.width, bitmap.height)
      let qrWithoutReadableNoteFound = false
      let qrWithUnreadableNoteFound = false
      const decodedNotes = new Set<string>()
      for (const region of candidateRegions) {
        const decoded = region.side === 0
          ? tryDecode(0, 0, bitmap.width, bitmap.height)
          : tryDecode(region.x, region.y, region.side, region.side)
        if (!decoded) continue
        if (decoded.status === 'found') decodedNotes.add(decoded.note)
        else if (decoded.status === 'ambiguous') {
          result = decoded
          break
        } else if (decoded.status === 'missing') qrWithoutReadableNoteFound = true
        else if (decoded.status === 'unreadable') qrWithUnreadableNoteFound = true
      }

      if (!result) {
        if (decodedNotes.size > 1) result = { status: 'ambiguous', note: '' }
        else if (decodedNotes.size === 1) result = { status: 'found', note: [...decodedNotes][0] }
        else if (qrWithUnreadableNoteFound) result = { status: 'unreadable', note: '' }
        else result = qrWithoutReadableNoteFound
          ? { status: 'missing', note: '' }
          : { status: 'unreadable', note: '' }
      }
    }
  } catch {
    result = { status: 'unreadable', note: '' }
  } finally {
    bitmap.close()
  }
  qrWorkerScope.postMessage(result ?? { status: 'unreadable', note: '' })
}
