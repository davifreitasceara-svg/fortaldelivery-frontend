import { apiFetch, getStoredUser } from './api'
import { DEFAULT_RECEIPT_LAYOUT, ReceiptLayoutConfig } from './qzTray'

export interface PrintStoreBrand {
  nome: string
  logo?: string | null
  doc?: string | null
  endereco?: string | null
  numero?: string | null
  bairro?: string | null
  cidade?: string | null
  whatsapp?: string | null
}

let cachedBrand: PrintStoreBrand | null = null

export async function getPrintStoreBrand(
  override?: Partial<PrintStoreBrand>,
): Promise<PrintStoreBrand> {
  if (override?.nome && override.logo !== undefined) {
    return {
      nome: override.nome,
      logo: override.logo,
      doc: override.doc,
      endereco: override.endereco,
      numero: override.numero,
      bairro: override.bairro,
      cidade: override.cidade,
      whatsapp: override.whatsapp,
    }
  }
  if (!cachedBrand) {
    try {
      const c = await apiFetch<PrintStoreBrand>('/api/admin/company')
      cachedBrand = c
    } catch {
      cachedBrand = {
        nome: getStoredUser()?.store_name || 'FortalDelivery',
      }
    }
  }
  return {
    ...cachedBrand,
    ...override,
    nome: override?.nome || cachedBrand.nome || 'FortalDelivery',
  }
}

function absUrl(path: string | null | undefined): string | null {
  if (!path || !path.trim()) return null
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path
  }
  const normalized = path.startsWith('/') ? path : `/uploads/${path}`
  return `${window.location.origin}${normalized}`
}

export function openBrandedPrintWindow(
  html: string,
  width = 860,
  height = 760,
): void {
  const win = window.open('', '_blank', `width=${width},height=${height}`)
  if (!win) return
  win.document.open()
  win.document.write(html)
  win.document.close()
}

const PRINT_WAIT_SCRIPT = `
<script>
  (function () {
    function triggerPrint() {
      setTimeout(function () { window.focus(); window.print(); }, 180);
    }
    window.addEventListener('load', function () {
      var imgs = Array.prototype.slice.call(document.images || []);
      if (imgs.length === 0) return triggerPrint();
      var pending = imgs.length;
      var done = false;
      function finishOne() {
        pending--;
        if (pending <= 0 && !done) { done = true; triggerPrint(); }
      }
      imgs.forEach(function (img) {
        if (img.complete) finishOne();
        else {
          img.addEventListener('load', finishOne);
          img.addEventListener('error', finishOne);
        }
      });
      setTimeout(function () { if (!done) { done = true; triggerPrint(); } }, 1800);
    });
  })();
</script>
`

