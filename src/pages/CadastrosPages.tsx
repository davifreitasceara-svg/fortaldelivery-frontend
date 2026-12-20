import { FormEvent, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Plus,
  Minus,
  Trash2,
  Power,
  Save,
  CheckCircle2,
  Ticket,
  Search,
  Calendar,
  Copy,
  Check,
  X,
  Sparkles,
  Dices,
  LayoutGrid,
  List,
  Share2,
  Bike,
  UtensilsCrossed,
  Building2,
  Users,
  Phone,
  QrCode,
  Printer,
  ExternalLink,
  Clock,
  Receipt,
  Wallet,
  ArrowRightLeft,
  ShoppingBag,
} from 'lucide-react'
import { apiFetch, Combo, getStoredUser, Order, Product } from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'
import { SaveButton } from '../components/SaveButton'
import { SecurityConfigDto, SecurityPinModal } from '../components/SecurityPinModal'
import {
  buildHighResQrUrl,
  buildQrPlatesHtml,
  buildThermalReceiptHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'
import {
  buildEscPosTableBill,
  DEFAULT_RECEIPT_LAYOUT,
  printEscPosSilent,
  ReceiptLayoutConfig,
} from '../lib/qzTray'

// ---------------- CUPONS ----------------
interface Coupon {
  cupom_id: number
  cupom_codigo: string
  cupom_desconto: number
  cupom_data_ate: string
}

function formatDateBR(iso: string): string {
  if (!iso) return 'Sem limite'
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

function todayLocalIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function isCouponExpired(iso: string): boolean {
  if (!iso) return false
  return iso < todayLocalIso()
}

function validityHint(iso: string): string {
  if (!iso) return 'Sem prazo de validade'
  const [y, m, d] = iso.split('-').map(Number)
  const target = new Date(y, m - 1, d)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000)
  if (diffDays < 0) return `Expirado há ${Math.abs(diffDays)} dia(s)`
  if (diffDays === 0) return 'Expira hoje'
  if (diffDays === 1) return 'Vence amanhã'
  return `Vence em ${diffDays} dia(s)`
}

function formatPercentFromCents(val: number): string {
  return `${(val / 100).toFixed(2)} %`
}

function addDaysIso(days: number): string {
  const dt = new Date()
  dt.setDate(dt.getDate() + days)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate(),
  ).padStart(2, '0')}`
}

function daysUntilExpiry(iso: string): number | null {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  const target = new Date(y, m - 1, d)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

export function CouponsPage() {
  const qc = useQueryClient()
  const user = getStoredUser()
  const storeSigla = user?.store_sigla || 'fortal'
  const storeName = user?.store_name || 'Fortal Delivery'

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [codigo, setCodigo] = useState('')
  const [desconto, setDesconto] = useState('10,00')
  const [validade, setValidade] = useState(() => addDaysIso(7))
  const [simOrderReais, setSimOrderReais] = useState(60)
  const [search, setSearch] = useState('')
  const [statusTab, setStatusTab] = useState<'all' | 'active' | 'expiring' | 'expired'>('all')
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [qrCoupon, setQrCoupon] = useState<Coupon | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Coupon | null>(null)
  const [formError, setFormError] = useState('')
  const [toast, setToast] = useState('')

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2600)
  }

  const { data: coupons = [], isLoading } = useQuery({
    queryKey: ['admin-coupons'],
    queryFn: () => apiFetch<Coupon[]>('/api/admin/coupons'),
  })

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          cupom_codigo: codigo,
          cupom_desconto: parseReaisToCents(desconto),
          cupom_data_ate: validade,
        }),
      }),
    onSuccess: () => {
      setCodigo('')
      setDesconto('10,00')
      setValidade(addDaysIso(7))
      setFormError('')
      setDrawerOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-coupons'] })
      showToast('Campanha criada e ativa no cardápio!')
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar cupom')
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/coupons/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null)
      qc.invalidateQueries({ queryKey: ['admin-coupons'] })
      showToast('Campanha removida.')
    },
  })

  const generateRandomCode = () => {
    const prefixes = ['FORTAL', 'PROMO', 'DELIV', 'VIP', 'OFF', 'HOJE']
    const pre = prefixes[Math.floor(Math.random() * prefixes.length)]
    const num = Math.floor(10 + Math.random() * 89)
    setCodigo(`${pre}${num}`)
  }

  const shareWhatsApp = (c: Coupon) => {
    const storeUrl = `${window.location.origin}/pedir/${storeSigla}`
    const pct = (c.cupom_desconto / 100).toFixed(0)
    const msg = `🎟️ *${storeName}* — Use o cupom *${c.cupom_codigo}* e ganhe *${pct}% OFF* no seu pedido!${
      c.cupom_data_ate ? ` Válido até ${formatDateBR(c.cupom_data_ate)}.` : ''
    }\n\nPeça agora: ${storeUrl}`
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank')
  }

  const copyCode = (c: Coupon) => {
    navigator.clipboard?.writeText(c.cupom_codigo).catch(() => {})
    setCopiedId(c.cupom_id)
    showToast(`Código ${c.cupom_codigo} copiado!`)
    setTimeout(() => setCopiedId(null), 1600)
  }

  const activeCoupons = coupons.filter((c) => !isCouponExpired(c.cupom_data_ate))
  const expiringCoupons = activeCoupons.filter((c) => {
    const d = daysUntilExpiry(c.cupom_data_ate)
    return d !== null && d >= 0 && d <= 3
  })
  const expiredCoupons = coupons.filter((c) => isCouponExpired(c.cupom_data_ate))
  const maxActiveDiscount = activeCoupons.reduce(
    (max, c) => Math.max(max, c.cupom_desconto),
    0,
  )

  const filtered = coupons.filter((c) => {
    const expired = isCouponExpired(c.cupom_data_ate)
    const d = daysUntilExpiry(c.cupom_data_ate)
    if (statusTab === 'active' && expired) return false
    if (statusTab === 'expired' && !expired) return false
    if (statusTab === 'expiring' && (expired || d === null || d > 3)) return false
    const q = search.trim().toLowerCase()
    if (!q) return true
    return c.cupom_codigo.toLowerCase().includes(q)
  })

  const previewBps = parseReaisToCents(desconto || '0')
  const previewPctNum = previewBps / 100
  const simDiscountReais = (simOrderReais * previewPctNum) / 100
  const simFinalReais = Math.max(0, simOrderReais - simDiscountReais)

  const openNewDrawer = () => {
    setFormError('')
    setCodigo('')
    setDesconto('10,00')
    setValidade(addDaysIso(7))
    setDrawerOpen(true)
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1440px] mx-auto space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-xl flex items-center gap-2 anim-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* 3 Clean SaaS Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Campanhas Ativas</div>
            <div className="font-display text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {activeCoupons.length}
            </div>
            <div className="text-[11px] font-semibold text-emerald-600 mt-1">
              Prontas para uso no cardápio
            </div>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Ticket className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Maior Desconto Ativo</div>
            <div className="font-display text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {maxActiveDiscount > 0 ? `${(maxActiveDiscount / 100).toFixed(0)}%` : '0%'}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Desconto máximo liberado hoje
            </div>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Atenção / Validade</div>
            <div className="font-display text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {expiringCoupons.length}
            </div>
            <div className="text-[11px] text-amber-600 font-semibold mt-1">
              Vencendo em até 3 dias · {expiredCoupons.length} expirado(s)
            </div>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Modern Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar código do cupom..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 focus:ring-4 focus:ring-rose-500/10 outline-none text-xs sm:text-sm font-medium transition"
            />
          </div>

          <div className="inline-flex rounded-xl bg-slate-100/90 p-0.5 border border-slate-200/70 overflow-x-auto max-w-full">
            {(
              [
                { id: 'all', label: `Todos (${coupons.length})` },
                { id: 'active', label: `Ativos (${activeCoupons.length})` },
                { id: 'expiring', label: `Vencendo (${expiringCoupons.length})` },
                { id: 'expired', label: `Expirados (${expiredCoupons.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  statusTab === t.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openNewDrawer}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs shadow-rose-600/20 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Nova Campanha
        </button>
      </div>

      {/* Campaigns Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-48 rounded-2xl bg-white border border-slate-200/70 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-14 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
            <Ticket className="w-6 h-6" />
          </div>
          <div className="font-display font-bold text-slate-800">
            Nenhuma campanha encontrada
          </div>
          <p className="text-xs text-slate-400">
            Crie cupons promocionais para aumentar a conversão do seu cardápio.
          </p>
          <button
            type="button"
            onClick={openNewDrawer}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Criar primeira campanha
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const expired = isCouponExpired(c.cupom_data_ate)
            const daysLeft = daysUntilExpiry(c.cupom_data_ate)
            const isSoon = !expired && daysLeft !== null && daysLeft <= 3
            const pctNum = c.cupom_desconto / 100
            const exampleSaving = (50 * pctNum) / 100

            return (
              <article
                key={c.cupom_id}
                className={`bg-white rounded-2xl border p-5 flex flex-col justify-between gap-4 transition hover:shadow-md ${
                  expired
                    ? 'border-slate-200 opacity-70'
                    : isSoon
                      ? 'border-amber-300'
                      : 'border-slate-200/80 hover:border-rose-300'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase ${
                        expired
                          ? 'bg-slate-100 text-slate-500'
                          : isSoon
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          expired
                            ? 'bg-slate-400'
                            : isSoon
                              ? 'bg-amber-500 animate-pulse'
                              : 'bg-emerald-500'
                        }`}
                      />
                      {expired ? 'Expirado' : isSoon ? 'Vencendo' : 'Ativo'}
                    </span>

                    <span className="font-display px-3 py-1 rounded-xl bg-slate-900 text-white font-extrabold text-xs tabular-nums">
                      {pctNum.toFixed(pctNum % 1 === 0 ? 0 : 2)}% OFF
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => copyCode(c)}
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 hover:bg-rose-50/70 border border-dashed border-slate-300 hover:border-rose-300 flex items-center justify-between gap-2 transition cursor-pointer group"
                    title="Clique para copiar o código"
                  >
                    <span className="font-mono text-lg font-extrabold tracking-widest text-slate-900 truncate">
                      {c.cupom_codigo}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 group-hover:text-rose-600 shrink-0">
                      {copiedId === c.cupom_id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600">Copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar
                        </>
                      )}
                    </span>
                  </button>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {formatDateBR(c.cupom_data_ate)}
                      </span>
                      <span
                        className={`font-bold ${
                          expired
                            ? 'text-rose-500'
                            : isSoon
                              ? 'text-amber-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {validityHint(c.cupom_data_ate)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 bg-slate-50 rounded-lg px-2.5 py-1.5">
                      Pedido de R$ 50,00 → cliente economiza{' '}
                      <b className="text-slate-700">
                        R$ {exampleSaving.toFixed(2).replace('.', ',')}
                      </b>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => shareWhatsApp(c)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-bold transition cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrCoupon(c)}
                      title="Gerar QR Code da campanha"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      QR
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(c)}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    title="Excluir cupom"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Slide-Over New Campaign Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (codigo.trim()) createMut.mutate()
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col anim-fade-in"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Nova Campanha de Cupom
                </h3>
                <p className="text-xs text-slate-400">
                  Use um modelo pronto ou personalize sua oferta
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="rounded-2xl bg-slate-950 p-4 text-white space-y-3">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  <span>Prévia da Campanha</span>
                  <span className="text-emerald-400">
                    {previewPctNum > 0 ? `${previewPctNum.toFixed(0)}% OFF` : '0% OFF'}
                  </span>
                </div>
                <div className="bg-white text-slate-900 rounded-xl p-3.5 border-2 border-dashed border-rose-300 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-rose-600">
                      {storeName}
                    </div>
                    <div className="font-mono text-xl font-extrabold tracking-widest mt-0.5">
                      {codigo || 'SEUCUPOM'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400">Validade</div>
                    <div className="text-xs font-bold text-slate-700">
                      {validade ? formatDateBR(validade) : 'Sem limite'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Modelos Prontos (1 clique)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Boas-vindas 10%', code: 'BEMVINDO10', pct: '10,00', days: 30 },
                    { label: 'Quinta Turbo 15%', code: 'QUINTA15', pct: '15,00', days: 7 },
                    { label: 'Cliente VIP 20%', code: 'VIP20', pct: '20,00', days: 15 },
                    { label: 'Relâmpago Hoje 25%', code: 'HOJE25', pct: '25,00', days: 0 },
                  ].map((tpl) => (
                    <button
                      key={tpl.code}
                      type="button"
                      onClick={() => {
                        setCodigo(tpl.code)
                        setDesconto(tpl.pct)
                        setValidade(addDaysIso(tpl.days))
                      }}
                      className="p-2.5 rounded-xl border border-slate-200 hover:border-rose-300 hover:bg-rose-50/50 text-left transition cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-800">{tpl.label}</div>
                      <div className="text-[10px] font-mono text-slate-400">{tpl.code}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700">Código *</label>
                  <button
                    type="button"
                    onClick={generateRandomCode}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    <Dices className="w-3.5 h-3.5" />
                    Gerar código
                  </button>
                </div>
                <input
                  required
                  value={codigo}
                  onChange={(e) =>
                    setCodigo(e.target.value.toUpperCase().replace(/\s+/g, ''))
                  }
                  placeholder="EX: BEMVINDO10"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none font-mono text-sm font-extrabold uppercase"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Desconto (%) *
                </label>
                <div className="relative">
                  <input
                    required
                    value={desconto}
                    onChange={(e) => setDesconto(e.target.value)}
                    placeholder="10,00"
                    className="w-full px-3.5 pr-9 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-sm font-bold"
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-400">
                    %
                  </span>
                </div>
                <div className="flex gap-1.5">
                  {['5,00', '10,00', '15,00', '20,00', '25,00'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setDesconto(p)}
                      className="flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-[11px] font-bold text-slate-600 cursor-pointer"
                    >
                      {p.replace(',00', '')}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Válido até
                </label>
                <input
                  type="date"
                  min={todayLocalIso()}
                  value={validade}
                  onChange={(e) => setValidade(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Só hoje', val: addDaysIso(0) },
                    { label: '+7 dias', val: addDaysIso(7) },
                    { label: '+15 dias', val: addDaysIso(15) },
                    { label: '+30 dias', val: addDaysIso(30) },
                    { label: 'Sem limite', val: '' },
                  ].map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      onClick={() => setValidade(d.val)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-600 cursor-pointer"
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700">Simulador de Impacto</span>
                  <span className="font-bold text-slate-500">
                    Pedido R$ {simOrderReais},00
                  </span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={200}
                  step={10}
                  value={simOrderReais}
                  onChange={(e) => setSimOrderReais(Number(e.target.value))}
                  className="w-full accent-rose-600"
                />
                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="text-rose-600 font-semibold">
                    Desconto: -R$ {simDiscountReais.toFixed(2).replace('.', ',')}
                  </span>
                  <span className="text-emerald-700 font-extrabold">
                    Você recebe: R$ {simFinalReais.toFixed(2).replace('.', ',')}
                  </span>
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2 bg-slate-50/60 shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={createMut.isPending}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
              >
                {createMut.isPending ? 'Salvando...' : 'Ativar Campanha'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QR Code Promo Modal */}
      {qrCoupon && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQrCoupon(null)}
        >
          <div
            className="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center space-y-4 anim-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-rose-600">
                QR da Campanha
              </span>
              <button
                type="button"
                onClick={() => setQrCoupon(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <img
                src={buildHighResQrUrl(`${window.location.origin}/pedir/${storeSigla}`)}
                alt="QR Promoção"
                className="w-44 h-44 mx-auto rounded-xl bg-white p-2 border border-slate-200"
              />
              <div className="font-mono text-xl font-extrabold text-slate-900 tracking-widest">
                {qrCoupon.cupom_codigo}
              </div>
              <div className="text-xs font-bold text-emerald-700">
                {(qrCoupon.cupom_desconto / 100).toFixed(0)}% OFF no cardápio digital
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  const brand = await getPrintStoreBrand()
                  const pct = (qrCoupon.cupom_desconto / 100).toFixed(0)
                  const html = buildQrPlatesHtml({
                    brand,
                    docTitle: `Cupom ${qrCoupon.cupom_codigo}`,
                    layout: 'single',
                    items: [
                      {
                        badge: 'CUPOM PROMOCIONAL',
                        title: `${pct}% OFF`,
                        subtitle: `Use o código ${qrCoupon.cupom_codigo} no cardápio digital`,
                        highlightPill: `CÓDIGO: ${qrCoupon.cupom_codigo}`,
                        url: `${window.location.origin}/pedir/${storeSigla}`,
                        steps: [
                          'Aponte a câmera',
                          'Monte seu pedido',
                          `Aplique ${qrCoupon.cupom_codigo}`,
                        ],
                      },
                    ],
                  })
                  openBrandedPrintWindow(html, 720, 860)
                }}
                className="py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir Placa
              </button>
              <button
                type="button"
                onClick={() => shareWhatsApp(qrCoupon)}
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Excluir Cupom</h3>
              <button
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                Tem certeza que deseja excluir o cupom{' '}
                <b className="font-mono text-slate-900">{deleteTarget.cupom_codigo}</b>?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleteMut.isPending}
                  onClick={() => deleteMut.mutate(deleteTarget.cupom_id)}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Sim, Excluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------- ENTREGADORES ----------------
