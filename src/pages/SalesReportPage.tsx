import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpDown,
  BarChart3,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  Filter,
  MapPin,
  MessageCircle,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShoppingBag,
  Tag,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  buildA4ReportHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'
import { apiFetch, Category, getStoredUser, OrderItem } from '../lib/api'
import { formatBRL, statusColor } from '../lib/format'

interface SalesItem {
  pedido_num: number
  pedido_sequencial: number
  data_pedido: string
  data_iso: string
  customer_name: string
  customer_phone: string
  endereco: string
  bairro: string
  complemento: string
  meio_pagamento: string
  tipo_entrega: string
  cupom: string
  troco: string
  rastreio: string
  subtotal_cents: number
  frete_cents: number
  desconto_cents: number
  total_cents: number
  status: number
  status_descr: string
  items: OrderItem[]
}

interface SalesReport {
  products_cents: number
  frete_cents: number
  desconto_cents: number
  total_cents: number
  avg_ticket_cents: number
  count: number
  valid_count: number
  canceled_count: number
  by_payment: Array<{ meio_pagamento: string; count: number; total_cents: number }>
  by_day: Array<{ date: string; label: string; count: number; total_cents: number }>
  by_neighborhood: Array<{ bairro: string; count: number; total_cents: number }>
  by_category?: Array<{
    cat_id: number
    cat_descr: string
    qtd_itens: number
    total_cents: number
  }>
  by_product?: Array<{
    prd_id: number
    prd_descr: string
    cat_descr: string
    qtd: number
    total_cents: number
  }>
  items: SalesItem[]
}

interface StatusOption {
  id: number
  status_descr: string
}