export function buildThermalReceiptHtml(opts: {
  brand: PrintStoreBrand
  title: string
  orderNumber: string | number
  badgeText: string
  dateText: string
  subHeaderHtml?: string
  customerBlockHtml: string
  itemsHtml: string
  totalsHtml: string
  paymentHtml: string
  footerNote?: string
  itemsTitle?: string
  isTableBill?: boolean
  layout?: Partial<ReceiptLayoutConfig>
}): string {
  const lay: ReceiptLayoutConfig = {
    ...DEFAULT_RECEIPT_LAYOUT,
    ...(opts.layout || {}),
  }
  const storeAddr = [
    opts.brand.endereco,
    opts.brand.numero,
    opts.brand.bairro,
    opts.brand.cidade,
  ]
    .filter(Boolean)
    .join(', ')
  const headerTitle = (lay.header_title || opts.brand.nome || 'SEU RESTAURANTE').toUpperCase()
  const storeLogo = absUrl(opts.brand.logo)
  const paperMm = lay.paper_width_mm <= 58 ? 58 : 80
  const ticketPx = paperMm <= 58 ? 248 : 316
  const sepChar =
    lay.separator_style === 'iguais'
      ? '='
      : lay.separator_style === 'estrelas'
        ? '*'
        : lay.separator_style === 'pontos'
          ? '.'
          : '-'
  const sepCount = paperMm <= 58 ? 30 : 42
  const sepLine = sepChar.repeat(sepCount)
  const sepEq = '='.repeat(sepCount)
  const bigItems = lay.font_size === 'grande'
  const finalFooter =
    opts.footerNote ||
    (opts.isTableBill ? lay.table_footer_message : lay.footer_message) ||
    'Obrigado pela preferência!'
  const heroTitle = opts.isTableBill
    ? String(opts.orderNumber).toUpperCase()
    : `PEDIDO #${opts.orderNumber}`

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${opts.title}</title>
  <style>
    * { box-sizing: border-box; }
    @page { margin: 0; size: ${paperMm}mm auto; }
    body {
      margin: 0;
      padding: 8px 4px;
      font-family: 'Courier New', Courier, monospace;
      color: #000000;
      background: #f1f5f9;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ticket {
      width: ${ticketPx}px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 8px;
      padding: 10px 6px;
      box-shadow: 0 6px 24px rgba(15, 23, 42, 0.08);
      border: 1px solid #e2e8f0;
      font-size: 11.5px;
      line-height: 1.35;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .ticket { width: 100%; max-width: ${paperMm}mm; box-shadow: none; border: none; border-radius: 0; padding: 0; }
    }
    .center { text-align: center; }
    .store-logo {
      max-width: ${paperMm <= 58 ? '120px' : '150px'};
      max-height: 64px;
      object-fit: contain;
      display: block;
      margin: 0 auto 5px;
      filter: grayscale(100%) contrast(150%);
    }
    .store-name { font-size: 16px; font-weight: 900; letter-spacing: 0.02em; }
    .store-meta { font-size: 10.5px; margin-top: 2px; }
    .badge-line { font-size: 11px; font-weight: 800; margin-top: 4px; text-transform: uppercase; }
    .sep { text-align: center; margin: 6px 0; white-space: nowrap; overflow: hidden; letter-spacing: 0; }
    .order-num { font-size: ${lay.show_order_number_big ? '20px' : '13px'}; font-weight: 900; line-height: 1.15; }
    .order-date { font-size: 10.5px; margin-top: 2px; }
    .section-title { font-size: 10.5px; font-weight: 800; text-transform: uppercase; margin-bottom: 4px; }
    .customer-block { font-size: 11px; line-height: 1.45; }
    .item-row, .item-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 6px; margin: 4px 0; font-size: ${bigItems ? '13.5px' : '11.5px'}; font-weight: 800; }
    .item-left { flex: 1; min-width: 0; }
    .item-qty { font-weight: 900; margin-right: 3px; }
    .item-price, .mono { font-weight: 800; white-space: nowrap; }
    .item-addon { font-size: ${bigItems ? '13px' : '11.5px'}; text-align: center; margin-top: 2px; font-weight: 700; }
    .item-obs, .obs { font-size: 13px; text-align: center; margin: 4px 0 6px; font-weight: 900; line-height: 1.35; }
    .total-row, .row { display: flex; justify-content: space-between; font-size: 11.5px; margin: 2px 0; }
    .grand-total { display: flex; justify-content: space-between; align-items: baseline; margin-top: 5px; font-size: 15px; font-weight: 900; }
    .pay-box { text-align: center; font-size: 12px; font-weight: 800; text-transform: uppercase; }
    .note { text-align: center; font-size: 11px; font-weight: 800; margin-top: 4px; }
    .social { text-align: center; font-size: 10.5px; margin-top: 2px; }
  </style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      ${lay.show_store_logo !== false && storeLogo ? `<img class="store-logo" src="${storeLogo}" alt="${headerTitle}" />` : ''}
      <div class="store-name">${headerTitle}</div>
      ${lay.header_subtitle ? `<div class="store-meta">${lay.header_subtitle}</div>` : ''}
      ${lay.show_store_address && storeAddr ? `<div class="store-meta">${storeAddr}</div>` : ''}
      ${lay.show_store_address && opts.brand.whatsapp ? `<div class="store-meta">Fone: ${opts.brand.whatsapp}</div>` : ''}
      ${lay.show_store_address && opts.brand.doc ? `<div class="store-meta">CNPJ/CPF: ${opts.brand.doc}</div>` : ''}
      <div class="badge-line">${opts.badgeText}</div>
    </div>

    <div class="sep">${sepEq}</div>
    <div style="font-size:10px;">IMPRESSO EM ${new Date().toLocaleString('pt-BR')}</div>
    <div class="center" style="font-size:10px;font-weight:700;margin:2px 0;">*** NAO E DOCUMENTO FISCAL ***</div>

    <div class="center">
      <div class="order-num">${heroTitle}</div>
      <div class="order-date">${opts.dateText}</div>
      ${opts.subHeaderHtml || ''}
    </div>

    <div class="sep">${sepLine}</div>

    ${
      opts.customerBlockHtml && opts.customerBlockHtml.trim()
        ? `<div class="customer-block">${opts.customerBlockHtml}</div><div class="sep">${sepLine}</div>`
        : ''
    }

    <div class="section-title">${opts.itemsTitle || (opts.isTableBill ? 'CONSUMO DA MESA' : 'ITENS DO PEDIDO')}</div>
    ${opts.itemsHtml}

    <div class="sep">${sepLine}</div>
    ${opts.totalsHtml}

    ${
      opts.paymentHtml && opts.paymentHtml.trim()
        ? `<div class="sep">${sepLine}</div><div class="pay-box">${opts.paymentHtml}</div>`
        : ''
    }

    <div class="sep">${sepLine}</div>
    <div class="note">${finalFooter}</div>
    ${lay.footer_social ? `<div class="social">${lay.footer_social}</div>` : ''}
  </div>
  ${PRINT_WAIT_SCRIPT}