interface DriverFull {
  id: number
  nome: string
  cpf: string | null
  celular: string | null
  veiculo: string | null
  placa: string | null
  status: string
  capacidade_bag?: number
  active_orders_count?: number
  active_items_count?: number
  rotas_hoje?: number
}

const DRIVER_STATUS_STYLES: Record<string, { badge: string; dot: string }> = {
  DISPONIVEL: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  ATIVO: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  'EM VIAGEM': { badge: 'bg-sky-100 text-sky-800 border-sky-200', dot: 'bg-sky-500' },
  INDISPONIVEL: { badge: 'bg-rose-100 text-rose-700 border-rose-200', dot: 'bg-rose-500' },
  SUSPENSO: { badge: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  DESATIVADO: { badge: 'bg-slate-200 text-slate-600 border-slate-300', dot: 'bg-slate-400' },
}

function maskCPF(val: string): string {
  const d = val.replace(/\D/g, '').slice(0, 11)
  return d
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
}

function maskPhone(val: string): string {
  const d = val.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 10) {
    return d.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '')
  }
  return d.replace(/(\d{2})(\d{1})(\d{4})(\d{0,4})/, '($1) $2 $3-$4').replace(/-$/, '')
}

export function DriversPage() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [statusTab, setStatusTab] = useState<'ALL' | 'DISPONIVEL' | 'EM VIAGEM' | 'INATIVOS'>('ALL')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [nome, setNome] = useState('')
  const [cpf, setCpf] = useState('')
  const [celular, setCelular] = useState('')
  const [veiculo, setVeiculo] = useState('')
  const [placa, setPlaca] = useState('')
  const [status, setStatus] = useState('DISPONIVEL')
  const [capacidadeBag, setCapacidadeBag] = useState(3)
  const [deactivateTarget, setDeactivateTarget] = useState<DriverFull | null>(null)
  const [toast, setToast] = useState('')

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2600)
  }

  const { data: drivers = [], isLoading } = useQuery({
    queryKey: ['admin-drivers-all'],
    queryFn: () => apiFetch<DriverFull[]>('/api/admin/drivers-all'),
  })

  const openNew = () => {
    setEditingId(null)
    setNome('')
    setCpf('')
    setCelular('')
    setVeiculo('')
    setPlaca('')
    setStatus('DISPONIVEL')
    setCapacidadeBag(3)
    setDrawerOpen(true)
  }

  const openEdit = (d: DriverFull) => {
    setEditingId(d.id)
    setNome(d.nome || '')
    setCpf(d.cpf || '')
    setCelular(d.celular || '')
    setVeiculo(d.veiculo || '')
    setPlaca(d.placa || '')
    setStatus(d.status === 'ATIVO' ? 'DISPONIVEL' : d.status || 'DISPONIVEL')
    setCapacidadeBag(d.capacidade_bag ?? 3)
    setDrawerOpen(true)
  }

  const saveMut = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({
        nome,
        cpf,
        celular,
        veiculo,
        placa,
        status,
        capacidade_bag: capacidadeBag,
      })
      if (editingId) {
        return apiFetch(`/api/admin/drivers/${editingId}`, { method: 'PUT', body })
      }
      return apiFetch('/api/admin/drivers-all', { method: 'POST', body })
    },
    onSuccess: () => {
      setDrawerOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-drivers-all'] })
      showToast(editingId ? 'Entregador atualizado!' : 'Entregador adicionado à frota!')
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar entregador.')
    },
  })

  const statusMut = useMutation({
    mutationFn: ({ id, nextStatus }: { id: number; nextStatus: string }) =>
      apiFetch(`/api/admin/drivers/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      }),
    onSuccess: (_, vars) => {
      setDeactivateTarget(null)
      qc.invalidateQueries({ queryKey: ['admin-drivers-all'] })
      showToast(`Status alterado para ${vars.nextStatus}.`)
    },
    onError: (err) => {
      setDeactivateTarget(null)
      showToast(
        err instanceof Error
          ? err.message
          : 'Não foi possível alterar o status deste entregador.',
      )
    },
  })

  const filtered = drivers.filter((d) => {
    if (statusTab === 'DISPONIVEL' && d.status !== 'DISPONIVEL' && d.status !== 'ATIVO') return false
    if (statusTab === 'EM VIAGEM' && d.status !== 'EM VIAGEM') return false
    if (
      statusTab === 'INATIVOS' &&
      !['DESATIVADO', 'SUSPENSO', 'INDISPONIVEL'].includes(d.status)
    )
      return false
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      d.nome.toLowerCase().includes(q) ||
      (d.celular || '').toLowerCase().includes(q) ||
      (d.veiculo || '').toLowerCase().includes(q) ||
      (d.placa || '').toLowerCase().includes(q)
    )
  })

  const availCount = drivers.filter((d) => d.status === 'DISPONIVEL' || d.status === 'ATIVO').length
  const tripCount = drivers.filter((d) => d.status === 'EM VIAGEM').length
  const inactiveCount = drivers.filter((d) =>
    ['DESATIVADO', 'SUSPENSO', 'INDISPONIVEL'].includes(d.status),
  ).length

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1440px] mx-auto space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-xl flex items-center gap-2 anim-fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* 3 Clean Fleet KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Disponíveis Agora</div>
            <div className="font-display text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {availCount}
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 mt-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Prontos para despacho
            </div>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Bike className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Em Rota / Viagem</div>
            <div className="font-display text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {tripCount}
            </div>
            <div className="text-[11px] font-semibold text-sky-600 mt-1">
              Entregas em andamento
            </div>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <Bike className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Frota Cadastrada</div>
            <div className="font-display text-3xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {drivers.length}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              {inactiveCount} offline / inativo(s)
            </div>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Modern Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, moto ou placa..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 focus:ring-4 focus:ring-rose-500/10 outline-none text-xs sm:text-sm font-medium transition"
            />
          </div>

          <div className="inline-flex rounded-xl bg-slate-100/90 p-0.5 border border-slate-200/70 overflow-x-auto max-w-full">
            {[
              { id: 'ALL', label: `Todos (${drivers.length})` },
              { id: 'DISPONIVEL', label: `Livres (${availCount})` },
              { id: 'EM VIAGEM', label: `Em Rota (${tripCount})` },
              { id: 'INATIVOS', label: `Off (${inactiveCount})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusTab(t.id as typeof statusTab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  statusTab === t.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs shadow-rose-600/20 transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Novo Entregador
        </button>
      </div>

      {/* Fleet Cards Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 rounded-2xl bg-white border border-slate-200/70 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-14 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Bike className="w-6 h-6" />
          </div>
          <div className="font-display font-bold text-slate-800">
            Nenhum entregador encontrado
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Cadastrar entregador
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((d) => {
            const st = DRIVER_STATUS_STYLES[d.status] ?? DRIVER_STATUS_STYLES.DESATIVADO
            const isAvail = d.status === 'DISPONIVEL' || d.status === 'ATIVO'
            const isTrip = d.status === 'EM VIAGEM'
            const isOff = !isAvail && !isTrip
            const cleanPhone = (d.celular || '').replace(/\D/g, '')

            return (
              <article
                key={d.id}
                onClick={() => openEdit(d)}
                className={`bg-white rounded-2xl border border-slate-200/80 hover:border-rose-300 hover:shadow-md p-5 transition cursor-pointer flex flex-col justify-between gap-4 ${
                  d.status === 'DESATIVADO' ? 'opacity-65' : ''
                }`}
              >
                <div className="space-y-4">
                  {/* Top identity + WhatsApp */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative w-11 h-11 rounded-2xl bg-slate-900 text-white font-display font-extrabold text-sm flex items-center justify-center shrink-0">
                        {d.nome
                          .split(' ')
                          .slice(0, 2)
                          .map((p) => p[0]?.toUpperCase())
                          .join('')}
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white ${st.dot}`}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="font-display font-extrabold text-slate-900 text-sm truncate">
                          {d.nome}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {d.celular || 'Sem telefone'}
                        </div>
                      </div>
                    </div>

                    {cleanPhone && (
                      <a
                        href={`https://wa.me/55${cleanPhone}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        title="Chamar no WhatsApp"
                        className="w-9 h-9 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-600 hover:text-white flex items-center justify-center transition shrink-0"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                    )}
                  </div>

                  {/* Vehicle + Mercosul Plate */}
                  <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Veículo
                      </div>
                      <div className="text-xs font-bold text-slate-800 truncate mt-0.5">
                        {d.veiculo || 'Não informado'}
                      </div>
                    </div>
                    {d.placa ? (
                      <div className="rounded-lg border border-slate-300 bg-white overflow-hidden shrink-0 shadow-2xs">
                        <div className="bg-blue-700 text-[7px] font-extrabold text-white text-center tracking-widest leading-none py-0.5">
                          BRASIL
                        </div>
                        <div className="px-2 py-0.5 font-mono font-extrabold text-[11px] text-slate-900 tracking-wider">
                          {d.placa}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </div>

                  {/* Carga na Bag + Contagem Automática de Rotas */}
                  {(() => {
                    const activeOrd = d.active_orders_count ?? 0
                    const activeFoods = d.active_items_count ?? 0
                    const cap = d.capacidade_bag ?? 3
                    const rotasHoje = d.rotas_hoje ?? 0
                    const full = activeOrd >= cap
                    const pct = Math.min(100, Math.round((activeOrd / cap) * 100))
                    return (
                      <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-slate-700">
                            Bag: {activeOrd}/{cap} pedido(s) · {activeFoods} comida(s)
                          </span>
                          <span className="font-extrabold text-slate-500">
                            {rotasHoje} rota(s) hoje
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              full
                                ? 'bg-rose-500'
                                : activeOrd > 0
                                  ? 'bg-sky-500'
                                  : 'bg-emerald-500'
                            }`}
                            style={{ width: `${activeOrd === 0 ? 0 : Math.max(12, pct)}%` }}
                          />
                        </div>
                      </div>
                    )
                  })()}
                </div>

                {/* 1-Click Live Status Switcher (bloqueia sair de Em Rota com pedidos ativos) */}
                {(() => {
                  const lockedInRoute = (d.active_orders_count ?? 0) > 0 || isTrip
                  return (
                    <div
                      className="pt-3 border-t border-slate-100 space-y-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
                        <button
                          type="button"
                          disabled={lockedInRoute && (d.active_orders_count ?? 0) > 0}
                          title={
                            (d.active_orders_count ?? 0) > 0
                              ? 'Conclua os pedidos em rota para liberar o entregador'
                              : undefined
                          }
                          onClick={() =>
                            !isAvail &&
                            statusMut.mutate({ id: d.id, nextStatus: 'DISPONIVEL' })
                          }
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                            isAvail
                              ? 'bg-emerald-600 text-white shadow-2xs cursor-default'
                              : (d.active_orders_count ?? 0) > 0
                                ? 'text-slate-300 cursor-not-allowed'
                                : 'text-slate-500 hover:text-slate-800 cursor-pointer'
                          }`}
                        >
                          Livre
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            !isTrip &&
                            statusMut.mutate({ id: d.id, nextStatus: 'EM VIAGEM' })
                          }
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            isTrip
                              ? 'bg-sky-600 text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          Em Rota
                        </button>
                        <button
                          type="button"
                          disabled={lockedInRoute}
                          title={
                            lockedInRoute
                              ? 'Entregador em rota não pode ficar Offline'
                              : undefined
                          }
                          onClick={() =>
                            !isOff &&
                            !lockedInRoute &&
                            statusMut.mutate({ id: d.id, nextStatus: 'INDISPONIVEL' })
                          }
                          className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                            isOff
                              ? 'bg-slate-800 text-white shadow-2xs cursor-default'
                              : lockedInRoute
                                ? 'text-slate-300 cursor-not-allowed'
                                : 'text-slate-500 hover:text-slate-800 cursor-pointer'
                          }`}
                        >
                          Off
                        </button>
                      </div>
                      {lockedInRoute && (
                        <div className="text-[10px] font-semibold text-sky-700 text-center">
                          Em rota ativa · bloqueado para Off até concluir entregas
                        </div>
                      )}
                    </div>
                  )
                })()}
              </article>
            )
          })}
        </div>
      )}

      {/* Slide-Over Driver Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (nome.trim()) saveMut.mutate()
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col anim-fade-in"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  {editingId ? 'Editar Entregador' : 'Novo Entregador'}
                </h3>
                <p className="text-xs text-slate-400">
                  Dados pessoais, veículo e disponibilidade na frota
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Nome Completo *
                </label>
                <input
                  required
                  autoFocus
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Carlos Motoboy"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    WhatsApp *
                  </label>
                  <input
                    required
                    value={celular}
                    onChange={(e) => setCelular(maskPhone(e.target.value))}
                    placeholder="(85) 9 9999-9999"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">CPF</label>
                  <input
                    value={cpf}
                    onChange={(e) => setCpf(maskCPF(e.target.value))}
                    placeholder="000.000.000-00"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm font-mono outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Veículo</label>
                <input
                  value={veiculo}
                  onChange={(e) => setVeiculo(e.target.value)}
                  placeholder="Ex: Honda Titan 160"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm outline-none"
                />
                <div className="flex flex-wrap gap-1.5">
                  {['Honda Titan 160', 'Honda Biz 125', 'Yamaha Factor', 'Bike / E-bike'].map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setVeiculo(preset)}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        {preset}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Placa</label>
                  <input
                    value={placa}
                    onChange={(e) => setPlaca(e.target.value.toUpperCase())}
                    placeholder="ABC-1D23"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm font-mono font-bold uppercase outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm font-semibold outline-none"
                  >
                    <option value="DISPONIVEL">Disponível</option>
                    <option value="EM VIAGEM">Em Viagem</option>
                    <option value="INDISPONIVEL">Indisponível</option>
                    <option value="SUSPENSO">Suspenso</option>
                    <option value="DESATIVADO">Desativado</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  Capacidade da Bag (pedidos simultâneos por rota)
                </label>
                <div className="grid grid-cols-5 gap-1.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCapacidadeBag(n)}
                      className={`py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                        capacidadeBag === n
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {n} {n === 1 ? 'ped' : 'peds'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60 shrink-0">
              {editingId ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = drivers.find((x) => x.id === editingId)
                    if (target) {
                      setDrawerOpen(false)
                      setDeactivateTarget(target)
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-amber-700 hover:bg-amber-50 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" />
                  Desativar
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saveMut.isPending}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {saveMut.isPending ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal Confirmar Desativação */}
      {deactivateTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Desativar entregador?</h3>
              <button
                onClick={() => setDeactivateTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                <b>{deactivateTarget.nome}</b> não aparecerá mais para novos pedidos, mas o
                histórico de entregas será mantido.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDeactivateTarget(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() =>
                    statusMut.mutate({
                      id: deactivateTarget.id,
                      nextStatus: 'DESATIVADO',
                    })
                  }
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer"
                >
                  Sim, Desativar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------- MESAS ----------------
function extractTableNumber(nome: string): string {
  const m = nome.match(/\d+/)
  return m ? m[0] : nome
}

function extractOrderTableNum(o: Order): string | null {
  if (o.dados_entrega && typeof o.dados_entrega === 'object') {
    const d = o.dados_entrega as Record<string, unknown>
    if (typeof d.mesa === 'string' && d.mesa.trim()) {
      return extractTableNumber(d.mesa)
    }
  }
  if (o.tipo_entrega === 'mesa' && o.nome_retirada) {
    return extractTableNumber(o.nome_retirada)
  }
  if (o.nome_retirada && /^mesa\s+\d+/i.test(o.nome_retirada.trim())) {
    return extractTableNumber(o.nome_retirada)
  }
  return null
}

function getOrderMinutes(dateStr: string): number {
  const parsed = new Date(dateStr.replace(' ', 'T'))
  if (Number.isNaN(parsed.getTime())) return 0
  return Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 60000))
}

export function TablesPage() {
  const qc = useQueryClient()
  const user = getStoredUser()
  const sigla = user?.store_sigla || 'fortal'

  const [createDrawerOpen, setCreateDrawerOpen] = useState(false)
  const [createMode, setCreateMode] = useState<'single' | 'batch'>('single')
  const [numero, setNumero] = useState('')
  const [batchStart, setBatchStart] = useState('1')
  const [batchEnd, setBatchEnd] = useState('10')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'occupied' | 'free'>('all')
  const [selectedTableId, setSelectedTableId] = useState<number | null>(null)
  const [drawerTab, setDrawerTab] = useState<'comanda' | 'add'>('comanda')
  const [addSearch, setAddSearch] = useState('')
  const [addCatFilter, setAddCatFilter] = useState<string>('all')
  const [customizingProductId, setCustomizingProductId] = useState<number | null>(null)
  const [customAddonIds, setCustomAddonIds] = useState<number[]>([])
  const [customObs, setCustomObs] = useState('')
  const [draftItems, setDraftItems] = useState<
    Array<{
      key: string
      prd_id?: number
      combo_id?: number
      name: string
      price_cents: number
      addons_cents: number
      addon_ids: number[]
      addon_names: string[]
      qtd: number
      obs: string
    }>
  >([])
  const [splitPeople, setSplitPeople] = useState(1)
  const [serviceChargeMandatory, setServiceChargeMandatory] = useState<boolean>(
    () => localStorage.getItem('fortal_mesa_service_mandatory') === '1',
  )
  const [couvertMandatory, setCouvertMandatory] = useState<boolean>(
    () => localStorage.getItem('fortal_mesa_couvert_mandatory') === '1',
  )
  const [serviceChargeEnabled, setServiceChargeEnabled] = useState<boolean>(
    () => localStorage.getItem('fortal_mesa_service_mandatory') === '1',
  )
  const [serviceChargePct, setServiceChargePct] = useState<number>(() => {
    const saved = Number(localStorage.getItem('fortal_mesa_service_pct'))
    return Number.isFinite(saved) && saved >= 0 && saved <= 30 ? saved : 10
  })
  const [couvertEnabled, setCouvertEnabled] = useState<boolean>(
    () => localStorage.getItem('fortal_mesa_couvert_mandatory') === '1',
  )
  const [couvertValueStr, setCouvertValueStr] = useState<string>(
    () => localStorage.getItem('fortal_mesa_couvert_val') || '15,00',
  )
  const [couvertQty, setCouvertQty] = useState(1)

  const toggleServiceMandatory = (mandatory: boolean) => {
    setServiceChargeMandatory(mandatory)
    localStorage.setItem('fortal_mesa_service_mandatory', mandatory ? '1' : '0')
    if (mandatory) setServiceChargeEnabled(true)
  }

  const toggleCouvertMandatory = (mandatory: boolean) => {
    setCouvertMandatory(mandatory)
    localStorage.setItem('fortal_mesa_couvert_mandatory', mandatory ? '1' : '0')
    if (mandatory) setCouvertEnabled(true)
  }

  const updateServicePct = (pct: number) => {
    const clamped = Math.max(0, Math.min(30, pct))
    setServiceChargePct(clamped)
    localStorage.setItem('fortal_mesa_service_pct', String(clamped))
  }

  const updateCouvertVal = (val: string) => {
    setCouvertValueStr(val)
    localStorage.setItem('fortal_mesa_couvert_val', val)
  }
  const [closePayment, setClosePayment] = useState<'pix' | 'credito' | 'debito' | 'dinheiro'>('pix')
  const [transferTargetId, setTransferTargetId] = useState<number | ''>('')
  const [qrTable, setQrTable] = useState<{ id: number; nome: string; num: string } | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; nome: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [toast, setToast] = useState('')
  const [pinError, setPinError] = useState('')
  const [pendingPinAction, setPendingPinAction] = useState<{
    title: string
    description: string
    confirmLabel: string
    danger?: boolean
    execute: (pin: string) => void
  } | null>(null)

  const { data: securityCfg } = useQuery({
    queryKey: ['admin-security'],
    queryFn: () => apiFetch<SecurityConfigDto>('/api/admin/security'),
    refetchOnMount: 'always',
  })

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2800)
  }

  const broadcastOrderSync = () => {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('fortal-live-sync')
      ch.postMessage({ type: 'order-updated' })
      ch.close()
    }
  }

  const descricaoAuto = numero.trim() ? `Mesa ${numero.trim()}` : ''

  const { data: tables = [] } = useQuery({
    queryKey: ['admin-tables'],
    queryFn: () => apiFetch<Array<{ id: number; nome: string }>>('/api/admin/tables'),
  })

  // Live orders from salon to compute occupied tables & open tabs!
  const { data: orders = [] } = useQuery({
    queryKey: ['admin-orders'],
    queryFn: () => apiFetch<Order[]>('/api/admin/orders'),
    refetchInterval: 6000,
  })

  // Catalog for quick item launching inside the table drawer
  const { data: adminProducts = [] } = useQuery({
    queryKey: ['admin-products-for-tables'],
    queryFn: () => apiFetch<Product[]>('/api/admin/products'),
  })

  const { data: adminAddons = [] } = useQuery({
    queryKey: ['admin-addons-for-tables'],
    queryFn: () =>
      apiFetch<
        Array<{
          adc_id: number
          adc_descr: string
          adc_valor: number
          adc_is_ativo: number
        }>
      >('/api/admin/addons'),
  })

  const { data: adminCombos = [] } = useQuery({
    queryKey: ['admin-combos-for-tables'],
    queryFn: () => apiFetch<Combo[]>('/api/admin/combos'),
  })

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/tables', {
        method: 'POST',
        body: JSON.stringify({ nome: descricaoAuto }),
      }),
    onSuccess: () => {
      setNumero('')
      setCreateDrawerOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
      showToast('Mesa adicionada ao salão!')
    },
  })

  const batchCreateMut = useMutation({
    mutationFn: async () => {
      const start = Math.max(1, Number(batchStart) || 1)
      const end = Math.min(start + 49, Math.max(start, Number(batchEnd) || start))
      const existingNums = new Set(tables.map((t) => extractTableNumber(t.nome)))
      let created = 0
      for (let n = start; n <= end; n++) {
        if (!existingNums.has(String(n))) {
          await apiFetch('/api/admin/tables', {
            method: 'POST',
            body: JSON.stringify({ nome: `Mesa ${n}` }),
          })
          created++
        }
      }
      return created
    },
    onSuccess: (created) => {
      setCreateDrawerOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
      showToast(
        created > 0
          ? `${created} mesa(s) criada(s) no salão!`
          : 'Todas as mesas desse intervalo já existiam.',
      )
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/tables/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null)
      setSelectedTableId(null)
      qc.invalidateQueries({ queryKey: ['admin-tables'] })
      showToast('Mesa removida do salão.')
    },
  })

  const addItemsMut = useMutation({
    mutationFn: async (vars: {
      tableId: number
      customer_name?: string
      attendant_name?: string
      security_pin?: string
      items: Array<{
        prd_id?: number
        combo_id?: number
        qtd: number
        obs?: string
        addon_ids?: number[]
      }>
    }) =>
      apiFetch<{ ok: boolean; rodada: number; total_cents: number }>(
        `/api/admin/tables/${vars.tableId}/items`,
        {
          method: 'POST',
          body: JSON.stringify({
            customer_name: vars.customer_name,
            attendant_name: vars.attendant_name,
            security_pin: vars.security_pin,
            items: vars.items,
          }),
        },
      ),
    onSuccess: (res) => {
      setDraftItems([])
      setAddSearch('')
      setCustomizingProductId(null)
      setPendingPinAction(null)
      setPinError('')
      setDrawerTab('comanda')
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      broadcastOrderSync()
      showToast(`Rodada ${res.rodada} adicionada na comanda!`)
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Erro ao lançar itens'
      if (pendingPinAction) {
        setPinError(msg)
      } else {
        showToast(msg)
      }
    },
  })

  const updateItemsMut = useMutation({
    mutationFn: async (vars: {
      tableId: number
      pedido_num: number
      items: unknown[]
      security_pin?: string
      audit_reason?: string
    }) =>
      apiFetch<{ ok: boolean; closed: boolean; total_cents: number }>(
        `/api/admin/tables/${vars.tableId}/items`,
        {
          method: 'PUT',
          body: JSON.stringify({
            pedido_num: vars.pedido_num,
            items: vars.items,
            security_pin: vars.security_pin,
            audit_reason: vars.audit_reason,
          }),
        },
      ),
    onSuccess: (res) => {
      setPendingPinAction(null)
      setPinError('')
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      broadcastOrderSync()
      showToast(res.closed ? 'Comanda zerada e mesa liberada.' : 'Comanda atualizada!')
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Erro ao editar comanda'
      if (pendingPinAction) {
        setPinError(msg)
      } else {
        showToast(msg)
      }
    },
  })

  const closeTabMut = useMutation({
    mutationFn: async (vars: {
      tableId: number
      meio_pagamento: string
      taxa_servico_pct: number
      couvert_cents: number
      couvert_pessoas: number
      security_pin?: string
    }) =>
      apiFetch(`/api/admin/tables/${vars.tableId}/close`, {
        method: 'POST',
        body: JSON.stringify({
          meio_pagamento: vars.meio_pagamento,
          taxa_servico_pct: vars.taxa_servico_pct,
          couvert_cents: vars.couvert_cents,
          couvert_pessoas: vars.couvert_pessoas,
          security_pin: vars.security_pin,
        }),
      }),
    onSuccess: () => {
      setServiceChargeEnabled(serviceChargeMandatory)
      setCouvertEnabled(couvertMandatory)
      setCouvertQty(1)
      setSplitPeople(1)
      setPendingPinAction(null)
      setPinError('')
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      broadcastOrderSync()
      showToast('Conta fechada e mesa liberada com sucesso!')
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Erro ao fechar conta'
      if (pendingPinAction) {
        setPinError(msg)
      } else {
        showToast(msg)
      }
    },
  })

  const transferMut = useMutation({
    mutationFn: async (vars: { tableId: number; targetTableId: number }) =>
      apiFetch(`/api/admin/tables/${vars.tableId}/transfer`, {
        method: 'POST',
        body: JSON.stringify({ target_table_id: vars.targetTableId }),
      }),
    onSuccess: (_res, vars) => {
      setTransferTargetId('')
      setSelectedTableId(vars.targetTableId)
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      broadcastOrderSync()
      showToast('Comanda transferida de mesa!')
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Erro ao transferir mesa')
    },
  })

  // Group open salon orders by table number (exclude Entregue=4, Cancelado=5, Finalizado=6)
  const openOrdersByTable = new Map<string, Order[]>()
  for (const o of orders) {
    if (o.status === 4 || o.status === 5 || o.status === 6) continue
    const tNum = extractOrderTableNum(o)
    if (!tNum) continue
    const arr = openOrdersByTable.get(tNum) || []
    arr.push(o)
    openOrdersByTable.set(tNum, arr)
  }

  const enrichedTables = [...tables]
    .map((t) => {
      const num = extractTableNumber(t.nome)
      const openOrders = openOrdersByTable.get(num) || []
      const totalCents = openOrders.reduce((acc, o) => acc + o.total_cents, 0)
      const itemsCount = openOrders.reduce(
        (acc, o) => acc + (o.items || []).reduce((s, i) => s + i.prd_qtd, 0),
        0,
      )
      const oldestMins =
        openOrders.length > 0
          ? Math.max(...openOrders.map((o) => getOrderMinutes(o.data_pedido)))
          : 0
      return {
        ...t,
        num,
        openOrders,
        isOccupied: openOrders.length > 0,
        totalCents,
        itemsCount,
        oldestMins,
      }
    })
    .sort((a, b) => Number(a.num) - Number(b.num))

  const occupiedCount = enrichedTables.filter((t) => t.isOccupied).length
  const freeCount = enrichedTables.length - occupiedCount
  const occupancyPct =
    enrichedTables.length > 0 ? Math.round((occupiedCount / enrichedTables.length) * 100) : 0
  const openSalonTotalCents = enrichedTables.reduce((acc, t) => acc + t.totalCents, 0)

  const filteredTables = enrichedTables.filter((t) => {
    if (statusFilter === 'occupied' && !t.isOccupied) return false
    if (statusFilter === 'free' && t.isOccupied) return false
    const q = search.trim().toLowerCase()
    if (!q) return true
    return t.nome.toLowerCase().includes(q) || t.num.includes(q)
  })

  const activeTable =
    selectedTableId !== null
      ? enrichedTables.find((t) => t.id === selectedTableId) || null
      : null

  const tableUrl = (num: string) =>
    `${window.location.origin}/pedir/${sigla}?mesa=${encodeURIComponent(num)}`

  const qrImageUrl = (num: string, _size = 280) =>
    buildHighResQrUrl(tableUrl(num))

  const printTableCard = async (t: { nome: string; num: string }) => {
    const brand = await getPrintStoreBrand()
    const html = buildQrPlatesHtml({
      brand,
      docTitle: `Placa QR — ${t.nome}`,
      layout: 'single',
      items: [
        {
          badge: 'CARDÁPIO DIGITAL · SALÃO',
          title: t.nome.toUpperCase(),
          subtitle: 'Aponte a câmera do celular para ver o cardápio e fazer pedidos na mesa',
          url: tableUrl(t.num),
          urlDisplay: `pedir/${sigla}?mesa=${t.num}`,
          steps: [
            'Aponte a câmera',
            'Escolha no cardápio',
            'Peça quantas vezes quiser',
          ],
        },
      ],
    })
    openBrandedPrintWindow(html, 760, 900)
  }

  const printAllCards = async () => {
    if (enrichedTables.length === 0) return
    const brand = await getPrintStoreBrand()
    const html = buildQrPlatesHtml({
      brand,
      docTitle: `Placas QR — Todas as Mesas (${enrichedTables.length})`,
      layout: 'grid4',
      items: enrichedTables.map((t) => ({
        badge: 'CARDÁPIO DIGITAL · SALÃO',
        title: t.nome.toUpperCase(),
        subtitle: 'Aponte a câmera para ver o cardápio e pedir direto da mesa',
        url: tableUrl(t.num),
        urlDisplay: `pedir/${sigla}?mesa=${t.num}`,
        steps: [
          'Aponte a câmera',
          'Escolha no cardápio',
          'Peça direto na mesa',
        ],
      })),
    })
    openBrandedPrintWindow(html, 940, 820)
  }

  const { data: receiptLayout } = useQuery({
    queryKey: ['admin-receipt-layout'],
    queryFn: () => apiFetch<ReceiptLayoutConfig>('/api/admin/settings/receipt-layout'),
  })

  const { data: settingsData } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiFetch<{ printer?: string }>('/api/admin/settings'),
  })

  const printTableBill = async (t: (typeof enrichedTables)[number]) => {
    const brand = await getPrintStoreBrand()
    const freshLayout = await apiFetch<ReceiptLayoutConfig>('/api/admin/settings/receipt-layout').catch(
      () => receiptLayout,
    )
    const lay: ReceiptLayoutConfig = {
      ...DEFAULT_RECEIPT_LAYOUT,
      ...(freshLayout || {}),
    }
    const svcCents = serviceChargeEnabled
      ? Math.round((t.totalCents * Math.max(0, Math.min(30, serviceChargePct))) / 100)
      : 0
    const couvertUnit = parseReaisToCents(couvertValueStr || '0')
    const couvertCents = couvertEnabled ? Math.max(0, couvertUnit) * Math.max(1, couvertQty) : 0
    const finalTotal = t.totalCents + svcCents + couvertCents
    const openTimeText = t.oldestMins <= 1 ? 'Recém aberta' : `${t.oldestMins} min`

    // 1) Tenta impressão silenciosa via QZ Tray (ESC/POS) com a personalização da Via da Mesa!
    try {
      const flatItems = t.openOrders.flatMap((o) =>
        (o.items || []).map((i) => ({
          prd_qtd: i.prd_qtd,
          prd_descr: i.prd_descr,
          prd_valor: i.prd_valor,
          prd_obs: i.prd_obs,
          adicionais: i.adicionais,
        })),
      )
      const fullStoreAddr = [brand.endereco, brand.numero, brand.bairro]
        .filter(Boolean)
        .join(', ')
      const lines = buildEscPosTableBill({
        storeName: brand.nome,
        storeAddress: fullStoreAddr || undefined,
        storePhone: brand.whatsapp || undefined,
        storeDoc: brand.doc || undefined,
        attendantName: 'Caixa',
        tableName: t.nome,
        openTimeText,
        dateText: new Date().toLocaleString('pt-BR'),
        items: flatItems,
        subtotalCents: t.totalCents,
        serviceFeeEnabled: serviceChargeEnabled,
        serviceFeePct: serviceChargePct,
        serviceFeeCents: svcCents,
        couvertCents,
        couvertLabel: `Couvert (${couvertQty}x ${formatBRL(couvertUnit)}):`,
        totalCents: finalTotal,
        splitPeople,
        paymentMethod: closePayment,
        layout: lay,
      })
      await printEscPosSilent(settingsData?.printer || null, lines, 1, {
        logoUrl: brand.logo,
        showLogo: lay.show_store_logo !== false,
        widthMm: lay.paper_width_mm || 80,
      })
      showToast(`Conferência da ${t.nome} impressa via QZ Tray!`)
      return
    } catch {
      // Fallback para impressão no navegador
    }

    const itemsHtml = t.openOrders
      .flatMap((o) =>
        (o.items || []).map(
          (i) => `
          <div class="item">
            <div class="item-top">
              <span><b>${i.prd_qtd}x</b> ${i.prd_descr} (${(i.prd_valor / 100).toFixed(2).replace('.', ',')})</span>
              <span class="mono">${formatBRL(i.prd_valor * i.prd_qtd)}</span>
            </div>
            ${lay.show_item_obs && i.prd_obs ? `<div class="obs">Obs: ${i.prd_obs}</div>` : ''}
          </div>`,
        ),
      )
      .join('')
    const sugSvc =
      !serviceChargeEnabled &&
      lay.table_show_service_fee_suggestion &&
      (lay.table_service_fee_pct || 0) > 0
        ? Math.round((t.totalCents * lay.table_service_fee_pct) / 100)
        : 0
    const totalsHtml = `
      <div class="row"><span>Qtd. Total de Itens:</span><span class="mono">${t.itemsCount}</span></div>
      <div class="row"><span>Subtotal:</span><span class="mono">${formatBRL(t.totalCents)}</span></div>
      ${serviceChargeEnabled && svcCents > 0 ? `<div class="row"><span>Taxa Serviço (${serviceChargePct}%):</span><span class="mono">${formatBRL(svcCents)}</span></div>` : ''}
      ${sugSvc > 0 ? `<div class="row"><span>Serviço ${lay.table_service_fee_pct}% (opc):</span><span class="mono">${formatBRL(sugSvc)}</span></div>` : ''}
      ${couvertEnabled && couvertCents > 0 ? `<div class="row"><span>Couvert (${couvertQty}x ${formatBRL(couvertUnit)}):</span><span class="mono">${formatBRL(couvertCents)}</span></div>` : ''}
      <div class="grand-total"><span>TOTAL:</span><span class="mono">${formatBRL(finalTotal)}</span></div>
      ${sugSvc > 0 ? `<div class="row" style="font-weight:700;"><span>Total c/ ${lay.table_service_fee_pct}% (opc):</span><span class="mono">${formatBRL(finalTotal + sugSvc)}</span></div>` : ''}
      ${
        lay.table_show_split && splitPeople > 1
          ? `<div class="row" style="margin-top:6px;font-weight:700;"><span>Dividido (${splitPeople}x):</span><span class="mono">${formatBRL(Math.ceil(finalTotal / splitPeople))}/pess</span></div>`
          : ''
      }
    `
    const html = buildThermalReceiptHtml({
      brand,
      title: `${lay.table_title || 'Conferência'} — ${t.nome}`,
      orderNumber: t.nome.toUpperCase(),
      badgeText: lay.table_title || 'CONFERÊNCIA DE MESA',
      dateText: new Date().toLocaleString('pt-BR'),
      subHeaderHtml: lay.table_show_open_time
        ? `<div class="order-date">Permanência: ${openTimeText}</div>`
        : '',
      customerBlockHtml: '',
      itemsHtml,
      totalsHtml,
      paymentHtml: `PAGAMENTO: ${closePayment.toUpperCase()}`,
      footerNote: lay.table_footer_message || 'Conferência de consumo — não vale como documento fiscal.',
      isTableBill: true,
      layout: lay,
    })
    openBrandedPrintWindow(html, 420, 700)
  }

  const openTableDrawer = (tableId: number, initialTab: 'comanda' | 'add' = 'comanda') => {
    setSelectedTableId(tableId)
    setDrawerTab(initialTab)
    setDraftItems([])
    setAddSearch('')
    setAddCatFilter('all')
    setCustomizingProductId(null)
    setCustomAddonIds([])
    setCustomObs('')
    setSplitPeople(1)
    setServiceChargeEnabled(false)
    setServiceChargePct(receiptLayout?.table_service_fee_pct ?? 10)
    setCouvertEnabled(false)
    setCouvertQty(1)
    setTransferTargetId('')
  }

  const addDraftCatalogItem = (entry: {
    key: string
    prd_id?: number
    combo_id?: number
    name: string
    price_cents: number
    addon_ids?: number[]
    addon_names?: string[]
    addons_cents?: number
    obs?: string
  }) => {
    const aIds = entry.addon_ids || []
    const aNames = entry.addon_names || []
    const aCents = entry.addons_cents || 0
    const obsTrim = (entry.obs || '').trim()
    const fullKey =
      aIds.length > 0 || obsTrim
        ? `${entry.key}|${[...aIds].sort().join(',')}|${obsTrim}`
        : entry.key
    setDraftItems((prev) => {
      const idx = prev.findIndex((x) => x.key === fullKey)
      if (idx >= 0) {
        return prev.map((x, i) => (i === idx ? { ...x, qtd: x.qtd + 1 } : x))
      }
      return [
        ...prev,
        {
          key: fullKey,
          prd_id: entry.prd_id,
          combo_id: entry.combo_id,
          name: entry.name,
          price_cents: entry.price_cents,
          addons_cents: aCents,
          addon_ids: aIds,
          addon_names: aNames,
          qtd: 1,
          obs: obsTrim,
        },
      ]
    })
  }

  const updateDraftObs = (key: string, obs: string) => {
    setDraftItems((prev) => prev.map((x) => (x.key === key ? { ...x, obs } : x)))
  }

  const updateDraftQtd = (key: string, delta: number) => {
    setDraftItems((prev) =>
      prev
        .map((x) => (x.key === key ? { ...x, qtd: x.qtd + delta } : x))
        .filter((x) => x.qtd > 0),
    )
  }

  const adjustExistingOrderItem = (
    tableId: number,
    order: Order,
    itemIndex: number,
    delta: number,
  ) => {
    const targetItem = (order.items || [])[itemIndex]
    const nextItems = (order.items || [])
      .map((it, idx) =>
        idx === itemIndex ? { ...it, prd_qtd: Math.max(0, it.prd_qtd + delta) } : it,
      )
      .filter((it) => it.prd_qtd > 0)
    const reason = targetItem
      ? `${delta < 0 ? 'Reduziu' : 'Aumentou'} quantidade de ${targetItem.prd_descr} (${targetItem.prd_qtd} -> ${Math.max(0, targetItem.prd_qtd + delta)})`
      : 'Alteração de quantidade na comanda'

    updateItemsMut.mutate({
      tableId,
      pedido_num: order.pedido_num,
      items: nextItems,
      audit_reason: reason,
    })
  }

  const removeExistingOrderItem = (tableId: number, order: Order, itemIndex: number) => {
    const targetItem = (order.items || [])[itemIndex]
    const nextItems = (order.items || []).filter((_, idx) => idx !== itemIndex)
    const reason = targetItem
      ? `Removeu ${targetItem.prd_qtd}x ${targetItem.prd_descr}`
      : 'Exclusão de item da comanda'

    updateItemsMut.mutate({
      tableId,
      pedido_num: order.pedido_num,
      items: nextItems,
      audit_reason: reason,
    })
  }

  const previewNum = createMode === 'single' ? numero.trim() || '5' : batchStart || '1'

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1520px] mx-auto space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl bg-slate-900 text-white text-xs font-bold shadow-xl flex items-center gap-2 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Modern Salon Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Mapa de Salão & Comandas
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Ao vivo
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhe mesas ocupadas, feche contas, divida valores e imprima QR Codes de autoatendimento
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {enrichedTables.length > 0 && (
            <button
              type="button"
              onClick={printAllCards}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              Imprimir Todos QR ({enrichedTables.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setCreateDrawerOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shadow-xs transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Nova Mesa
          </button>
        </div>
      </div>

      {/* Live Salon KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total no Salão
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
            {enrichedTables.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">mesas com QR ativo</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Ocupadas Agora
            </span>
            <span className="text-[11px] font-extrabold text-violet-600 tabular-nums">
              {occupancyPct}%
            </span>
          </div>
          <div className="text-2xl font-extrabold text-violet-600 mt-1.5 tabular-nums">
            {occupiedCount}
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden mt-2">
            <div
              className="h-full rounded-full bg-violet-600 transition-all duration-500"
              style={{ width: `${occupancyPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Mesas Livres
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1.5 tabular-nums">
            {freeCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">prontas para novos clientes</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Consumo Aberto
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
            {formatBRL(openSalonTotalCents)}
          </div>
          <div className="text-xs text-slate-500 mt-1">em comandas abertas</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90">
          {(
            [
              { id: 'all', label: 'Todas', count: enrichedTables.length },
              { id: 'occupied', label: 'Ocupadas', count: occupiedCount },
              { id: 'free', label: 'Livres', count: freeCount },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {f.label}
              <span
                className={`px-1.5 py-0.2 rounded-md text-[10px] tabular-nums ${
                  statusFilter === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-200/80 text-slate-600'
                }`}
              >
                {f.count}
              </span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-60">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar número da mesa..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium focus:outline-none focus:border-slate-400"
          />
        </div>
      </div>

      {/* Interactive Live Floorplan Grid */}
      {filteredTables.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 py-16 px-6 text-center space-y-3">
          <UtensilsCrossed className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            {enrichedTables.length === 0
              ? 'Nenhuma mesa cadastrada no salão ainda'
              : 'Nenhuma mesa encontrada com este filtro'}
          </div>
          {enrichedTables.length === 0 && (
            <button
              type="button"
              onClick={() => setCreateDrawerOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Criar primeiras mesas
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredTables.map((t) => (
            <div
              key={t.id}
              onClick={() => openTableDrawer(t.id, t.isOccupied ? 'comanda' : 'add')}
              className={`group rounded-2xl border-2 p-4 transition-all cursor-pointer flex flex-col justify-between gap-4 hover:-translate-y-0.5 hover:shadow-md ${
                t.isOccupied
                  ? 'border-violet-400 bg-gradient-to-br from-violet-50/70 via-white to-white shadow-sm'
                  : 'border-slate-200/80 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-2xl font-extrabold text-lg flex items-center justify-center shrink-0 transition ${
                      t.isOccupied
                        ? 'bg-violet-600 text-white shadow-md shadow-violet-500/25'
                        : 'bg-slate-100 text-slate-800 group-hover:bg-slate-900 group-hover:text-white'
                    }`}
                  >
                    {t.num}
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900 text-base truncate">
                      {t.nome}
                    </div>
                    {t.isOccupied ? (
                      <div className="inline-flex items-center gap-1 text-[11px] font-extrabold text-violet-700">
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-600 animate-pulse" />
                        Ocupada · {t.oldestMins <= 1 ? 'agora' : `${t.oldestMins} min`}
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Livre
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setQrTable({ id: t.id, nome: t.nome, num: t.num })
                  }}
                  title="Ver QR Code"
                  className="p-2 rounded-xl border border-slate-200 bg-white hover:border-slate-900 hover:bg-slate-900 hover:text-white text-slate-600 transition cursor-pointer shrink-0"
                >
                  <QrCode className="w-4 h-4" />
                </button>
              </div>

              {t.isOccupied ? (
                <div className="p-3 rounded-xl bg-white border border-violet-200/80 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Comanda Aberta
                    </div>
                    <div className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatBRL(t.totalCents)}
                    </div>
                  </div>
                  <div className="text-right text-[11px] font-bold text-violet-700">
                    <div>{t.openOrders.length} pedido(s)</div>
                    <div className="text-slate-500 font-semibold">{t.itemsCount} item(ns)</div>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>Sem pedidos abertos</span>
                  <span className="text-[11px] font-bold text-slate-700 group-hover:text-rose-600">
                    Abrir mesa →
                  </span>
                </div>
              )}

              <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                {t.isOccupied ? (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        openTableDrawer(t.id, 'comanda')
                      }}
                      className="flex-1 py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      Editar Comanda
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        openTableDrawer(t.id, 'add')
                      }}
                      title="Fazer pedido na mesa"
                      className="py-2 px-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Pedir
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      openTableDrawer(t.id, 'add')
                    }}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Pedir na Mesa
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    printTableCard(t)
                  }}
                  title="Imprimir placa QR"
                  className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setDeleteTarget({ id: t.id, nome: t.nome })
                  }}
                  title="Excluir mesa"
                  className="p-2 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-600 text-rose-600 hover:text-white transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Slide-Over: Comanda Aberta & Edição da Mesa */}
      {activeTable && (() => {
        const clampedPct = Math.max(0, Math.min(30, serviceChargePct))
        const svcCents = serviceChargeEnabled
          ? Math.round((activeTable.totalCents * clampedPct) / 100)
          : 0
        const couvertUnitCents = parseReaisToCents(couvertValueStr || '0')
        const couvertTotalCents = couvertEnabled
          ? Math.max(0, couvertUnitCents) * Math.max(1, couvertQty)
          : 0
        const grandTotalCents = activeTable.totalCents + svcCents + couvertTotalCents
        const freeOtherTables = enrichedTables.filter(
          (t) => t.id !== activeTable.id && !t.isOccupied,
        )
        const catalogQuery = addSearch.trim().toLowerCase()
        const activeProducts = adminProducts.filter((p) => p.prd_disponivel !== 0)
        const activeAddonsById = new Map(
          adminAddons.filter((a) => a.adc_is_ativo === 1).map((a) => [a.adc_id, a]),
        )
        const categoryNames = Array.from(
          new Set(
            activeProducts
              .map((p) => (p.cat_descr || '').trim())
              .filter(Boolean),
          ),
        ).sort((a, b) => a.localeCompare(b, 'pt-BR'))

        const filteredCatalogProducts = activeProducts
          .filter((p) => {
            if (addCatFilter === 'combos') return false
            if (addCatFilter !== 'all' && (p.cat_descr || '').trim() !== addCatFilter) {
              return false
            }
            return !catalogQuery || p.prd_descr.toLowerCase().includes(catalogQuery)
          })
        const filteredCatalogCombos = adminCombos
          .filter((c) => c.disponivel)
          .filter(() => addCatFilter === 'all' || addCatFilter === 'combos')
          .filter((c) => !catalogQuery || c.nome.toLowerCase().includes(catalogQuery))

        const draftTotalCents = draftItems.reduce(
          (s, d) => s + (d.price_cents + d.addons_cents) * d.qtd,
          0,
        )
        const draftTotalCount = draftItems.reduce((s, d) => s + d.qtd, 0)

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
            onClick={() => setSelectedTableId(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Drawer Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-11 h-11 rounded-2xl font-extrabold text-base flex items-center justify-center ${
                      activeTable.isOccupied
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-900 text-white'
                    }`}
                  >
                    {activeTable.num}
                  </div>
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-base">
                      {activeTable.nome}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {activeTable.isOccupied
                        ? `Comanda aberta · ${activeTable.itemsCount} item(ns) · ${formatBRL(activeTable.totalCents)}`
                        : 'Mesa livre · lance itens para abrir a comanda'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTableId(null)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Mode Tabs */}
              <div className="px-5 pt-3 pb-2 border-b border-slate-100 shrink-0">
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => setDrawerTab('comanda')}
                    className={`py-2 px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      drawerTab === 'comanda'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Comanda ({activeTable.itemsCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawerTab('add')}
                    className={`py-2 px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      drawerTab === 'add'
                        ? 'bg-violet-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Fazer Pedido {draftTotalCount > 0 ? `(${draftTotalCount})` : ''}
                  </button>
                </div>
              </div>

              {/* TAB 1: COMANDA & EDIÇÃO */}
              {drawerTab === 'comanda' ? (
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  {activeTable.isOccupied ? (
                    <>
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                            Itens da Comanda (Editável)
                          </span>
                          <button
                            type="button"
                            onClick={() => setDrawerTab('add')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 text-[11px] font-extrabold cursor-pointer"
                          >
                            <Plus className="w-3 h-3" /> Nova Rodada
                          </button>
                        </div>

                        {activeTable.openOrders.map((o) => (
                          <div
                            key={o.pedido_num}
                            className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-extrabold text-slate-900">
                                Comanda #{o.pedido_sequencial}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                                <Clock className="w-3 h-3" /> Aberta às {o.data_pedido.slice(11, 16)}
                              </span>
                            </div>

                            <div className="divide-y divide-slate-200/70">
                              {(o.items || []).map((it, idx) => {
                                const rawIt = it as unknown as Record<string, unknown>
                                const rodada = typeof rawIt.rodada === 'number' ? rawIt.rodada : null
                                const addedAt =
                                  typeof rawIt.adicionado_em === 'string'
                                    ? rawIt.adicionado_em
                                    : null
                                const addonsUnit = (it.adicionais || []).reduce(
                                  (s, a) => s + a.adc_valor * (a.adc_qtd || 1),
                                  0,
                                )
                                const lineTotal = (it.prd_valor + addonsUnit) * it.prd_qtd
                                return (
                                  <div
                                    key={idx}
                                    className="py-2.5 flex items-center justify-between gap-2.5"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-xs font-bold text-slate-900 truncate">
                                          {it.prd_descr}
                                        </span>
                                        {rodada && (
                                          <span className="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 text-[9px] font-extrabold">
                                            R{rodada}
                                            {addedAt ? ` · ${addedAt}` : ''}
                                          </span>
                                        )}
                                      </div>
                                      {it.adicionais && it.adicionais.length > 0 && (
                                        <div className="text-[10.5px] text-violet-700 font-semibold mt-0.5">
                                          + {it.adicionais.map((a) => a.adc_descr).join(', ')}
                                        </div>
                                      )}
                                      {it.prd_obs && (
                                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                          Obs: {it.prd_obs}
                                        </div>
                                      )}
                                      <div className="text-[11px] font-bold text-slate-600 tabular-nums mt-0.5">
                                        {formatBRL(lineTotal)}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={updateItemsMut.isPending}
                                        onClick={() =>
                                          adjustExistingOrderItem(activeTable.id, o, idx, -1)
                                        }
                                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer disabled:opacity-50"
                                        title="Diminuir quantidade"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="w-6 text-center text-xs font-extrabold text-slate-900 tabular-nums">
                                        {it.prd_qtd}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={updateItemsMut.isPending}
                                        onClick={() =>
                                          adjustExistingOrderItem(activeTable.id, o, idx, 1)
                                        }
                                        className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer disabled:opacity-50"
                                        title="Aumentar quantidade"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={updateItemsMut.isPending}
                                        onClick={() =>
                                          removeExistingOrderItem(activeTable.id, o, idx)
                                        }
                                        className="w-7 h-7 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white flex items-center justify-center transition cursor-pointer ml-1 disabled:opacity-50"
                                        title="Remover item"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                )
                              })}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Transferir Mesa */}
                      {freeOtherTables.length > 0 && (
                        <div className="rounded-2xl border border-slate-200/80 p-3.5 flex items-center gap-2">
                          <ArrowRightLeft className="w-4 h-4 text-slate-400 shrink-0" />
                          <select
                            value={transferTargetId}
                            onChange={(e) =>
                              setTransferTargetId(e.target.value ? Number(e.target.value) : '')
                            }
                            className="flex-1 text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 outline-none"
                          >
                            <option value="">Transferir comanda para outra mesa...</option>
                            {freeOtherTables.map((ft) => (
                              <option key={ft.id} value={ft.id}>
                                {ft.nome} (Livre)
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!transferTargetId || transferMut.isPending}
                            onClick={() => {
                              if (transferTargetId) {
                                transferMut.mutate({
                                  tableId: activeTable.id,
                                  targetTableId: Number(transferTargetId),
                                })
                              }
                            }}
                            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-extrabold disabled:opacity-40 cursor-pointer"
                          >
                            Mover
                          </button>
                        </div>
                      )}

                      {/* Bill Total + % Garçom + Couvert Artístico (Opcionais) + Smart Split */}
                      <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-3">
                        <div className="flex items-center justify-between text-xs text-slate-300">
                          <span>Consumo ({activeTable.itemsCount} itens)</span>
                          <span className="font-bold tabular-nums">
                            {formatBRL(activeTable.totalCents)}
                          </span>
                        </div>

                        {/* Taxa de Garçom / Serviço (%) — Opcional ou Obrigatório */}
                        <div className="space-y-2 pt-2 border-t border-white/10">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <label
                              className={`flex items-center gap-2 select-none ${
                                serviceChargeMandatory ? 'cursor-default' : 'cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={serviceChargeMandatory || serviceChargeEnabled}
                                disabled={serviceChargeMandatory}
                                onChange={(e) => setServiceChargeEnabled(e.target.checked)}
                                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer disabled:opacity-90"
                              />
                              <span className="text-slate-100 font-semibold">
                                Taxa de Garçom / Serviço{' '}
                                <span
                                  className={
                                    serviceChargeMandatory
                                      ? 'text-emerald-300 font-extrabold'
                                      : 'text-slate-400'
                                  }
                                >
                                  ({serviceChargeMandatory ? 'obrigatório' : 'opcional'})
                                </span>
                              </span>
                            </label>
                            <div className="inline-flex items-center gap-2">
                              {(serviceChargeMandatory || serviceChargeEnabled) && (
                                <span className="text-emerald-300 font-bold tabular-nums">
                                  +{formatBRL(svcCents)}
                                </span>
                              )}
                              <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-[10px] font-extrabold">
                                <button
                                  type="button"
                                  onClick={() => toggleServiceMandatory(false)}
                                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                                    !serviceChargeMandatory
                                      ? 'bg-white text-slate-900'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  Opcional
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleServiceMandatory(true)}
                                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                                    serviceChargeMandatory
                                      ? 'bg-emerald-500 text-white'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  Obrigatório
                                </button>
                              </div>
                            </div>
                          </div>

                          {(serviceChargeMandatory || serviceChargeEnabled) && (
                            <div className="flex items-center justify-between gap-2 bg-white/10 rounded-xl p-2">
                              <div className="inline-flex items-center gap-1">
                                {[10, 12, 15].map((pct) => (
                                  <button
                                    key={pct}
                                    type="button"
                                    onClick={() => updateServicePct(pct)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                                      serviceChargePct === pct
                                        ? 'bg-emerald-500 text-white'
                                        : 'bg-white/10 text-slate-200 hover:bg-white/20'
                                    }`}
                                  >
                                    {pct}%
                                  </button>
                                ))}
                              </div>
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min={0}
                                  max={30}
                                  value={serviceChargePct}
                                  onChange={(e) => updateServicePct(Number(e.target.value) || 0)}
                                  className="w-12 px-2 py-1 rounded-lg bg-white/15 border border-white/20 text-white text-center text-xs font-extrabold tabular-nums outline-none"
                                />
                                <span className="text-xs font-bold text-slate-300">%</span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Couvert Artístico — Opcional ou Obrigatório */}
                        <div className="space-y-2 pt-2 border-t border-white/10">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <label
                              className={`flex items-center gap-2 select-none ${
                                couvertMandatory ? 'cursor-default' : 'cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={couvertMandatory || couvertEnabled}
                                disabled={couvertMandatory}
                                onChange={(e) => setCouvertEnabled(e.target.checked)}
                                className="w-4 h-4 accent-amber-400 rounded cursor-pointer disabled:opacity-90"
                              />
                              <span className="text-slate-100 font-semibold">
                                Couvert Artístico{' '}
                                <span
                                  className={
                                    couvertMandatory
                                      ? 'text-amber-300 font-extrabold'
                                      : 'text-slate-400'
                                  }
                                >
                                  ({couvertMandatory ? 'obrigatório' : 'opcional'})
                                </span>
                              </span>
                            </label>
                            <div className="inline-flex items-center gap-2">
                              {(couvertMandatory || couvertEnabled) && (
                                <span className="text-amber-300 font-bold tabular-nums">
                                  +{formatBRL(couvertTotalCents)}
                                </span>
                              )}
                              <div className="inline-flex rounded-lg bg-white/10 p-0.5 text-[10px] font-extrabold">
                                <button
                                  type="button"
                                  onClick={() => toggleCouvertMandatory(false)}
                                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                                    !couvertMandatory
                                      ? 'bg-white text-slate-900'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  Opcional
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleCouvertMandatory(true)}
                                  className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                                    couvertMandatory
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  Obrigatório
                                </button>
                              </div>
                            </div>
                          </div>

                          {(couvertMandatory || couvertEnabled) && (
                            <div className="grid grid-cols-2 gap-2 bg-white/10 rounded-xl p-2">
                              <div className="space-y-1">
                                <div className="text-[10px] font-bold text-slate-300">
                                  Valor unitário (R$)
                                </div>
                                <input
                                  value={couvertValueStr}
                                  onChange={(e) => updateCouvertVal(e.target.value)}
                                  placeholder="15,00"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-white/15 border border-white/20 text-white text-xs font-extrabold tabular-nums outline-none"
                                />
                              </div>
                              <div className="space-y-1">
                                <div className="text-[10px] font-bold text-slate-300">
                                  Qtd. pessoas
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setCouvertQty((q) => Math.max(1, q - 1))}
                                    className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="flex-1 text-center text-xs font-extrabold tabular-nums">
                                    {couvertQty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setCouvertQty((q) => Math.min(30, q + 1))}
                                    className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="pt-2.5 border-t border-white/10 flex items-center justify-between">
                          <span className="text-xs text-slate-200 font-bold uppercase tracking-wider">
                            Total da Conta
                          </span>
                          <span className="text-2xl font-extrabold tabular-nums">
                            {formatBRL(grandTotalCents)}
                          </span>
                        </div>

                        <div className="pt-2.5 border-t border-white/10 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-1.5 text-xs text-slate-300">
                            <Users className="w-3.5 h-3.5 text-amber-400" />
                            Dividir:
                          </div>
                          <div className="inline-flex items-center gap-1 bg-white/10 rounded-xl p-1">
                            {[1, 2, 3, 4, 5, 6].map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => setSplitPeople(n)}
                                className={`w-6 h-6 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                                  splitPeople === n
                                    ? 'bg-white text-slate-900'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {n}
                              </button>
                            ))}
                          </div>
                        </div>

                        {splitPeople > 1 && (
                          <div className="flex items-center justify-between text-xs bg-white/10 rounded-xl px-3 py-2">
                            <span className="text-slate-200">
                              Valor por pessoa ({splitPeople}x)
                            </span>
                            <span className="font-extrabold text-emerald-300 tabular-nums">
                              {formatBRL(Math.ceil(grandTotalCents / splitPeople))}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Forma de Pagamento no Fechamento */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                          Forma de Pagamento para Fechar
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(
                            [
                              { id: 'pix', label: 'PIX' },
                              { id: 'credito', label: 'Crédito' },
                              { id: 'debito', label: 'Débito' },
                              { id: 'dinheiro', label: 'Dinheiro' },
                            ] as const
                          ).map((pm) => (
                            <button
                              key={pm.id}
                              type="button"
                              onClick={() => setClosePayment(pm.id)}
                              className={`py-2 px-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                                closePayment === pm.id
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {pm.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Table Bill Actions */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => printTableBill(activeTable)}
                          className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Imprimir Conferência
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrawerTab('add')}
                          className="py-2.5 px-3 rounded-xl border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Adicionar Itens
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={closeTabMut.isPending}
                        onClick={() => {
                          const payload = {
                            tableId: activeTable.id,
                            meio_pagamento: closePayment,
                            taxa_servico_pct: serviceChargeEnabled ? clampedPct : 0,
                            couvert_cents: couvertEnabled ? couvertTotalCents : 0,
                            couvert_pessoas: couvertEnabled ? couvertQty : 0,
                          }
                          closeTabMut.mutate(payload)
                        }}
                        className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold uppercase tracking-wider shadow-md inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                      >
                        <Wallet className="w-4 h-4" />
                        {closeTabMut.isPending
                          ? 'Fechando conta...'
                          : `Fechar Conta (${formatBRL(grandTotalCents)}) & Liberar Mesa`}
                      </button>
                    </>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="text-sm font-extrabold text-slate-900">
                          {activeTable.nome} está livre
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          O cliente pode escanear o QR Code e pedir várias rodadas ou você pode lançar itens direto por aqui.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDrawerTab('add')}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Lançar Itens na {activeTable.nome}
                      </button>
                    </div>
                  )}

                  {/* Compact QR Card inside Drawer */}
                  <div className="rounded-2xl border border-slate-200/80 p-4 flex items-center gap-4">
                    <img
                      src={qrImageUrl(activeTable.num, 120)}
                      alt={`QR ${activeTable.nome}`}
                      className="w-20 h-20 rounded-xl border border-slate-200 p-1 shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="text-xs font-extrabold text-slate-900">
                        QR Code de Autoatendimento
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        /pedir/{sigla}?mesa={activeTable.num}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(tableUrl(activeTable.num)).catch(() => {})
                            showToast('Link da mesa copiado!')
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Copiar
                        </button>
                        <button
                          type="button"
                          onClick={() => printTableCard(activeTable)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" /> Placa
                        </button>
                        <a
                          href={tableUrl(activeTable.num)}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1.5 rounded-lg border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-700 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" /> Abrir
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* TAB 2: PEDIR PELO SISTEMA DIRETO PARA A MESA */
                <div className="flex-1 flex flex-col overflow-hidden">
                  <div className="px-5 pt-3.5 pb-3 border-b border-slate-100 space-y-2.5 shrink-0">
                    {/* Busca */}
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={addSearch}
                        onChange={(e) => setAddSearch(e.target.value)}
                        placeholder="Buscar bebida, prato ou combo..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium outline-none focus:border-violet-400"
                      />
                    </div>

                    {/* Categorias */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                      <button
                        type="button"
                        onClick={() => setAddCatFilter('all')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap cursor-pointer transition ${
                          addCatFilter === 'all'
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        Todos
                      </button>
                      {adminCombos.some((c) => c.disponivel) && (
                        <button
                          type="button"
                          onClick={() => setAddCatFilter('combos')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold whitespace-nowrap cursor-pointer transition ${
                            addCatFilter === 'combos'
                              ? 'bg-violet-600 text-white'
                              : 'bg-violet-50 text-violet-700 hover:bg-violet-100'
                          }`}
                        >
                          Combos
                        </button>
                      )}
                      {categoryNames.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setAddCatFilter(cat)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition ${
                            addCatFilter === cat
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {filteredCatalogCombos.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-violet-600">
                          Combos
                        </div>
                        {filteredCatalogCombos.map((c) => {
                          const key = `combo:${c.id}`
                          const inDraft = draftItems.find((d) => d.key === key)
                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 hover:border-violet-300 bg-white transition"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-slate-900 truncate">
                                  {c.nome}
                                </div>
                                <div className="text-[11px] font-bold text-violet-700 tabular-nums">
                                  {formatBRL(c.preco_cents)}
                                </div>
                              </div>
                              {inDraft ? (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => updateDraftQtd(key, -1)}
                                    className="w-7 h-7 rounded-lg border border-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="w-5 text-center text-xs font-extrabold tabular-nums">
                                    {inDraft.qtd}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updateDraftQtd(key, 1)}
                                    className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    addDraftCatalogItem({
                                      key,
                                      combo_id: c.id,
                                      name: c.nome,
                                      price_cents: c.preco_cents,
                                    })
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-violet-600 text-white text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                                >
                                  <Plus className="w-3 h-3" /> Add
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Cardápio ({filteredCatalogProducts.length})
                      </div>
                      {filteredCatalogProducts.map((p) => {
                        const key = `prd:${p.prd_id}`
                        const effectivePrice =
                          p.prd_preco_promo && p.prd_preco_promo > 0 && p.prd_preco_promo < p.prd_preco
                            ? p.prd_preco_promo
                            : p.prd_preco
                        const inDraft = draftItems.find((d) => d.key === key)
                        const productAddons = (p.addon_ids || [])
                          .map((id) => activeAddonsById.get(id))
                          .filter((a): a is NonNullable<typeof a> => Boolean(a))
                        const isCustomizing = customizingProductId === p.prd_id

                        return (
                          <div
                            key={key}
                            className={`rounded-xl border transition overflow-hidden ${
                              isCustomizing
                                ? 'border-violet-400 bg-violet-50/30'
                                : 'border-slate-200/80 hover:border-violet-300 bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2.5 p-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {p.prd_img && (
                                  <img
                                    src={p.prd_img}
                                    alt={p.prd_descr}
                                    className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 truncate">
                                    {p.prd_descr}
                                  </div>
                                  <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                                    <span className="font-extrabold text-slate-700">
                                      {formatBRL(effectivePrice)}
                                    </span>
                                    {effectivePrice < p.prd_preco && (
                                      <span className="line-through text-slate-400 text-[10px]">
                                        {formatBRL(p.prd_preco)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isCustomizing) {
                                      setCustomizingProductId(null)
                                    } else {
                                      setCustomizingProductId(p.prd_id)
                                      setCustomAddonIds([])
                                      setCustomObs('')
                                    }
                                  }}
                                  className="px-2 py-1.5 rounded-lg border border-slate-200 hover:border-violet-300 bg-white text-[10px] font-bold text-slate-600 hover:text-violet-700 cursor-pointer"
                                  title="Adicionais e observação"
                                >
                                  {productAddons.length > 0 ? '+ Extras / Obs' : 'Obs'}
                                </button>

                                {inDraft ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => updateDraftQtd(key, -1)}
                                      className="w-7 h-7 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-700 cursor-pointer"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="w-5 text-center text-xs font-extrabold tabular-nums">
                                      {inDraft.qtd}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateDraftQtd(key, 1)}
                                      className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      addDraftCatalogItem({
                                        key,
                                        prd_id: p.prd_id,
                                        name: p.prd_descr,
                                        price_cents: effectivePrice,
                                      })
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-violet-600 text-white text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" /> Add
                                  </button>
                                )}
                              </div>
                            </div>

                            {isCustomizing && (
                              <div className="px-3 pb-3 pt-2 border-t border-violet-200/70 bg-white space-y-2.5">
                                {productAddons.length > 0 && (
                                  <div className="space-y-1">
                                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                                      Adicionais
                                    </div>
                                    <div className="grid grid-cols-1 gap-1">
                                      {productAddons.map((ad) => {
                                        const checked = customAddonIds.includes(ad.adc_id)
                                        return (
                                          <label
                                            key={ad.adc_id}
                                            className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                                              checked
                                                ? 'border-violet-400 bg-violet-50 text-violet-900 font-bold'
                                                : 'border-slate-200 text-slate-700'
                                            }`}
                                          >
                                            <span className="inline-flex items-center gap-2">
                                              <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={(e) =>
                                                  setCustomAddonIds((prev) =>
                                                    e.target.checked
                                                      ? [...prev, ad.adc_id]
                                                      : prev.filter((x) => x !== ad.adc_id),
                                                  )
                                                }
                                                className="accent-violet-600"
                                              />
                                              {ad.adc_descr}
                                            </span>
                                            <span className="font-extrabold tabular-nums">
                                              +{formatBRL(ad.adc_valor)}
                                            </span>
                                          </label>
                                        )
                                      })}
                                    </div>
                                  </div>
                                )}

                                <input
                                  value={customObs}
                                  onChange={(e) => setCustomObs(e.target.value)}
                                  placeholder="Observação (ex: sem cebola, ponto da carne, gelo e limão)..."
                                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs outline-none focus:border-violet-400"
                                />

                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setCustomizingProductId(null)}
                                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-600 cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const pickedAddons = productAddons.filter((a) =>
                                        customAddonIds.includes(a.adc_id),
                                      )
                                      addDraftCatalogItem({
                                        key,
                                        prd_id: p.prd_id,
                                        name: p.prd_descr,
                                        price_cents: effectivePrice,
                                        addon_ids: pickedAddons.map((a) => a.adc_id),
                                        addon_names: pickedAddons.map((a) => a.adc_descr),
                                        addons_cents: pickedAddons.reduce(
                                          (s, a) => s + a.adc_valor,
                                          0,
                                        ),
                                        obs: customObs,
                                      })
                                      setCustomizingProductId(null)
                                      setCustomAddonIds([])
                                      setCustomObs('')
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-extrabold cursor-pointer"
                                  >
                                    Adicionar item
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Sticky Launch Footer with Draft Summary */}
                  {draftItems.length > 0 && (
                    <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5 shrink-0">
                      <div className="max-h-28 overflow-y-auto space-y-1.5 pr-1">
                        {draftItems.map((d) => (
                          <div
                            key={d.key}
                            className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200/80 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-slate-800 truncate">
                                {d.qtd}x {d.name}
                              </div>
                              {d.addon_names.length > 0 && (
                                <div className="text-[10px] text-violet-700 truncate">
                                  + {d.addon_names.join(', ')}
                                </div>
                              )}
                              {d.obs ? (
                                <div className="text-[10px] text-slate-500 truncate">
                                  Obs: {d.obs}
                                </div>
                              ) : (
                                <input
                                  value={d.obs}
                                  onChange={(e) => updateDraftObs(d.key, e.target.value)}
                                  placeholder="+ obs rápida..."
                                  className="w-full text-[10px] text-slate-500 bg-transparent outline-none placeholder:text-slate-300"
                                />
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => updateDraftQtd(d.key, -1)}
                                className="w-5 h-5 rounded border border-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => updateDraftQtd(d.key, 1)}
                                className="w-5 h-5 rounded bg-violet-600 text-white flex items-center justify-center cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="font-bold text-slate-600">
                          {draftTotalCount} item(ns) · {activeTable.nome}
                        </span>
                        <span className="font-extrabold text-slate-900 tabular-nums">
                          {formatBRL(draftTotalCents)}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={addItemsMut.isPending}
                        onClick={() => {
                          const payload = {
                            tableId: activeTable.id,
                            items: draftItems.map((d) => ({
                              prd_id: d.prd_id ?? 0,
                              combo_id: d.combo_id,
                              qtd: d.qtd,
                              obs: d.obs || undefined,
                              addon_ids: d.addon_ids.length > 0 ? d.addon_ids : undefined,
                            })),
                          }
                          addItemsMut.mutate(payload)
                        }}
                        className="w-full py-3 px-4 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold uppercase tracking-wider shadow-md inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        {addItemsMut.isPending
                          ? 'Enviando pedido...'
                          : `Enviar Pedido na ${activeTable.nome} (${formatBRL(draftTotalCents)})`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )
      })()}

      {/* Modal: Nova Mesa / Criar em Lote (only on demand) */}
      {createDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-slate-900">
                <Sparkles className="w-4 h-4 text-rose-600" />
                Adicionar Mesas ao Salão
              </div>
              <button
                type="button"
                onClick={() => setCreateDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setCreateMode('single')}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    createMode === 'single'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  1 Mesa
                </button>
                <button
                  type="button"
                  onClick={() => setCreateMode('batch')}
                  className={`py-2 rounded-lg transition cursor-pointer ${
                    createMode === 'batch'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Criar em Lote
                </button>
              </div>

              {createMode === 'single' ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (numero.trim()) createMut.mutate()
                  }}
                  className="space-y-4"
                >
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Número da Mesa
                    </label>
                    <input
                      required
                      autoFocus
                      type="number"
                      min={1}
                      value={numero}
                      onChange={(e) => setNumero(e.target.value)}
                      placeholder="Ex: 5"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={createMut.isPending || !numero.trim()}
                    className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-4 h-4" />
                    {createMut.isPending ? 'Criando...' : `Criar ${descricaoAuto || 'Mesa'}`}
                  </button>
                </form>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    batchCreateMut.mutate()
                  }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Da Mesa
                      </label>
                      <input
                        required
                        type="number"
                        min={1}
                        value={batchStart}
                        onChange={(e) => setBatchStart(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Até a Mesa
                      </label>
                      <input
                        required
                        type="number"
                        min={1}
                        value={batchEnd}
                        onChange={(e) => setBatchEnd(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={batchCreateMut.isPending}
                    className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" />
                    {batchCreateMut.isPending ? 'Criando intervalo...' : 'Criar Intervalo'}
                  </button>
                </form>
              )}

              {/* Live Table-Tent QR Preview */}
              <div className="rounded-2xl bg-slate-900 p-4 text-white flex items-center gap-4">
                <img
                  src={qrImageUrl(previewNum, 100)}
                  alt="QR Preview"
                  className="w-16 h-16 rounded-xl bg-white p-1 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400">
                    Prévia da Placa QR
                  </div>
                  <div className="text-lg font-extrabold">Mesa {previewNum}</div>
                  <div className="text-[11px] font-mono text-slate-400 truncate">
                    /pedir/{sigla}?mesa={previewNum}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal VER QR Code da Mesa */}
      {qrTable && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900">
                QR Code — {qrTable.nome}
              </h3>
              <button
                onClick={() => setQrTable(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 text-center space-y-4">
              <div className="inline-block p-3 rounded-2xl border-2 border-dashed border-rose-200 bg-white">
                <img
                  src={qrImageUrl(qrTable.num)}
                  alt={`QR Code ${qrTable.nome}`}
                  className="w-56 h-56 mx-auto rounded-xl"
                />
              </div>
              <div className="text-xs text-slate-500 break-all bg-slate-50 px-3 py-2 rounded-xl font-mono">
                {tableUrl(qrTable.num)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(tableUrl(qrTable.num)).catch(() => {})
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1800)
                  }}
                  className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" /> Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copiar Link
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => printTableCard(qrTable)}
                  className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir Placa
                </button>
              </div>
              <a
                href={tableUrl(qrTable.num)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
              >
                Testar link da mesa <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Senha Antifraude */}
      <SecurityPinModal
        open={Boolean(pendingPinAction)}
        title={pendingPinAction?.title || 'Autorizar Ação'}
        description={pendingPinAction?.description || ''}
        confirmLabel={pendingPinAction?.confirmLabel || 'Confirmar'}
        danger={pendingPinAction?.danger}
        loading={addItemsMut.isPending || updateItemsMut.isPending || closeTabMut.isPending}
        error={pinError}
        onCancel={() => {
          setPendingPinAction(null)
          setPinError('')
        }}
        onConfirm={(pin) => {
          setPinError('')
          pendingPinAction?.execute(pin)
        }}
      />

      {/* Modal Confirmar Exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Excluir Mesa</h3>
              <button
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                Deseja realmente remover a <b>{deleteTarget.nome}</b>?
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deleteMut.isPending}
                  onClick={() => deleteMut.mutate(deleteTarget.id)}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Sim, Excluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------- MINHA EMPRESA ----------------
interface Company {
  id: number
  nome: string
  sigla: string
  email: string | null
  doc: string | null
  contato_1: string | null
  whatsapp: string | null
  cep: string | null
  endereco: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
  desc_landpage: string | null
}

export function CompanyPage() {
  const { data } = useQuery({
    queryKey: ['admin-company'],
    queryFn: () => apiFetch<Company>('/api/admin/company'),
  })

  const [form, setForm] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (data) {
      setForm({
        nome: data.nome || '',
        email: data.email || '',
        doc: data.doc || '',
        contato_1: data.contato_1 || '',
        whatsapp: data.whatsapp || '',
        cep: data.cep || '',
        endereco: data.endereco || '',
        numero: data.numero || '',
        bairro: data.bairro || '',
        cidade: data.cidade || '',
        estado: data.estado || '',
        desc_landpage: data.desc_landpage || '',
      })
    }
  }, [data])

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/company', {
        method: 'PUT',
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    },
  })

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    saveMut.mutate()
  }

  return (
    <div className="p-5 sm:p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/20">
          <Building2 className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Minha Empresa
          </h1>
          <p className="text-xs text-slate-500">
            Dados cadastrais, endereço e WhatsApp da sua loja (sigla:{' '}
            <b className="text-slate-700">{data?.sigla}</b>)
          </p>
        </div>
      </div>

      <form
        onSubmit={onSubmit}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { k: 'nome', label: 'Nome da Loja' },
            { k: 'email', label: 'E-mail' },
            { k: 'doc', label: 'CNPJ / CPF' },
            { k: 'whatsapp', label: 'WhatsApp' },
            { k: 'contato_1', label: 'Telefone Secundário' },
            { k: 'cep', label: 'CEP' },
            { k: 'endereco', label: 'Endereço' },
            { k: 'numero', label: 'Número' },
            { k: 'bairro', label: 'Bairro' },
            { k: 'cidade', label: 'Cidade' },
            { k: 'estado', label: 'Estado (UF)' },
          ].map((f) => (
            <div key={f.k}>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                {f.label}
              </label>
              <input
                value={form[f.k] || ''}
                onChange={(e) => setForm((prev) => ({ ...prev, [f.k]: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm transition"
              />
            </div>
          ))}
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Descrição / Aviso da Loja
          </label>
          <textarea
            rows={3}
            value={form.desc_landpage || ''}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, desc_landpage: e.target.value }))
            }
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm transition"
          />
        </div>

        <div className="flex items-center gap-3 pt-1">
          <SaveButton
            type="submit"
            loading={saveMut.isPending}
            label="Aplicar alterações"
          />
          {saved && (
            <span className="text-sm font-bold text-emerald-600 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> Dados atualizados!
            </span>
          )}
        </div>
      </form>
    </div>
  )
}

// ---------------- VENDEDORES ----------------
interface Seller {
  vend_id: number
  vend_nome: string
  vend_whatsapp: string | null
  vend_ativo: number
}

export function SellersPage() {
  const qc = useQueryClient()
  const [nome, setNome] = useState('')
  const [whatsapp, setWhatsapp] = useState('')

  const { data: sellers = [] } = useQuery({
    queryKey: ['admin-sellers'],
    queryFn: () => apiFetch<Seller[]>('/api/admin/sellers'),
  })

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/sellers', {
        method: 'POST',
        body: JSON.stringify({ vend_nome: nome, vend_whatsapp: whatsapp }),
      }),
    onSuccess: () => {
      setNome('')
      setWhatsapp('')
      qc.invalidateQueries({ queryKey: ['admin-sellers'] })
    },
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/sellers/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-sellers'] }),
  })

  return (
    <div className="p-5 sm:p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3.5">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-500/20">
          <Users className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Vendedores
          </h1>
          <p className="text-xs text-slate-500">
            Cadastre atendentes e vendedores responsáveis pelos pedidos
          </p>
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (nome.trim()) createMut.mutate()
        }}
        className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
      >
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Nome
          </label>
          <input
            required
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome do vendedor"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            WhatsApp
          </label>
          <input
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="85999999999"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm"
          />
        </div>
        <button
          type="submit"
          className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#d91e2a] to-[#f26522] text-white text-xs font-extrabold uppercase tracking-wider shadow-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Adicionar
        </button>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {sellers.map((s) => (
          <div
            key={s.vend_id}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs hover:shadow-md transition flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 font-extrabold text-sm flex items-center justify-center shrink-0">
                {s.vend_nome.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="font-bold text-slate-900 truncate">{s.vend_nome}</div>
                <div className="text-xs text-slate-500">{s.vend_whatsapp || 'Sem WhatsApp'}</div>
              </div>
            </div>
            <button
              onClick={() => deleteMut.mutate(s.vend_id)}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
