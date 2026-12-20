import { getToken } from './api'
import { formatBRL } from './format'

interface QzApi {
  api?: {
    setPromiseType?: (fn: (resolver: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => void) => Promise<unknown>) => void
    setSha256Type?: (fn: (data: string) => Promise<string> | string) => void
  }
  security: {
    setSignatureAlgorithm: (alg: string) => void
    setCertificatePromise: (
      fn: (resolve: (cert: string) => void, reject: (err: unknown) => void) => void,
    ) => void
    setSignaturePromise: (
      fn: (
        toSign: string,
      ) => (resolve: (sig: string) => void, reject: (err: unknown) => void) => void,
    ) => void
  }
  websocket: {
    isActive: () => boolean
    connect: (opts?: { retries?: number; delay?: number; usingSecure?: boolean }) => Promise<void>
    disconnect: () => Promise<void>
  }
  printers: {
    find: (query?: string) => Promise<string | string[]>
    getDefault: () => Promise<string>
  }
  configs: {
    create: (
      printer: string | null,
      opts?: { encoding?: string; copies?: number },
    ) => unknown
  }
  print: (config: unknown, data: Array<string | Record<string, unknown>>) => Promise<void>
}

declare global {
  interface Window {
    qz?: QzApi
  }
}

let scriptPromise: Promise<QzApi> | null = null
let securityInitialized = false

function loadQzScript(): Promise<QzApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Ambiente sem navegador'))
  }
  if (window.qz) return Promise.resolve(window.qz)
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise<QzApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-qz-tray="1"]',
    )
    if (existing && window.qz) {
      resolve(window.qz)
      return
    }
    const s = document.createElement('script')
    s.src = '/qz/qz-tray.js'
    s.async = true
    s.dataset.qzTray = '1'
    s.onload = () => {
      if (window.qz) resolve(window.qz)
      else reject(new Error('QZ Tray script carregou, mas window.qz não foi definido.'))
    }
    s.onerror = () => {
      scriptPromise = null
      reject(new Error('Falha ao carregar /qz/qz-tray.js'))
    }
    document.head.appendChild(s)
  })
  return scriptPromise
}

function initQzSecurity(qz: QzApi) {
  if (securityInitialized) return
  securityInitialized = true

  // Usa Promise nativo do navegador (qz-tray.js já tem SHA-256 síncrono embutido!)
  if (qz.api?.setPromiseType) {
    qz.api.setPromiseType((resolver) => new Promise(resolver))
  }

  qz.security.setSignatureAlgorithm('SHA256')
  qz.security.setCertificatePromise((resolve, reject) => {
    const token = getToken()
    fetch('/api/admin/qz/cert', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(resolve)
      .catch(reject)
  })

  qz.security.setSignaturePromise((toSign: string) => {
    return (resolve, reject) => {
      const token = getToken()
      fetch('/api/admin/qz/sign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ request: toSign }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((d: { signature?: string }) => {
          if (d?.signature) resolve(d.signature)
          else reject(new Error('Assinatura vazia'))
        })
        .catch(reject)
    }
  })
}

export function isQzConnected(): boolean {
  return Boolean(typeof window !== 'undefined' && window.qz?.websocket?.isActive())
}

export async function connectQz(): Promise<QzApi> {
  const qz = await loadQzScript()
  initQzSecurity(qz)
  if (!qz.websocket.isActive()) {
    const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:'
    await qz.websocket.connect({
      retries: 1,
      delay: 0.3,
      usingSecure: isHttps,
    })
  }
  return qz
}

export async function listQzPrinters(): Promise<string[]> {
  const qz = await connectQz()
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(
      () =>
        reject(
          new Error(
            'Tempo esgotado. Olhe na barra de tarefas do Windows: o QZ Tray pode estar aguardando você clicar em "Allow / Permitir"!',
          ),
        ),
      15000,
    ),
  )
  const found = await Promise.race([qz.printers.find(), timeout])
  if (Array.isArray(found)) return found
  return found ? [found] : []
}

export function isVirtualWindowsPrinter(name?: string | null): boolean {
  return /(microsoft print to pdf|microsoft xps|onenote|fax|send to onenote|adobe pdf|foxit|cutepdf|pdfcreator|bullzip|save as pdf)/i.test(
    String(name || ''),
  )
}

async function resolvePhysicalQzPrinter(
  qz: QzApi,
  preferredName?: string | null,
): Promise<string> {
  const cleanPreferred = (preferredName || '').trim()
  if (cleanPreferred && !isVirtualWindowsPrinter(cleanPreferred)) {
    return cleanPreferred
  }
  try {
    const def = (await qz.printers.getDefault()) || ''
    if (def.trim() && !isVirtualWindowsPrinter(def)) {
      return def.trim()
    }
  } catch {
    // continua para listar todas
  }
  const found = await qz.printers.find()
  const all = (Array.isArray(found) ? found : found ? [found] : [])
    .map((p) => String(p).trim())
    .filter(Boolean)
  const physical = all.filter((p) => !isVirtualWindowsPrinter(p))
  if (physical.length > 0) {
    const thermal = physical.find((p) =>
      /(epson|tm-|bematech|elgin|daruma|tanca|sweda|control\s*id|pos|receipt|termic|thermal|mp-4200|i9|i8)/i.test(
        p,
      ),
    )
    return thermal || physical[0]
  }
  throw new Error(
    'Nenhuma impressora térmica física encontrada (somente impressoras virtuais de PDF). Conecte a impressora térmica no Windows.',
  )
}

export async function getDefaultQzPrinter(): Promise<string> {
  const qz = await connectQz()
  return resolvePhysicalQzPrinter(qz)
}

export interface ReceiptLayoutConfig {
  header_title: string
  header_subtitle: string
  show_store_logo: boolean
  show_store_address: boolean
  show_order_number_big: boolean
  show_customer_phone: boolean
  show_customer_address: boolean
  show_item_obs: boolean
  font_size: 'normal' | 'grande'
  separator_style: 'tracos' | 'iguais' | 'estrelas' | 'pontos'
  footer_message: string
  footer_social: string
  paper_width_mm: number
  auto_cut: boolean
  open_drawer: boolean
  extra_feed_lines: number
  // Automação de Impressão e Comanda de Produção (Cozinha)
  auto_print_on_new_order?: boolean
  print_kitchen_ticket?: boolean
  kitchen_ticket_copies?: number
  // Via de Produção (Cozinha)
  kitchen_title?: string
  kitchen_font_size?: 'grande' | 'normal'
  kitchen_show_customer?: boolean
  kitchen_show_prices?: boolean
  kitchen_footer_message?: string
  // Via da Mesa (Conferência / Pedir a Conta)
  table_title: string
  table_show_open_time: boolean
  table_show_service_fee_suggestion: boolean
  table_service_fee_pct: number
  table_show_split: boolean
  table_footer_message: string
}

