import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  DollarSign,
  ExternalLink,
  Pencil,
  Percent,
  Phone,
  Plus,
  Printer,
  QrCode,
  Search,
  Send,
  ShoppingBag,
  Store,
  Trash2,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { apiFetch, getStoredUser, Order } from '../lib/api'
import {
  buildHighResQrUrl,
  buildQrPlatesHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'
import { formatBRL } from '../lib/format'

interface Seller {
  vend_id: number
  vend_nome: string
  vend_whatsapp: string | null
  vend_ativo: number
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

function formatPhoneDisplay(raw: string | null | undefined): string {
  if (!raw || !raw.trim()) return 'Sem WhatsApp'
  return maskPhoneBR(raw) || raw
}

function onlyDigits(raw: string | null | undefined): string {
  return (raw || '').replace(/\D/g, '')
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'AT'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function extractOrderAttendant(o: Order): string {
  if (o.dados_entrega && typeof o.dados_entrega === 'object') {
    const d = o.dados_entrega as Record<string, unknown>
    if (typeof d.atendente === 'string' && d.atendente.trim()) {
      return d.atendente.trim().toLowerCase()
    }
  }
  if (o.nome_retirada && o.nome_retirada.includes('Atend:')) {
    return (o.nome_retirada.split('Atend:')[1] || '').trim().toLowerCase()
  }
  return ''
}

const AVATAR_GRADIENTS = [
  'from-slate-800 to-slate-950',
  'from-emerald-500 to-teal-600',
  'from-indigo-500 to-violet-600',
  'from-rose-500 to-orange-500',
  'from-sky-500 to-blue-600',
  'from-amber-500 to-orange-600',
]

function avatarColor(id: number): string {
  return AVATAR_GRADIENTS[Math.abs(id) % AVATAR_GRADIENTS.length]
}

export function SellersPage() {
  const qc = useQueryClient()
  const user = getStoredUser()
  const storeSigla = user?.store_sigla || 'fortal'
  const storeName = user?.store_name || 'Fortal Delivery'

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingSeller, setEditingSeller] = useState<Seller | null>(null)
  const [nome, setNome] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [commissionPct, setCommissionPct] = useState<number>(0)
  const [qrSeller, setQrSeller] = useState<Seller | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Seller | null>(null)
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)

  const notify = (msg: string, type: 'ok' | 'err' = 'ok') => setToast({ msg, type })

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQrSeller(null)
        setDeleteTarget(null)
        setDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const { data: sellers = [], isLoading } = useQuery({
    queryKey: ['admin-sellers'],
    queryFn: () => apiFetch<Seller[]>('/api/admin/sellers'),
  })

  // Connect live orders to compute real sales performance per attendant/seller!
  const { data: orders = [], refetch: refetchOrders } = useQuery({
    queryKey: ['admin-orders'],
    queryFn: () => apiFetch<Order[]>('/api/admin/orders'),
    refetchInterval: 10000,
  })

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel('fortal-live-sync')
    ch.onmessage = (ev) => {
      if (ev.data?.type === 'order-updated') {
        refetchOrders()
      }
    }
    return () => ch.close()
  }, [refetchOrders])

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/sellers', {
        method: 'POST',
        body: JSON.stringify({
          vend_nome: nome.trim(),
          vend_whatsapp: onlyDigits(whatsapp),
        }),
      }),
    onSuccess: () => {
      closeDrawer()
      qc.invalidateQueries({ queryKey: ['admin-sellers'] })
      notify('Atendente cadastrado na equipe!')
    },
    onError: (err: Error) => notify(err.message, 'err'),
  })

  const updateMut = useMutation({
    mutationFn: (payload: {
      id: number
      vend_nome: string
      vend_whatsapp: string
      vend_ativo: number
    }) =>
      apiFetch(`/api/admin/sellers/${payload.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          vend_nome: payload.vend_nome,
          vend_whatsapp: payload.vend_whatsapp,
          vend_ativo: payload.vend_ativo,
        }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-sellers'] })
      if (editingSeller && editingSeller.vend_id === vars.id) {
        closeDrawer()
        notify('Dados do atendente atualizados!')
      } else {
        notify(
          vars.vend_ativo === 1
            ? 'Atendente ativado para o Balcão!'
            : 'Atendente pausado.',
        )
      }
    },
    onError: (err: Error) => notify(err.message, 'err'),
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/sellers/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDeleteTarget(null)
      qc.invalidateQueries({ queryKey: ['admin-sellers'] })
      notify('Atendente removido da equipe.')
    },
    onError: (err: Error) => notify(err.message, 'err'),
  })

  const openCreateDrawer = () => {
    setEditingSeller(null)
    setNome('')
    setWhatsapp('')
    setDrawerOpen(true)
  }

  const openEditDrawer = (s: Seller) => {
    setEditingSeller(s)
    setNome(s.vend_nome)
    setWhatsapp(maskPhoneBR(s.vend_whatsapp || ''))
    setDrawerOpen(true)
  }

  const closeDrawer = () => {
    setDrawerOpen(false)
    setEditingSeller(null)
    setNome('')
    setWhatsapp('')
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!nome.trim()) return
    if (editingSeller) {
      updateMut.mutate({
        id: editingSeller.vend_id,
        vend_nome: nome.trim(),
        vend_whatsapp: onlyDigits(whatsapp),
        vend_ativo: editingSeller.vend_ativo,
      })
    } else {
      createMut.mutate()
    }
  }

  const sellerLink = (s: Seller) =>
    `${window.location.origin}/pedir/${storeSigla}?vendedor=${s.vend_id}`

  const qrImgUrl = (url: string, _size = 240) => buildHighResQrUrl(url)

  const copySellerLink = async (s: Seller) => {
    try {
      await navigator.clipboard.writeText(sellerLink(s))
      setCopiedId(s.vend_id)
      notify(`Link de ${s.vend_nome} copiado!`)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      notify('Não foi possível copiar o link.', 'err')
    }
  }

  const openWhatsAppChat = (s: Seller, sendKit = false) => {
    const digits = onlyDigits(s.vend_whatsapp)
    if (!digits) {
      notify('Este atendente não possui WhatsApp cadastrado.', 'err')
      return
    }
    const phone = digits.startsWith('55') ? digits : `55${digits}`
    const text = sendKit
      ? `Olá ${s.vend_nome}! Segue seu link exclusivo de vendas do cardápio ${storeName}:\n${sellerLink(s)}`
      : `Olá ${s.vend_nome}, tudo bem?`
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  const printSellerBadge = async (s: Seller) => {
    const brand = await getPrintStoreBrand()
    const link = sellerLink(s)
    const html = buildQrPlatesHtml({
      brand,
      docTitle: `Crachá QR — ${s.vend_nome}`,
      layout: 'single',
      items: [
        {
          badge: 'ATENDIMENTO EXCLUSIVO',
          title: s.vend_nome,
          subtitle: `Peça pelo cardápio digital com atendimento de ${s.vend_nome}`,
          highlightPill: formatPhoneDisplay(s.vend_whatsapp),
          url: link,
          urlDisplay: `pedir/${storeSigla}?vendedor=${s.vend_id}`,
          steps: [
            'Aponte a câmera',
            'Escolha seus itens',
            'Atendimento prioritário',
          ],
        },
      ],
    })
    openBrandedPrintWindow(html, 760, 900)
  }

  // Enrich sellers with real order performance metrics
  const enrichedSellers = useMemo(() => {
    const statsByName = new Map<string, { ordersCount: number; revenueCents: number }>()
    for (const o of orders) {
      if (o.status === 5) continue
      const att = extractOrderAttendant(o)
      if (!att) continue
      const prev = statsByName.get(att) || { ordersCount: 0, revenueCents: 0 }
      prev.ordersCount += 1
      prev.revenueCents += o.total_cents
      statsByName.set(att, prev)
    }

    return sellers
      .map((s) => {
        const key = s.vend_nome.trim().toLowerCase()
        const st = statsByName.get(key) || { ordersCount: 0, revenueCents: 0 }
        const avgTicketCents =
          st.ordersCount > 0 ? Math.round(st.revenueCents / st.ordersCount) : 0
        const commissionCents = Math.round((st.revenueCents * commissionPct) / 100)
        return {
          ...s,
          ordersCount: st.ordersCount,
          revenueCents: st.revenueCents,
          avgTicketCents,
          commissionCents,
        }
      })
      .sort((a, b) => b.revenueCents - a.revenueCents || a.vend_nome.localeCompare(b.vend_nome))
  }, [sellers, orders, commissionPct])

  const activeCount = enrichedSellers.filter((s) => s.vend_ativo === 1).length
  const totalTeamOrders = enrichedSellers.reduce((acc, s) => acc + s.ordersCount, 0)
  const totalTeamRevenue = enrichedSellers.reduce((acc, s) => acc + s.revenueCents, 0)
  const topSeller = enrichedSellers.find((s) => s.revenueCents > 0) || null
  const maxSellerRevenue = topSeller?.revenueCents || 1

  const filteredSellers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return enrichedSellers.filter((s) => {
      if (statusFilter === 'active' && s.vend_ativo !== 1) return false
      if (statusFilter === 'inactive' && s.vend_ativo === 1) return false
      if (!q) return true
      return (
        s.vend_nome.toLowerCase().includes(q) ||
        onlyDigits(s.vend_whatsapp).includes(q.replace(/\D/g, '') || q)
      )
    })
  }, [enrichedSellers, search, statusFilter])

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1520px] mx-auto space-y-6">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white border ${
            toast.type === 'ok'
              ? 'bg-slate-900 border-slate-700'
              : 'bg-rose-600 border-rose-500'
          }`}
        >
          {toast.type === 'ok' ? (
            <Check className="w-4 h-4 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4" />
          )}
          {toast.msg}
        </div>
      )}

      {/* Modern Team Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Equipe & Performance
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                {activeCount} ativo(s) no Balcão
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhe vendas por atendente em tempo real, simule comissões e compartilhe links exclusivos
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openCreateDrawer}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shadow-xs transition cursor-pointer self-start lg:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          Novo Atendente
        </button>
      </div>

      {/* Live Performance KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Equipe Ativa
            </span>
            <UserCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
            {activeCount}
            <span className="text-sm font-bold text-slate-400">/{sellers.length}</span>
          </div>
          <div className="text-xs text-slate-500 mt-1">disponíveis no Balcão</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Pedidos da Equipe
            </span>
            <ShoppingBag className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
            {totalTeamOrders}
          </div>
          <div className="text-xs text-slate-500 mt-1">lançados com atendente</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Vendido pela Equipe
            </span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 mt-1.5 tabular-nums">
            {formatBRL(totalTeamRevenue)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {commissionPct > 0
              ? `Comissões (${commissionPct}%): ${formatBRL(
                  Math.round((totalTeamRevenue * commissionPct) / 100),
                )}`
              : 'volume atribuído'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Destaque de Vendas
            </span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-extrabold text-slate-900 mt-1.5 truncate">
            {topSeller ? topSeller.vend_nome : 'Aguardando vendas'}
          </div>
          <div className="text-xs text-amber-700 font-bold mt-1">
            {topSeller
              ? `${topSeller.ordersCount} pedido(s) · ${formatBRL(topSeller.revenueCents)}`
              : 'Lance pedidos no Balcão'}
          </div>
        </div>
      </div>

      {/* Filter + Commission Simulator Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100">
            {(
              [
                { id: 'all', label: 'Todos', count: sellers.length },
                { id: 'active', label: 'Ativos', count: activeCount },
                { id: 'inactive', label: 'Pausados', count: sellers.length - activeCount },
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
                <span className="text-[10px] opacity-70 tabular-nums">({f.count})</span>
              </button>
            ))}
          </div>

          {/* Interactive Commission Simulator */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs">
            <Percent className="w-3.5 h-3.5 text-amber-600" />
            <span className="font-bold text-amber-900">Comissão:</span>
            {[0, 2, 5, 10].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setCommissionPct(pct)}
                className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold transition cursor-pointer ${
                  commissionPct === pct
                    ? 'bg-amber-500 text-white'
                    : 'text-amber-800 hover:bg-amber-200/60'
                }`}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-60">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar atendente ou WhatsApp..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium focus:outline-none focus:border-slate-400"
          />
        </div>
      </div>

      {/* Team Cards Grid */}
      {isLoading ? (
        <div className="py-16 text-center text-slate-400 text-sm">Carregando equipe...</div>
      ) : filteredSellers.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 py-16 px-6 text-center space-y-3">
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-700">
            {sellers.length === 0
              ? 'Nenhum atendente cadastrado ainda'
              : 'Nenhum atendente encontrado com este filtro'}
          </div>
          {sellers.length === 0 && (
            <button
              type="button"
              onClick={openCreateDrawer}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Cadastrar primeiro atendente
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSellers.map((s, idx) => {
            const isActive = s.vend_ativo === 1
            const barPct =
              s.revenueCents > 0
                ? Math.max(8, Math.round((s.revenueCents / maxSellerRevenue) * 100))
                : 0
            const isTop = idx === 0 && s.revenueCents > 0

            return (
              <div
                key={s.vend_id}
                className={`bg-white rounded-2xl border p-5 shadow-2xs hover:shadow-md transition flex flex-col justify-between gap-4 ${
                  !isActive
                    ? 'border-slate-200 opacity-75'
                    : isTop
                      ? 'border-amber-300 ring-1 ring-amber-200/70'
                      : 'border-slate-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${avatarColor(
                        s.vend_id,
                      )} text-white font-extrabold text-sm flex items-center justify-center shrink-0 relative`}
                    >
                      {getInitials(s.vend_nome)}
                      {isTop && (
                        <span
                          title="Top Vendedor"
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center justify-center shadow-sm"
                        >
                          1
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-slate-900 text-sm truncate">
                        {s.vend_nome}
                      </div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Phone className="w-3 h-3 text-slate-400" />
                        {formatPhoneDisplay(s.vend_whatsapp)}
                      </div>
                    </div>
                  </div>

                  {/* Modern 1-click Active Switch */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isActive}
                    title={isActive ? 'Pausar atendente' : 'Ativar atendente'}
                    onClick={() =>
                      updateMut.mutate({
                        id: s.vend_id,
                        vend_nome: s.vend_nome,
                        vend_whatsapp: onlyDigits(s.vend_whatsapp),
                        vend_ativo: isActive ? 0 : 1,
                      })
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                      isActive ? 'bg-emerald-500' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform mt-0.5 ${
                        isActive ? 'translate-x-5.5' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>

                {/* Real Performance Metrics Block */}
                <div className="rounded-xl bg-slate-50/90 border border-slate-100 p-3 space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Pedidos
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {s.ordersCount}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        Vendido
                      </div>
                      <div className="text-sm font-extrabold text-emerald-700 tabular-nums">
                        {formatBRL(s.revenueCents)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {commissionPct > 0 ? `Com. ${commissionPct}%` : 'Ticket'}
                      </div>
                      <div
                        className={`text-sm font-extrabold tabular-nums ${
                          commissionPct > 0 ? 'text-amber-700' : 'text-slate-700'
                        }`}
                      >
                        {formatBRL(
                          commissionPct > 0 ? s.commissionCents : s.avgTicketCents,
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200/70 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-500"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100">
                  <Link
                    to={`/admin/balcao?atendente=${encodeURIComponent(s.vend_nome)}`}
                    className="flex-1 py-2 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <Store className="w-3.5 h-3.5 text-emerald-400" />
                    Abrir Balcão
                  </Link>
                  <button
                    type="button"
                    onClick={() => copySellerLink(s)}
                    title="Copiar link exclusivo do atendente"
                    className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 transition cursor-pointer"
                  >
                    {copiedId === s.vend_id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openWhatsAppChat(s, true)}
                    title="Enviar link de vendas no WhatsApp"
                    className="p-2 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white transition cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrSeller(s)}
                    title="QR Code & Crachá"
                    className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditDrawer(s)}
                    title="Editar"
                    className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(s)}
                    title="Excluir"
                    className="p-2 rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-600 text-rose-600 hover:text-white transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Slide-Over Drawer: Novo / Editar Atendente */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
          onClick={closeDrawer}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    {editingSeller ? 'Editar Atendente' : 'Novo Atendente'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Aparece no modo Balcão e ganha link/QR exclusivo
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDrawer}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={onSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Nome Completo *
                </label>
                <input
                  required
                  autoFocus
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Maria Clara"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-semibold focus:outline-none focus:border-slate-400"
                />
                <div className="flex items-center gap-1.5 flex-wrap mt-2">
                  {['Balcão', 'Caixa', 'Salão', 'WhatsApp'].map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => {
                        const base = nome.split('•')[0].trim()
                        if (base) setNome(`${base} • ${role}`)
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-600 cursor-pointer"
                    >
                      + {role}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  WhatsApp
                </label>
                <input
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(maskPhoneBR(e.target.value))}
                  placeholder="(85) 99999-9999"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-semibold focus:outline-none focus:border-slate-400"
                />
              </div>

              {/* Live Digital Badge Preview */}
              <div className="rounded-2xl bg-slate-900 p-4 text-white space-y-3">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  Prévia do Crachá Digital
                </div>
                <div className="flex items-center gap-3 bg-white/10 rounded-xl p-3">
                  <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white font-extrabold text-sm flex items-center justify-center shrink-0">
                    {getInitials(nome || 'Novo Atendente')}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold truncate">
                      {nome.trim() || 'Novo Atendente'}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {whatsapp.trim() || '(85) 99999-9999'} · {storeName}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex gap-2">
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createMut.isPending || updateMut.isPending || !nome.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {editingSeller ? 'Salvar Alterações' : 'Cadastrar Atendente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal QR Code & Crachá */}
      {qrSeller && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900">
                Crachá — {qrSeller.vend_nome}
              </h3>
              <button
                type="button"
                onClick={() => setQrSeller(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 text-center space-y-4">
              <div className="inline-block p-3 rounded-2xl border-2 border-dashed border-slate-200 bg-white">
                <img
                  src={qrImgUrl(sellerLink(qrSeller))}
                  alt={qrSeller.vend_nome}
                  className="w-52 h-52 mx-auto rounded-xl"
                />
              </div>
              <div className="text-xs text-slate-500 break-all bg-slate-50 px-3 py-2 rounded-xl font-mono">
                {sellerLink(qrSeller)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => copySellerLink(qrSeller)}
                  className="py-2.5 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Copiar Link
                </button>
                <button
                  type="button"
                  onClick={() => printSellerBadge(qrSeller)}
                  className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir Crachá
                </button>
              </div>
              <a
                href={sellerLink(qrSeller)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
              >
                Abrir link do vendedor <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Modal Confirmar Exclusão */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Remover Atendente</h3>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-slate-600">
                Deseja realmente remover <b>{deleteTarget.vend_nome}</b> da equipe?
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
                  onClick={() => deleteMut.mutate(deleteTarget.vend_id)}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Sim, Remover
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
