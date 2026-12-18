import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Filter,
  Flame,
  HeartHandshake,
  MapPin,
  MessageCircle,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Ticket,
  UserCheck,
  Users,
  X,
} from 'lucide-react'
import { apiFetch, getStoredUser, OrderItem } from '../lib/api'
import { formatBRL } from '../lib/format'

interface LastSale {
  id: number
  nome: string
  celular: string
  bairro: string
  ultima_compra: string
  ultima_compra_iso: string
  dias_sem_comprar: number
  total_pedidos: number
  total_gasto_cents: number
  ultimo_pedido_num: number
  ultimo_pedido_seq: number
  ultimo_valor_cents: number
  ultimo_rastreio: string
  ultimo_items: OrderItem[]
}

interface Coupon {
  cupom_id: number
  cupom_codigo: string
  cupom_desconto: number
  cupom_validade: string
}

function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return raw || '—'
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'CL'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function recencyMeta(days: number) {
  if (days <= 7) {
    return {
      label: days === 0 ? 'Hoje' : days === 1 ? 'Ontem' : `Há ${days}d`,
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      bucket: 'recent' as const,
    }
  }
  if (days <= 30) {
    return {
      label: `Há ${days} dias`,
      cls: 'bg-amber-50 text-amber-700 border-amber-200',
      bucket: 'cooling' as const,
    }
  }
  return {
    label: `Sumido (${days}d)`,
    cls: 'bg-rose-50 text-rose-700 border-rose-200',
    bucket: 'lost' as const,
  }
}

