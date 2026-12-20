import { FormEvent, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Lock,
  Printer,
  RefreshCw,
  Smartphone,
  Unlock,
  Wallet,
  X,
} from 'lucide-react'
import { apiFetch, getStoredUser } from '../lib/api'
import { formatBRL } from '../lib/format'
import { printQzCashClosing } from '../lib/qzTray'

interface CashSession {
  id: number
  opened_by: string
  closed_by: string
  status: 'open' | 'closed'
  opening_balance_cents: number
  expected_cash_cents: number
  counted_cash_cents: number
  difference_cents: number
  sales_total_cents: number
  sales_count: number
  sales_cash_cents: number
  sales_pix_cents: number
  sales_credit_cents: number
  sales_debit_cents: number
  sales_other_cents: number
  total_suprimentos_cents: number
  total_sangrias_cents: number
  delivery_fee_cents: number
  discount_cents: number
  canceled_count: number
  canceled_cents: number
  opening_notes: string
  closing_notes: string
  opened_at: string
  closed_at: string | null
}

interface LiveCashSummary {
  opening_balance_cents: number
  sales_total_cents: number
  sales_count: number
  sales_cash_cents: number
  sales_pix_cents: number
  sales_credit_cents: number
  sales_debit_cents: number
  sales_other_cents: number
  total_suprimentos_cents: number
  total_sangrias_cents: number
  delivery_fee_cents: number
  discount_cents: number
  canceled_count: number
  canceled_cents: number
  expected_cash_cents: number
}

interface CashMovement {
  id: number
  tipo: 'suprimento' | 'sangria'
  valor_cents: number
  motivo: string
  created_by: string
  created_at: string
}

interface CashRegisterResponse {
  open_session: CashSession | null
  closed_today_session?: CashSession | null
  can_open_today?: boolean
  user_can_manage?: boolean
  live_summary: LiveCashSummary | null
  movements: CashMovement[]
  history: CashSession[]
}

