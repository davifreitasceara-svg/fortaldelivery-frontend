import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import L from 'leaflet'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ArrowUpRight,
  Award,
  Bike,
  Clock,
  CreditCard,
  Flame,
  Map as MapIcon,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Store,
  Target,
  Ticket,
  TrendingUp,
  UtensilsCrossed,
  Wallet,
} from 'lucide-react'
import { apiFetch, Driver, getStoredUser, Order } from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'

interface NeighborhoodRank {
  bairro_id: number | null
  bairro: string
  total_cents: number
  qtd: number
  lat: string | null
  lng: string | null
}

interface DashboardResponse {
  periodo: string
  updated_at: string
  store_city: string
  store_state: string
  summary: {
    today: { total_cents: number; qtd: number }
    month: { total_cents: number; qtd: number }
    ticket_medio_cents: number
    projecao_cents: number
  }
  evolution: Array<{ mes_ano: string; total_cents: number; qtd: number }>
  bairros: NeighborhoodRank[]
}

const PALETTE = [
  '#e11d48',
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#0ea5e9',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
]

function greetingByHour(): string {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

async function geocodeNominatim(
  q: string,
): Promise<{ lat: number; lng: number } | null> {
  try {
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`,
      { headers: { 'Accept-Language': 'pt-BR' } },
    )
    const data = await resp.json()
    if (Array.isArray(data) && data.length > 0) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) }
    }
    return null
  } catch {
    return null
  }
}

export function DashboardPage() {
  const user = getStoredUser()
  const [periodo, setPeriodo] = useState<'day' | 'week' | 'month' | 'year' | 'total'>(
    'month',
  )
  const [chartTab, setChartTab] = useState<
    'evolucao' | 'horarios' | 'canais' | 'pagamentos'
  >('evolucao')
  const [feedTab, setFeedTab] = useState<'pedidos' | 'equipe'>('pedidos')
  const [geoView, setGeoView] = useState<'split' | 'map'>('split')
  const [mappingStatus, setMappingStatus] = useState(false)
  const [customGoalCents, setCustomGoalCents] = useState<number>(() => {
    const saved = Number(localStorage.getItem('fortal_monthly_goal_cents') || '0')
    return Number.isFinite(saved) && saved > 0 ? saved : 0
  })
  const [editingGoal, setEditingGoal] = useState(false)
  const [goalDraft, setGoalDraft] = useState('')

  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layersRef = useRef<L.LayerGroup | null>(null)
  const circlesByBairroRef = useRef<Record<string, L.Circle>>({})

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-dashboard', periodo],
    queryFn: () =>
      apiFetch<DashboardResponse>(`/api/admin/dashboard?periodo=${periodo}`),
  })

  // Live operational pulse from orders & drivers
  const { data: orders = [], refetch: refetchOrders } = useQuery({
    queryKey: ['admin-orders'],
    queryFn: () => apiFetch<Order[]>('/api/admin/orders'),
    refetchInterval: 15000,
  })

  const { data: drivers = [] } = useQuery({
    queryKey: ['admin-drivers'],
    queryFn: () => apiFetch<Driver[]>('/api/admin/drivers'),
    refetchInterval: 20000,
  })

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return
    const map = L.map(mapContainerRef.current).setView([-3.7319, -38.5267], 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    layersRef.current = L.layerGroup().addTo(map)
    mapRef.current = map

    return () => {
      map.remove()
      mapRef.current = null
      layersRef.current = null
    }
  }, [data !== undefined])

  // Plot neighborhood circles
  useEffect(() => {
    if (!data || !mapRef.current || !layersRef.current) return
    let cancelled = false

    const plot = async () => {
      const map = mapRef.current!
      const group = layersRef.current!
      group.clearLayers()
      circlesByBairroRef.current = {}

      if (data.bairros.length === 0) return

      setMappingStatus(true)
      const maxVal = Math.max(1, data.bairros[0]?.total_cents || 1)

      for (let i = 0; i < data.bairros.length; i++) {
        if (cancelled) break
        const b = data.bairros[i]
        const color = PALETTE[i % PALETTE.length]
        let coord: { lat: number; lng: number } | null = null

        if (b.lat && b.lng && b.lat.trim() !== '' && b.lng.trim() !== '') {
          coord = { lat: parseFloat(b.lat), lng: parseFloat(b.lng) }
        } else if (b.bairro !== 'Sem bairro') {
          coord = await geocodeNominatim(
            `${b.bairro}, ${data.store_city} - ${data.store_state}, Brasil`,
          )
          if (coord && b.bairro_id) {
            apiFetch(`/api/admin/bairros/${b.bairro_id}/coords`, {
              method: 'PATCH',
              body: JSON.stringify({
                lat: String(coord.lat),
                lng: String(coord.lng),
              }),
            }).catch(() => {})
          }
          await new Promise((r) => setTimeout(r, 600))
        }

        if (coord && !cancelled) {
          const perc = b.total_cents / maxVal
          const radius = 360 + perc * 1050
          const circle = L.circle([coord.lat, coord.lng], {
            color,
            fillColor: color,
            fillOpacity: 0.45,
            weight: 2,
            radius,
          }).addTo(group)

          circle
            .bindTooltip(`#${i + 1}`, {
              permanent: true,
              direction: 'center',
              className: 'map-number-label',
            })
            .openTooltip()

          circle.bindPopup(`
            <div style="font-family: Inter, sans-serif; padding: 4px; min-width: 145px;">
              <div style="font-weight: 800; font-size: 13px; color: #0f172a; margin-bottom: 3px;">
                #${i + 1} ${b.bairro}
              </div>
              <div style="font-size: 12px; color: #475569;">
                Vendas: <b style="color: ${color};">${formatBRL(b.total_cents)}</b>
              </div>
              <div style="font-size: 12px; color: #475569;">
                Pedidos: <b>${b.qtd}</b>
              </div>
            </div>
          `)

          circlesByBairroRef.current[b.bairro] = circle
          if (i === 0) map.setView([coord.lat, coord.lng], 12)
        }
      }
      if (!cancelled) setMappingStatus(false)
    }

    plot()
    return () => {
      cancelled = true
    }
  }, [data])

  const focusBairroOnMap = (bairro: string) => {
    const circle = circlesByBairroRef.current[bairro]
    if (circle && mapRef.current) {
      mapRef.current.flyTo(circle.getLatLng(), 14, { duration: 0.55 })
      circle.openPopup()
    }
  }

  // Real-time operational analytics derived from live orders & fleet
  const liveInsights = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 5)
    const activeOrders = validOrders.filter(
      (o) => o.status !== 4 && o.status !== 6,
    )

    // Active salon tables
    const occupiedTables = new Set<string>()
    for (const o of activeOrders) {
      if (o.tipo_entrega === 'mesa') {
        const d = o.dados_entrega as Record<string, unknown> | null
        const m = d && typeof d.mesa === 'string' ? d.mesa.trim() : o.nome_retirada || 'mesa'
        occupiedTables.add(m)
      }
    }

    // Channel breakdown
    const channels = {
      delivery: { label: 'Delivery', count: 0, cents: 0, color: 'bg-rose-500' },
      balcao: { label: 'Balcão', count: 0, cents: 0, color: 'bg-emerald-500' },
      mesa: { label: 'Mesas / Salão', count: 0, cents: 0, color: 'bg-violet-500' },
    }
    const payments = new Map<string, { label: string; count: number; cents: number }>()
    const productMap = new Map<string, { name: string; qtd: number; cents: number }>()
    const attendantMap = new Map<string, { name: string; count: number; cents: number }>()
    const hourlyCounts = Array.from({ length: 24 }, (_, h) => ({
      hour: `${String(h).padStart(2, '0')}h`,
      qtd: 0,
      cents: 0,
    }))

    for (const o of validOrders) {
      // Hourly peak aggregation
      const parsedDate = new Date(o.data_pedido.replace(' ', 'T'))
      if (!Number.isNaN(parsedDate.getTime())) {
        const h = parsedDate.getHours()
        if (hourlyCounts[h]) {
          hourlyCounts[h].qtd += 1
          hourlyCounts[h].cents += o.total_cents
        }
      }

      // Attendant aggregation
      let attName = ''
      if (o.dados_entrega && typeof o.dados_entrega === 'object') {
        const d = o.dados_entrega as Record<string, unknown>
        if (typeof d.atendente === 'string' && d.atendente.trim()) {
          attName = d.atendente.trim()
        }
      }
      if (!attName && o.nome_retirada && o.nome_retirada.includes('Atend:')) {
        attName = (o.nome_retirada.split('Atend:')[1] || '').trim()
      }
      if (attName) {
        const prevAtt = attendantMap.get(attName.toLowerCase()) || {
          name: attName,
          count: 0,
          cents: 0,
        }
        prevAtt.count += 1
        prevAtt.cents += o.total_cents
        attendantMap.set(attName.toLowerCase(), prevAtt)
      }
      if (o.tipo_entrega === 'mesa') {
        channels.mesa.count++
        channels.mesa.cents += o.total_cents
      } else if (o.tipo_entrega === 'entrega') {
        channels.delivery.count++
        channels.delivery.cents += o.total_cents
      } else {
        channels.balcao.count++
        channels.balcao.cents += o.total_cents
      }

      const rawPay = (o.meio_pagamento || 'outro').toLowerCase()
      const payKey = rawPay.includes('pix')
        ? 'PIX'
        : rawPay.includes('cart') || rawPay.includes('créd') || rawPay.includes('déb')
          ? 'Cartão'
          : rawPay.includes('dinh')
            ? 'Dinheiro'
            : o.meio_pagamento || 'Outro'
      const prevPay = payments.get(payKey) || { label: payKey, count: 0, cents: 0 }
      prevPay.count++
      prevPay.cents += o.total_cents
      payments.set(payKey, prevPay)

      for (const it of o.items || []) {
        const prevProd = productMap.get(it.prd_descr) || {
          name: it.prd_descr,
          qtd: 0,
          cents: 0,
        }
        prevProd.qtd += it.prd_qtd
        prevProd.cents += it.prd_valor * it.prd_qtd
        productMap.set(it.prd_descr, prevProd)
      }
    }

    const totalChannelCount = Math.max(
      1,
      channels.delivery.count + channels.balcao.count + channels.mesa.count,
    )

    const topProducts = [...productMap.values()]
      .sort((a, b) => b.qtd - a.qtd || b.cents - a.cents)
      .slice(0, 5)

    const paymentList = [...payments.values()].sort((a, b) => b.cents - a.cents)

    const freeDrivers = drivers.filter((d) => {
      const st = (d.status || '').toUpperCase()
      return st !== 'INDISPONIVEL' && st !== 'DESATIVADO' && st !== 'SUSPENSO' && st !== 'EM VIAGEM'
    }).length
    const onRouteDrivers = drivers.filter(
      (d) => (d.status || '').toUpperCase() === 'EM VIAGEM' || (d.active_orders_count ?? 0) > 0,
    ).length

    const topAttendants = [...attendantMap.values()]
      .sort((a, b) => b.cents - a.cents)
      .slice(0, 5)

    const peakHour = hourlyCounts.reduce(
      (best, cur) => (cur.qtd > best.qtd ? cur : best),
      hourlyCounts[0],
    )
    const activeHours = hourlyCounts.filter((h, idx) => h.qtd > 0 || (idx >= 10 && idx <= 23))

    return {
      activeOrdersCount: activeOrders.length,
      occupiedTablesCount: occupiedTables.size,
      freeDrivers,
      onRouteDrivers,
      channels,
      totalChannelCount,
      topProducts,
      topAttendants,
      activeHours,
      peakHour,
      paymentList,
      recentOrders: orders.slice(0, 5),
    }
  }, [orders, drivers])

  const evolutionChartData = (data?.evolution ?? []).map((e) => ({
    mes_ano: e.mes_ano,
    valor: Number((e.total_cents / 100).toFixed(2)),
    qtd: e.qtd,
  }))

  const effectiveGoalCents =
    customGoalCents > 0 ? customGoalCents : data?.summary.projecao_cents || 0
  const projectionPct =
    data && effectiveGoalCents > 0
      ? Math.min(100, Math.round((data.summary.month.total_cents / effectiveGoalCents) * 100))
      : 0
  const remainingGoalCents = Math.max(
    0,
    effectiveGoalCents - (data?.summary.month.total_cents || 0),
  )

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1560px] mx-auto space-y-6">
      {/* Executive Dark Command Hero */}
      <div className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-900 text-white p-5 sm:p-6 shadow-lg border border-slate-800/80">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Central Executiva · {user?.store_name || 'Fortal Delivery'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {greetingByHour()}, {user?.username || 'gestor'}
            </h1>

            {/* Live Operational Pulse Links */}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <Link
                to="/admin/pedidos"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold transition"
              >
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>{liveInsights.activeOrdersCount} pedido(s) ativos</span>
              </Link>
              <Link
                to="/admin/entregadores"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold transition"
              >
                <Bike className="w-3.5 h-3.5 text-sky-400" />
                <span>
                  {liveInsights.freeDrivers} livres · {liveInsights.onRouteDrivers} em rota
                </span>
              </Link>
              <Link
                to="/admin/mesas"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold transition"
              >
                <UtensilsCrossed className="w-3.5 h-3.5 text-violet-400" />
                <span>{liveInsights.occupiedTablesCount} mesa(s) ocupadas</span>
              </Link>
            </div>
          </div>

          {/* Right Controls: Period + Quick Actions */}
          <div className="flex flex-col sm:items-end gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                to="/admin/balcao"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition"
              >
                <Plus className="w-3.5 h-3.5" /> Novo Balcão
              </Link>
              <Link
                to="/admin/pedidos"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition"
              >
                Painel de Pedidos <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  refetch()
                  refetchOrders()
                }}
                title="Sincronizar indicadores"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white transition cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/10 border border-white/10">
              {(
                [
                  { id: 'day', label: 'Hoje' },
                  { id: 'week', label: '7d' },
                  { id: 'month', label: 'Mês' },
                  { id: 'year', label: 'Ano' },
                  { id: 'total', label: 'Geral' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPeriodo(p.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    periodo === p.id
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {isLoading || !data ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-36 rounded-2xl bg-white border border-slate-200/70 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <>
          {/* Bento Row 1: Revenue Hero + 3 Smart Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4">
            {/* Hero Monthly Revenue + Projection Progress (5 cols) */}
            <div className="xl:col-span-5 bg-white rounded-3xl border border-slate-200/80 p-6 shadow-2xs flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Faturamento do Mês
                  </span>
                  <div className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums mt-1">
                    {formatBRL(data.summary.month.total_cents)}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-extrabold">
                  <TrendingUp className="w-3.5 h-3.5" />
                  {data.summary.month.qtd} ped.
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  {editingGoal ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        const cents = parseReaisToCents(goalDraft)
                        setCustomGoalCents(cents)
                        localStorage.setItem('fortal_monthly_goal_cents', String(cents))
                        setEditingGoal(false)
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <span className="text-slate-500 font-semibold">Meta R$</span>
                      <input
                        autoFocus
                        value={goalDraft}
                        onChange={(e) => setGoalDraft(e.target.value)}
                        placeholder="15000,00"
                        className="w-24 px-2 py-0.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-900"
                      />
                      <button
                        type="submit"
                        className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
                      >
                        OK
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setGoalDraft(
                          effectiveGoalCents > 0
                            ? (effectiveGoalCents / 100).toFixed(2).replace('.', ',')
                            : '',
                        )
                        setEditingGoal(true)
                      }}
                      className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-semibold transition cursor-pointer"
                      title="Clique para definir sua meta mensal"
                    >
                      <Target className="w-3.5 h-3.5 text-rose-500" />
                      {customGoalCents > 0 ? 'Meta do mês:' : 'Projeção:'}{' '}
                      <strong className="text-slate-800">{formatBRL(effectiveGoalCents)}</strong>
                      <Pencil className="w-3 h-3 text-slate-400" />
                    </button>
                  )}
                  <span className="font-extrabold text-slate-900 tabular-nums">
                    {projectionPct}%
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 via-orange-500 to-emerald-500 transition-all duration-700"
                    style={{ width: `${projectionPct}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-400 font-medium">
                  {effectiveGoalCents > 0 && remainingGoalCents === 0
                    ? 'Meta mensal atingida!'
                    : remainingGoalCents > 0
                      ? `Faltam ${formatBRL(remainingGoalCents)} para alcançar`
                      : 'Clique na meta para definir seu objetivo mensal'}
                </div>
              </div>
            </div>

            {/* Today Sales (2 cols -> 3 cols on xl) */}
            <div className="xl:col-span-2 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Hoje
                </span>
                <Wallet className="w-4 h-4 text-emerald-600" />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {formatBRL(data.summary.today.total_cents)}
                </div>
                <div className="text-xs font-semibold text-emerald-700 mt-1">
                  {data.summary.today.qtd} pedido(s)
                </div>
              </div>
            </div>

            {/* Average Ticket (2 cols) */}
            <div className="xl:col-span-2 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Ticket Médio
                </span>
                <Ticket className="w-4 h-4 text-amber-500" />
              </div>
              <div>
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums">
                  {formatBRL(data.summary.ticket_medio_cents)}
                </div>
                <div className="text-xs text-slate-500 mt-1">média por venda</div>
              </div>
            </div>

            {/* Live Channel Mix Mini-Bar (3 cols) */}
            <div className="xl:col-span-3 bg-white rounded-3xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Mix de Canais
                </span>
                <Store className="w-4 h-4 text-indigo-500" />
              </div>

              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                {(
                  [
                    liveInsights.channels.delivery,
                    liveInsights.channels.balcao,
                    liveInsights.channels.mesa,
                  ] as const
                ).map((ch) => {
                  const pct = (ch.count / liveInsights.totalChannelCount) * 100
                  return (
                    <div
                      key={ch.label}
                      className={`${ch.color} h-full transition-all duration-500`}
                      style={{ width: `${pct}%` }}
                      title={`${ch.label}: ${ch.count} pedidos`}
                    />
                  )
                })}
              </div>

              <div className="grid grid-cols-3 gap-1 text-[11px]">
                <div>
                  <div className="flex items-center gap-1 text-slate-500 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-rose-500" /> Deliv.
                  </div>
                  <div className="font-extrabold text-slate-900 tabular-nums">
                    {liveInsights.channels.delivery.count}
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-slate-500 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" /> Balcão
                  </div>
                  <div className="font-extrabold text-slate-900 tabular-nums">
                    {liveInsights.channels.balcao.count}
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-slate-500 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-violet-500" /> Mesas
                  </div>
                  <div className="font-extrabold text-slate-900 tabular-nums">
                    {liveInsights.channels.mesa.count}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Bento Row 2: Tabbed Analytics Studio (8 cols) + Top Products Leaderboard (4 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-8 bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
                  <Sparkles className="w-4 h-4 text-rose-600" />
                  Inteligência de Vendas
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 text-xs font-bold overflow-x-auto max-w-full">
                  {(
                    [
                      { id: 'evolucao', label: 'Evolução 12m' },
                      { id: 'horarios', label: 'Horários de Pico' },
                      { id: 'canais', label: 'Por Canal' },
                      { id: 'pagamentos', label: 'Pagamentos' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setChartTab(t.id)}
                      className={`px-3 py-1 rounded-lg transition cursor-pointer whitespace-nowrap ${
                        chartTab === t.id
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {chartTab === 'horarios' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>Distribuição de pedidos por hora do dia</span>
                    {liveInsights.peakHour && liveInsights.peakHour.qtd > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-extrabold">
                        Pico: {liveInsights.peakHour.hour} ({liveInsights.peakHour.qtd} ped.)
                      </span>
                    )}
                  </div>
                  <div className="h-[240px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={liveInsights.activeHours}
                        margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                        <XAxis
                          dataKey="hour"
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          formatter={(val: unknown) => [`${val} pedido(s)`, 'Volume']}
                          contentStyle={{
                            borderRadius: '12px',
                            backgroundColor: '#0f172a',
                            border: 'none',
                            color: '#fff',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="qtd" radius={[6, 6, 0, 0]}>
                          {liveInsights.activeHours.map((entry) => (
                            <Cell
                              key={entry.hour}
                              fill={
                                liveInsights.peakHour &&
                                entry.hour === liveInsights.peakHour.hour &&
                                entry.qtd > 0
                                  ? '#e11d48'
                                  : '#0f172a'
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {chartTab === 'evolucao' && (
                evolutionChartData.length === 0 ? (
                  <div className="h-[270px] flex items-center justify-center text-sm text-slate-400">
                    Ainda não há vendas registradas nos últimos 12 meses.
                  </div>
                ) : (
                  <div className="h-[270px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={evolutionChartData}
                        margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="dashSalesGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0f172a" stopOpacity={0.22} />
                            <stop offset="95%" stopColor="#0f172a" stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis
                          dataKey="mes_ano"
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(v) => `R$ ${v}`}
                        />
                        <Tooltip
                          formatter={(value: unknown) => [
                            `R$ ${Number(value).toLocaleString('pt-BR', {
                              minimumFractionDigits: 2,
                            })}`,
                            'Faturamento',
                          ]}
                          contentStyle={{
                            borderRadius: '14px',
                            backgroundColor: '#0f172a',
                            border: '1px solid #1e293b',
                            color: '#fff',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="valor"
                          stroke="#0f172a"
                          strokeWidth={2.5}
                          fill="url(#dashSalesGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )
              )}

              {chartTab === 'canais' && (
                <div className="space-y-4 py-2">
                  {(
                    [
                      liveInsights.channels.delivery,
                      liveInsights.channels.balcao,
                      liveInsights.channels.mesa,
                    ] as const
                  ).map((ch) => {
                    const pct = Math.round(
                      (ch.count / liveInsights.totalChannelCount) * 100,
                    )
                    return (
                      <div key={ch.label} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-extrabold text-slate-800">{ch.label}</span>
                          <span className="text-slate-500 font-semibold">
                            <strong className="text-slate-900">{formatBRL(ch.cents)}</strong> ·{' '}
                            {ch.count} pedido(s) ({pct}%)
                          </span>
                        </div>
                        <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${ch.color} transition-all duration-500`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {chartTab === 'pagamentos' && (
                <div className="space-y-4 py-2">
                  {liveInsights.paymentList.length === 0 ? (
                    <div className="h-[220px] flex items-center justify-center text-sm text-slate-400">
                      Sem pagamentos registrados ainda.
                    </div>
                  ) : (
                    liveInsights.paymentList.map((pm, idx) => {
                      const maxCents = Math.max(
                        1,
                        liveInsights.paymentList[0]?.cents || 1,
                      )
                      const pct = Math.round((pm.cents / maxCents) * 100)
                      return (
                        <div key={pm.label} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-800">
                              <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                              {pm.label}
                            </span>
                            <span className="text-slate-500 font-semibold">
                              <strong className="text-slate-900">
                                {formatBRL(pm.cents)}
                              </strong>{' '}
                              · {pm.count} pedido(s)
                            </span>
                          </div>
                          <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: PALETTE[idx % PALETTE.length],
                              }}
                            />
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              )}
            </div>

            {/* Top Selling Products Leaderboard (4 cols) */}
            <div className="xl:col-span-4 bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-6 flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
                  <ShoppingBag className="w-4 h-4 text-rose-600" />
                  Campeões de Venda
                </div>
                <Link
                  to="/admin/cardapio"
                  className="text-[11px] font-bold text-slate-500 hover:text-rose-600"
                >
                  Cardápio →
                </Link>
              </div>

              {liveInsights.topProducts.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  Sem itens vendidos ainda.
                </div>
              ) : (
                <div className="space-y-3.5 flex-1">
                  {liveInsights.topProducts.map((p, idx) => {
                    const maxQtd = Math.max(1, liveInsights.topProducts[0]?.qtd || 1)
                    const pct = Math.round((p.qtd / maxQtd) * 100)
                    return (
                      <div key={p.name} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[10px] font-extrabold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-slate-800 truncate">
                              {p.name}
                            </span>
                          </div>
                          <span className="font-extrabold text-slate-900 shrink-0 tabular-nums">
                            {p.qtd}x
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-rose-500"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-bold text-slate-500 tabular-nums">
                            {formatBRL(p.cents)}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Bento Row 3: Live Recent Orders Feed (5 cols) + Geographic Demand Map (7 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Live Activity Feed + Team Leaderboard Toggle */}
            <div className="xl:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-6 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setFeedTab('pedidos')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      feedTab === 'pedidos'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    Últimos Pedidos
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedTab('equipe')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg transition cursor-pointer ${
                      feedTab === 'equipe'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5 text-amber-500" />
                    Equipe
                  </button>
                </div>
                <Link
                  to={feedTab === 'pedidos' ? '/admin/pedidos' : '/admin/vendedores'}
                  className="text-[11px] font-bold text-rose-600 hover:underline"
                >
                  Ver todos →
                </Link>
              </div>

              {feedTab === 'equipe' ? (
                liveInsights.topAttendants.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                    Nenhuma venda atribuída a atendentes ainda.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {liveInsights.topAttendants.map((att, idx) => (
                      <div
                        key={att.name}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-lg text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                              idx === 0
                                ? 'bg-amber-400 text-slate-950'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {att.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {att.count} pedido(s) registrados
                            </div>
                          </div>
                        </div>
                        <div className="text-xs font-extrabold text-emerald-700 tabular-nums shrink-0">
                          {formatBRL(att.cents)}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : liveInsights.recentOrders.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                  Nenhum pedido recente.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {liveInsights.recentOrders.map((o) => {
                    const originLabel =
                      o.tipo_entrega === 'mesa'
                        ? 'Mesa'
                        : o.tipo_entrega === 'entrega'
                          ? 'Delivery'
                          : 'Balcão'
                    return (
                      <div
                        key={o.pedido_num}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-900">
                              #{o.pedido_sequencial}
                            </span>
                            <span className="text-xs font-bold text-slate-700 truncate">
                              {o.customer_name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                              {originLabel}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {o.data_pedido} · {o.status_descr}
                          </div>
                        </div>
                        <div className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                          {formatBRL(o.total_cents)}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Geographic Demand Card (Map + Clickable Top Neighborhoods) */}
            <div className="xl:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
                  <MapIcon className="w-4 h-4 text-rose-600" />
                  Demanda por Região
                  {mappingStatus && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">
                      Mapeando...
                    </span>
                  )}
                </div>
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setGeoView('split')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      geoView === 'split' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    Mapa + Top
                  </button>
                  <button
                    type="button"
                    onClick={() => setGeoView('map')}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${
                      geoView === 'map' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    Mapa Cheio
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 flex-1">
                <div
                  className={
                    geoView === 'map'
                      ? 'md:col-span-12 min-h-[290px]'
                      : 'md:col-span-7 min-h-[290px]'
                  }
                >
                  <div ref={mapContainerRef} className="w-full h-full min-h-[290px] z-0" />
                </div>

                {geoView === 'split' && (
                  <div className="md:col-span-5 border-t md:border-t-0 md:border-l border-slate-100 p-4 space-y-2 max-h-[300px] overflow-y-auto">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-1">
                      Bairros (clique p/ focar)
                    </div>
                    {data.bairros.length === 0 ? (
                      <div className="text-xs text-slate-400 py-8 text-center">
                        Sem entregas por bairro no período.
                      </div>
                    ) : (
                      data.bairros.slice(0, 8).map((b, idx) => (
                        <button
                          key={`${b.bairro}-${idx}`}
                          type="button"
                          onClick={() => focusBairroOnMap(b.bairro)}
                          className="w-full p-2 rounded-xl hover:bg-slate-50 flex items-center justify-between gap-2 text-left transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 truncate flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                {b.bairro}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {b.qtd} pedido(s)
                              </div>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                            {formatBRL(b.total_cents)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