</body>
</html>`
}

export function buildA4ReportHtml(opts: {
  brand: PrintStoreBrand
  docCategory?: string
  docTitle: string
  docSubtitle: string
  metaPairs?: Array<{ label: string; value: string }>
  kpis: Array<{ label: string; value: string; accent?: string }>
  tableHeadHtml: string
  tableBodyHtml: string
  tableFootHtml?: string
  showSignature?: boolean
  signatureLabel?: string
}): string {
  const storeLogo = absUrl(opts.brand.logo)
  const fortalLogo = absUrl('/assets/img/fortaldelivery/logo_color.png')
  const brainLogo = absUrl('/assets/img/braincargo-icon.png')
  const storeAddr = [
    opts.brand.endereco,
    opts.brand.numero,
    opts.brand.bairro,
    opts.brand.cidade,
  ]
    .filter(Boolean)
    .join(', ')

  const now = new Date()
  const docCode = `FD-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`

  const kpisHtml = opts.kpis
    .map(
      (k) => `
      <div class="kpi" style="border-top: 3px solid ${k.accent || '#0f172a'};">
        <div class="kpi-label">${k.label}</div>
        <div class="kpi-value" style="${k.accent ? `color:${k.accent};` : ''}">${k.value}</div>
      </div>`,
    )
    .join('')

  const metaHtml =
    opts.metaPairs && opts.metaPairs.length > 0
      ? `<div class="meta-strip">${opts.metaPairs
          .map(
            (m) => `
          <div class="meta-item">
            <span class="meta-label">${m.label}</span>
            <span class="meta-val">${m.value}</span>
          </div>`,
          )
          .join('')}</div>`
      : ''

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${opts.docTitle} — ${opts.brand.nome}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@700;800&family=JetBrains+Mono:wght@500;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    @page { size: A4; margin: 12mm; }
    body {
      margin: 0;
      padding: 28px 20px;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      color: #0f172a;
      background: #e2e8f0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet {
      max-width: 840px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #cbd5e1;
      box-shadow: 0 18px 45px rgba(15, 23, 42, 0.1);
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { max-width: 100%; border: none; box-shadow: none; border-radius: 0; }
    }
    .accent-bar { height: 6px; background: linear-gradient(90deg, #bd1826 0%, #ef6824 100%); }
    .content { padding: 28px 32px 24px; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      padding-bottom: 20px;
      border-bottom: 2px solid #0f172a;
    }
    .store-box { display: flex; align-items: center; gap: 16px; }
    .store-logo {
      width: 68px; height: 68px; object-fit: contain;
      border-radius: 14px; border: 1px solid #e2e8f0; padding: 5px; background: #fff;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.05);
    }
    .store-name {
      font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
      font-size: 20px; font-weight: 800; letter-spacing: -0.025em; color: #0f172a;
    }
    .store-sub { font-size: 11px; color: #475569; margin-top: 3px; line-height: 1.45; }
    .doc-box { text-align: right; }
    .doc-tag {
      display: inline-block;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #bd1826;
      background: #fef2f2;
      border: 1px solid #fecaca;
      padding: 3px 9px;
      border-radius: 999px;
      margin-bottom: 6px;
    }
    .doc-title {
      font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
      font-size: 19px; font-weight: 800; color: #0f172a; letter-spacing: -0.025em;
    }
    .doc-sub { font-size: 11px; color: #64748b; margin-top: 3px; }
    .doc-code {
      font-family: 'JetBrains Mono', monospace;
      font-size: 10px;
      color: #475569;
      margin-top: 4px;
    }
    .meta-strip {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
      margin-top: 16px;
      padding: 12px 16px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
    }
    .meta-item { display: flex; flex-direction: column; gap: 2px; }
    .meta-label {
      font-size: 9.5px; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.06em; color: #64748b;
    }
    .meta-val { font-size: 12px; font-weight: 700; color: #0f172a; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(${Math.max(1, opts.kpis.length)}, 1fr);
      gap: 12px;
      margin: 18px 0 22px;
    }
    .kpi {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 13px 15px;
    }
    .kpi-label {
      font-size: 10px; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.06em; color: #64748b;
    }
    .kpi-value {
      font-family: 'JetBrains Mono', monospace;
      font-size: 18px; font-weight: 700; color: #0f172a; margin-top: 5px;
      letter-spacing: -0.02em;
    }
    .table-wrap {
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      overflow: hidden;
    }
    table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    thead th {
      background: #f8fafc;
      color: #334155;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding: 10px 12px;
      text-align: left;
      border-bottom: 2px solid #cbd5e1;
    }
    tbody td {
      padding: 9.5px 12px;
      border-bottom: 1px solid #f1f5f9;
      color: #1e293b;
      vertical-align: middle;
    }
    tbody tr:nth-child(even) td { background: #fafcff; }
    tbody tr:last-child td { border-bottom: none; }
    tfoot td {
      background: #f8fafc;
      border-top: 2px solid #0f172a;
      padding: 10px 12px;
      font-weight: 800;
      color: #0f172a;
      font-size: 12px;
    }
    .mono { font-family: 'JetBrains Mono', monospace; font-weight: 600; }
    .pill-ok {
      display: inline-block; padding: 3px 9px; border-radius: 6px;
      background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46;
      font-size: 9.5px; font-weight: 800; letter-spacing: 0.04em;
    }
    .pill-warn {
      display: inline-block; padding: 3px 9px; border-radius: 6px;
      background: #fffbeb; border: 1px solid #fde68a; color: #92400e;
      font-size: 9.5px; font-weight: 800; letter-spacing: 0.04em;
    }
    .declaration {
      margin-top: 22px;
      padding: 12px 15px;
      border-radius: 8px;
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      font-size: 11px;
      color: #475569;
      line-height: 1.5;
    }
    .signature {
      margin-top: 38px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 44px;
    }
    .sig-line {
      border-top: 1.5px solid #475569;
      padding-top: 7px;
      text-align: center;
      font-size: 11px;
      font-weight: 700;
      color: #1e293b;
    }
    .sig-sub {
      font-size: 10px;
      font-weight: 500;
      color: #64748b;
      margin-top: 2px;
    }
    .footer {
      margin-top: 28px;
      padding-top: 16px;
      border-top: 1.5px solid #e2e8f0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .footer-left { display: flex; align-items: center; gap: 14px; }
    .footer-fortal { height: 30px; width: auto; object-fit: contain; }
    .footer-divider { width: 1.5px; height: 26px; background: #cbd5e1; }
    .footer-bc { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 800; color: #0f172a; }
    .footer-bc img { width: 30px; height: 30px; object-fit: contain; }
    .footer-right { text-align: right; font-size: 10px; color: #64748b; line-height: 1.4; }
    .footer-right b { color: #334155; font-family: 'JetBrains Mono', monospace; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="accent-bar"></div>
    <div class="content">
      <div class="header">
        <div class="store-box">
          ${storeLogo ? `<img class="store-logo" src="${storeLogo}" alt="${opts.brand.nome}" />` : ''}
          <div>
            <div class="store-name">${opts.brand.nome}</div>
            ${opts.brand.doc ? `<div class="store-sub"><b>CNPJ/CPF:</b> ${opts.brand.doc}</div>` : ''}
            ${storeAddr ? `<div class="store-sub">${storeAddr}</div>` : ''}
            ${opts.brand.whatsapp ? `<div class="store-sub">WhatsApp: ${opts.brand.whatsapp}</div>` : ''}
          </div>
        </div>
        <div class="doc-box">
          <div class="doc-tag">${opts.docCategory || 'DOCUMENTO FINANCEIRO'}</div>
          <div class="doc-title">${opts.docTitle}</div>
          <div class="doc-sub">${opts.docSubtitle}</div>
          <div class="doc-code">Ref: ${docCode} • ${now.toLocaleString('pt-BR')}</div>
        </div>
      </div>

      ${metaHtml}

      <div class="kpis">${kpisHtml}</div>

      <div class="table-wrap">
        <table>
          <thead><tr>${opts.tableHeadHtml}</tr></thead>
          <tbody>${opts.tableBodyHtml}</tbody>
          ${opts.tableFootHtml ? `<tfoot><tr>${opts.tableFootHtml}</tr></tfoot>` : ''}
        </table>
      </div>

      ${
        opts.showSignature
          ? `<div class="declaration">
              <b>Termo de Conferência e Quitação:</b> Declaro ter conferido integralmente os lançamentos listados neste extrato referentes ao período acima, confirmando o recebimento dos valores identificados como <b>PAGO</b>.
            </div>
            <div class="signature">
              <div class="sig-line">
                ${opts.brand.nome}
                <div class="sig-sub">Responsável Financeiro / Estabelecimento</div>
              </div>
              <div class="sig-line">
                ${opts.signatureLabel || 'Entregador'}
                <div class="sig-sub">Assinatura • Data: ____/____/________</div>
              </div>
            </div>`
          : ''
      }

      <div class="footer">
        <div class="footer-left">
          ${fortalLogo ? `<img class="footer-fortal" src="${fortalLogo}" alt="FortalDelivery" />` : '<b>FortalDelivery</b>'}
          <span class="footer-divider"></span>
          <span class="footer-bc">
            ${brainLogo ? `<img src="${brainLogo}" alt="BrainCargo" />` : ''}
            <span>Tecnologia mantida por BrainCargo</span>
          </span>
        </div>
        <div class="footer-right">
          <div>Documento emitido eletronicamente</div>
          <div><b>${docCode}</b></div>
        </div>
      </div>
    </div>
  </div>
  ${PRINT_WAIT_SCRIPT}
</body>
</html>`
}