export const DEFAULT_RECEIPT_LAYOUT: ReceiptLayoutConfig = {
  header_title: '',
  header_subtitle: '',
  show_store_logo: true,
  show_store_address: true,
  show_order_number_big: true,
  show_customer_phone: true,
  show_customer_address: true,
  show_item_obs: true,
  font_size: 'normal',
  separator_style: 'tracos',
  footer_message: 'Obrigado pela preferência!',
  footer_social: '',
  paper_width_mm: 80,
  auto_cut: true,
  open_drawer: true,
  extra_feed_lines: 4,
  auto_print_on_new_order: false,
  print_kitchen_ticket: true,
  kitchen_ticket_copies: 1,
  kitchen_title: 'COMANDA DE PRODUCAO',
  kitchen_font_size: 'grande',
  kitchen_show_customer: true,
  kitchen_show_prices: false,
  kitchen_footer_message: 'Comanda de Producao — Conferir observacoes!',
  table_title: 'CONFERENCIA DE MESA',
  table_show_open_time: true,
  table_show_service_fee_suggestion: true,
  table_service_fee_pct: 10,
  table_show_split: true,
  table_footer_message: 'Conferencia de consumo - nao vale como documento fiscal.',
}

// ======================= ESC/POS BUILDER =======================
const ESC_INIT = '\x1B\x40'
const CODEPAGE_CP860 = '\x1B\x74\x03' // PC860 Portuguese (EPSON TM-T20 / Bematech / Elgin)
const FONT_A = '\x1B\x4D\x00' // ESC M 0 — Fonte A (12x24)
const ALIGN_LEFT = '\x1B\x61\x00'
const ALIGN_CENTER = '\x1B\x61\x01'
const BOLD_ON = '\x1B\x45\x01'
const BOLD_OFF = '\x1B\x45\x00'
const DOUBLE_ON = '\x1D\x21\x11'
const DOUBLE_HEIGHT_ON = '\x1D\x21\x01'
const DOUBLE_OFF = '\x1D\x21\x00'
const CUT_PAPER = '\x1B\x69' // Mesmo comando exato do FortalDelivery legado (EPSON TM-T20)
const DRAWER_PULSE = '\x10\x14\x01\x00\x05' // Mesmo pulso exato do FortalDelivery legado

function resolveAbsoluteLogoUrl(logoUrl?: string | null): string | null {
  if (!logoUrl || !logoUrl.trim()) return null
  const raw = logoUrl.trim()
  if (raw.startsWith('http://') || raw.startsWith('https://') || raw.startsWith('data:')) {
    return raw
  }
  const normalized = raw.startsWith('/') ? raw : `/uploads/${raw}`
  return `${window.location.origin}${normalized}`
}

/**
 * Converte a logo da loja em PNG monocromático de alto contraste (base64 sem prefixo)
 * para impressão direta na térmica via QZ Tray ESC/POS.
 */
async function prepareThermalLogoBase64(
  logoUrl?: string | null,
  widthMm = 80,
): Promise<string | null> {
  const abs = resolveAbsoluteLogoUrl(logoUrl)
  if (!abs) return null
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = setTimeout(() => resolve(null), 3500)
    img.onload = () => {
      clearTimeout(timer)
      try {
        const maxW = widthMm <= 58 ? 200 : 260
        const maxH = 110
        const scale = Math.min(maxW / Math.max(1, img.width), maxH / Math.max(1, img.height), 1)
        const w = Math.max(24, Math.round(img.width * scale))
        const h = Math.max(24, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return resolve(null)
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        // Aumenta o contraste para ficar nítido no papel térmico preto e branco
        const imgData = ctx.getImageData(0, 0, w, h)
        const d = imgData.data
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
          const bw = lum < 175 ? 0 : 255
          d[i] = bw
          d[i + 1] = bw
          d[i + 2] = bw
          d[i + 3] = 255
        }
        ctx.putImageData(imgData, 0, 0)
        const dataUrl = canvas.toDataURL('image/png')
        resolve(dataUrl.replace(/^data:image\/png;base64,/, ''))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => {
      clearTimeout(timer)
      resolve(null)
    }
    img.src = abs
  })
}