function maskMoney(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  const num = Number(digits) / 100
  return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function parseReaisToCents(raw: string): number {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return 0
  return Number(digits)
}

function fmtDateTime(raw?: string | null): string {
  if (!raw) return '-'
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  if (m) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`
  return raw
}

function escHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function printClosingReceipt(sess: CashSession, storeName: string) {
  const diffLabel =
    sess.difference_cents === 0
      ? 'CAIXA BATIDO (R$ 0,00)'
      : sess.difference_cents > 0
        ? `SOBRA: +${formatBRL(sess.difference_cents)}`
        : `FALTA (QUEBRA): -${formatBRL(Math.abs(sess.difference_cents))}`
  const nowStr = new Date().toLocaleString('pt-BR')
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>Fechamento de Caixa #${sess.id}</title>
<style>
  @page { size: 80mm auto; margin: 2mm; }
  * { box-sizing: border-box; }
  body {
    font-family: 'Courier New', Courier, monospace;
    width: 76mm;
    max-width: 100%;
    margin: 0 auto;
    padding: 4mm 2mm;
    color: #000;
    background: #fff;
    font-size: 12px;
    line-height: 1.35;
  }
  h2 { text-align: center; margin: 0 0 2px; font-size: 15px; text-transform: uppercase; }
  h3 { text-align: center; margin: 0 0 6px; font-size: 12px; letter-spacing: 0.5px; }
  .line { border-top: 1px dashed #000; margin: 7px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; margin: 2px 0; }
  .row span:last-child { text-align: right; white-space: nowrap; }
  .bold { font-weight: bold; }
  .big { font-size: 13px; }
  .center { text-align: center; }
  .sig { margin-top: 22px; border-top: 1px solid #000; padding-top: 4px; text-align: center; font-size: 11px; }
</style>
</head>
<body>
  <h2>${escHtml(storeName)}</h2>
  <h3>FECHAMENTO DE CAIXA #${sess.id}</h3>
  <div class="line"></div>
  <div class="row"><span>Abertura:</span><span>${escHtml(fmtDateTime(sess.opened_at))}</span></div>
  <div class="row"><span>Aberto por:</span><span>${escHtml(sess.opened_by)}</span></div>
  <div class="row"><span>Fechamento:</span><span>${escHtml(fmtDateTime(sess.closed_at))}</span></div>
  <div class="row"><span>Fechado por:</span><span>${escHtml(sess.closed_by || '-')}</span></div>
  <div class="line"></div>
  <div class="bold">RESUMO DE VENDAS (${sess.sales_count} pedidos)</div>
  <div class="row"><span>Dinheiro:</span><span>${formatBRL(sess.sales_cash_cents)}</span></div>
  <div class="row"><span>PIX / Digital:</span><span>${formatBRL(sess.sales_pix_cents)}</span></div>
  <div class="row"><span>Cartão Crédito:</span><span>${formatBRL(sess.sales_credit_cents)}</span></div>
  <div class="row"><span>Cartão Débito:</span><span>${formatBRL(sess.sales_debit_cents)}</span></div>
  ${sess.sales_other_cents > 0 ? `<div class="row"><span>Outros / Apps:</span><span>${formatBRL(sess.sales_other_cents)}</span></div>` : ''}
  <div class="row bold big"><span>TOTAL VENDAS:</span><span>${formatBRL(sess.sales_total_cents)}</span></div>
  <div class="row"><span>Taxas de Entrega:</span><span>${formatBRL(sess.delivery_fee_cents)}</span></div>
  <div class="row"><span>Descontos:</span><span>-${formatBRL(sess.discount_cents)}</span></div>
  <div class="row"><span>Cancelados (${sess.canceled_count}):</span><span>${formatBRL(sess.canceled_cents)}</span></div>
  <div class="line"></div>
  <div class="bold">CONFERÊNCIA DE GAVETA (DINHEIRO)</div>
  <div class="row"><span>Fundo de troco:</span><span>${formatBRL(sess.opening_balance_cents)}</span></div>
  <div class="row"><span>(+) Vendas Dinheiro:</span><span>${formatBRL(sess.sales_cash_cents)}</span></div>
  <div class="row"><span>(+) Suprimentos:</span><span>${formatBRL(sess.total_suprimentos_cents)}</span></div>
  <div class="row"><span>(-) Sangrias:</span><span>-${formatBRL(sess.total_sangrias_cents)}</span></div>
  <div class="row bold"><span>Esperado na Gaveta:</span><span>${formatBRL(sess.expected_cash_cents)}</span></div>
  <div class="row bold"><span>Contado na Gaveta:</span><span>${formatBRL(sess.counted_cash_cents)}</span></div>
  <div class="line"></div>
  <div class="center bold big">${escHtml(diffLabel)}</div>
  ${sess.closing_notes ? `<div class="line"></div><div><b>Obs:</b> ${escHtml(sess.closing_notes)}</div>` : ''}
  <div class="sig">Assinatura do Operador / Gerente</div>
  <div class="line"></div>
  <div class="center">Impresso em ${escHtml(nowStr)}</div>
</body>
</html>`

  // Impressão via iframe oculto (não é bloqueada por pop-up blockers e imprime direto na térmica/navegador)
  const existing = document.getElementById('fortal-cash-print-frame')
  if (existing) existing.remove()
  const iframe = document.createElement('iframe')
  iframe.id = 'fortal-cash-print-frame'
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.style.visibility = 'hidden'
  document.body.appendChild(iframe)

  const doc = iframe.contentWindow?.document
  if (!doc || !iframe.contentWindow) {
    iframe.remove()
    return
  }
  doc.open()
  doc.write(html)
  doc.close()

  const win = iframe.contentWindow
  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.remove()
    }, 500)
  }
  win.onafterprint = cleanup
  setTimeout(() => {
    try {
      win.focus()
      win.print()
    } catch {
      cleanup()
    }
  }, 150)
}