function isoDateOffset(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function startOfMonthIso(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}-01`
}

function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return raw || '—'
}

export function SalesReportPage() {
  const user = getStoredUser()
  const storeName = user?.store_name || 'Fortal Delivery'

  // Filtros de consulta
  const [pedidoInput, setPedidoInput] = useState('')
  const [inicioInput, setInicioInput] = useState('')
  const [fimInput, setFimInput] = useState('')
  const [statusInput, setStatusInput] = useState<number>(0)
  const [pagamentoInput, setPagamentoInput] = useState('all')
  const [categoriaInput, setCategoriaInput] = useState<number>(0)

  // Filtros aplicados
  const [applied, setApplied] = useState({
    pedido: '',
    inicio: '',
    fim: '',
    status: 0,
    pagamento: 'all',
    categoria_id: 0,
  })

  // Tabela: busca, paginação, ordenação, analytics toggle e Raio-X
  const [tableSearch, setTableSearch] = useState('')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)
  const [sortField, setSortField] = useState<'pedido' | 'data' | 'total'>('data')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [showCharts, setShowCharts] = useState(true)
  const [inspectOrder, setInspectOrder] = useState<SalesItem | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectOrder(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { data: statuses = [] } = useQuery({
    queryKey: ['admin-statuses'],
    queryFn: () => apiFetch<StatusOption[]>('/api/admin/statuses'),
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiFetch<Category[]>('/api/admin/categories'),
  })

  const { data, isLoading } = useQuery({
    queryKey: ['report-sales', applied],
    queryFn: () => {
      const qs = new URLSearchParams()
      if (applied.inicio) qs.set('inicio', applied.inicio)
      if (applied.fim) qs.set('fim', applied.fim)
      if (applied.status > 0) qs.set('status', String(applied.status))
      if (applied.pedido.trim()) qs.set('pedido', applied.pedido.trim())
      if (applied.pagamento !== 'all') qs.set('pagamento', applied.pagamento)
      if (applied.categoria_id > 0) qs.set('categoria_id', String(applied.categoria_id))
      return apiFetch<SalesReport>(`/api/admin/reports/sales?${qs.toString()}`)
    },
  })

  const applyFilter = (e?: FormEvent) => {
    e?.preventDefault()
    setPage(1)
    setApplied({
      pedido: pedidoInput,
      inicio: inicioInput,
      fim: fimInput,
      status: statusInput,
      pagamento: pagamentoInput,
      categoria_id: categoriaInput,
    })
  }

  const applyPreset = (preset: 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'all') => {
    let i = ''
    let f = ''
    if (preset === 'today') {
      i = isoDateOffset(0)
      f = isoDateOffset(0)
    } else if (preset === 'yesterday') {
      i = isoDateOffset(-1)
      f = isoDateOffset(-1)
    } else if (preset === '7d') {
      i = isoDateOffset(-6)
      f = isoDateOffset(0)
    } else if (preset === '30d') {
      i = isoDateOffset(-29)
      f = isoDateOffset(0)
    } else if (preset === 'month') {
      i = startOfMonthIso()
      f = isoDateOffset(0)
    }
    setInicioInput(i)
    setFimInput(f)
    setPage(1)
    setApplied((prev) => ({ ...prev, inicio: i, fim: f }))
  }

  const clearFilters = () => {
    setPedidoInput('')
    setInicioInput('')
    setFimInput('')
    setStatusInput(0)
    setPagamentoInput('all')
    setCategoriaInput(0)
    setTableSearch('')
    setPage(1)
    setApplied({
      pedido: '',
      inicio: '',
      fim: '',
      status: 0,
      pagamento: 'all',
      categoria_id: 0,
    })
  }

  const filteredItems = useMemo(() => {
    const list = data?.items ?? []
    const q = tableSearch.trim().toLowerCase()
    const matching = q
      ? list.filter(
          (r) =>
            String(r.pedido_sequencial || r.pedido_num).includes(q) ||
            r.customer_name.toLowerCase().includes(q) ||
            r.customer_phone.includes(q) ||
            r.endereco.toLowerCase().includes(q) ||
            r.bairro.toLowerCase().includes(q) ||
            r.status_descr.toLowerCase().includes(q) ||
            r.meio_pagamento.toLowerCase().includes(q),
        )
      : list

    const sorted = [...matching].sort((a, b) => {
      let cmp = 0
      if (sortField === 'pedido') {
        cmp = (a.pedido_sequencial || a.pedido_num) - (b.pedido_sequencial || b.pedido_num)
      } else if (sortField === 'total') {
        cmp = a.total_cents - b.total_cents
      } else {
        cmp = a.data_iso.localeCompare(b.data_iso)
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
    return sorted
  }, [data, tableSearch, sortField, sortDir])

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filteredItems.slice(start, start + pageSize)
  }, [filteredItems, safePage, pageSize])

  const toggleSort = (field: 'pedido' | 'data' | 'total') => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortDir('desc')
    }
  }

  // Exportação Excel (CSV UTF-8 BOM compatível com Excel PT-BR)
  const exportExcelCsv = () => {
    const headers = [
      'Pedido',
      'Cliente',
      'Contato',
      'Endereço',
      'Bairro',
      'Pagamento',
      'Subtotal (R$)',
      'Frete (R$)',
      'Desconto (R$)',
      'Total (R$)',
      'Data',
      'Status',
    ]
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const money = (c: number) => (c / 100).toFixed(2).replace('.', ',')
    const rows = filteredItems.map((r) =>
      [
        `#${r.pedido_sequencial || r.pedido_num}`,
        r.customer_name,
        r.customer_phone,
        r.endereco,
        r.bairro,
        r.meio_pagamento,
        money(r.subtotal_cents),
        money(r.frete_cents),
        money(r.desconto_cents),
        money(r.total_cents),
        r.data_pedido,
        r.status_descr,
      ]
        .map(esc)
        .join(';'),
    )
    const csv = '\uFEFF' + [headers.map(esc).join(';'), ...rows].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-vendas-${isoDateOffset(0)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Exportação PDF / Impressão A4 Completa (Período + Categoria + Top Produtos + Pedidos)
  const printReport = async () => {
    const brand = await getPrintStoreBrand({ nome: storeName })
    const selectedCatName =
      applied.categoria_id > 0
        ? categories.find((c) => c.cat_id === applied.categoria_id)?.cat_descr ||
          `Categoria #${applied.categoria_id}`
        : 'Todas as categorias'
    const periodLabel =
      applied.inicio || applied.fim
        ? `${applied.inicio || 'Início'} até ${applied.fim || 'Hoje'}`
        : 'Todo o período'

    const catSummaryHtml =
      (data?.by_category?.length ?? 0) > 0
        ? `<tr style="background:#f8fafc;"><td colspan="9" style="font-weight:800;font-size:11px;text-transform:uppercase;color:#334155;padding:8px 10px;">Resumo por Tipo / Categoria de Produto</td></tr>` +
          (data?.by_category ?? [])
            .map(
              (c) => `
          <tr style="background:#fff;">
            <td colspan="4"><b>${c.cat_descr}</b></td>
            <td colspan="2" class="mono">${c.qtd_itens} item(ns)</td>
            <td colspan="3" class="mono"><b>${formatBRL(c.total_cents)}</b></td>
          </tr>`,
            )
            .join('') +
          `<tr style="background:#f8fafc;"><td colspan="9" style="font-weight:800;font-size:11px;text-transform:uppercase;color:#334155;padding:8px 10px;">Pedidos Detalhados</td></tr>`
        : ''

    const rowsHtml =
      catSummaryHtml +
      filteredItems
        .map(
          (r) => `
      <tr>
        <td class="mono">#${r.pedido_sequencial || r.pedido_num}</td>
        <td><b>${r.customer_name}</b></td>
        <td>${r.bairro || '—'}</td>
        <td style="text-transform:uppercase;font-size:10.5px;font-weight:700;">${r.meio_pagamento}</td>
        <td class="mono">${formatBRL(r.subtotal_cents)}</td>
        <td class="mono">${r.frete_cents > 0 ? formatBRL(r.frete_cents) : 'Grátis'}</td>
        <td class="mono"><b>${formatBRL(r.total_cents)}</b></td>
        <td class="mono" style="font-size:10.5px;">${r.data_pedido}</td>
        <td><span class="pill-ok">${r.status_descr}</span></td>
      </tr>
    `,
        )
        .join('')
    const html = buildA4ReportHtml({
      brand,
      docCategory: 'RELATÓRIO GERENCIAL • PDF',
      docTitle: 'Relatório Completo de Vendas',
      docSubtitle: `Período: ${periodLabel} • Tipo/Categoria: ${selectedCatName}`,
      metaPairs: [
        { label: 'Estabelecimento', value: brand.nome },
        { label: 'Período', value: periodLabel },
        { label: 'Categoria', value: selectedCatName },
        { label: 'Pedidos Listados', value: `${filteredItems.length} pedido(s)` },
      ],
      kpis: [
        { label: 'Produtos', value: formatBRL(data?.products_cents ?? 0), accent: '#0f172a' },
        { label: 'Frete', value: formatBRL(data?.frete_cents ?? 0), accent: '#2563eb' },
        { label: 'Ticket Médio', value: formatBRL(data?.avg_ticket_cents ?? 0), accent: '#ea580c' },
        {
          label: 'Faturamento Total',
          value: formatBRL(data?.total_cents ?? 0),
          accent: '#15803d',
        },
      ],
      tableHeadHtml:
        '<th>Pedido</th><th>Cliente</th><th>Bairro</th><th>Pagamento</th><th>Subtotal</th><th>Frete</th><th>Total</th><th>Data</th><th>Status</th>',
      tableBodyHtml: rowsHtml,
      tableFootHtml: `<td colspan="4">TOTAL CONSOLIDADO (${filteredItems.length} PEDIDO${filteredItems.length === 1 ? '' : 'S'})</td><td class="mono">${formatBRL(data?.products_cents ?? 0)}</td><td class="mono">${formatBRL(data?.frete_cents ?? 0)}</td><td class="mono">${formatBRL(data?.total_cents ?? 0)}</td><td colspan="2"></td>`,
    })
    openBrandedPrintWindow(html, 920, 760)
  }

  return (
    <div className="p-5 sm:p-6 max-w-[1400px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="group flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#bd1826] to-[#e87238] text-white flex items-center justify-center shadow-lg shadow-rose-500/25">
            <BarChart3 className="w-6 h-6 anim-chart" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Relatório de Vendas
            </h1>
            <p className="text-xs text-slate-500">
              Análise financeira detalhada, gráficos do período, exportação Excel e raio-X de cada pedido
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCharts((v) => !v)}
            className={`group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
              showCharts
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 anim-chart" />
            {showCharts ? 'Ocultar Gráficos' : 'Ver Gráficos'}
          </button>

          <button
            type="button"
            onClick={exportExcelCsv}
            disabled={filteredItems.length === 0}
            className="group inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-40 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 anim-download" />
            Excel
          </button>

          <button
            type="button"
            onClick={printReport}
            disabled={filteredItems.length === 0}
            className="group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold disabled:opacity-40 transition cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 anim-print" />
            Exportar PDF
          </button>
        </div>
      </div>

      {/* KPIs Principais (mantendo Produtos, Frete e Total Dark + Ticket Médio) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 text-[#ea1d2c] flex items-center justify-center">
              <ShoppingBag className="w-5 h-5 anim-bag" />
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {data?.valid_count ?? 0} válidos
            </span>
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mt-4">
            Produtos
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {formatBRL(data?.products_cents ?? 0)}
          </div>
        </div>

        <div className="group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Truck className="w-5 h-5 anim-truck" />
            </div>
            {(data?.desconto_cents ?? 0) > 0 && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                -{formatBRL(data?.desconto_cents ?? 0)} desc.
              </span>
            )}
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mt-4">
            Frete
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {formatBRL(data?.frete_cents ?? 0)}
          </div>
        </div>

        <div className="group bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <TrendingUp className="w-5 h-5 anim-chart" />
            </div>
            {(data?.canceled_count ?? 0) > 0 && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-600">
                {data?.canceled_count} cancel.
              </span>
            )}
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mt-4">
            Ticket Médio
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {formatBRL(data?.avg_ticket_cents ?? 0)}
          </div>
        </div>

        <div className="group bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 rounded-2xl p-5 text-white shadow-lg hover:-translate-y-0.5 transition">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-2xl bg-white/10 text-emerald-400 flex items-center justify-center">
              <DollarSign className="w-5 h-5 anim-coin" />
            </div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
              Faturamento
            </span>
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 mt-4">
            Total
          </div>
          <div className="text-2xl font-extrabold text-white mt-0.5">
            {formatBRL(data?.total_cents ?? 0)}
          </div>
        </div>
      </div>

      {/* Painel de Filtros + Atalhos Rápidos */}
      <form
        onSubmit={applyFilter}
        className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" /> Período rápido:
            </span>
            {(
              [
                { id: 'today', label: 'Hoje' },
                { id: 'yesterday', label: 'Ontem' },
                { id: '7d', label: '7 dias' },
                { id: '30d', label: '30 dias' },
                { id: 'month', label: 'Este Mês' },
                { id: 'all', label: 'Tudo' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 hover:text-[#bd1826] text-slate-600 text-xs font-bold transition cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={clearFilters}
            className="group text-xs font-bold text-slate-400 hover:text-slate-700 inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 anim-spin" /> Limpar filtros
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-2">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Pedido
            </label>
            <input
              type="number"
              value={pedidoInput}
              onChange={(e) => setPedidoInput(e.target.value)}
              placeholder="# Nº"
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              De
            </label>
            <input
              type="date"
              value={inicioInput}
              onChange={(e) => setInicioInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Até
            </label>
            <input
              type="date"
              value={fimInput}
              onChange={(e) => setFimInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Status
            </label>
            <select
              value={statusInput}
              onChange={(e) => setStatusInput(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm"
            >
              <option value={0}>Todos</option>
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.status_descr}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Pagamento
            </label>
            <select
              value={pagamentoInput}
              onChange={(e) => setPagamentoInput(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm"
            >
              <option value="all">Todos</option>
              <option value="pix">PIX</option>
              <option value="cartao">Cartão</option>
              <option value="dinheiro">Dinheiro</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Tipo / Categoria
            </label>
            <select
              value={categoriaInput}
              onChange={(e) => setCategoriaInput(Number(e.target.value))}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm"
            >
              <option value={0}>Todas as categorias</option>
              {categories.map((c) => (
                <option key={c.cat_id} value={c.cat_id}>
                  {c.cat_descr}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-12 xl:col-span-2">
            <button
              type="submit"
              className="group w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#bd1826] to-[#e87238] hover:brightness-105 text-white text-xs font-extrabold uppercase tracking-wider shadow-md shadow-rose-500/20 inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <Filter className="w-4 h-4 anim-pop" />
              Filtrar
            </button>
          </div>
        </div>
      </form>

      {/* Vendas por Categoria e Top Produtos */}
      {showCharts && ((data?.by_category?.length ?? 0) > 0 || (data?.by_product?.length ?? 0) > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Vendas por Tipo / Categoria de Produto
                </h3>
                <p className="text-[11px] text-slate-400">
                  Desempenho por categoria no período filtrado
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                {data?.by_category?.length ?? 0} cat.
              </span>
            </div>
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {(data?.by_category ?? []).map((c) => {
                const maxC = Math.max(1, ...(data?.by_category ?? []).map((x) => x.total_cents))
                const pct = Math.round((c.total_cents / maxC) * 100)
                return (
                  <div key={c.cat_id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">{c.cat_descr}</span>
                      <span className="font-extrabold text-slate-900 tabular-nums">
                        {c.qtd_itens} un • {formatBRL(c.total_cents)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#bd1826] to-[#e87238]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Produtos Mais Vendidos
                </h3>
                <p className="text-[11px] text-slate-400">
                  Ranking por faturamento e volume no período
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700">
                Top {Math.min(10, data?.by_product?.length ?? 0)}
              </span>
            </div>
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto pr-1">
              {(data?.by_product ?? []).slice(0, 10).map((p, idx) => (
                <div key={`${p.prd_id}-${idx}`} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">
                      {idx + 1}. {p.prd_descr}
                    </div>
                    <div className="text-[10px] text-slate-400">{p.cat_descr}</div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="font-extrabold text-slate-900">{formatBRL(p.total_cents)}</div>
                    <div className="text-[10px] text-slate-500">{p.qtd} vendido(s)</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Análise Visual do Período (Inovação: Gráficos + Meios de Pagamento + Bairros) */}
      {showCharts && (data?.valid_count ?? 0) > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Evolução Diária */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Faturamento no Período
                </h3>
                <p className="text-[11px] text-slate-400">
                  Evolução de vendas válidas por dia
                </p>
              </div>
              <span className="text-[11px] font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full">
                {data?.by_day.length ?? 0} dia(s)
              </span>
            </div>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={(data?.by_day ?? []).map((d) => ({
                    ...d,
                    reais: Number((d.total_cents / 100).toFixed(2)),
                  }))}
                >
                  <defs>
                    <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#bd1826" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#e87238" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickFormatter={(v) => `R$${v}`}
                  />
                  <Tooltip
                    formatter={(val) => [
                      `R$ ${Number(val).toFixed(2).replace('.', ',')}`,
                      'Faturamento',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="reais"
                    stroke="#bd1826"
                    strokeWidth={2.5}
                    fill="url(#salesGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Por Forma de Pagamento */}
          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
            <div className="flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#bd1826]" />
              <h3 className="font-extrabold text-slate-900 text-sm">
                Por Pagamento
              </h3>
            </div>
            <div className="space-y-3">
              {(data?.by_payment ?? []).map((p) => {
                const pct =
                  (data?.total_cents ?? 0) > 0
                    ? Math.round((p.total_cents / (data?.total_cents || 1)) * 100)
                    : 0
                return (
                  <div key={p.meio_pagamento} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 uppercase">
                        {p.meio_pagamento}
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {formatBRL(p.total_cents)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#bd1826] to-[#e87238]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>{p.count} pedido(s)</span>
                      <span>{pct}%</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Top Bairros */}
          <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-600" />
              <h3 className="font-extrabold text-slate-900 text-sm">
                Top Bairros
              </h3>
            </div>
            <div className="space-y-2.5">
              {(data?.by_neighborhood ?? []).map((b, idx) => (
                <div
                  key={b.bairro}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 last:border-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 font-extrabold text-[10px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 truncate">
                        {b.bairro}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {b.count} pedido(s)
                      </div>
                    </div>
                  </div>
                  <span className="font-extrabold text-emerald-600 shrink-0">
                    {formatBRL(b.total_cents)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tabela de Vendas */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Toolbar da Tabela */}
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

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={tableSearch}
              onChange={(e) => {
                setTableSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Pesquisar cliente, bairro, endereço..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('pedido')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800"
                  >
                    Pedido <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Cliente</th>
                <th className="py-3 px-3">Contato</th>
                <th className="py-3 px-3">Endereço</th>
                <th className="py-3 px-3">Bairro</th>
                <th className="py-3 px-3">Subtotal</th>
                <th className="py-3 px-3">Frete</th>
                <th className="py-3 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('total')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800"
                  >
                    Total <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('data')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-slate-800"
                  >
                    Data <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-xs text-slate-400">
                    Carregando relatório de vendas...
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 text-center text-xs text-slate-400">
                    Nenhuma venda encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((r) => {
                  const num = r.pedido_sequencial || r.pedido_num
                  const phoneDigits = r.customer_phone.replace(/\D/g, '')
                  return (
                    <tr
                      key={r.pedido_num}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        r.status === 5 ? 'opacity-60' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 font-extrabold text-slate-900 whitespace-nowrap">
                        #{num}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-bold text-slate-900">
                          {r.customer_name}
                        </div>
                        <div className="text-[10px] font-semibold uppercase text-slate-400">
                          {r.meio_pagamento} • {r.tipo_entrega}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {phoneDigits ? (
                          <a
                            href={`https://wa.me/55${phoneDigits}`}
                            target="_blank"
                            rel="noreferrer"
                            className="group inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-emerald-600 transition"
                            title="Abrir WhatsApp do cliente"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-500 anim-pop" />
                            {formatPhone(r.customer_phone)}
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 max-w-[200px] truncate">
                        {r.endereco || 'Retirada no balcão'}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                        {r.bairro || '—'}
                      </td>
                      <td className="py-3.5 px-3 font-bold text-blue-600 whitespace-nowrap">
                        {formatBRL(r.subtotal_cents)}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-semibold text-slate-500 whitespace-nowrap">
                        {r.frete_cents > 0 ? (
                          formatBRL(r.frete_cents)
                        ) : (
                          <span className="text-emerald-600 font-bold">Grátis</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-extrabold text-slate-900 whitespace-nowrap">
                        {formatBRL(r.total_cents)}
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {r.data_pedido}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusColor(
                            r.status,
                          )}`}
                        >
                          {r.status_descr}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setInspectOrder(r)}
                          title="Ver Raio-X completo do pedido"
                          className="group p-2 rounded-xl border border-rose-200 text-[#bd1826] hover:bg-rose-50 transition cursor-pointer"
                        >
                          <Eye className="w-4 h-4 anim-eye" />
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Rodapé de Paginação */}
        <div className="p-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Mostrando{' '}
            <b>{filteredItems.length === 0 ? 0 : (safePage - 1) * pageSize + 1}</b>{' '}
            até <b>{Math.min(safePage * pageSize, filteredItems.length)}</b> de{' '}
            <b>{filteredItems.length}</b> registros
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
            <span className="px-3 py-1.5 rounded-lg bg-[#bd1826] text-white font-bold">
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

      {/* Modal Raio-X do Pedido */}
      {inspectOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInspectOrder(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden animate-[fadeIn_0.15s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-[#bd1826] to-[#e87238] px-6 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <Receipt className="w-5 h-5" />
                <div>
                  <h3 className="font-extrabold text-base leading-tight">
                    Pedido #{inspectOrder.pedido_sequencial || inspectOrder.pedido_num}
                  </h3>
                  <p className="text-xs text-white/80">
                    {inspectOrder.data_pedido} • {inspectOrder.status_descr}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setInspectOrder(null)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              {/* Cliente & Entrega */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-1.5 text-xs">
                <div className="font-extrabold text-slate-900 text-sm">
                  {inspectOrder.customer_name}
                </div>
                <div className="text-slate-600">
                  {formatPhone(inspectOrder.customer_phone)} •{' '}
                  <span className="uppercase font-bold">
                    {inspectOrder.meio_pagamento}
                  </span>
                  {inspectOrder.troco && ` (Troco p/ ${inspectOrder.troco})`}
                </div>
                <div className="text-slate-600">
                  {inspectOrder.endereco || 'Retirada no balcão'}
                  {inspectOrder.bairro ? ` — ${inspectOrder.bairro}` : ''}
                  {inspectOrder.complemento ? ` (${inspectOrder.complemento})` : ''}
                </div>
              </div>

              {/* Itens */}
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  Itens do Pedido
                </div>
                {Array.isArray(inspectOrder.items) && inspectOrder.items.length > 0 ? (
                  <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 overflow-hidden">
                    {inspectOrder.items.map((it, idx) => (
                      <div key={idx} className="p-3 text-xs space-y-1">
                        <div className="flex justify-between gap-2 font-bold text-slate-900">
                          <span>
                            {it.prd_qtd}x {it.prd_descr}
                          </span>
                          <span>{formatBRL(it.prd_valor * it.prd_qtd)}</span>
                        </div>
                        {it.adicionais && it.adicionais.length > 0 && (
                          <div className="pl-3 text-[11px] text-slate-500 space-y-0.5">
                            {it.adicionais.map((a, i) => (
                              <div key={i}>
                                + {a.adc_qtd}x {a.adc_descr} ({formatBRL(a.adc_valor)})
                              </div>
                            ))}
                          </div>
                        )}
                        {it.prd_obs && (
                          <div className="text-[11px] text-amber-700 italic">
                            Obs: {it.prd_obs}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Sem detalhamento de itens gravado neste pedido.
                  </p>
                )}
              </div>

              {/* Resumo Financeiro */}
              <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Subtotal Produtos</span>
                  <span>{formatBRL(inspectOrder.subtotal_cents)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Frete</span>
                  <span>
                    {inspectOrder.frete_cents > 0
                      ? formatBRL(inspectOrder.frete_cents)
                      : 'Grátis'}
                  </span>
                </div>
                {inspectOrder.desconto_cents > 0 && (
                  <div className="flex justify-between text-amber-300">
                    <span className="inline-flex items-center gap-1">
                      <Tag className="w-3 h-3" /> Desconto
                      {inspectOrder.cupom ? ` (${inspectOrder.cupom})` : ''}
                    </span>
                    <span>-{formatBRL(inspectOrder.desconto_cents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-extrabold pt-2 border-t border-white/15">
                  <span>Total</span>
                  <span className="text-emerald-400">
                    {formatBRL(inspectOrder.total_cents)}
                  </span>
                </div>
              </div>

              {/* Ações */}
              <div className="flex items-center justify-between gap-2 pt-1">
                {inspectOrder.rastreio ? (
                  <a
                    href={`/pedido/${inspectOrder.rastreio}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-[#bd1826] text-xs font-bold transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir Página de Rastreio
                  </a>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={() => setInspectOrder(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