function cleanEscPos(text: string): string {
  return text
    .replace(/\u00A0/g, ' ')
    .replace(/[•·]/g, '-')
    .replace(/[–—]/g, '-')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function wrapTextLines(text: string, maxCols: number, prefix = ''): string[] {
  const clean = cleanEscPos(text)
  if (!clean) return []
  const avail = Math.max(10, maxCols - prefix.length)
  const words = clean.split(' ')
  const out: string[] = []
  let line = ''
  for (const w of words) {
    if (!line) {
      line = w
    } else if (line.length + 1 + w.length <= avail) {
      line += ` ${w}`
    } else {
      out.push(`${prefix}${line}\n`)
      line = w
    }
  }
  if (line) out.push(`${prefix}${line}\n`)
  return out
}

function centerBanner(text: string, cols: number, fillChar = '-'): string {
  const clean = cleanEscPos(text)
  if (clean.length + 2 >= cols) return `${clean.slice(0, cols)}\n`
  const rem = cols - clean.length - 2
  const left = Math.floor(rem / 2)
  const right = rem - left
  return `${fillChar.repeat(left)} ${clean} ${fillChar.repeat(right)}\n`
}

function formatEscPosObs(rawObs: string, cols: number, _big: boolean): string[] {
  const raw = (rawObs || '').trim()
  if (!raw) return []
  const parts = raw
    .split(/\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean)

  const seen = new Set<string>()
  const out: string[] = []

  for (const part of parts) {
    let cleaned = part
    let isObsPrefix = false
    if (/^obs\s*:/i.test(cleaned)) {
      isObsPrefix = true
      cleaned = cleaned.replace(/^obs\s*:/i, '').trim()
    }
    if (!cleaned) continue
    const norm = cleanEscPos(cleaned).toLowerCase()
    if (!norm || seen.has(norm)) continue
    if (
      isObsPrefix &&
      Array.from(seen).some((prev) => prev.startsWith(norm) || norm.startsWith(prev))
    ) {
      continue
    }
    seen.add(norm)

    const colonIdx = cleaned.indexOf(':')
    if (!isObsPrefix && colonIdx > 0 && colonIdx < 65) {
      const label = cleanEscPos(cleaned.slice(0, colonIdx))
      const val = cleanEscPos(cleaned.slice(colonIdx + 1))
      const subItems = val
        .split(/\s*,\s*/)
        .map((x) => x.trim())
        .filter(Boolean)
      // Evita imprimir rótulo órfão vazio (ex.: "Itens:" sem nenhum item depois)
      if (subItems.length === 0) continue
      out.push(ALIGN_LEFT)
      if (label) {
        out.push(BOLD_ON, centerBanner(label.toUpperCase(), cols, '-'), BOLD_OFF)
      }
      // Agrupa em 2 colunas de ponta a ponta quando cabem na linha; se for único e curto, usa largura dupla!
      let i = 0
      while (i < subItems.length) {
        const cur = cleanEscPos(subItems[i])
        const next = i + 1 < subItems.length ? cleanEscPos(subItems[i + 1]) : ''
        if (next && cur.length + next.length + 6 <= cols) {
          out.push(DOUBLE_HEIGHT_ON, BOLD_ON, padLine(`- ${cur}`, `- ${next}`, cols), BOLD_OFF, DOUBLE_OFF)
          i += 2
        } else if (subItems.length === 1 && cur.length <= Math.floor(cols / 2)) {
          out.push(ALIGN_CENTER, DOUBLE_ON, BOLD_ON, `${cur.toUpperCase()}\n`, BOLD_OFF, DOUBLE_OFF, ALIGN_LEFT)
          i += 1
        } else {
          out.push(DOUBLE_HEIGHT_ON, BOLD_ON)
          for (const l of wrapTextLines(cur, cols, '- ')) out.push(l)
          out.push(BOLD_OFF, DOUBLE_OFF)
          i += 1
        }
      }
    } else {
      out.push(ALIGN_LEFT, DOUBLE_HEIGHT_ON, BOLD_ON)
      for (const l of wrapTextLines(`OBS: ${cleaned}`, cols)) out.push(l)
      out.push(BOLD_OFF, DOUBLE_OFF)
    }
  }
  return out
}

function padLine(left: string, right: string, cols: number): string {
  const cleanL = cleanEscPos(left)
  const cleanR = cleanEscPos(right)
  const space = Math.max(1, cols - cleanL.length - cleanR.length)
  if (cleanL.length + cleanR.length + 1 > cols) {
    const maxL = Math.max(4, cols - cleanR.length - 1)
    return `${cleanL.slice(0, maxL)} ${cleanR}\n`
  }
  return `${cleanL}${' '.repeat(space)}${cleanR}\n`
}

export interface EscPosTicketItem {
  prd_qtd: number
  prd_descr: string
  prd_valor: number
  prd_obs?: string | null
  adicionais?: Array<{ adc_descr: string; adc_valor: number }>
}

export interface EscPosReceiptOptions {
  storeName: string
  storeAddress?: string
  storePhone?: string
  storeDoc?: string
  attendantName?: string
  sectorName?: string
  orderNumber: number
  badgeText: string
  dateText: string
  customerName: string
  customerPhone?: string
  addressText?: string
  items: EscPosTicketItem[]
  showPrices: boolean
  subtotalCents?: number
  freteCents?: number
  descontoCents?: number
  cupom?: string | null
  totalCents?: number
  paymentMethod?: string
  footerNote?: string
  widthMm?: number
  openDrawer?: boolean
  layout?: Partial<ReceiptLayoutConfig>
}

export function buildEscPosReceipt(opts: EscPosReceiptOptions): string[] {
  const lay: ReceiptLayoutConfig = {
    ...DEFAULT_RECEIPT_LAYOUT,
    ...(opts.layout || {}),
  }
  const effectiveWidth = opts.widthMm || lay.paper_width_mm || 80
  // Usa a largura nativa completa da impressora (sem limitar com GS L / GS W)
  const cols = effectiveWidth <= 58 ? 32 : 48
  const sepChar =
    lay.separator_style === 'iguais'
      ? '='
      : lay.separator_style === 'estrelas'
        ? '*'
        : lay.separator_style === 'pontos'
          ? '.'
          : '-'
  const sep = `${sepChar.repeat(cols)}\n`
  const sepEq = `${'='.repeat(cols)}\n`
  const bigItems = lay.font_size === 'grande'

  const headerTitle = cleanEscPos(lay.header_title || opts.storeName).toUpperCase()

  const data: string[] = [
    ESC_INIT,
    CODEPAGE_CP860,
    FONT_A,
    ALIGN_CENTER,
    BOLD_ON,
    DOUBLE_ON,
    `${headerTitle}\n`,
    DOUBLE_OFF,
  ]

  if (lay.header_subtitle && lay.header_subtitle.trim()) {
    data.push(BOLD_OFF, `${cleanEscPos(lay.header_subtitle)}\n`, BOLD_ON)
  }
  if (lay.show_store_address) {
    if (opts.storeAddress && opts.storeAddress.trim()) {
      data.push(BOLD_OFF, `${cleanEscPos(opts.storeAddress)}\n`, BOLD_ON)
    }
    if (opts.storePhone && opts.storePhone.trim()) {
      data.push(BOLD_OFF, `Fone: ${cleanEscPos(opts.storePhone)}\n`, BOLD_ON)
    }
    if (opts.storeDoc && opts.storeDoc.trim()) {
      data.push(BOLD_OFF, `CNPJ/CPF: ${cleanEscPos(opts.storeDoc)}\n`, BOLD_ON)
    }
  }

  if (opts.sectorName) {
    data.push(`[ ${cleanEscPos(opts.sectorName).toUpperCase()} ]\n`)
  }
  data.push(`${cleanEscPos(opts.badgeText).toUpperCase()}\n`, BOLD_OFF, sepEq)

  const printedNow = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  data.push(ALIGN_LEFT, `IMPRESSO EM ${printedNow}\n`)
  data.push(ALIGN_CENTER, `*** NAO E DOCUMENTO FISCAL ***\n`)

  if (lay.show_order_number_big) {
    data.push(BOLD_ON, DOUBLE_ON, `PEDIDO #${opts.orderNumber}\n`, DOUBLE_OFF, BOLD_OFF)
  } else {
    data.push(BOLD_ON, `PEDIDO #${opts.orderNumber}\n`, BOLD_OFF)
  }

  data.push(`ABERTO EM ${cleanEscPos(opts.dateText)}\n`, sep, ALIGN_LEFT)

  const isProductionTicket = !opts.showPrices && Boolean(opts.sectorName)
  if (opts.customerName && opts.customerName.trim()) {
    if (isProductionTicket && bigItems) {
      data.push(DOUBLE_HEIGHT_ON, `${BOLD_ON}Cliente: ${cleanEscPos(opts.customerName)}${BOLD_OFF}\n`, DOUBLE_OFF)
    } else {
      data.push(`${BOLD_ON}Cliente:${BOLD_OFF} ${cleanEscPos(opts.customerName)}\n`)
    }
  }
  if (lay.show_customer_phone && opts.customerPhone) {
    data.push(`${BOLD_ON}Fone:${BOLD_OFF} ${cleanEscPos(opts.customerPhone)}\n`)
  }
  if (lay.show_customer_address && opts.addressText) {
    data.push(`${BOLD_ON}Local:${BOLD_OFF} ${cleanEscPos(opts.addressText)}\n`)
  }
  data.push(sep)

  if (opts.showPrices) {
    data.push(BOLD_ON + padLine('QTD ITEM (V.Unit)', 'TOTAL', cols) + BOLD_OFF)
  } else {
    data.push(DOUBLE_HEIGHT_ON, `${BOLD_ON}ITENS PARA PREPARO${BOLD_OFF}\n`, DOUBLE_OFF)
  }
  const totalItemUnits = opts.items.reduce((s, x) => s + (x.prd_qtd || 1), 0)
  for (const it of opts.items) {
    const unitNum = (it.prd_valor / 100).toFixed(2).replace('.', ',')
    const left = opts.showPrices
      ? `${it.prd_qtd}x ${cleanEscPos(it.prd_descr)} (${unitNum})`
      : `${it.prd_qtd}x ${cleanEscPos(it.prd_descr)}`
    if (opts.showPrices) {
      if (bigItems) data.push(DOUBLE_HEIGHT_ON)
      data.push(BOLD_ON + padLine(left, formatBRL(it.prd_valor * it.prd_qtd), cols) + BOLD_OFF)
      if (bigItems) data.push(DOUBLE_OFF)
    } else if (bigItems) {
      // Na via de produção (cozinha), usa fonte 2x (largura + altura dupla) em negrito para leitura fácil à distância
      data.push(DOUBLE_ON, BOLD_ON)
      for (const l of wrapTextLines(left.toUpperCase(), Math.max(12, Math.floor(cols / 2)))) {
        data.push(l)
      }
      data.push(BOLD_OFF, DOUBLE_OFF)
    } else {
      data.push(DOUBLE_HEIGHT_ON, BOLD_ON)
      for (const l of wrapTextLines(left, cols)) {
        data.push(l)
      }
      data.push(BOLD_OFF, DOUBLE_OFF)
    }
    for (const a of it.adicionais || []) {
      const aLeft = ` + ${cleanEscPos(a.adc_descr)}`
      if (opts.showPrices && a.adc_valor > 0) {
        data.push(padLine(aLeft, formatBRL(a.adc_valor), cols))
      } else if (isProductionTicket && bigItems) {
        data.push(DOUBLE_HEIGHT_ON, BOLD_ON, `${aLeft}\n`, BOLD_OFF, DOUBLE_OFF)
      } else {
        data.push(`${aLeft}\n`)
      }
    }
    if (lay.show_item_obs && it.prd_obs && it.prd_obs.trim()) {
      data.push(...formatEscPosObs(it.prd_obs, cols, bigItems))
    }
  }

  data.push(sep)

  if (opts.showPrices && opts.totalCents !== undefined) {
    data.push(padLine('Qtd. Total de Itens:', String(totalItemUnits), cols))
    if (opts.subtotalCents !== undefined) {
      data.push(padLine('Subtotal:', formatBRL(opts.subtotalCents), cols))
    }
    if ((opts.freteCents || 0) > 0) {
      data.push(padLine('Taxa de Entrega:', formatBRL(opts.freteCents!), cols))
    }
    if ((opts.descontoCents || 0) > 0) {
      const label = opts.cupom ? `Desconto (${opts.cupom}):` : 'Desconto:'
      data.push(padLine(label, `-${formatBRL(opts.descontoCents!)}`, cols))
    }
    data.push(
      BOLD_ON,
      DOUBLE_ON,
      padLine('TOTAL:', formatBRL(opts.totalCents), Math.floor(cols / 2)),
      DOUBLE_OFF,
      BOLD_OFF,
    )
    if (opts.paymentMethod) {
      data.push(
        sep,
        ALIGN_LEFT,
        `${BOLD_ON}FORMA DE PAGAMENTO${BOLD_OFF}\n`,
        padLine(cleanEscPos(opts.paymentMethod).toUpperCase(), formatBRL(opts.totalCents), cols),
      )
    }
    if (opts.attendantName && opts.attendantName.trim()) {
      data.push(`Atendente: ${cleanEscPos(opts.attendantName)}\n`)
    }
  } else {
    data.push(`${BOLD_ON}Total de itens do setor: ${totalItemUnits}${BOLD_OFF}\n`)
  }

  const finalFooter = cleanEscPos(
    opts.footerNote || lay.footer_message || 'Obrigado pela preferência!',
  )
  data.push(sep, ALIGN_CENTER, `${finalFooter}\n`)
  if (lay.footer_social && lay.footer_social.trim()) {
    data.push(`${cleanEscPos(lay.footer_social)}\n`)
  }

  const feedLines = Math.max(7, Math.min(10, lay.extra_feed_lines || 7))
  data.push('\x0A'.repeat(feedLines))

  if (lay.auto_cut) {
    data.push(CUT_PAPER)
  }
  if ((opts.openDrawer ?? lay.open_drawer) && lay.open_drawer) {
    data.push(DRAWER_PULSE)
  }

  return data
}

const DRINK_KEYWORD_RE =
  /\b(bebida|bebidas|refrigerante|refrigerantes|refri|suco|sucos|agua|água|coca|guarana|guaraná|pepsi|fanta|sprite|kuait|kuat|cerveja|cervejas|chopp|heineken|skol|brahma|budweiser|stella|corona|milkshake|shake|vitamina|cha|chá|h2oh|schweppes|tonica|tônica|energetico|energético|red\s*bull|monster|vinho|drink|drinks|caipirinha|soda|limonada|matte|mate|del\s*valle|kappo|tampico|gatorade)\b/i

export function isDrinkText(text: string): boolean {
  if (!text) return false
  return DRINK_KEYWORD_RE.test(text)
}

export interface ProductionTicketSplit {
  stationLabel: string
  items: EscPosTicketItem[]
}

/**
 * Separa os itens de um pedido em comandas independentes de produção
 * (ex.: COZINHA / PIZZA separada de BEBIDAS), inclusive extraindo a bebida
 * escolhida dentro de um Combo para sair destacável em outra comanda.
 */
export function splitProductionTickets(
  items: EscPosTicketItem[],
  customFoodLabel = 'COZINHA',
): ProductionTicketSplit[] {
  const foodItems: EscPosTicketItem[] = []
  const drinkItems: EscPosTicketItem[] = []

  for (const it of items || []) {
    const qty = it.prd_qtd || 1
    const descr = (it.prd_descr || '').trim()
    const obs = (it.prd_obs || '').trim()
    const isExplicitCombo = /^(combo|combinado)\b/i.test(descr)

    // Bebida avulsa (mesmo com Tamanho | Versão no obs!) vai SEMPRE para a comanda de BEBIDAS
    if (!isExplicitCombo && isDrinkText(descr)) {
      // Remove "Tamanho: 400ml" redundante quando "(400ml)" já está no nome da bebida
      let cleanedObs = obs
      if (cleanedObs) {
        const segs = cleanedObs
          .split('|')
          .map((s) => s.trim())
          .filter(Boolean)
          .filter((s) => {
            const c = cleanEscPos(s)
            if (/^tamanho\s*:/i.test(c)) {
              const val = c.split(':')[1]?.trim() || ''
              if (val && descr.toLowerCase().includes(val.toLowerCase())) {
                return false
              }
            }
            return true
          })
        cleanedObs = segs.join(' | ')
      }
      drinkItems.push({ ...it, prd_obs: cleanedObs })
      continue
    }

    if (obs) {
      const segments = obs
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean)
      const keptFoodSegs: string[] = []
      const extractedDrinks: string[] = []

      for (const seg of segments) {
        const cleanSeg = cleanEscPos(seg)
        const colonIdx = cleanSeg.indexOf(':')
        const segLabel = colonIdx > 0 ? cleanSeg.slice(0, colonIdx).trim() : ''
        const segVal = colonIdx > 0 ? cleanSeg.slice(colonIdx + 1).trim() : cleanSeg

        if (segLabel && isDrinkText(segLabel) && segVal) {
          // Ex.: "Escolha sua Bebida: COCA COLA NORMAL (400ML)"
          const parts = segVal
            .split(/\s*[,+]\s*/)
            .map((p) => p.trim())
            .filter(Boolean)
          if (parts.length > 0) {
            extractedDrinks.push(...parts)
          } else {
            extractedDrinks.push(segVal)
          }
        } else {
          keptFoodSegs.push(seg)
        }
      }

      if (extractedDrinks.length > 0) {
        for (const dName of extractedDrinks) {
          drinkItems.push({
            prd_qtd: qty,
            prd_descr: dName,
            prd_valor: 0,
            prd_obs: '',
          })
        }
        foodItems.push({
          ...it,
          prd_obs: keptFoodSegs.join(' | '),
        })
        continue
      }
    }

    foodItems.push(it)
  }

  const result: ProductionTicketSplit[] = []
  if (foodItems.length > 0) {
    result.push({ stationLabel: customFoodLabel, items: foodItems })
  }
  if (drinkItems.length > 0) {
    result.push({ stationLabel: 'BEBIDAS', items: drinkItems })
  }
  return result
}

