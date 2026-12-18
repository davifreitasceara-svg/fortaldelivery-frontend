/**
 * Gerador oficial de PIX Copia e Cola (BR Code EMV padrão Banco Central do Brasil)
 * com cálculo de CRC16-CCITT (polinômio 0x1021, inicial 0xFFFF).
 */

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0')
  return `${id}${len}${value}`
}

function cleanAscii(text: string, maxLen: number): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 .\-/]/g, '')
    .trim()
    .slice(0, maxLen)
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff
      } else {
        crc = (crc << 1) & 0xffff
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function buildPixBrCode(opts: {
  chavePix: string
  beneficiario: string
  cidade?: string
  valorCents?: number
  txid?: string
}): string {
  const key = opts.chavePix.trim()
  if (!key) return ''

  const merchantName = cleanAscii(opts.beneficiario || 'RESTAURANTE', 25) || 'RESTAURANTE'
  const merchantCity = cleanAscii(opts.cidade || 'FORTALEZA', 15) || 'FORTALEZA'
  const txidClean =
    cleanAscii(opts.txid || '***', 25).replace(/\s+/g, '') || '***'

  const merchantAccountInfo = tlv(
    '26',
    tlv('00', 'br.gov.bcb.pix') + tlv('01', key),
  )

  const amountPart =
    opts.valorCents && opts.valorCents > 0
      ? tlv('54', (opts.valorCents / 100).toFixed(2))
      : ''

  const additionalData = tlv('62', tlv('05', txidClean))

  const payloadWithoutCrc =
    tlv('00', '01') +
    merchantAccountInfo +
    tlv('52', '0000') +
    tlv('53', '986') +
    amountPart +
    tlv('58', 'BR') +
    tlv('59', merchantName) +
    tlv('60', merchantCity) +
    additionalData +
    '6304'

  return payloadWithoutCrc + crc16Ccitt(payloadWithoutCrc)
}

export function getPixQrImageUrl(brCode: string, size = 220): string {
  if (!brCode) return ''
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(brCode)}`
}
