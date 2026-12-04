import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import jsQR from 'jsqr'
import { decodeQrTransferNote, parseQrTransferNote } from '../../src/lib/qrTransferNote'

vi.mock('jsqr', () => ({ default: vi.fn() }))

const payloadWithNote = '00020101021262230819be Lin tra gop s25u'

describe('installment QR transfer note parser', () => {
  it('reads only the EMVCo 62.08 transfer note and trims whitespace', () => {
    expect(parseQrTransferNote(payloadWithNote)).toEqual({ status: 'found', note: 'be Lin tra gop s25u' })
  })

  it('rejects conflicting transfer notes instead of accepting the first one', () => {
    const payload = '00020101021262200806NOTE_A0806NOTE_B'
    expect(parseQrTransferNote(payload)).toEqual({ status: 'ambiguous', note: '' })
  })

  it('accepts repeated identical transfer notes as unambiguous', () => {
    const payload = '00020101021262200806NOTE_A0806NOTE_A'
    expect(parseQrTransferNote(payload)).toEqual({ status: 'found', note: 'NOTE_A' })
  })

  it.each([
    ['payload without additional data', '000201010212'],
    ['additional data without subtag 08', '00020101021262060902ABCD'],
    ['truncated nested field', '00020101021262050810X'],
  ])('returns missing for %s', (_label, payload) => {
    expect(parseQrTransferNote(payload)).toEqual({ status: 'missing', note: '' })
  })

})

describe('QR image note decoding outcomes', () => {
  const close = vi.fn()
  const drawImage = vi.fn()
  const getImageData = vi.fn(() => ({ data: new Uint8ClampedArray(256 * 256 * 4), width: 256, height: 256 }))
  const createElement = vi.fn(() => ({ width: 0, height: 0, getContext: () => ({ drawImage, getImageData }) }))

  beforeEach(() => {
    close.mockClear()
    drawImage.mockClear()
    getImageData.mockClear()
    vi.mocked(jsQR).mockReset()
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 256, height: 256, close }))
    vi.stubGlobal('document', { createElement })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('returns the transfer note decoded from the QR payload', async () => {
    vi.mocked(jsQR).mockReturnValue({ data: payloadWithNote } as ReturnType<typeof jsQR>)
    await expect(decodeQrTransferNote(new Blob(['synthetic QR image']))).resolves.toEqual({ status: 'found', note: 'be Lin tra gop s25u' })
    expect(close).toHaveBeenCalledOnce()
  })

  it('tries a fitted crop for a QR filling about 82% of a full-frame payment card', async () => {
    vi.mocked(jsQR).mockImplementation(() => {
      const [, x, y, width, height] = drawImage.mock.calls.at(-1) ?? []
      const centerY = Number(y) + Number(height) / 2
      const isFittedCrop = Math.abs(Number(width) / 256 - 0.82) < 0.001 && Math.abs(centerY / 256 - 0.52) < 0.001
      return isFittedCrop ? { data: payloadWithNote } as ReturnType<typeof jsQR> : null
    })

    await expect(decodeQrTransferNote(new Blob(['synthetic QR image']))).resolves.toEqual({ status: 'found', note: 'be Lin tra gop s25u' })
  })

  it('distinguishes a readable QR without a transfer note from an unreadable image', async () => {
    vi.mocked(jsQR).mockReturnValue({ data: '000201010212' } as ReturnType<typeof jsQR>)
    await expect(decodeQrTransferNote(new Blob(['synthetic QR image']))).resolves.toEqual({ status: 'missing', note: '' })

    vi.mocked(jsQR).mockReturnValue(null)
    await expect(decodeQrTransferNote(new Blob(['synthetic QR image']))).resolves.toEqual({ status: 'unreadable', note: '' })
  })

  it('keeps malformed image failures explicit', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('invalid image')))
    await expect(decodeQrTransferNote(new Blob(['not an image']))).resolves.toEqual({ status: 'unreadable', note: '' })
    expect(close).not.toHaveBeenCalled()
  })
})