export interface EscPosProductionOptions {
  orderNumber: number
  stationLabel?: string
  scheduleText?: string
  items: EscPosTicketItem[]
  widthMm?: number
  layout?: Partial<ReceiptLayoutConfig>
}

/**
 * Comanda de Produção ultra-limpa (zero poluição visual / economia de bobina):
 * Imprime SOMENTE o número do pedido, o setor (quando separado) e os itens em fonte grande.
 */
export function buildEscPosProductionTicket(opts: EscPosProductionOptions): string[] {
  const lay: ReceiptLayoutConfig = {
    ...DEFAULT_RECEIPT_LAYOUT,
    ...(opts.layout || {}),
  }
  const effectiveWidth = opts.widthMm || lay.paper_width_mm || 80
  const cols = effectiveWidth <= 58 ? 32 : 48
  const sepChar =
    lay.separator_style === 'iguais'
      ? '='
      : lay.separator_style === 'estrelas'
        ? '*'
        : lay.separator_style === 'pontos'
          ? '.'
          : '-'
  const sep = `${sepChar.repeat(cols)}\n`
  const bigItems = (lay.kitchen_font_size || 'grande') === 'grande'

  const data: string[] = [ESC_INIT, CODEPAGE_CP860, FONT_A]

  // Margem superior equilibrada para prender no comandeiro/trilho sem tampar o nº do pedido
  data.push('\x0A'.repeat(2))

  // Apenas o número do pedido em destaque + setor (se houver)
  data.push(ALIGN_CENTER, BOLD_ON, DOUBLE_ON, `PEDIDO #${opts.orderNumber}\n`, DOUBLE_OFF, BOLD_OFF)
  if (opts.stationLabel && opts.stationLabel.trim()) {
    data.push(
      ALIGN_CENTER,
      BOLD_ON,
      DOUBLE_HEIGHT_ON,
      `${cleanEscPos(opts.stationLabel).toUpperCase()}\n`,
      DOUBLE_OFF,
      BOLD_OFF,
    )
  }
  if (opts.scheduleText && opts.scheduleText.trim()) {
    data.push(
      ALIGN_CENTER,
      BOLD_ON,
      `AGENDADO: ${cleanEscPos(opts.scheduleText).toUpperCase()}\n`,
      BOLD_OFF,
    )
  }

  data.push(ALIGN_LEFT, sep)

  const halfCols = Math.max(12, Math.floor(cols / 2))
  for (let idx = 0; idx < opts.items.length; idx++) {
    const it = opts.items[idx]
    if (idx > 0) {
      // Espaço limpo entre itens diferentes na mesma comanda
      data.push('\n')
    }
    const left = `${it.prd_qtd}x ${cleanEscPos(it.prd_descr)}`
    if (bigItems) {
      data.push(DOUBLE_ON, BOLD_ON)
      for (const l of wrapTextLines(left.toUpperCase(), halfCols)) {
        data.push(l)
      }
      data.push(BOLD_OFF, DOUBLE_OFF)
    } else {
      data.push(DOUBLE_HEIGHT_ON, BOLD_ON)
      for (const l of wrapTextLines(left.toUpperCase(), cols)) {
        data.push(l)
      }
      data.push(BOLD_OFF, DOUBLE_OFF)
    }

    for (const a of it.adicionais || []) {
      const aLeft = `+ ${cleanEscPos(a.adc_descr).toUpperCase()}`
      if (bigItems) {
        data.push(DOUBLE_ON, BOLD_ON)
        for (const l of wrapTextLines(aLeft, halfCols)) data.push(l)
        data.push(BOLD_OFF, DOUBLE_OFF)
      } else {
        data.push(DOUBLE_HEIGHT_ON, BOLD_ON)
        for (const l of wrapTextLines(aLeft, cols)) data.push(l)
        data.push(BOLD_OFF, DOUBLE_OFF)
      }
    }

    if (lay.show_item_obs && it.prd_obs && it.prd_obs.trim()) {
      const segments = it.prd_obs
        .split('|')
        .map((s) => cleanEscPos(s))
        .filter(Boolean)
      for (const seg of segments) {
        const colonIdx = seg.indexOf(':')
        const isNote = /^obs\b/i.test(seg)
        if (!isNote && colonIdx > 0 && colonIdx < 52) {
          const val = seg.slice(colonIdx + 1).trim()
          const subItems = val
            .split(/\s*(?:,|\+)\s*/)
            .map((x) => x.trim())
            .filter(Boolean)
          for (const sub of subItems) {
            const lineTxt = `- ${sub.toUpperCase()}`
            if (bigItems) {
              data.push(DOUBLE_ON, BOLD_ON)
              for (const l of wrapTextLines(lineTxt, halfCols)) data.push(l)
              data.push(BOLD_OFF, DOUBLE_OFF)
            } else {
              data.push(DOUBLE_HEIGHT_ON, BOLD_ON)
              for (const l of wrapTextLines(lineTxt, cols)) data.push(l)
              data.push(BOLD_OFF, DOUBLE_OFF)
            }
          }
        } else {
          const noteTxt = isNote ? seg.toUpperCase() : `OBS: ${seg.toUpperCase()}`
          if (bigItems) {
            data.push(DOUBLE_ON, BOLD_ON)
            for (const l of wrapTextLines(noteTxt, halfCols)) data.push(l)
            data.push(BOLD_OFF, DOUBLE_OFF)
          } else {
            data.push(DOUBLE_HEIGHT_ON, BOLD_ON)
            for (const l of wrapTextLines(noteTxt, cols)) data.push(l)
            data.push(BOLD_OFF, DOUBLE_OFF)
          }
        }
      }
    }
  }

  // Margem inferior equilibrada antes do corte
  data.push('\x0A'.repeat(7))

  if (lay.auto_cut) {
    data.push(CUT_PAPER)
  }

  return data
}