// ---------------- PLACAS DE QR CODE (VETORIAL SVG ALTA RESOLUÇÃO) ----------------

export function buildHighResQrUrl(data: string): string {
  return `https://api.qrserver.com/v1/create-qr-code/?format=svg&ecc=H&margin=2&size=600x600&data=${encodeURIComponent(data)}`
}

export interface QrPlateItem {
  badge: string
  title: string
  subtitle: string
  url: string
  urlDisplay?: string
  steps?: string[]
  highlightPill?: string
}

export function buildQrPlatesHtml(opts: {
  brand: PrintStoreBrand
  docTitle: string
  items: QrPlateItem[]
  layout?: 'single' | 'grid4'
  accentColor?: string
}): string {
  const storeLogo = absUrl(opts.brand.logo)
  const fortalLogo = absUrl('/assets/img/fortaldelivery/logo_color.png')
  const brainLogo = absUrl('/assets/img/braincargo-icon.png')
  const accent = opts.accentColor || '#e11d48'
  const isBatch = opts.layout === 'grid4' || opts.items.length > 1

  const renderPlate = (item: QrPlateItem) => {
    const qrSrc = buildHighResQrUrl(item.url)
    const cleanUrl =
      item.urlDisplay ||
      item.url.replace(/^https?:\/\//i, '').replace(/\/$/, '')
    const steps = item.steps || [
      'Aponte a câmera',
      'Escolha no cardápio',
      'Peça direto na mesa',
    ]

    return `
      <div class="plate">
        <div class="plate-accent"></div>
        <div class="plate-inner">
          <div class="plate-header">
            ${
              storeLogo
                ? `<img class="plate-store-logo" src="${storeLogo}" alt="${opts.brand.nome}" />`
                : ''
            }
            <div class="plate-store-meta">
              <div class="plate-store-name">${opts.brand.nome}</div>
              <div class="plate-badge">${item.badge}</div>
            </div>
          </div>

          <div class="plate-hero">
            <h1 class="plate-title">${item.title}</h1>
            <p class="plate-subtitle">${item.subtitle}</p>
            ${
              item.highlightPill
                ? `<div class="plate-pill">${item.highlightPill}</div>`
                : ''
            }
          </div>

          <div class="qr-stage">
            <div class="qr-frame">
              <span class="corner tl"></span>
              <span class="corner tr"></span>
              <span class="corner bl"></span>
              <span class="corner br"></span>
              <img class="qr-img" src="${qrSrc}" alt="QR Code ${item.title}" />
            </div>
          </div>

          <div class="steps">
            ${steps
              .map(
                (st, idx) => `
              <div class="step">
                <span class="step-num">${idx + 1}</span>
                <span>${st}</span>
              </div>`,
              )
              .join('')}
          </div>

          <div class="url-strip">${cleanUrl}</div>

          <div class="plate-footer">
            ${
              fortalLogo
                ? `<img class="ft-fortal" src="${fortalLogo}" alt="FortalDelivery" />`
                : '<b>FortalDelivery</b>'
            }
            <span class="ft-sep"></span>
            <span class="ft-bc">
              ${brainLogo ? `<img src="${brainLogo}" alt="BrainCargo" />` : ''}
              <span>BrainCargo</span>
            </span>
          </div>
        </div>
      </div>`
  }

  // Group into pages of 4 for A4 batch printing, or 1 centered plate for single printing
  const pagesHtml = isBatch
    ? Array.from({ length: Math.ceil(opts.items.length / 4) }, (_, pageIdx) => {
        const slice = opts.items.slice(pageIdx * 4, pageIdx * 4 + 4)
        return `<div class="a4-sheet"><div class="grid-4">${slice
          .map(renderPlate)
          .join('')}</div></div>`
      }).join('')
    : `<div class="single-sheet">${opts.items.map(renderPlate).join('')}</div>`

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>${opts.docTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@700;800;900&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    :root {
      --accent: ${accent};
      --card-bg: #ffffff;
      --card-text: #0f172a;
      --card-muted: #475569;
      --card-border: #cbd5e1;
      --qr-bg: #ffffff;
      --step-bg: #f8fafc;
      --url-bg: #f1f5f9;
      --footer-border: #e2e8f0;
    }
    body.theme-dark {
      --card-bg: #0f172a;
      --card-text: #f8fafc;
      --card-muted: #94a3b8;
      --card-border: #1e293b;
      --qr-bg: #ffffff;
      --step-bg: rgba(255,255,255,0.06);
      --url-bg: rgba(255,255,255,0.08);
      --footer-border: rgba(255,255,255,0.12);
    }
    @page {
      size: A4 portrait;
      margin: ${isBatch ? '8mm' : '12mm'};
    }
    body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      color: #0f172a;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: #0f172a;
      color: #fff;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.25);
    }
    .toolbar-info {
      font-size: 12px;
      font-weight: 600;
      color: #cbd5e1;
    }
    .toolbar-info b { color: #fff; }
    .toolbar-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .tb-btn {
      border: 1px solid rgba(255,255,255,0.2);
      background: rgba(255,255,255,0.08);
      color: #fff;
      padding: 7px 14px;
      border-radius: 10px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .tb-btn:hover { background: rgba(255,255,255,0.16); }
    .tb-btn.primary {
      background: var(--accent);
      border-color: var(--accent);
    }
    .single-sheet {
      min-height: calc(100vh - 54px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .single-sheet .plate {
      width: 105mm;
      min-height: 148mm;
    }
    .a4-sheet {
      width: 194mm;
      min-height: 277mm;
      margin: 18px auto;
      background: #ffffff;
      padding: 4mm;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.14);
      page-break-after: always;
      break-after: page;
    }
    .a4-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .grid-4 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6mm;
      height: 100%;
    }
    .plate {
      background: var(--card-bg);
      color: var(--card-text);
      border: 1.5px dashed var(--card-border);
      border-radius: 16px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      position: relative;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .plate-accent {
      height: 6px;
      background: linear-gradient(90deg, var(--accent), #f97316);
      flex-shrink: 0;
    }
    .plate-inner {
      flex: 1;
      padding: ${isBatch ? '12px 14px 10px' : '18px 20px 14px'};
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: ${isBatch ? '8px' : '12px'};
      text-align: center;
    }
    .plate-header {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
    }
    .plate-store-logo {
      width: ${isBatch ? '38px' : '48px'};
      height: ${isBatch ? '38px' : '48px'};
      object-fit: contain;
      border-radius: 10px;
      background: #ffffff;
      padding: 3px;
      border: 1px solid #e2e8f0;
      flex-shrink: 0;
    }
    .plate-store-meta {
      text-align: left;
      min-width: 0;
    }
    .plate-store-name {
      font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
      font-size: ${isBatch ? '13px' : '15px'};
      font-weight: 800;
      line-height: 1.15;
      color: var(--card-text);
    }
    .plate-badge {
      display: inline-block;
      margin-top: 3px;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: 1.2px;
      text-transform: uppercase;
      color: var(--accent);
    }
    .plate-hero {
      padding: 2px 0;
    }
    .plate-title {
      font-family: 'Plus Jakarta Sans', 'Inter', sans-serif;
      font-size: ${isBatch ? '26px' : '34px'};
      font-weight: 900;
      letter-spacing: -0.03em;
      line-height: 1.05;
      margin: 0;
      color: var(--card-text);
    }
    .plate-subtitle {
      margin: 4px 0 0;
      font-size: ${isBatch ? '10.5px' : '12px'};
      font-weight: 500;
      color: var(--card-muted);
      line-height: 1.35;
    }
    .plate-pill {
      display: inline-block;
      margin-top: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--accent);
      color: #ffffff;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.4px;
    }
    .qr-stage {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: ${isBatch ? '4px 0' : '6px 0'};
    }
    .qr-frame {
      position: relative;
      padding: ${isBatch ? '10px' : '14px'};
      background: var(--qr-bg);
      border-radius: 16px;
      border: 1.5px solid #e2e8f0;
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.08);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .corner {
      position: absolute;
      width: 14px;
      height: 14px;
      border-color: var(--accent);
      border-style: solid;
    }
    .corner.tl { top: -2px; left: -2px; border-width: 3px 0 0 3px; border-top-left-radius: 10px; }
    .corner.tr { top: -2px; right: -2px; border-width: 3px 3px 0 0; border-top-right-radius: 10px; }
    .corner.bl { bottom: -2px; left: -2px; border-width: 0 0 3px 3px; border-bottom-left-radius: 10px; }
    .corner.br { bottom: -2px; right: -2px; border-width: 0 3px 3px 0; border-bottom-right-radius: 10px; }
    .qr-img {
      width: ${isBatch ? '44mm' : '56mm'};
      height: ${isBatch ? '44mm' : '56mm'};
      display: block;
      image-rendering: pixelated;
    }
    .steps {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 5px;
    }
    .step {
      background: var(--step-bg);
      border-radius: 9px;
      padding: ${isBatch ? '5px 4px' : '7px 6px'};
      font-size: ${isBatch ? '8.5px' : '9.5px'};
      font-weight: 700;
      color: var(--card-muted);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      line-height: 1.2;
    }
    .step-num {
      width: 16px;
      height: 16px;
      border-radius: 999px;
      background: var(--accent);
      color: #fff;
      font-size: 9px;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .url-strip {
      font-family: 'JetBrains Mono', monospace;
      font-size: ${isBatch ? '8.5px' : '9.5px'};
      font-weight: 700;
      color: var(--card-muted);
      background: var(--url-bg);
      padding: 4px 8px;
      border-radius: 8px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .plate-footer {
      padding-top: 7px;
      border-top: 1px solid var(--footer-border);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      opacity: 0.9;
    }
    .ft-fortal {
      height: 15px;
      width: auto;
      object-fit: contain;
    }
    body.theme-dark .ft-fortal {
      background: #ffffff;
      padding: 2px 5px;
      border-radius: 5px;
      height: 18px;
    }
    .ft-sep {
      width: 1px;
      height: 12px;
      background: var(--footer-border);
    }
    .ft-bc {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 9px;
      font-weight: 700;
      color: var(--card-muted);
    }
    .ft-bc img {
      height: 15px;
      width: 15px;
      object-fit: contain;
    }
    @media print {
      body { background: #ffffff !important; }
      .toolbar { display: none !important; }
      .single-sheet { min-height: auto; padding: 0; }
      .a4-sheet {
        width: 100%;
        min-height: auto;
        margin: 0;
        padding: 0;
        box-shadow: none;
      }
      .plate {
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-info">
      <b>${opts.docTitle}</b> · QR Vetorial SVG (Alta Definição) · ${isBatch ? '4 placas A6 por folha A4 com guias de corte' : 'Placa A6 (10×15 cm) com guia de corte'}
    </div>
    <div class="toolbar-actions">
      <button type="button" class="tb-btn" onclick="document.body.classList.toggle('theme-dark')">
        Alternar Claro / Escuro
      </button>
      <button type="button" class="tb-btn primary" onclick="window.print()">
        Imprimir agora
      </button>
    </div>
  </div>
  ${pagesHtml}
  ${PRINT_WAIT_SCRIPT}
</body>
</html>`
}