export function CashRegisterPage() {
  const qc = useQueryClient()
  const user = getStoredUser()
  const storeName = user?.store_name || 'FortalDelivery'

  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)
  const [printingId, setPrintingId] = useState<number | null>(null)
  const notify = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 4000)
  }

  const { data: settingsData } = useQuery({
    queryKey: ['admin-settings-printer-cash'],
    queryFn: () =>
      apiFetch<{ printer?: string; receipt_layout?: { paper_width_mm?: number } }>(
        '/api/admin/settings',
      ),
    staleTime: 60_000,
  })

  const handlePrintClosing = async (sess: CashSession) => {
    setPrintingId(sess.id)
    try {
      const target = await printQzCashClosing(settingsData?.printer, {
        storeName,
        sessionId: sess.id,
        openedAt: fmtDateTime(sess.opened_at),
        openedBy: sess.opened_by,
        closedAt: fmtDateTime(sess.closed_at),
        closedBy: sess.closed_by || '-',
        salesCount: sess.sales_count,
        salesCashCents: sess.sales_cash_cents,
        salesPixCents: sess.sales_pix_cents,
        salesCreditCents: sess.sales_credit_cents,
        salesDebitCents: sess.sales_debit_cents,
        salesOtherCents: sess.sales_other_cents,
        salesTotalCents: sess.sales_total_cents,
        deliveryFeeCents: sess.delivery_fee_cents,
        discountCents: sess.discount_cents,
        canceledCount: sess.canceled_count,
        canceledCents: sess.canceled_cents,
        openingBalanceCents: sess.opening_balance_cents,
        totalSuprimentosCents: sess.total_suprimentos_cents,
        totalSangriasCents: sess.total_sangrias_cents,
        expectedCashCents: sess.expected_cash_cents,
        countedCashCents: sess.counted_cash_cents,
        differenceCents: sess.difference_cents,
        closingNotes: sess.closing_notes,
        widthMm: settingsData?.receipt_layout?.paper_width_mm || 80,
      })
      notify(`Comprovante #${sess.id} impresso na térmica (${target})!`)
    } catch {
      // Fallback para impressão do navegador caso QZ Tray não esteja conectado neste dispositivo
      printClosingReceipt(sess, storeName)
      notify('QZ Tray não conectado — abrindo impressão do navegador.', 'ok')
    } finally {
      setPrintingId(null)
    }
  }

  // Formulário de abertura
  const [openBalanceInput, setOpenBalanceInput] = useState('0,00')
  const [openNotes, setOpenNotes] = useState('')

  // Modal de movimentação (suprimento / sangria)
  const [movModal, setMovModal] = useState<'suprimento' | 'sangria' | null>(null)
  const [movValue, setMovValue] = useState('')
  const [movReason, setMovReason] = useState('')

  // Modal de fechamento
  const [closeModalOpen, setCloseModalOpen] = useState(false)
  const [countedCashInput, setCountedCashInput] = useState('')
  const [closingNotes, setClosingNotes] = useState('')
  const [justClosedSession, setJustClosedSession] = useState<CashSession | null>(null)

  const { data, isLoading, isFetching, refetch } = useQuery<CashRegisterResponse>({
    queryKey: ['admin-cash-register'],
    queryFn: () => apiFetch<CashRegisterResponse>('/api/admin/cash-register/current'),
    refetchInterval: 15000,
  })

  const openMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/cash-register/open', {
        method: 'POST',
        body: JSON.stringify({
          opening_balance_cents: parseReaisToCents(openBalanceInput),
          opening_notes: openNotes.trim(),
        }),
      }),
    onSuccess: () => {
      setOpenBalanceInput('0,00')
      setOpenNotes('')
      qc.invalidateQueries({ queryKey: ['admin-cash-register'] })
      notify('Caixa aberto com sucesso! Bom turno de vendas.')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const movMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/cash-register/movement', {
        method: 'POST',
        body: JSON.stringify({
          tipo: movModal,
          valor_cents: parseReaisToCents(movValue),
          motivo: movReason.trim(),
        }),
      }),
    onSuccess: () => {
      const label = movModal === 'suprimento' ? 'Suprimento' : 'Sangria'
      setMovModal(null)
      setMovValue('')
      setMovReason('')
      qc.invalidateQueries({ queryKey: ['admin-cash-register'] })
      notify(`${label} registrado(a) no caixa!`)
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const closeMut = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; closed_session: CashSession }>('/api/admin/cash-register/close', {
        method: 'POST',
        body: JSON.stringify({
          counted_cash_cents: parseReaisToCents(countedCashInput),
          closing_notes: closingNotes.trim(),
        }),
      }),
    onSuccess: (res) => {
      setCloseModalOpen(false)
      setCountedCashInput('')
      setClosingNotes('')
      setJustClosedSession(res.closed_session)
      qc.invalidateQueries({ queryKey: ['admin-cash-register'] })
      notify('Caixa fechado e conferido com sucesso!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const openSession = data?.open_session || null
  const closedToday = data?.closed_today_session || null
  const canOpenToday = data?.can_open_today ?? (!openSession && !closedToday)
  const userCanManage = data?.user_can_manage ?? true
  const live = data?.live_summary || null
  const movements = data?.movements || []
  const history = data?.history || []

  const handleOpenSubmit = (e: FormEvent) => {
    e.preventDefault()
    openMut.mutate()
  }

  const handleMovSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (parseReaisToCents(movValue) <= 0) {
      notify('Informe um valor maior que R$ 0,00.', 'err')
      return
    }
    if (!movReason.trim()) {
      notify('Informe o motivo da movimentação.', 'err')
      return
    }
    movMut.mutate()
  }

  const handleCloseSubmit = (e: FormEvent) => {
    e.preventDefault()
    closeMut.mutate()
  }

  const expectedCash = live?.expected_cash_cents ?? 0
  const countedCashPreview = parseReaisToCents(countedCashInput)
  const diffPreview = countedCashPreview - expectedCash

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-2xl shadow-xl text-xs font-extrabold flex items-center gap-2 border ${
            toast.type === 'err'
              ? 'bg-rose-600 text-white border-rose-500'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'err' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-md">
              <Wallet className="w-5 h-5" />
            </span>
            Caixa & Fechamento de Turno
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Controle de abertura, fundo de troco, sangrias, suprimentos e conferência no fechamento do caixa.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refetch()}
          className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-extrabold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* Banner de confirmação logo após fechar o caixa */}
      {justClosedSession && (
        <div className="p-5 rounded-3xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-100">
              Fechamento #{justClosedSession.id} concluído
            </div>
            <div className="text-lg font-black">
              Total vendido: {formatBRL(justClosedSession.sales_total_cents)} ({justClosedSession.sales_count} pedidos)
            </div>
            <div className="text-xs text-emerald-50">
              Esperado em dinheiro: <b>{formatBRL(justClosedSession.expected_cash_cents)}</b> · Contado:{' '}
              <b>{formatBRL(justClosedSession.counted_cash_cents)}</b> ·{' '}
              {justClosedSession.difference_cents === 0
                ? '✓ Caixa batido!'
                : justClosedSession.difference_cents > 0
                  ? `Sobra de +${formatBRL(justClosedSession.difference_cents)}`
                  : `Falta de -${formatBRL(Math.abs(justClosedSession.difference_cents))}`}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePrintClosing(justClosedSession)}
              disabled={printingId === justClosedSession.id}
              className="px-4 py-2.5 rounded-xl bg-white text-emerald-800 hover:bg-emerald-50 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Imprimir Comprovante
            </button>
            <button
              type="button"
              onClick={() => setJustClosedSession(null)}
              className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="p-10 rounded-3xl bg-white border border-slate-200/80 text-center text-sm text-slate-400">
          Carregando informações do caixa...
        </div>
      ) : openSession && live ? (
        <>
          {/* Barra de Status do Turno Aberto + Ações */}
          <div className="p-5 rounded-3xl bg-white border border-emerald-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <Unlock className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider">
                    ● Caixa Aberto
                  </span>
                  <span className="text-xs font-extrabold text-slate-500">
                    Turno #{openSession.id}
                  </span>
                </div>
                <div className="text-sm font-extrabold text-slate-900 mt-1">
                  Aberto em {openSession.opened_at} por <span className="text-emerald-700">{openSession.opened_by}</span>
                </div>
                <div className="text-xs text-slate-500">
                  Fundo de troco inicial: <b>{formatBRL(openSession.opening_balance_cents)}</b>
                  {openSession.opening_notes ? ` · ${openSession.opening_notes}` : ''}
                </div>
              </div>
            </div>

            {userCanManage ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMovValue('')
                    setMovReason('')
                    setMovModal('suprimento')
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <ArrowUpCircle className="w-4 h-4" />
                  Suprimento
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMovValue('')
                    setMovReason('')
                    setMovModal('sangria')
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <ArrowDownCircle className="w-4 h-4" />
                  Sangria
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCountedCashInput(maskMoney(String(live.expected_cash_cents)))
                    setClosingNotes('')
                    setCloseModalOpen(true)
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-md transition"
                >
                  <Lock className="w-4 h-4" />
                  Fechar Caixa
                </button>
              </div>
            ) : (
              <span className="px-3 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold">
                🔒 Apenas Admin, Gerente ou Financeiro podem movimentar/fechar o caixa
              </span>
            )}
          </div>

          {/* 4 KPIs do Turno */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Faturamento do Turno
              </div>
              <div className="font-display text-2xl font-black text-slate-900 tabular-nums">
                {formatBRL(live.sales_total_cents)}
              </div>
              <div className="text-xs text-slate-500">
                {live.sales_count} {live.sales_count === 1 ? 'pedido válido' : 'pedidos válidos'}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 shadow-2xs space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                Esperado na Gaveta (Dinheiro)
              </div>
              <div className="font-display text-2xl font-black text-emerald-900 tabular-nums">
                {formatBRL(live.expected_cash_cents)}
              </div>
              <div className="text-[11px] text-emerald-700">
                Fundo + Dinheiro + Supr. - Sangrias
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                PIX + Cartões
              </div>
              <div className="font-display text-2xl font-black text-sky-700 tabular-nums">
                {formatBRL(
                  live.sales_pix_cents +
                    live.sales_credit_cents +
                    live.sales_debit_cents +
                    live.sales_other_cents,
                )}
              </div>
              <div className="text-xs text-slate-500">
                Recebimentos digitais / maquininha
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Cancelados / Descontos
              </div>
              <div className="font-display text-2xl font-black text-rose-600 tabular-nums">
                {live.canceled_count}{' '}
                <span className="text-sm font-bold text-slate-400">
                  ({formatBRL(live.canceled_cents)})
                </span>
              </div>
              <div className="text-xs text-slate-500">
                Descontos: {formatBRL(live.discount_cents)} · Fretes: {formatBRL(live.delivery_fee_cents)}
              </div>
            </div>
          </div>

          {/* Detalhamento por Pagamento + Movimentações */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-4">
              <div className="text-sm font-black text-slate-900">
                Resumo por Forma de Pagamento
              </div>
              <div className="space-y-3">
                {[
                  { label: 'Dinheiro', value: live.sales_cash_cents, icon: Banknote, color: 'bg-emerald-500' },
                  { label: 'PIX / Digital', value: live.sales_pix_cents, icon: Smartphone, color: 'bg-teal-500' },
                  { label: 'Cartão de Crédito', value: live.sales_credit_cents, icon: CreditCard, color: 'bg-indigo-500' },
                  { label: 'Cartão de Débito', value: live.sales_debit_cents, icon: CreditCard, color: 'bg-sky-500' },
                  { label: 'Outros / iFood / Vale', value: live.sales_other_cents, icon: Wallet, color: 'bg-amber-500' },
                ].map((row) => {
                  const Icon = row.icon
                  const pct =
                    live.sales_total_cents > 0
                      ? Math.round((row.value / live.sales_total_cents) * 100)
                      : 0
                  return (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-700 inline-flex items-center gap-2">
                          <Icon className="w-4 h-4 text-slate-400" />
                          {row.label}
                        </span>
                        <span className="font-extrabold text-slate-900 tabular-nums">
                          {formatBRL(row.value)}{' '}
                          <span className="text-[11px] font-semibold text-slate-400">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.color} transition-all duration-300`}
                          style={{ width: `${Math.max(row.value > 0 ? 3 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="lg:col-span-5 p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-black text-slate-900">
                  Movimentações da Gaveta
                </div>
                <span className="text-[11px] font-bold text-slate-400">
                  {movements.length} registro(s)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80">
                  <div className="text-[10px] font-bold text-emerald-700 uppercase">Suprimentos</div>
                  <div className="font-black text-emerald-900 tabular-nums">
                    +{formatBRL(live.total_suprimentos_cents)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200/80">
                  <div className="text-[10px] font-bold text-rose-700 uppercase">Sangrias</div>
                  <div className="font-black text-rose-900 tabular-nums">
                    -{formatBRL(live.total_sangrias_cents)}
                  </div>
                </div>
              </div>

              {movements.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Nenhuma sangria ou suprimento registrado neste turno.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {movements.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">
                          {m.motivo}
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          {m.created_at} · {m.created_by}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-black tabular-nums shrink-0 ${
                          m.tipo === 'suprimento' ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {m.tipo === 'suprimento' ? '+' : '-'}
                        {formatBRL(m.valor_cents)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      ) : closedToday ? (
        /* Caixa de hoje já foi fechado -> só pode abrir novo amanhã */
        <div className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs max-w-xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">Caixa de hoje encerrado</h2>
              <p className="text-xs text-slate-500">
                O expediente de hoje foi fechado em {closedToday.closed_at || '-'} por <b>{closedToday.closed_by}</b>. Um novo caixa poderá ser aberto no início do próximo dia.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Faturamento do dia</div>
              <div className="text-base font-black text-slate-900 tabular-nums">
                {formatBRL(closedToday.sales_total_cents)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Conferência (Dinheiro)</div>
              <div className="text-base font-black text-emerald-700 tabular-nums">
                {formatBRL(closedToday.counted_cash_cents)}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handlePrintClosing(closedToday)}
            disabled={printingId === closedToday.id}
            className="w-full py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            Imprimir Comprovante de Fechamento de Hoje
          </button>
        </div>
      ) : !userCanManage ? (
        <div className="p-6 rounded-3xl bg-white border border-amber-200 shadow-xs max-w-xl space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">Aguardando abertura do caixa do dia</h2>
              <p className="text-xs text-slate-500">
                Seu perfil não tem permissão para abrir o caixa. Peça ao <b>Administrador</b>, <b>Gerente</b> ou <b>Financeiro</b> para abrir o turno de hoje.
              </p>
            </div>
          </div>
        </div>
      ) : canOpenToday ? (
        /* Caixa Fechado -> Formulário de Abertura */
        <form
          onSubmit={handleOpenSubmit}
          className="p-6 rounded-3xl bg-white border border-slate-200/80 shadow-xs max-w-xl space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">Caixa fechado no momento</h2>
              <p className="text-xs text-slate-500">
                Informe o fundo de troco inicial para abrir o turno e acompanhar as vendas.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Fundo de troco inicial (R$)
              </label>
              <input
                value={openBalanceInput}
                onChange={(e) => setOpenBalanceInput(maskMoney(e.target.value))}
                placeholder="0,00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 text-sm font-extrabold outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Observação (opcional)
              </label>
              <input
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="Ex: Turno noite, troco em moedas..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 text-sm outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={openMut.isPending}
            className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-60 transition"
          >
            <Unlock className="w-4 h-4" />
            {openMut.isPending ? 'Abrindo caixa...' : 'Abrir Caixa do Dia Agora'}
          </button>
        </form>
      ) : null}

      {/* Histórico de Fechamentos Anteriores */}
      <div className="p-5 rounded-3xl bg-white border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            Histórico de Fechamentos de Caixa
          </h2>
          <span className="text-xs font-bold text-slate-400">
            {history.length} turno(s) encerrado(s)
          </span>
        </div>

        {history.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Nenhum fechamento de caixa registrado ainda.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[10.5px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">Turno</th>
                  <th className="py-2.5 px-3">Período</th>
                  <th className="py-2.5 px-3">Operador</th>
                  <th className="py-2.5 px-3 text-right">Vendas</th>
                  <th className="py-2.5 px-3 text-right">Esperado (Din.)</th>
                  <th className="py-2.5 px-3 text-right">Contado</th>
                  <th className="py-2.5 px-3 text-right">Diferença</th>
                  <th className="py-2.5 pl-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3 font-extrabold text-slate-900">#{h.id}</td>
                    <td className="py-3 px-3 text-slate-600 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {h.opened_at} → {h.closed_at || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 font-semibold">
                      {h.closed_by || h.opened_by}
                    </td>
                    <td className="py-3 px-3 text-right font-extrabold text-slate-900 tabular-nums">
                      {formatBRL(h.sales_total_cents)}{' '}
                      <span className="text-[10px] text-slate-400">({h.sales_count})</span>
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-slate-700 tabular-nums">
                      {formatBRL(h.expected_cash_cents)}
                    </td>
                    <td className="py-3 px-3 text-right font-bold text-slate-900 tabular-nums">
                      {formatBRL(h.counted_cash_cents)}
                    </td>
                    <td className="py-3 px-3 text-right font-extrabold tabular-nums">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] ${
                          h.difference_cents === 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : h.difference_cents > 0
                              ? 'bg-sky-100 text-sky-700'
                              : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {h.difference_cents === 0
                          ? 'Batido'
                          : h.difference_cents > 0
                            ? `+${formatBRL(h.difference_cents)}`
                            : `-${formatBRL(Math.abs(h.difference_cents))}`}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => handlePrintClosing(h)}
                        disabled={printingId === h.id}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Imprimir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Suprimento / Sangria */}
      {movModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMovModal(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleMovSubmit}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                {movModal === 'suprimento' ? 'Registrar Suprimento (Entrada)' : 'Registrar Sangria (Retirada)'}
              </h3>
              <button
                type="button"
                onClick={() => setMovModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Valor (R$) *</label>
              <input
                autoFocus
                required
                value={movValue}
                onChange={(e) => setMovValue(maskMoney(e.target.value))}
                placeholder="0,00"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-base font-black outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Motivo *</label>
              <input
                required
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
                placeholder={
                  movModal === 'suprimento'
                    ? 'Ex: Reforço de troco'
                    : 'Ex: Pagamento motoboy, compra de gelo...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMovModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={movMut.isPending}
                className={`px-5 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 ${
                  movModal === 'suprimento'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {movMut.isPending ? 'Salvando...' : 'Confirmar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Fechamento de Caixa */}
      {closeModalOpen && live && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCloseModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCloseSubmit}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">
                Conferência & Fechamento de Caixa
              </h3>
              <button
                type="button"
                onClick={() => setCloseModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Fundo de troco</span>
                <span className="font-bold tabular-nums">{formatBRL(live.opening_balance_cents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">(+) Vendas em Dinheiro</span>
                <span className="font-bold tabular-nums">{formatBRL(live.sales_cash_cents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">(+) Suprimentos</span>
                <span className="font-bold text-emerald-700 tabular-nums">
                  +{formatBRL(live.total_suprimentos_cents)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">(-) Sangrias</span>
                <span className="font-bold text-rose-600 tabular-nums">
                  -{formatBRL(live.total_sangrias_cents)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-black text-slate-900">
                <span>Esperado na gaveta</span>
                <span className="tabular-nums">{formatBRL(expectedCash)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Valor contado na gaveta em dinheiro (R$) *
              </label>
              <input
                autoFocus
                required
                value={countedCashInput}
                onChange={(e) => setCountedCashInput(maskMoney(e.target.value))}
                placeholder="0,00"
                className="w-full px-3.5 py-3 rounded-xl border-2 border-slate-300 focus:border-slate-900 text-lg font-black outline-none tabular-nums"
              />
            </div>

            <div
              className={`p-3 rounded-xl border text-xs font-extrabold flex items-center justify-between ${
                diffPreview === 0
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : diffPreview > 0
                    ? 'bg-sky-50 border-sky-200 text-sky-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span>
                {diffPreview === 0
                  ? '✓ Caixa batido perfeitamente!'
                  : diffPreview > 0
                    ? 'Sobra de caixa'
                    : 'Falta (quebra de caixa)'}
              </span>
              <span className="tabular-nums">
                {diffPreview === 0
                  ? 'R$ 0,00'
                  : diffPreview > 0
                    ? `+${formatBRL(diffPreview)}`
                    : `-${formatBRL(Math.abs(diffPreview))}`}
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Observações do fechamento (opcional)
              </label>
              <textarea
                rows={2}
                value={closingNotes}
                onChange={(e) => setClosingNotes(e.target.value)}
                placeholder="Ex: Tudo conferido, troco separado para amanhã..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs outline-none resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCloseModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={closeMut.isPending}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                {closeMut.isPending ? 'Fechando...' : 'Confirmar Fechamento'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