export async function printEscPosSilent(
  printerName: string | undefined | null,
  escPosLines: string[],
  copies = 1,
  logoOpts?: { logoUrl?: string | null; showLogo?: boolean; widthMm?: number },
): Promise<void> {
  const qz = await connectQz()
  const target = await resolvePhysicalQzPrinter(qz, printerName)
  const config = qz.configs.create(target, {
    encoding: 'CP860',
    copies: Math.max(1, copies),
  })

  const payload: Array<string | Record<string, unknown>> = [...escPosLines]
  if (logoOpts?.showLogo !== false && logoOpts?.logoUrl) {
    const logoB64 = await prepareThermalLogoBase64(logoOpts.logoUrl, logoOpts.widthMm || 80)
    if (logoB64) {
      const alignIdx = payload.findIndex((x) => x === ALIGN_CENTER)
      const insertAt = alignIdx >= 0 ? alignIdx + 1 : Math.min(4, payload.length)
      payload.splice(
        insertAt,
        0,
        {
          type: 'raw',
          format: 'image',
          flavor: 'base64',
          data: logoB64,
          options: { language: 'ESCPOS', dotDensity: 'double' },
        },
        '\n',
      )
    }
  }

  await qz.print(config, payload)
}

export async function printQzTestTicket(
  printerName: string | undefined | null,
  storeName: string,
  widthMm = 80,
  layout?: Partial<ReceiptLayoutConfig>,
  storeAddress?: string,
  storeLogo?: string | null,
  extra?: { storePhone?: string; storeDoc?: string; attendantName?: string },
): Promise<string> {
  const qz = await connectQz()
  const target = await resolvePhysicalQzPrinter(qz, printerName)
  const lines = buildEscPosReceipt({
    storeName: storeName || 'FortalDelivery',
    storeAddress,
    storePhone: extra?.storePhone,
    storeDoc: extra?.storeDoc,
    attendantName: extra?.attendantName || 'Caixa',
    orderNumber: 104,
    badgeText: 'DELIVERY',
    dateText: new Date().toLocaleString('pt-BR'),
    customerName: 'Maria Silva',
    customerPhone: '(85) 99999-0000',
    addressText: 'Av. Beira Mar, 1200 - Meireles',
    items: [
      {
        prd_qtd: 1,
        prd_descr: 'Combinado 20 pecas',
        prd_valor: 5490,
        prd_obs: 'Monte seu Combinado: 10 pecas salmao, 10 pecas hot roll | Mandar hashi, shoyu e tare',
      },
      {
        prd_qtd: 2,
        prd_descr: 'Refri Lata 350ml',
        prd_valor: 700,
      },
    ],
    showPrices: true,
    subtotalCents: 6890,
    freteCents: 500,
    totalCents: 7390,
    paymentMethod: 'PIX',
    widthMm: layout?.paper_width_mm || widthMm,
    layout,
  })
  await printEscPosSilent(target, lines, 1, {
    logoUrl: storeLogo,
    showLogo: layout?.show_store_logo !== false,
    widthMm: layout?.paper_width_mm || widthMm,
  })
  return target
}

