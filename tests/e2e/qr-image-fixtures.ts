import QRCode from 'qrcode'

function tlv(tag: string, value: string) {
  const bytes = Buffer.from(value, 'utf8')
  return `${tag}${String(bytes.byteLength).padStart(2, '0')}${value}`
}

export function qrPayloadWithTransferNote(note: string) {
  const additionalData = tlv('08', note)
  return `000201010212${tlv('62', additionalData)}`
}

export async function createQrPng(payload: string) {
  return QRCode.toBuffer(payload, { type: 'png', errorCorrectionLevel: 'M', margin: 4, scale: 8 })
}

export async function createQrPngWithTransferNote(note: string) {
  return createQrPng(qrPayloadWithTransferNote(note))
}

export const payloadWithNoTransferNote = '00020101021262060902ABCD'
