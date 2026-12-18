import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Download,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Printer,
  Search,
  ShoppingBag,
  TableProperties,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { apiFetch } from '../lib/api'
import { formatBRL } from '../lib/format'
import {
  buildA4ReportHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'

interface Customer {
  id: number
  nome: string
  celular: string
  email: string
  bairro: string
  endereco: string
  numero: string
  complemento: string
  cep: string
  cidade: string
  estado: string
  total_pedidos: number
  total_gasto_cents: number
  ultima_compra: string
  pontos_fidelidade?: number
}

function maskPhoneBR(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits ? `(${digits}` : ''
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

function maskCep(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 5) return d
  return `${d.slice(0, 5)}-${d.slice(5)}`
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'CL'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

const GRADIENTS = [
  'from-sky-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-rose-500 to-orange-500',
  'from-indigo-500 to-violet-600',
  'from-amber-500 to-orange-600',
]

export function CustomersReportPage() {
  const qc = useQueryClient()

  const [search, setSearch] = useState('')
  const [bairroFilter, setBairroFilter] = useState('all')
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Customer | null>(null)
  const [nome, setNome] = useState('')
  const [celular, setCelular] = useState('')
  const [email, setEmail] = useState('')
  const [cep, setCep] = useState('')
  const [endereco, setEndereco] = useState('')
  const [numero, setNumero] = useState('')
  const [complemento, setComplemento] = useState('')
  const [bairro, setBairro] = useState('')
  const [cidade, setCidade] = useState('Fortaleza')
  const [estado, setEstado] = useState('CE')
  const [loadingCep, setLoadingCep] = useState(false)

  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)
  const notify = (msg: string, type: 'ok' | 'err' = 'ok') => setToast({ msg, type })

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ['report-customers'],
    queryFn: () => apiFetch<Customer[]>('/api/admin/reports/customers'),
  })

  const saveMut = useMutation({
    mutationFn: () => {
      const body = {
        nome: nome.trim(),
        celular,
        email: email.trim(),
        cep,
        endereco: endereco.trim(),
        numero: numero.trim(),
        complemento: complemento.trim(),
        bairro: bairro.trim(),
        cidade: cidade.trim(),
        estado: estado.trim().toUpperCase(),
      }
      if (editing) {
        return apiFetch(`/api/admin/reports/customers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        })
      }
      return apiFetch('/api/admin/reports/customers', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    },
    onSuccess: () => {
      setModalOpen(false)
      qc.invalidateQueries({ queryKey: ['report-customers'] })
      notify(editing ? 'Dados do cliente atualizados!' : 'Cliente cadastrado!')
    },
    onError: (err: Error) => notify(err.message, 'err'),
  })

  const openNew = () => {
    setEditing(null)
    setNome('')
    setCelular('')
    setEmail('')
    setCep('')
    setEndereco('')
    setNumero('')
    setComplemento('')
    setBairro('')
    setCidade('Fortaleza')
    setEstado('CE')
    setModalOpen(true)
  }

  const openEdit = (c: Customer) => {
    setEditing(c)
    setNome(c.nome)
    setCelular(maskPhoneBR(c.celular))
    setEmail(c.email || '')
    setCep(maskCep(c.cep || ''))
    setEndereco(c.endereco || '')
    setNumero(c.numero || '')
    setComplemento(c.complemento || '')
    setBairro(c.bairro || '')
    setCidade(c.cidade || 'Fortaleza')
    setEstado(c.estado || 'CE')
    setModalOpen(true)
  }

  const lookupCep = async (rawCep: string) => {
    const digits = rawCep.replace(/\D/g, '')
    if (digits.length !== 8) return
    setLoadingCep(true)
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
      const data = await res.json()
      if (!data.erro) {
        if (data.logradouro) setEndereco(data.logradouro)
        if (data.bairro) setBairro(data.bairro)
        if (data.localidade) setCidade(data.localidade)
        if (data.uf) setEstado(data.uf)
      }
    } catch {
      // ignore
    } finally {
      setLoadingCep(false)
    }
  }

  const bairrosList = useMemo(() => {
    const set = new Set<string>()
    for (const c of rows) {
      if (c.bairro.trim()) set.add(c.bairro.trim())
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [rows])

  const kpis = useMemo(() => {
    let recurring = 0
    let totalSpent = 0
    for (const c of rows) {
      if (c.total_pedidos >= 2) recurring++
      totalSpent += c.total_gasto_cents
    }
    return {
      total: rows.length,
      recurring,
      bairros: bairrosList.length,
      totalSpent,
    }
  }, [rows, bairrosList])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((c) => {
      if (bairroFilter !== 'all' && c.bairro !== bairroFilter) return false
      if (!q) return true
      return (
        c.nome.toLowerCase().includes(q) ||
        c.celular.includes(q.replace(/\D/g, '') || q) ||
        c.bairro.toLowerCase().includes(q) ||
        c.endereco.toLowerCase().includes(q) ||
        c.cidade.toLowerCase().includes(q)
      )
    })
  }, [rows, search, bairroFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(() => {
    const start = (safePage - 1) * pageSize
    return filtered.slice(start, start + pageSize)
  }, [filtered, safePage, pageSize])

  const exportCsv = () => {
    const headers = [
      'Nome',
      'Celular',
      'E-mail',
      'Endereço',
      'Número',
      'Bairro',
      'Cidade',
      'Pedidos',
      'Total Gasto (R$)',
      'Pontos Fidelidade',
      'Última Compra',
    ]
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`
    const money = (c: number) => (c / 100).toFixed(2).replace('.', ',')
    const lines = filtered.map((c) =>
      [
        c.nome,
        c.celular,
        c.email,
        c.endereco,
        c.numero,
        c.bairro,
        c.cidade,
        c.total_pedidos,
        money(c.total_gasto_cents),
        c.pontos_fidelidade ?? 0,
        c.ultima_compra || 'Sem pedidos',
      ]
        .map(esc)
        .join(';'),
    )
    const csv = '\uFEFF' + [headers.map(esc).join(';'), ...lines].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'meus-clientes.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportPdf = async () => {
    const brand = await getPrintStoreBrand()
    const totalPoints = filtered.reduce((s, c) => s + (c.pontos_fidelidade ?? 0), 0)
    const totalSpentFiltered = filtered.reduce((s, c) => s + c.total_gasto_cents, 0)
    const rowsHtml = filtered
      .map(
        (c) => `
      <tr>
        <td><b>${c.nome}</b></td>
        <td class="mono">${maskPhoneBR(c.celular) || '—'}</td>
        <td>${c.bairro || '—'}</td>
        <td class="mono">${c.total_pedidos}</td>
        <td class="mono"><b>${formatBRL(c.total_gasto_cents)}</b></td>
        <td class="mono">${c.pontos_fidelidade ?? 0} pts</td>
        <td class="mono">${c.ultima_compra || '—'}</td>
      </tr>
    `,
      )
      .join('')

    const html = buildA4ReportHtml({
      brand,
      docCategory: 'RELATÓRIO DE CLIENTES • PDF',
      docTitle: 'Base de Clientes & Fidelidade',
      docSubtitle:
        bairroFilter !== 'all'
          ? `Filtrado por bairro: ${bairroFilter}`
          : 'Relatório completo da carteira de clientes',
      metaPairs: [
        { label: 'Estabelecimento', value: brand.nome },
        { label: 'Clientes Listados', value: `${filtered.length}` },
        { label: 'Recorrentes (VIP)', value: `${filtered.filter((c) => c.total_pedidos >= 2).length}` },
      ],
      kpis: [
        { label: 'Clientes', value: String(filtered.length), accent: '#0f172a' },
        {
          label: 'Clientes VIP',
          value: String(filtered.filter((c) => c.total_pedidos >= 2).length),
          accent: '#ea580c',
        },
        { label: 'Total Consumido', value: formatBRL(totalSpentFiltered), accent: '#15803d' },
        { label: 'Pontos Ativos', value: `${totalPoints} pts`, accent: '#b45309' },
      ],
      tableHeadHtml:
        '<th>Cliente</th><th>Telefone</th><th>Bairro</th><th>Pedidos</th><th>Total Gasto</th><th>Pontos</th><th>Última Compra</th>',
      tableBodyHtml: rowsHtml,
      tableFootHtml: `<td colspan="3">TOTAL (${filtered.length} CLIENTE${filtered.length === 1 ? '' : 'S'})</td><td class="mono">${filtered.reduce((s, c) => s + c.total_pedidos, 0)}</td><td class="mono">${formatBRL(totalSpentFiltered)}</td><td class="mono">${totalPoints} pts</td><td></td>`,
    })
    openBrandedPrintWindow(html, 920, 760)
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!nome.trim()) return
    saveMut.mutate()
  }

  return (
    <div className="p-5 sm:p-6 max-w-[1360px] mx-auto space-y-6">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-xs font-bold text-white animate-[fadeIn_0.18s_ease-out] ${
            toast.type === 'ok' ? 'bg-emerald-600' : 'bg-rose-600'
          }`}
        >
          {toast.type === 'ok' ? (
            <Check className="w-4 h-4" />
          ) : (
            <AlertTriangle className="w-4 h-4" />
          )}
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="group flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/25">
            <Users className="w-6 h-6 anim-pop" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Meus Clientes
            </h1>
            <p className="text-xs text-slate-500">
              Total de <strong className="text-slate-700">{rows.length}</strong> clientes cadastrados na sua base
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportPdf}
            disabled={filtered.length === 0}
            className="group inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shadow-sm disabled:opacity-40 transition cursor-pointer"
          >
            <Printer className="w-4 h-4 anim-print" />
            Exportar PDF
          </button>

          <button
            type="button"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="group inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm disabled:opacity-40 transition cursor-pointer"
          >
            <Download className="w-4 h-4 anim-download" />
            Exportar Excel
          </button>

          <button
            type="button"
            onClick={openNew}
            className="group inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#bd1826] to-[#e87238] hover:brightness-105 text-white text-xs font-extrabold uppercase tracking-wide shadow-md shadow-rose-500/20 transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4 anim-pop" />
            Novo Cliente
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="group bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-3">
            <Users className="w-5 h-5 anim-pop" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Total na Base
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {kpis.total}
          </div>
        </div>

        <div className="group bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
            <Award className="w-5 h-5 anim-pop" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Recorrentes (2+)
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {kpis.recurring}
          </div>
        </div>

        <div className="group bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
            <MapPin className="w-5 h-5 anim-pin" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Bairros Atendidos
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-0.5">
            {kpis.bairros}
          </div>
        </div>

        <div className="group bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-4 text-white shadow-md hover:-translate-y-0.5 transition">
          <div className="w-10 h-10 rounded-xl bg-white/10 text-emerald-400 flex items-center justify-center mb-3">
            <DollarSign className="w-5 h-5 anim-coin" />
          </div>
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
            Receita da Base
          </div>
          <div className="text-2xl font-extrabold text-white mt-0.5">
            {formatBRL(kpis.totalSpent)}
          </div>
        </div>
      </div>

      {/* Container Principal */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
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
            </div>

            {bairrosList.length > 0 && (
              <select
                value={bairroFilter}
                onChange={(e) => {
                  setBairroFilter(e.target.value)
                  setPage(1)
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:border-sky-500"
              >
                <option value="all">Todos os bairros ({bairrosList.length})</option>
                {bairrosList.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Pesquisar nome, telefone, bairro..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-sky-500 outline-none text-xs"
              />
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                title="Tabela"
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-white text-sky-600 shadow-2xs'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <TableProperties className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                title="Cards"
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-white text-sky-600 shadow-2xs'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Lista */}
        {isLoading ? (
          <div className="p-12 text-center text-xs text-slate-400">
            Carregando base de clientes...
          </div>
        ) : paginated.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="w-9 h-9 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-600">
              Nenhum cliente encontrado
            </p>
          </div>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-5">Nome do Cliente</th>
                  <th className="py-3 px-3">Celular / WhatsApp</th>
                  <th className="py-3 px-3">Localização</th>
                  <th className="py-3 px-3">Compras</th>
                  <th className="py-3 px-3">Última Compra</th>
                  <th className="py-3 px-5 text-center">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginated.map((c) => {
                  const digits = c.celular.replace(/\D/g, '')
                  const grad = GRADIENTS[Math.abs(c.id) % GRADIENTS.length]
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-9 h-9 rounded-xl bg-gradient-to-br ${grad} text-white font-extrabold text-xs flex items-center justify-center shrink-0`}
                          >
                            {getInitials(c.nome)}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              {c.nome}
                              {c.total_pedidos >= 2 && (
                                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                                  VIP
                                </span>
                              )}
                              {(c.pontos_fidelidade ?? 0) > 0 && (
                                <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-yellow-50 text-yellow-800 border border-yellow-200">
                                  ⭐ {c.pontos_fidelidade} pts
                                </span>
                              )}
                            </div>
                            {c.email && (
                              <div className="text-[11px] text-slate-400">
                                {c.email}
                              </div>
                            )}
                          </div>
                        </div>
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
                            {maskPhoneBR(c.celular)}
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="text-xs font-bold text-slate-800">
                          {c.bairro || 'Sem bairro'}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                          {[c.endereco, c.numero, c.cidade].filter(Boolean).join(', ') ||
                            c.cidade}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="font-extrabold text-slate-900 text-xs">
                          {formatBRL(c.total_gasto_cents)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {c.total_pedidos}{' '}
                          {c.total_pedidos === 1 ? 'pedido' : 'pedidos'}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-500 whitespace-nowrap">
                        {c.ultima_compra || 'Sem pedidos'}
                      </td>
                      <td className="py-3.5 px-5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {digits && (
                            <a
                              href={`https://wa.me/55${digits}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Chamar no WhatsApp"
                              className="group p-2 rounded-xl bg-emerald-50 hover:bg-emerald-500 text-emerald-700 hover:text-white transition"
                            >
                              <MessageCircle className="w-4 h-4 anim-pop" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            title="Editar cliente"
                            className="group p-2 rounded-xl bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white transition cursor-pointer"
                          >
                            <Pencil className="w-4 h-4 anim-write" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {paginated.map((c) => {
              const digits = c.celular.replace(/\D/g, '')
              const grad = GRADIENTS[Math.abs(c.id) % GRADIENTS.length]
              return (
                <div
                  key={c.id}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col justify-between gap-3 hover:shadow-md transition"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${grad} text-white font-extrabold text-sm flex items-center justify-center shrink-0`}
                      >
                        {getInitials(c.nome)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 text-sm truncate">
                          {c.nome}
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400" />
                          {maskPhoneBR(c.celular) || '—'}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-emerald-600 shrink-0">
                      {formatBRL(c.total_gasto_cents)}
                    </span>
                  </div>

                  <div className="text-xs text-slate-500 bg-slate-50 rounded-xl p-2.5 border border-slate-100 space-y-0.5">
                    <div className="font-bold text-slate-700 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-rose-500" />
                      {c.bairro || 'Sem bairro'} — {c.cidade}
                    </div>
                    {c.endereco && (
                      <div className="text-[11px] truncate">
                        {[c.endereco, c.numero].filter(Boolean).join(', ')}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                    <span className="inline-flex items-center gap-1 text-slate-500 font-semibold">
                      <ShoppingBag className="w-3.5 h-3.5 text-slate-400" />
                      {c.total_pedidos} pedido(s)
                    </span>
                    <div className="flex items-center gap-1.5">
                      {digits && (
                        <a
                          href={`https://wa.me/55${digits}`}
                          target="_blank"
                          rel="noreferrer"
                          className="group p-2 rounded-xl bg-emerald-50 hover:bg-emerald-500 text-emerald-700 hover:text-white transition"
                        >
                          <MessageCircle className="w-3.5 h-3.5 anim-pop" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="group p-2 rounded-xl bg-sky-50 hover:bg-sky-600 text-sky-700 hover:text-white transition cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 anim-write" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Paginação */}
        <div className="p-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div>
            Mostrando{' '}
            <b>{filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}</b> até{' '}
            <b>{Math.min(safePage * pageSize, filtered.length)}</b> de{' '}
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
            <span className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold">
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

      {/* Modal Criar / Editar Cliente */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden animate-[fadeIn_0.15s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-sky-600 to-blue-600 px-6 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-2.5">
                <UserPlus className="w-5 h-5" />
                <div>
                  <h2 className="font-extrabold text-base leading-tight">
                    {editing ? 'Editar Dados do Cliente' : 'Novo Cliente'}
                  </h2>
                  <p className="text-xs text-white/80">
                    Informações de contato e endereço de entrega
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Nome do Cliente *
                  </label>
                  <input
                    required
                    autoFocus
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Nome completo"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Celular / WhatsApp *
                  </label>
                  <input
                    required
                    value={celular}
                    onChange={(e) => setCelular(maskPhoneBR(e.target.value))}
                    placeholder="(85) 99999-9999"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 grid grid-cols-12 gap-3">
                <div className="col-span-4">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    CEP {loadingCep && '...'}
                  </label>
                  <input
                    value={cep}
                    onChange={(e) => {
                      const v = maskCep(e.target.value)
                      setCep(v)
                      if (v.replace(/\D/g, '').length === 8) lookupCep(v)
                    }}
                    placeholder="60000-000"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>
                <div className="col-span-8">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Endereço / Rua
                  </label>
                  <input
                    value={endereco}
                    onChange={(e) => setEndereco(e.target.value)}
                    placeholder="Rua, Avenida..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                <div className="col-span-4">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Número
                  </label>
                  <input
                    value={numero}
                    onChange={(e) => setNumero(e.target.value)}
                    placeholder="123"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>
                <div className="col-span-8">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Complemento
                  </label>
                  <input
                    value={complemento}
                    onChange={(e) => setComplemento(e.target.value)}
                    placeholder="Apto, bloco, casa..."
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>

                <div className="col-span-5">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Bairro
                  </label>
                  <input
                    value={bairro}
                    onChange={(e) => setBairro(e.target.value)}
                    placeholder="Meireles"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>
                <div className="col-span-5">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Cidade
                  </label>
                  <input
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    UF
                  </label>
                  <input
                    maxLength={2}
                    value={estado}
                    onChange={(e) => setEstado(e.target.value.toUpperCase())}
                    className="w-full px-2.5 py-2.5 rounded-xl border border-slate-200 text-sm text-center font-bold uppercase outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saveMut.isPending}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 text-white text-xs font-extrabold uppercase shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {saveMut.isPending ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