export interface EscPosTableBillOptions {
  storeName: string
  storeAddress?: string
  storePhone?: string
  storeDoc?: string
  attendantName?: string
  tableName: string
  openTimeText?: string
  dateText: string
  items: EscPosTicketItem[]
  subtotalCents: number
  serviceFeeEnabled?: boolean
  serviceFeePct?: number
  serviceFeeCents?: number
  couvertCents?: number
  couvertLabel?: string
  totalCents: number
  splitPeople?: number
  paymentMethod?: string
  widthMm?: number
  layout?: Partial<ReceiptLayoutConfig>
}

export function buildEscPosTableBill(opts: EscPosTableBillOptions): string[] {
  const lay: ReceiptLayoutConfig = {
    ...DEFAULT_RECEIPT_LAYOUT,
    ...(opts.layout || {}),
  }
  const effectiveWidth = opts.widthMm || lay.paper_width_mm || 80
  const cols = effectiveWidth <= 58 ? 32 : 48
  const sepChar =
    lay.separator_style === 'iguais'
      ? '='
      : lay.separator_style === 'estrelas'
        ? '*'
        : lay.separator_style === 'pontos'
          ? '.'
          : '-'
  const sep = `${sepChar.repeat(cols)}\n`
  const sepEq = `${'='.repeat(cols)}\n`
  const bigItems = lay.font_size === 'grande'

  const headerTitle = cleanEscPos(lay.header_title || opts.storeName).toUpperCase()
  const tableTitle = cleanEscPos(lay.table_title || 'CONFERENCIA DE MESA').toUpperCase()

  const data: string[] = [
    ESC_INIT,
    CODEPAGE_CP860,
    FONT_A,
    ALIGN_CENTER,
    BOLD_ON,
    DOUBLE_ON,
    `${headerTitle}\n`,
    DOUBLE_OFF,
  ]

  if (lay.header_subtitle && lay.header_subtitle.trim()) {
    data.push(BOLD_OFF, `${cleanEscPos(lay.header_subtitle)}\n`, BOLD_ON)
  }
  if (lay.show_store_address) {
    if (opts.storeAddress && opts.storeAddress.trim()) {
      data.push(BOLD_OFF, `${cleanEscPos(opts.storeAddress)}\n`, BOLD_ON)
    }
    if (opts.storePhone && opts.storePhone.trim()) {
      data.push(BOLD_OFF, `Fone: ${cleanEscPos(opts.storePhone)}\n`, BOLD_ON)
    }
    if (opts.storeDoc && opts.storeDoc.trim()) {
      data.push(BOLD_OFF, `CNPJ/CPF: ${cleanEscPos(opts.storeDoc)}\n`, BOLD_ON)
    }
  }

  data.push(`${tableTitle}\n`, BOLD_OFF, sepEq)

  const printedNow = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  data.push(ALIGN_LEFT, `IMPRESSO EM ${printedNow}\n`)
  data.push(ALIGN_CENTER, `*** NAO E DOCUMENTO FISCAL ***\n`)

  if (lay.show_order_number_big) {
    data.push(BOLD_ON, DOUBLE_ON, `${cleanEscPos(opts.tableName).toUpperCase()}\n`, DOUBLE_OFF, BOLD_OFF)
  } else {
    data.push(BOLD_ON, `${cleanEscPos(opts.tableName).toUpperCase()}\n`, BOLD_OFF)
  }

  data.push(ALIGN_LEFT)
  if (lay.table_show_open_time && opts.openTimeText) {
    data.push(padLine(`Aberto: ${cleanEscPos(opts.dateText)}`, `Tempo: ${cleanEscPos(opts.openTimeText)}`, cols))
  } else {
    data.push(`Aberto em: ${cleanEscPos(opts.dateText)}\n`)
  }
  data.push(
    BOLD_ON,
    centerBanner('CONSUMO DA MESA', cols, '-'),
    padLine('QTD ITEM (V.Unit)', 'TOTAL', cols),
    BOLD_OFF,
  )

  const totalTableUnits = opts.items.reduce((s, x) => s + (x.prd_qtd || 1), 0)
  for (const it of opts.items) {
    const unitNum = (it.prd_valor / 100).toFixed(2).replace('.', ',')
    const left = `${it.prd_qtd}x ${cleanEscPos(it.prd_descr)} (${unitNum})`
    if (bigItems) data.push(DOUBLE_HEIGHT_ON)
    data.push(BOLD_ON + padLine(left, formatBRL(it.prd_valor * it.prd_qtd), cols) + BOLD_OFF)
    if (bigItems) data.push(DOUBLE_OFF)
    for (const a of it.adicionais || []) {
      const aLeft = ` + ${cleanEscPos(a.adc_descr)}`
      if (a.adc_valor > 0) {
        data.push(padLine(aLeft, formatBRL(a.adc_valor), cols))
      } else {
        data.push(`${aLeft}\n`)
      }
    }
    if (lay.show_item_obs && it.prd_obs && it.prd_obs.trim()) {
      data.push(...formatEscPosObs(it.prd_obs, cols, bigItems))
    }
  }

  data.push(sep)
  data.push(padLine('Qtd. Total de Itens:', String(totalTableUnits), cols))
  data.push(padLine('Subtotal:', formatBRL(opts.subtotalCents), cols))

  const explicitSvc = opts.serviceFeeEnabled && (opts.serviceFeeCents || 0) > 0
  if (explicitSvc) {
    data.push(
      padLine(
        `Taxa Servico (${opts.serviceFeePct ?? lay.table_service_fee_pct}%):`,
        formatBRL(opts.serviceFeeCents!),
        cols,
      ),
    )
  } else if (lay.table_show_service_fee_suggestion && (lay.table_service_fee_pct || 0) > 0) {
    const sugCents = Math.round((opts.subtotalCents * lay.table_service_fee_pct) / 100)
    data.push(
      padLine(`Servico ${lay.table_service_fee_pct}% (opcional):`, formatBRL(sugCents), cols),
    )
  }

  if ((opts.couvertCents || 0) > 0) {
    data.push(padLine(opts.couvertLabel || 'Couvert Artistico:', formatBRL(opts.couvertCents!), cols))
  }

  data.push(
    BOLD_ON,
    DOUBLE_ON,
    padLine('TOTAL:', formatBRL(opts.totalCents), Math.floor(cols / 2)),
    DOUBLE_OFF,
    BOLD_OFF,
  )

  if (
    !explicitSvc &&
    lay.table_show_service_fee_suggestion &&
    (lay.table_service_fee_pct || 0) > 0
  ) {
    const withSvc =
      opts.totalCents + Math.round((opts.subtotalCents * lay.table_service_fee_pct) / 100)
    data.push(
      DOUBLE_HEIGHT_ON,
      BOLD_ON,
      padLine(`Total c/ ${lay.table_service_fee_pct}% (opc):`, formatBRL(withSvc), cols),
      BOLD_OFF,
      DOUBLE_OFF,
    )
  }

  if (lay.table_show_split && (opts.splitPeople || 1) > 1) {
    const perPerson = Math.ceil(opts.totalCents / (opts.splitPeople || 1))
    data.push(
      sep,
      DOUBLE_HEIGHT_ON,
      BOLD_ON,
      padLine(`Dividido (${opts.splitPeople}x):`, `${formatBRL(perPerson)}/pess`, cols),
      BOLD_OFF,
      DOUBLE_OFF,
    )
  }

  if (opts.paymentMethod) {
    data.push(
      ALIGN_LEFT,
      BOLD_ON,
      centerBanner('FORMA DE PAGAMENTO', cols, '-'),
      BOLD_OFF,
      padLine(cleanEscPos(opts.paymentMethod).toUpperCase(), formatBRL(opts.totalCents), cols),
    )
  }
  if (opts.attendantName && opts.attendantName.trim()) {
    data.push(`Atendente: ${cleanEscPos(opts.attendantName)}\n`)
  }

  const footer = cleanEscPos(
    lay.table_footer_message || 'Conferencia de consumo - nao vale como documento fiscal.',
  )
  data.push(sep, ALIGN_CENTER, `${footer}\n`)
  if (lay.footer_social && lay.footer_social.trim()) {
    data.push(`${cleanEscPos(lay.footer_social)}\n`)
  }

  const feedLines = Math.max(7, Math.min(10, lay.extra_feed_lines || 7))
  data.push('\x0A'.repeat(feedLines))
  if (lay.auto_cut) {
    data.push(CUT_PAPER)
  }
  if (lay.open_drawer) {
    data.push(DRAWER_PULSE)
  }
  return data
}