export function LastSalesReportPage() {
  const user = getStoredUser()
  const storeName = user?.store_name || 'Fortal Delivery'
  const storeSigla = user?.store_sigla || 'fortal'

  const [nomeInput, setNomeInput] = useState('')
  const [desdeInput, setDesdeInput] = useState('')
  const [applied, setApplied] = useState({ nome: '', desde: '' })

  const [recencyFilter, setRecencyFilter] = useState<'all' | 'recent' | 'cooling' | 'lost'>('all')
  const [tableSearch, setTableSearch] = useState('')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)

  const [selectedCoupon, setSelectedCoupon] = useState('')
  const [inspectSale, setInspectSale] = useState<LastSale | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectSale(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['report-last-sales', applied],
    queryFn: () => {
      const qs = new URLSearchParams()
      if (applied.nome.trim()) qs.set('nome', applied.nome.trim())
      if (applied.desde) qs.set('desde', applied.desde)
      return apiFetch<LastSale[]>(`/api/admin/reports/last-sales?${qs.toString()}`)
    },
  })

  const { data: coupons = [] } = useQuery({
    queryKey: ['admin-coupons-for-crm'],
    queryFn: () => apiFetch<Coupon[]>('/api/admin/coupons'),
  })

  const activeCoupons = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10)
    return coupons.filter((c) => !c.cupom_validade || c.cupom_validade >= today)
  }, [coupons])

  const counts = useMemo(() => {
    let recent = 0
    let cooling = 0
    let lost = 0
    let totalSpent = 0
    for (const r of rows) {
      totalSpent += r.total_gasto_cents
      if (r.dias_sem_comprar <= 7) recent++
      else if (r.dias_sem_comprar <= 30) cooling++
      else lost++
    }
    return {
      recent,
      cooling,
      lost,
      avgLtv: rows.length > 0 ? Math.round(totalSpent / rows.length) : 0,
    }
  }, [rows])

  const filtered = useMemo(() => {
    const q = tableSearch.trim().toLowerCase()
    return rows.filter((r) => {
      const bucket = recencyMeta(r.dias_sem_comprar).bucket
      if (recencyFilter !== 'all' && bucket !== recencyFilter) return false
      if (!q) return true
      return (
        r.nome.toLowerCase().includes(q) ||
        r.bairro.toLowerCase().includes(q) ||
        r.celular.includes(q)
      )
    })
  }, [rows, recencyFilter, tableSearch])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, safePage, pageSize])

  const onFilterSubmit = (e: FormEvent) => {
    e.preventDefault()
    setPage(1)
    setApplied({ nome: nomeInput, desde: desdeInput })
  }

  const clearFilters = () => {
    setNomeInput('')
    setDesdeInput('')
    setTableSearch('')
    setRecencyFilter('all')
    setPage(1)
    setApplied({ nome: '', desde: '' })
  }

  const openReactivationWhatsApp = (r: LastSale) => {
    const digits = r.celular.replace(/\D/g, '')
    if (!digits) return
    const phone = digits.startsWith('55') ? digits : `55${digits}`
    const firstName = r.nome.trim().split(/\s+/)[0] || r.nome
    const menuUrl = `${window.location.origin}/pedir/${storeSigla}`
    const couponLine = selectedCoupon
      ? `\n🎁 Use o cupom *${selectedCoupon}* para ganhar desconto no seu próximo pedido!`
      : ''
    const daysText =
      r.dias_sem_comprar === 0
        ? 'Obrigado pelo pedido de hoje'
        : `Sentimos sua falta por aqui (já faz ${r.dias_sem_comprar} dia${
            r.dias_sem_comprar > 1 ? 's' : ''
          } desde o último pedido)`
    const msg = `Olá, ${firstName}! Tudo bem? 😊\n${daysText} na *${storeName}*!${couponLine}\n\nPeça direto pelo nosso cardápio:\n${menuUrl}`
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  const exportCsv = () => {
    const headers = [
      'Cliente',
      'Bairro',
      'Contato',
      'Valor Último Pedido (R$)',
      'Total Pedidos',
      'Total Gasto (R$)',
      'Data Último Pedido',
      'Dias sem Comprar',
    ]
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const money = (c: number) => (c / 100).toFixed(2).replace('.', ',')
    const lines = filtered.map((r) =>
      [
        r.nome,
        r.bairro,
        r.celular,
        money(r.ultimo_valor_cents),
        r.total_pedidos,
        money(r.total_gasto_cents),
        r.ultima_compra,
        r.dias_sem_comprar,
      ]
        .map(esc)
        .join(';'),
    )
    const csv = '\uFEFF' + [headers.map(esc).join(';'), ...lines].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `ultimas-vendas-clientes.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="p-5 sm:p-6 max-w-[1360px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="group flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <HeartHandshake className="w-6 h-6 anim-pop" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Últimas Vendas por Cliente
            </h1>
            <p className="text-xs text-slate-500">
              Acompanhe a recência de cada cliente e reative vendas pelo WhatsApp em 1 clique
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          className="group inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-40 transition cursor-pointer"
        >
          <Download className="w-4 h-4 anim-download" />
          Baixar Planilha
        </button>
      </div>

      {/* KPIs de Retenção */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setRecencyFilter((c) => (c === 'recent' ? 'all' : 'recent'))}
          className={`group text-left bg-white rounded-2xl border p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer ${
            recencyFilter === 'recent'
              ? 'border-emerald-400 ring-2 ring-emerald-100'
              : 'border-slate-200/80'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
            <Flame className="w-5 h-5 anim-pop" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Recentes (≤ 7d)
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {counts.recent}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRecencyFilter((c) => (c === 'cooling' ? 'all' : 'cooling'))}
          className={`group text-left bg-white rounded-2xl border p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer ${
            recencyFilter === 'cooling'
              ? 'border-amber-400 ring-2 ring-amber-100'
              : 'border-slate-200/80'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
            <Clock className="w-5 h-5 anim-spin" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Esfriando (8–30d)
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {counts.cooling}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setRecencyFilter((c) => (c === 'lost' ? 'all' : 'lost'))}
          className={`group text-left bg-white rounded-2xl border p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer ${
            recencyFilter === 'lost'
              ? 'border-rose-400 ring-2 ring-rose-100'
              : 'border-slate-200/80'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
            <AlertCircle className="w-5 h-5 anim-pop" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Sumidos (+30d)
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {counts.lost}
          </div>
        </button>

        <div className="group bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-4 text-white shadow-md hover:-translate-y-0.5 transition">
          <div className="w-10 h-10 rounded-xl bg-white/10 text-indigo-300 flex items-center justify-center mb-3">
            <UserCheck className="w-5 h-5 anim-pop" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Gasto Médio / Cliente
          </div>
          <div className="text-2xl font-extrabold text-white mt-0.5">
            {formatBRL(counts.avgLtv)}
          </div>
        </div>
      </div>

      {/* Filtros + Seletor de Cupom de Reativação */}
      <form
        onSubmit={onFilterSubmit}
        className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
              Buscar por Nome
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={nomeInput}
                onChange={(e) => setNomeInput(e.target.value)}
                placeholder="Nome do cliente..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none text-sm"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
              Vendas Desde
            </label>
            <input
              type="date"
              value={desdeInput}
              onChange={(e) => setDesdeInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none text-sm"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 mb-1.5 flex items-center gap-1">
              <Ticket className="w-3.5 h-3.5" /> Cupom p/ Reativação WhatsApp
            </label>
            <select
              value={selectedCoupon}
              onChange={(e) => setSelectedCoupon(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/40 focus:bg-white focus:border-emerald-500 outline-none text-sm font-semibold text-slate-700"
            >
              <option value="">Sem cupom (mensagem padrão)</option>
              {activeCoupons.map((c) => (
                <option key={c.cupom_id} value={c.cupom_codigo}>
                  {c.cupom_codigo} ({(c.cupom_desconto / 100).toFixed(0)}% OFF)
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex gap-2">
            <button
              type="submit"
              className="group flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:brightness-105 text-white text-xs font-extrabold uppercase tracking-wide shadow-md shadow-indigo-500/20 inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Filter className="w-4 h-4 anim-pop" />
              Filtrar
            </button>
            {(applied.nome || applied.desde || recencyFilter !== 'all') && (
              <button
                type="button"
                onClick={clearFilters}
                title="Limpar filtros"
                className="group p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 anim-spin" />
              </button>
            )}
          </div>
        </div>
      </form>

      {/* Tabela */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>Mostrar</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value))
                setPage(1)
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 font-bold text-slate-800 outline-none"
            >
              {[10, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span>resultados por página</span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={tableSearch}
              onChange={(e) => {
                setTableSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Pesquisar cliente, bairro..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 outline-none text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-5">Cliente</th>
                <th className="py-3 px-3">Bairro</th>
                <th className="py-3 px-3">Contato</th>
                <th className="py-3 px-3">Valor Pedido</th>
                <th className="py-3 px-3">Data Pedido</th>
                <th className="py-3 px-5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-xs text-slate-400">
                    Carregando últimas vendas...
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center">
                    <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs font-semibold text-slate-500">
                      Nenhum cliente encontrado para os filtros selecionados.
                    </p>
                  </td>
                </tr>
              ) : (
                paginated.map((r) => {
                  const rec = recencyMeta(r.dias_sem_comprar)
                  const digits = r.celular.replace(/\D/g, '')
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0">
                            {getInitials(r.nome)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900">{r.nome}</div>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${rec.cls}`}
                              >
                                {rec.label}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {r.total_pedidos}{' '}
                                {r.total_pedidos === 1 ? 'pedido' : 'pedidos'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {r.bairro || '—'}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {digits ? (
                          <a
                            href={`https://wa.me/55${digits}`}
                            target="_blank"
                            rel="noreferrer"
                            className="group inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-emerald-600 transition"
                          >
                            <MessageCircle className="w-4 h-4 text-emerald-500 anim-pop" />
                            {formatPhone(r.celular)}
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="font-extrabold text-slate-900">
                          {formatBRL(r.ultimo_valor_cents)}
                        </div>
                        {r.total_pedidos > 1 && (
                          <div className="text-[10px] text-emerald-600 font-semibold">
                            Total: {formatBRL(r.total_gasto_cents)}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {r.ultima_compra}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {digits && (
                            <button
                              type="button"
                              onClick={() => openReactivationWhatsApp(r)}
                              title="Enviar mensagem de reativação no WhatsApp"
                              className="group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 text-xs font-bold transition cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5 anim-fly" />
                              Reativar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setInspectSale(r)}
                            className="group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-600 border border-indigo-200 text-xs font-bold transition cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 anim-eye" />
                            Ver Pedido
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Paginação */}
        <div className="p-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Mostrando <b>{filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}</b>{' '}
            até <b>{Math.min(safePage * pageSize, filtered.length)}</b> de{' '}
            <b>{filtered.length}</b> registros
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1 font-semibold cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Anterior
            </button>
            <span className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-bold">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 inline-flex items-center gap-1 font-semibold cursor-pointer"
            >
              Próximo <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal Raio-X do Último Pedido */}
      {inspectSale && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectSale(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden animate-[fadeIn_0.15s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <Receipt className="w-5 h-5" />
                <div>
                  <h3 className="font-extrabold text-base leading-tight">
                    Último Pedido #{inspectSale.ultimo_pedido_seq || inspectSale.ultimo_pedido_num}
                  </h3>
                  <p className="text-xs text-white/80">
                    {inspectSale.nome} • {inspectSale.ultima_compra}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setInspectSale(null)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="flex items-center justify-between bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 text-xs">
                <div>
                  <div className="text-slate-400 font-bold uppercase text-[10px]">
                    Histórico do Cliente
                  </div>
                  <div className="font-extrabold text-slate-900 mt-0.5">
                    {inspectSale.total_pedidos} pedido(s) •{' '}
                    {formatBRL(inspectSale.total_gasto_cents)} acumulados
                  </div>
                </div>
                <Sparkles className="w-5 h-5 text-indigo-500" />
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  Itens do Último Pedido
                </div>
                {Array.isArray(inspectSale.ultimo_items) &&
                inspectSale.ultimo_items.length > 0 ? (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden">
                    {inspectSale.ultimo_items.map((it, idx) => (
                      <div key={idx} className="p-3 text-xs flex justify-between gap-2">
                        <div>
                          <div className="font-bold text-slate-900">
                            {it.prd_qtd}x {it.prd_descr}
                          </div>
                          {it.prd_obs && (
                            <div className="text-[11px] text-amber-700 italic">
                              Obs: {it.prd_obs}
                            </div>
                          )}
                        </div>
                        <span className="font-bold text-slate-700 shrink-0">
                          {formatBRL(it.prd_valor * it.prd_qtd)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Sem itens detalhados para este pedido.
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                {inspectSale.ultimo_rastreio ? (
                  <a
                    href={`/pedido/${inspectSale.ultimo_rastreio}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir Rastreio
                  </a>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => openReactivationWhatsApp(inspectSale)}
                  className="group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer transition"
                >
                  <Send className="w-3.5 h-3.5 anim-fly" />
                  Reativar no WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