export async function printQzTableBillTest(
  printerName: string | undefined | null,
  storeName: string,
  layout?: Partial<ReceiptLayoutConfig>,
  storeAddress?: string,
  storeLogo?: string | null,
  extra?: { storePhone?: string; storeDoc?: string; attendantName?: string },
): Promise<string> {
  const qz = await connectQz()
  const target = await resolvePhysicalQzPrinter(qz, printerName)
  const lines = buildEscPosTableBill({
    storeName: storeName || 'FortalDelivery',
    storeAddress,
    storePhone: extra?.storePhone,
    storeDoc: extra?.storeDoc,
    attendantName: extra?.attendantName || 'Caixa',
    tableName: 'Mesa 05',
    openTimeText: '48 min',
    dateText: new Date().toLocaleString('pt-BR'),
    items: [
      {
        prd_qtd: 1,
        prd_descr: 'Combinado 20 pecas',
        prd_valor: 5490,
        prd_obs: 'Monte seu Combinado: 10 pecas salmao, 10 pecas hot roll | Mandar hashi, shoyu e tare',
      },
      { prd_qtd: 2, prd_descr: 'Refri Lata 350ml', prd_valor: 700 },
    ],
    subtotalCents: 6890,
    totalCents: 6890,
    splitPeople: 3,
    paymentMethod: 'A definir',
    layout,
  })
  await printEscPosSilent(target, lines, 1, {
    logoUrl: storeLogo,
    showLogo: layout?.show_store_logo !== false,
    widthMm: layout?.paper_width_mm || 80,
  })
  return target
}

export interface EscPosCashClosingOptions {
  storeName: string
  sessionId: number
  openedAt: string
  openedBy: string
  closedAt: string
  closedBy: string
  salesCount: number
  salesCashCents: number
  salesPixCents: number
  salesCreditCents: number
  salesDebitCents: number
  salesOtherCents: number
  salesTotalCents: number
  deliveryFeeCents: number
  discountCents: number
  canceledCount: number
  canceledCents: number
  openingBalanceCents: number
  totalSuprimentosCents: number
  totalSangriasCents: number
  expectedCashCents: number
  countedCashCents: number
  differenceCents: number
  closingNotes?: string | null
  widthMm?: number
}

export function buildEscPosCashClosing(opts: EscPosCashClosingOptions): string[] {
  const cols = (opts.widthMm || 80) <= 58 ? 32 : 48
  const sep = '-'.repeat(cols)
  const sepEq = '='.repeat(cols)
  const two = (l: string, r: string) => padLine(l, r, cols).trimEnd()
  const diffLabel =
    opts.differenceCents === 0
      ? 'CAIXA BATIDO (R$ 0,00)'
      : opts.differenceCents > 0
        ? `SOBRA: +${formatBRL(opts.differenceCents)}`
        : `FALTA (QUEBRA): -${formatBRL(Math.abs(opts.differenceCents))}`

  const data: string[] = [
    ESC_INIT,
    CODEPAGE_CP860,
    FONT_A,
    ALIGN_CENTER,
    BOLD_ON,
    DOUBLE_HEIGHT_ON,
    `${cleanEscPos(opts.storeName || 'FortalDelivery').toUpperCase()}\n`,
    DOUBLE_OFF,
    `FECHAMENTO DE CAIXA #${opts.sessionId}\n`,
    BOLD_OFF,
    ALIGN_LEFT,
    `${sepEq}\n`,
    `${two('Abertura:', opts.openedAt)}\n`,
    `${two('Aberto por:', opts.openedBy)}\n`,
    `${two('Fechamento:', opts.closedAt || '-')}\n`,
    `${two('Fechado por:', opts.closedBy || '-')}\n`,
    `${sep}\n`,
    BOLD_ON,
    `RESUMO DE VENDAS (${opts.salesCount} pedidos)\n`,
    BOLD_OFF,
    `${two('Dinheiro:', formatBRL(opts.salesCashCents))}\n`,
    `${two('PIX / Digital:', formatBRL(opts.salesPixCents))}\n`,
    `${two('Cartao Credito:', formatBRL(opts.salesCreditCents))}\n`,
    `${two('Cartao Debito:', formatBRL(opts.salesDebitCents))}\n`,
  ]

  if (opts.salesOtherCents > 0) {
    data.push(`${two('Outros / Apps:', formatBRL(opts.salesOtherCents))}\n`)
  }

  data.push(
    BOLD_ON,
    `${two('TOTAL VENDAS:', formatBRL(opts.salesTotalCents))}\n`,
    BOLD_OFF,
    `${two('Taxas de Entrega:', formatBRL(opts.deliveryFeeCents))}\n`,
    `${two('Descontos:', `-${formatBRL(opts.discountCents)}`)}\n`,
    `${two(`Cancelados (${opts.canceledCount}):`, formatBRL(opts.canceledCents))}\n`,
    `${sep}\n`,
    BOLD_ON,
    `CONFERENCIA DE GAVETA (DINHEIRO)\n`,
    BOLD_OFF,
    `${two('Fundo de troco:', formatBRL(opts.openingBalanceCents))}\n`,
    `${two('(+) Vendas Dinheiro:', formatBRL(opts.salesCashCents))}\n`,
    `${two('(+) Suprimentos:', formatBRL(opts.totalSuprimentosCents))}\n`,
    `${two('(-) Sangrias:', `-${formatBRL(opts.totalSangriasCents)}`)}\n`,
    BOLD_ON,
    `${two('Esperado Gaveta:', formatBRL(opts.expectedCashCents))}\n`,
    `${two('Contado Gaveta:', formatBRL(opts.countedCashCents))}\n`,
    BOLD_OFF,
    `${sepEq}\n`,
    ALIGN_CENTER,
    BOLD_ON,
    DOUBLE_HEIGHT_ON,
    `${cleanEscPos(diffLabel)}\n`,
    DOUBLE_OFF,
    BOLD_OFF,
    ALIGN_LEFT,
  )

  if (opts.closingNotes && opts.closingNotes.trim()) {
    data.push(`${sep}\n`, `Obs: ${cleanEscPos(opts.closingNotes.trim())}\n`)
  }

  data.push(
    '\n\n',
    ALIGN_CENTER,
    '________________________________\n',
    'Assinatura Operador / Gerente\n',
    `${sep}\n`,
    `Impresso em ${cleanEscPos(new Date().toLocaleString('pt-BR'))}\n`,
    '\n\n\n\n\n',
    CUT_PAPER,
  )

  return data
}

export async function printQzCashClosing(
  printerName: string | undefined | null,
  opts: EscPosCashClosingOptions,
): Promise<string> {
  const qz = await connectQz()
  const target = await resolvePhysicalQzPrinter(qz, printerName)
  const lines = buildEscPosCashClosing(opts)
  await printEscPosSilent(target, lines, 1)
  return target
}
