import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import L from 'leaflet'
import {
  Search,
  Printer,
  Volume2,
  VolumeX,
  List,
  ChefHat,
  Columns3,
  Store,
  UserCheck,
  AlertCircle,
  RefreshCw,
  DollarSign,
  Pencil,
  MessageCircle,
  Send,
  Bike,
  Gift,
  X,
  XCircle,
  MapPin,
  Map as MapIcon,
  Check,
  ExternalLink,
  Navigation,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Clock,
  Save,
  SlidersHorizontal,
  Play,
  Flame,
  Monitor,
  Phone,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { apiFetch, Driver, getStoredUser, Order, Product, SectorPrinter } from '../lib/api'
import { SecurityConfigDto } from '../components/SecurityPinModal'
import { formatBRL, parseReaisToCents } from '../lib/format'
import {
  buildThermalReceiptHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'
import {
  buildEscPosProductionTicket,
  buildEscPosReceipt,
  buildEscPosTableBill,
  connectQz,
  DEFAULT_RECEIPT_LAYOUT,
  printEscPosSilent,
  ReceiptLayoutConfig,
  splitProductionTickets,
} from '../lib/qzTray'

interface StatusOption {
  id: number
  status_descr: string
}

interface StoreFlags {
  status_alerta: number
  status_impressao: number
}

interface OrderExtended extends Order {
  valor_corrida_cents?: number
  customer_lat?: string
  customer_lng?: string
}

function playBeep() {
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 880
    gain.gain.value = 0.12
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    setTimeout(() => {
      osc.stop()
      ctx.close()
    }, 240)
  } catch {
    // ignore autoplay restriction
  }
}

async function geocodeAddress(q: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=1`,
      { headers: { 'Accept-Language': 'pt-BR' } },
    )
    const data = await r.json()
    if (Array.isArray(data) && data.length > 0) {
      return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) }
    }
    return null
  } catch {
    return null
  }
}

function cardStyleByStatus(status: number, tipoEntrega?: string): {
  border: string
  badge: string
  nextStatus?: { id: number; label: string; color: string }
} {
  const isMesa = tipoEntrega === 'mesa'
  const isBalcao = tipoEntrega === 'balcao'
  switch (status) {
    case 1:
      return {
        border: 'border-emerald-400 shadow-emerald-500/10',
        badge: 'bg-amber-100 text-amber-800',
        nextStatus: { id: 2, label: 'Aceitar', color: 'bg-sky-600 hover:bg-sky-700' },
      }
    case 2:
    case 8:
      return {
        border: 'border-sky-400 shadow-sky-500/10',
        badge: 'bg-sky-100 text-sky-800',
        nextStatus: isMesa
          ? { id: 12, label: 'Pronto p/ Mesa', color: 'bg-violet-600 hover:bg-violet-700' }
          : isBalcao
            ? { id: 12, label: 'Pronto p/ Retirada', color: 'bg-violet-600 hover:bg-violet-700' }
            : { id: 3, label: 'Despachar', color: 'bg-indigo-600 hover:bg-indigo-700' },
      }
    case 3:
    case 11:
      return {
        border: 'border-indigo-400 shadow-indigo-500/10',
        badge: 'bg-indigo-100 text-indigo-800',
        nextStatus: {
          id: 4,
          label: isMesa ? 'Servido' : isBalcao ? 'Retirado' : 'Concluir',
          color: 'bg-emerald-600 hover:bg-emerald-700',
        },
      }
    case 12:
      return {
        border: 'border-violet-400 shadow-violet-500/10',
        badge: 'bg-violet-100 text-violet-800',
        nextStatus: {
          id: 4,
          label: isMesa ? 'Servido' : 'Retirado',
          color: 'bg-emerald-600 hover:bg-emerald-700',
        },
      }
    case 4:
      return {
        border: 'border-slate-300',
        badge: 'bg-emerald-100 text-emerald-800',
      }
    case 5:
      return {
        border: 'border-rose-300 opacity-75',
        badge: 'bg-rose-100 text-rose-800',
      }
    default:
      return {
        border: 'border-slate-200',
        badge: 'bg-slate-100 text-slate-700',
      }
  }
}

function parseKitchenObs(
  obs: string | null | undefined,
  itemDescr = '',
): { choices: string[]; notes: string[] } {
  const choices: string[] = []
  const notes: string[] = []
  if (!obs || !obs.trim()) return { choices, notes }
  const segments = obs
    .split('|')
    .map((s) => s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}]/gu, '').trim())
    .filter(Boolean)

  for (const seg of segments) {
    if (/^obs\s*:/i.test(seg)) {
      const noteVal = seg.replace(/^obs\s*:/i, '').trim()
      if (noteVal) notes.push(noteVal)
      continue
    }
    const colonIdx = seg.indexOf(':')
    if (colonIdx > 0 && colonIdx < 52) {
      const label = seg.slice(0, colonIdx).trim()
      const val = seg.slice(colonIdx + 1).trim()
      if (!val) continue
      // Ignora "Tamanho: 400ml" quando "(400ml)" já está no nome do item
      if (/^tamanho$/i.test(label) && itemDescr.toLowerCase().includes(val.toLowerCase())) {
        continue
      }
      const parts = val
        .split(/\s*(?:,|\+)\s*/)
        .map((p) => p.trim())
        .filter(Boolean)
      choices.push(...parts)
    } else {
      notes.push(seg)
    }
  }
  return { choices, notes }
}

function getOrderScheduleLabel(order: OrderExtended): string | null {
  const d = order.dados_entrega as Record<string, unknown> | null
  if (!d) return null
  if (typeof d.agendamento_label === 'string' && d.agendamento_label.trim()) {
    return d.agendamento_label.trim()
  }
  const dt = typeof d.agendamento_data === 'string' ? d.agendamento_data.trim() : ''
  const hr = typeof d.agendamento_hora === 'string' ? d.agendamento_hora.trim() : ''
  if (dt && hr) return `${dt.split('-').reverse().join('/')} às ${hr}`
  return null
}

function getOrderScheduleInfo(order: OrderExtended): {
  isScheduled: boolean
  label: string
  diffMinutes: number | null
  urgency: 'overdue' | 'soon' | 'today' | 'future'
  countdownText: string
} {
  const d = order.dados_entrega as Record<string, unknown> | null
  const label = getOrderScheduleLabel(order) || ''
  const dt = d && typeof d.agendamento_data === 'string' ? d.agendamento_data.trim() : ''
  const hr = d && typeof d.agendamento_hora === 'string' ? d.agendamento_hora.trim() : ''
  const isScheduled = Boolean(d?.agendado || label || (dt && hr))
  if (!isScheduled) {
    return { isScheduled: false, label: '', diffMinutes: null, urgency: 'future', countdownText: '' }
  }
  let diffMinutes: number | null = null
  let urgency: 'overdue' | 'soon' | 'today' | 'future' = 'future'
  let countdownText = label
  if (dt && hr) {
    const target = new Date(`${dt}T${hr}:00`)
    if (!Number.isNaN(target.getTime())) {
      const now = new Date()
      diffMinutes = Math.round((target.getTime() - now.getTime()) / 60000)
      const sameDay =
        target.getFullYear() === now.getFullYear() &&
        target.getMonth() === now.getMonth() &&
        target.getDate() === now.getDate()
      if (diffMinutes <= 0) {
        urgency = 'overdue'
        const late = Math.abs(diffMinutes)
        countdownText = late <= 1 ? 'Horário chegou!' : `Atrasado ${late} min!`
      } else if (diffMinutes <= 60) {
        urgency = 'soon'
        countdownText = `Preparar em breve · faltam ${diffMinutes} min`
      } else if (sameDay) {
        urgency = 'today'
        const h = Math.floor(diffMinutes / 60)
        const m = diffMinutes % 60
        countdownText = `Hoje · em ${h}h${m > 0 ? ` ${m}m` : ''}`
      } else {
        urgency = 'future'
        const tomorrow = new Date(now)
        tomorrow.setDate(now.getDate() + 1)
        const isTomorrow =
          target.getFullYear() === tomorrow.getFullYear() &&
          target.getMonth() === tomorrow.getMonth() &&
          target.getDate() === tomorrow.getDate()
        const days = Math.max(1, Math.ceil(diffMinutes / 1440))
        countdownText = isTomorrow ? `Amanhã às ${hr}` : `Em ${days} dias · ${dt.split('-').reverse().slice(0, 2).join('/')} às ${hr}`
      }
    }
  }
  return { isScheduled: true, label: label || `${dt} ${hr}`, diffMinutes, urgency, countdownText }
}

function formatFullAddress(order: OrderExtended): string {
  if (order.tipo_entrega === 'mesa') {
    const d = order.dados_entrega as Record<string, unknown> | null
    const mesa = d && typeof d.mesa === 'string' && d.mesa.trim() ? d.mesa.trim() : ''
    return mesa ? `Mesa ${mesa} · Consumo no salão` : order.nome_retirada || 'Pedido na Mesa'
  }
  if (order.tipo_entrega !== 'entrega') {
    const d = order.dados_entrega as Record<string, unknown> | null
    const rNome = d && typeof d.retirada_nome === 'string' ? d.retirada_nome.trim() : ''
    const rTel = d && typeof d.retirada_telefone === 'string' ? d.retirada_telefone.trim() : ''
    if (rNome && rTel) return `Retirada no balcão · Retirar: ${rNome} (${rTel})`
    if (rNome) return `Retirada no balcão · Retirar: ${rNome}`
    if (order.nome_retirada && !order.nome_retirada.includes('Atend:')) {
      return `Retirada no balcão · Retirar: ${order.nome_retirada}`
    }
    return 'Retirada no balcão'
  }
  const d = order.dados_entrega
  if (!d) return 'Endereço não informado'
  return [d.endereco, d.numero, d.bairro, d.complemento].filter(Boolean).join(', ')
}

function getElapsedMinutes(dateStr: string): number {
  const parsed = new Date(dateStr.replace(' ', 'T'))
  if (Number.isNaN(parsed.getTime())) return 0
  return Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 60000))
}

function formatOrderDateTime(dateStr: string): string {
  if (!dateStr) return ''
  const parsed = new Date(dateStr.replace(' ', 'T'))
  if (Number.isNaN(parsed.getTime())) return dateStr
  const dd = String(parsed.getDate()).padStart(2, '0')
  const mm = String(parsed.getMonth() + 1).padStart(2, '0')
  const yyyy = parsed.getFullYear()
  const hh = String(parsed.getHours()).padStart(2, '0')
  const mi = String(parsed.getMinutes()).padStart(2, '0')
  return `${dd}/${mm}/${yyyy} · ${hh}:${mi}`
}

function getSlaBadge(mins: number, isFinished: boolean): {
  label: string
  cls: string
} {
  if (isFinished) {
    return { label: `${mins}m`, cls: 'bg-slate-100 text-slate-500' }
  }
  if (mins >= 30) {
    return {
      label: `${mins} min`,
      cls: 'bg-rose-100 text-rose-700 ring-1 ring-rose-300 animate-pulse',
    }
  }
  if (mins >= 15) {
    return {
      label: `${mins} min`,
      cls: 'bg-amber-100 text-amber-800',
    }
  }
  return {
    label: mins <= 1 ? 'agora' : `${mins} min`,
    cls: 'bg-emerald-50 text-emerald-700',
  }
}

function getOrderOrigin(order: OrderExtended): {
  isBalcao: boolean
  isMesa: boolean
  isTotem: boolean
  isIfood: boolean
  label: string
  attendant: string
} {
  let mesaNum = ''
  let attendant = ''
  let rawOrigem = ''
  if (order.dados_entrega && typeof order.dados_entrega === 'object') {
    const d = order.dados_entrega as Record<string, unknown>
    if (typeof d.mesa === 'string' && d.mesa.trim()) {
      mesaNum = d.mesa.trim()
    }
    if (typeof d.atendente === 'string' && d.atendente.trim()) {
      attendant = d.atendente.trim()
    }
    if (typeof d.origem === 'string' && d.origem.trim()) {
      rawOrigem = d.origem.trim().toLowerCase()
    }
  }
  const isMesa = order.tipo_entrega === 'mesa' || mesaNum.length > 0
  const isTotem = rawOrigem === 'totem'
  const isIfood =
    rawOrigem === 'ifood' || String(order.rastreio || '').toUpperCase().startsWith('IFOOD-')
  const isBalcao = order.tipo_entrega !== 'entrega'
  if (!attendant && order.nome_retirada && order.nome_retirada.includes('Atend:')) {
    attendant = order.nome_retirada.split('Atend:')[1]?.trim() || ''
  }
  return {
    isBalcao,
    isMesa,
    isTotem,
    isIfood,
    label: isIfood
      ? isBalcao
        ? 'iFood · Retirada'
        : 'iFood · Delivery'
      : isMesa
        ? mesaNum
          ? `Mesa ${mesaNum}`
          : 'Mesa'
        : isTotem
          ? 'Totem'
          : isBalcao
            ? 'Balcão'
            : 'Delivery',
    attendant,
  }
}

export function OrdersDashboard() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [dayScope, setDayScope] = useState<'today' | 'day' | 'week' | 'month'>('today')
  const [selectedDate, setSelectedDate] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  })
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  })
  const [seqResetDone, setSeqResetDone] = useState(false)
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'prep' | 'delivery' | 'ready' | 'canceled'>('all')
  const [originFilter, setOriginFilter] = useState<'all' | 'entrega' | 'balcao'>('all')
  const loggedUser = getStoredUser()
  const lockedKdsSector = (loggedUser?.kds_sector || '').trim()
  const lockedKdsCatIds = loggedUser?.kds_category_ids || []

  const [viewMode, setViewMode] = useState<'kanban' | 'kds' | 'list'>(
    lockedKdsSector ? 'kds' : 'kanban',
  )
  const [kdsSectorView, setKdsSectorView] = useState<'all' | 'cozinha' | 'bebidas'>(
    lockedKdsSector === 'cozinha' || lockedKdsSector === 'bebidas'
      ? lockedKdsSector
      : 'all',
  )
  const [kdsCompact, setKdsCompact] = useState<boolean>(() => {
    try {
      return localStorage.getItem('fortal_kds_compact') === '1'
    } catch {
      return false
    }
  })
  const [kdsToggledIds, setKdsToggledIds] = useState<Record<number, boolean>>({})
  const setKdsCompactMode = (compact: boolean) => {
    setKdsCompact(compact)
    setKdsToggledIds({})
    try {
      localStorage.setItem('fortal_kds_compact', compact ? '1' : '0')
    } catch {
      // ignore
    }
  }
  const [stationMenuOpen, setStationMenuOpen] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(new Date())
  const stationMenuRef = useRef<HTMLDivElement>(null)
  const [, setNowTick] = useState(0)
  const prevCountRef = useRef<number | null>(null)
  const seenOrderIdsRef = useRef<Set<number> | null>(null)
  const alertedScheduledIdsRef = useRef<Set<number>>(new Set())

  const [feeDrafts, setFeeDrafts] = useState<Record<number, string>>({})

  // Smart Dispatch Modal (selecionar motorista disponível antes de colocar Em Rota)
  const [dispatchModal, setDispatchModal] = useState<{
    order: OrderExtended
    targetStatus: number
  } | null>(null)
  const [dispatchDriverId, setDispatchDriverId] = useState<number | null>(null)
  const [dispatchRideFee, setDispatchRideFee] = useState('')
  const [dispatchCortesia, setDispatchCortesia] = useState(false)

  // Modals
  const [driverModalOrder, setDriverModalOrder] = useState<OrderExtended | null>(null)
  const [modalDriverId, setModalDriverId] = useState<string>('')
  const [modalRideFee, setModalRideFee] = useState<string>('')
  const [modalCortesia, setModalCortesia] = useState(false)

  const [couponModalOrder, setCouponModalOrder] = useState<OrderExtended | null>(null)
  const [couponCode, setCouponCode] = useState('')
  const [couponFeedback, setCouponFeedback] = useState('')

  const [detailModalOrder, setDetailModalOrder] = useState<OrderExtended | null>(null)
  const [cancelModalOrder, setCancelModalOrder] = useState<OrderExtended | null>(null)
  const [cancelReason, setCancelReason] = useState('Cliente desistiu')
  const [cancelCustomReason, setCancelCustomReason] = useState('')

  // Single-order Uber-style map modal
  const [mapModalOrder, setMapModalOrder] = useState<OrderExtended | null>(null)
  const [mapCoords, setMapCoords] = useState<{ lat: number; lng: number }>({
    lat: -3.7319,
    lng: -38.5267,
  })
  const [mapSaving, setMapSaving] = useState(false)
  const singleMapContainerRef = useRef<HTMLDivElement>(null)
  const singleMapRef = useRef<L.Map | null>(null)

  // All-orders overview map modal
  const [allMapOpen, setAllMapOpen] = useState(false)
  const allMapContainerRef = useRef<HTMLDivElement>(null)
  const allMapRef = useRef<L.Map | null>(null)

  const {
    data: orders = [],
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['admin-orders', dayScope, selectedDate, selectedMonth],
    queryFn: () => {
      const qs = new URLSearchParams({ scope: dayScope })
      if (dayScope === 'day' && selectedDate) qs.set('date', selectedDate)
      if (dayScope === 'month' && selectedMonth) qs.set('month', selectedMonth)
      return apiFetch<OrderExtended[]>(`/api/admin/orders?${qs.toString()}`)
    },
    refetchInterval: dayScope === 'today' ? 4000 : 30000,
    refetchOnWindowFocus: true,
  })

  // Sincronização instantânea quando chega pedido do Totem, Balcão, Mesa ou Cardápio Online
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel('fortal-live-sync')
    ch.onmessage = (ev) => {
      if (ev.data?.type === 'order-updated') {
        qc.invalidateQueries({ queryKey: ['admin-orders'] })
        qc.invalidateQueries({ queryKey: ['header-stats'] })
      }
    }
    return () => ch.close()
  }, [qc])

  const resetSeqMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/orders/reset-sequence', {
        method: 'POST',
      }),
    onSuccess: () => {
      setSeqResetDone(true)
      setTimeout(() => setSeqResetDone(false), 3000)
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
    },
  })

  const { data: drivers = [] } = useQuery({
    queryKey: ['admin-drivers'],
    queryFn: () => apiFetch<Driver[]>('/api/admin/drivers'),
  })

  const { data: statuses = [] } = useQuery({
    queryKey: ['admin-statuses'],
    queryFn: () => apiFetch<StatusOption[]>('/api/admin/statuses'),
  })

  const { data: flags } = useQuery({
    queryKey: ['admin-store-flags'],
    queryFn: () => apiFetch<StoreFlags>('/api/admin/store-flags'),
  })

  const { data: receiptLayout } = useQuery({
    queryKey: ['admin-receipt-layout'],
    queryFn: () => apiFetch<ReceiptLayoutConfig>('/api/admin/settings/receipt-layout'),
  })

  const { data: settingsData } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiFetch<{ printer?: string }>('/api/admin/settings'),
  })

  const { data: sectorPrinters = [] } = useQuery({
    queryKey: ['admin-sector-printers'],
    queryFn: () => apiFetch<SectorPrinter[]>('/api/admin/printers'),
    staleTime: 60_000,
  })

  const { data: catalogProducts = [] } = useQuery({
    queryKey: ['admin-products-cat-map'],
    queryFn: () => apiFetch<Product[]>('/api/admin/products'),
    staleTime: 120_000,
  })

  const productCatMap = useMemo(() => {
    const m = new Map<number, number>()
    for (const p of catalogProducts) {
      m.set(p.prd_id, p.prd_categoria)
    }
    return m
  }, [catalogProducts])

  useEffect(() => {
    const slaTimer = setInterval(() => setNowTick((n) => n + 1), 30000)
    return () => clearInterval(slaTimer)
  }, [])

  useEffect(() => {
    if (!isFetching) setLastSyncedAt(new Date())
  }, [isFetching, orders])

  useEffect(() => {
    if (!stationMenuOpen) return
    const handleClickOutside = (e: MouseEvent) => {
      if (stationMenuRef.current && !stationMenuRef.current.contains(e.target as Node)) {
        setStationMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [stationMenuOpen])

  useEffect(() => {
    if (seenOrderIdsRef.current === null) {
      if (!isLoading) {
        seenOrderIdsRef.current = new Set(orders.map((o) => o.pedido_num))
      }
      prevCountRef.current = orders.length
      return
    }
    const newlyArrived = orders.filter((o) => !seenOrderIdsRef.current!.has(o.pedido_num))
    for (const o of orders) {
      seenOrderIdsRef.current.add(o.pedido_num)
    }
    if (newlyArrived.length > 0) {
      if (flags?.status_alerta === 1) playBeep()
      const activeSectorPrinters = sectorPrinters.filter((sp) => sp.ativo)
      const hasAutoSectorPrinter = activeSectorPrinters.some((sp) => sp.auto_print)
      const shouldAutoPrint =
        dayScope === 'today' &&
        (activeSectorPrinters.length > 0
          ? hasAutoSectorPrinter
          : Boolean(receiptLayout?.auto_print_on_new_order))
      if (shouldAutoPrint) {
        newlyArrived
          .filter((o) => {
            if (o.status !== 1 && o.status !== 2) return false
            const info = getOrderScheduleInfo(o)
            // Não imprime automaticamente pedidos agendados para mais de 60 min no futuro
            if (info.isScheduled && info.diffMinutes !== null && info.diffMinutes > 60) {
              return false
            }
            return true
          })
          .forEach((o) => {
            void printReceipt(o, 'auto')
          })
      }
    }
    prevCountRef.current = orders.length
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, isLoading, dayScope, flags?.status_alerta, receiptLayout?.auto_print_on_new_order, sectorPrinters])

  // Alerta sonoro quando um pedido agendado entra na janela de <= 45 min antes do horário
  useEffect(() => {
    const dueSoon = orders.filter((o) => {
      if (o.status !== 1 && o.status !== 7) return false
      const info = getOrderScheduleInfo(o)
      return info.isScheduled && info.diffMinutes !== null && info.diffMinutes <= 45
    })
    let shouldBeep = false
    for (const o of dueSoon) {
      if (!alertedScheduledIdsRef.current.has(o.pedido_num)) {
        alertedScheduledIdsRef.current.add(o.pedido_num)
        shouldBeep = true
      }
    }
    if (shouldBeep && flags?.status_alerta === 1) {
      playBeep()
    }
  }, [orders, flags?.status_alerta])

  useEffect(() => {
    const map: Record<number, string> = {}
    orders.forEach((o) => {
      map[o.pedido_num] = (o.frete_cents / 100).toFixed(2).replace('.', ',')
    })
    setFeeDrafts(map)
  }, [orders])

  // Single-order draggable map lifecycle
  useEffect(() => {
    if (!mapModalOrder || !singleMapContainerRef.current) return
    let cancelled = false

    const init = async () => {
      let lat = -3.7319
      let lng = -38.5267
      if (mapModalOrder.customer_lat && mapModalOrder.customer_lng) {
        lat = parseFloat(mapModalOrder.customer_lat)
        lng = parseFloat(mapModalOrder.customer_lng)
      } else {
        const addr = `${formatFullAddress(mapModalOrder)}, Fortaleza, CE, Brasil`
        const geo = await geocodeAddress(addr)
        if (geo) {
          lat = geo.lat
          lng = geo.lng
        }
      }
      if (cancelled || !singleMapContainerRef.current) return
      setMapCoords({ lat, lng })

      const map = L.map(singleMapContainerRef.current).setView([lat, lng], 16)
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
      }).addTo(map)

      const pin = L.circleMarker([lat, lng], {
        radius: 11,
        color: '#e11d48',
        fillColor: '#f43f5e',
        fillOpacity: 0.85,
        weight: 3,
      }).addTo(map)

      map.on('move', () => {
        const c = map.getCenter()
        pin.setLatLng(c)
      })
      map.on('moveend', () => {
        const c = map.getCenter()
        setMapCoords({ lat: c.lat, lng: c.lng })
      })

      singleMapRef.current = map
    }

    init()
    return () => {
      cancelled = true
      if (singleMapRef.current) {
        singleMapRef.current.remove()
        singleMapRef.current = null
      }
    }
  }, [mapModalOrder])

  // All-orders overview map lifecycle
  useEffect(() => {
    if (!allMapOpen || !allMapContainerRef.current) return
    let cancelled = false
    const map = L.map(allMapContainerRef.current).setView([-3.7319, -38.5267], 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    allMapRef.current = map

    const plotAll = async () => {
      const deliveryOrders = orders.filter((o) => o.tipo_entrega === 'entrega')
      for (const o of deliveryOrders) {
        if (cancelled) break
        let lat: number | null = o.customer_lat ? parseFloat(o.customer_lat) : null
        let lng: number | null = o.customer_lng ? parseFloat(o.customer_lng) : null
        if (!lat || !lng) {
          const geo = await geocodeAddress(`${formatFullAddress(o)}, Fortaleza, CE, Brasil`)
          if (geo) {
            lat = geo.lat
            lng = geo.lng
          }
          await new Promise((r) => setTimeout(r, 500))
        }
        if (lat && lng && !cancelled) {
          const marker = L.circleMarker([lat, lng], {
            radius: 13,
            color: '#e11d48',
            fillColor: '#f97316',
            fillOpacity: 0.85,
            weight: 2,
          }).addTo(map)
          marker
            .bindTooltip(`#${o.pedido_sequencial}`, {
              permanent: true,
              direction: 'center',
              className: 'map-number-label',
            })
            .openTooltip()
          marker.bindPopup(
            `<b>Pedido #${o.pedido_sequencial} — ${o.customer_name}</b><br/>${formatFullAddress(o)}<br/><b>${formatBRL(o.total_cents)}</b> (${o.status_descr})`,
          )
        }
      }
    }
    plotAll()

    return () => {
      cancelled = true
      map.remove()
      allMapRef.current = null
    }
  }, [allMapOpen, orders])

  const flagMut = useMutation({
    mutationFn: (payload: Partial<StoreFlags>) =>
      apiFetch('/api/admin/store-flags', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-store-flags'] }),
  })

  const availableDrivers = drivers
    .filter((d) => {
      const blocked = ['INDISPONIVEL', 'SUSPENSO', 'DESATIVADO'].includes(d.status)
      if (blocked) return false
      const activeOrders = d.active_orders_count ?? 0
      const cap = d.capacidade_bag ?? 3
      return activeOrders < cap
    })
    .sort((a, b) => (a.active_orders_count ?? 0) - (b.active_orders_count ?? 0))

  const { data: securityCfg } = useQuery({
    queryKey: ['admin-security'],
    queryFn: () => apiFetch<SecurityConfigDto>('/api/admin/security'),
    refetchOnMount: 'always',
  })
  const [cancelSecurityPin, setCancelSecurityPin] = useState('')
  const [cancelPinError, setCancelPinError] = useState('')

  const statusMut = useMutation({
    mutationFn: ({
      pedido_num,
      status,
      entregador_id,
      valor_corrida_cents,
      motivo,
      security_pin,
    }: {
      pedido_num: number
      status: number
      entregador_id?: number
      valor_corrida_cents?: number
      motivo?: string
      security_pin?: string
    }) =>
      apiFetch(`/api/admin/orders/${pedido_num}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(entregador_id !== undefined ? { entregador_id } : {}),
          ...(valor_corrida_cents !== undefined ? { valor_corrida_cents } : {}),
          ...(motivo !== undefined ? { motivo } : {}),
          ...(security_pin !== undefined ? { security_pin } : {}),
        }),
      }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: ['admin-orders'] })
      const prevOrders = qc.getQueriesData<OrderExtended[]>({ queryKey: ['admin-orders'] })
      qc.setQueriesData<OrderExtended[]>({ queryKey: ['admin-orders'] }, (old) => {
        if (!Array.isArray(old)) return old
        return old.map((o) =>
          o.pedido_num === vars.pedido_num
            ? {
                ...o,
                status: vars.status,
                ...(vars.entregador_id !== undefined ? { entregador_id: vars.entregador_id } : {}),
              }
            : o,
        )
      })
      if (vars.status !== 5) {
        setDispatchModal(null)
        setDispatchDriverId(null)
        setDispatchRideFee('')
        setDispatchCortesia(false)
      }
      return { prevOrders }
    },
    onSuccess: () => {
      setDispatchModal(null)
      setDispatchDriverId(null)
      setDispatchRideFee('')
      setDispatchCortesia(false)
      setCancelModalOrder(null)
      setCancelCustomReason('')
      setCancelSecurityPin('')
      setCancelPinError('')
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      qc.invalidateQueries({ queryKey: ['header-stats'] })
      qc.invalidateQueries({ queryKey: ['admin-drivers'] })
      qc.invalidateQueries({ queryKey: ['admin-drivers-all'] })
      try {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'order-updated' })
        ch.close()
      } catch {
        // ignore if unsupported
      }
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prevOrders) {
        for (const [key, data] of ctx.prevOrders) {
          qc.setQueryData(key, data)
        }
      }
      setCancelPinError(err instanceof Error ? err.message : 'Erro ao atualizar pedido')
    },
  })

  const openCancelModal = (order: OrderExtended) => {
    setCancelReason('Cliente desistiu')
    setCancelCustomReason('')
    setCancelModalOrder(order)
  }

  const handleStatusChange = (order: OrderExtended, nextStatus: number) => {
    if (nextStatus === 5) {
      openCancelModal(order)
      return
    }
    const isGoingToRoute = nextStatus === 3 || nextStatus === 11
    if (isGoingToRoute && order.tipo_entrega === 'entrega' && !order.entregador_id) {
      setDispatchDriverId(availableDrivers[0]?.id ?? null)
      setDispatchRideFee(
        order.frete_cents > 0
          ? (order.frete_cents / 100).toFixed(2).replace('.', ',')
          : '',
      )
      setDispatchCortesia(order.frete_cents === 0)
      setDispatchModal({ order, targetStatus: nextStatus })
      return
    }
    statusMut.mutate({ pedido_num: order.pedido_num, status: nextStatus })
  }

  const feeMut = useMutation({
    mutationFn: ({
      pedido_num,
      frete_cents,
    }: {
      pedido_num: number
      frete_cents: number
    }) =>
      apiFetch(`/api/admin/orders/${pedido_num}/fee`, {
        method: 'PATCH',
        body: JSON.stringify({ frete_cents }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      qc.invalidateQueries({ queryKey: ['header-stats'] })
    },
  })

  const logisticsMut = useMutation({
    mutationFn: ({
      pedido_num,
      entregador_id,
      valor_corrida_cents,
    }: {
      pedido_num: number
      entregador_id: number
      valor_corrida_cents: number
    }) =>
      apiFetch(`/api/admin/orders/${pedido_num}/logistics`, {
        method: 'PATCH',
        body: JSON.stringify({ entregador_id, valor_corrida_cents }),
      }),
    onSuccess: () => {
      setDriverModalOrder(null)
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
    },
  })

  const couponMut = useMutation({
    mutationFn: ({ pedido_num, cupom }: { pedido_num: number; cupom: string }) =>
      apiFetch(`/api/admin/orders/${pedido_num}/coupon`, {
        method: 'PATCH',
        body: JSON.stringify({ cupom }),
      }),
    onSuccess: () => {
      setCouponModalOrder(null)
      setCouponCode('')
      setCouponFeedback('')
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      qc.invalidateQueries({ queryKey: ['header-stats'] })
    },
    onError: (err) => {
      setCouponFeedback(err instanceof Error ? err.message : 'Cupom inválido')
    },
  })

  const saveAdjustedCoords = async () => {
    if (!mapModalOrder) return
    setMapSaving(true)
    try {
      await apiFetch(`/api/admin/users/${mapModalOrder.user_id}/coords`, {
        method: 'PATCH',
        body: JSON.stringify({
          lat: String(mapCoords.lat),
          lng: String(mapCoords.lng),
        }),
      })
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      setMapModalOrder(null)
    } finally {
      setMapSaving(false)
    }
  }

  const counts = {
    all: orders.filter((o) => o.status !== 5).length,
    new: orders.filter((o) => o.status === 1 || o.status === 7).length,
    prep: orders.filter((o) => o.status === 2 || o.status === 8).length,
    delivery: orders.filter((o) => o.status === 3 || o.status === 11).length,
    ready: orders.filter((o) => o.status === 12 || o.status === 4).length,
    canceled: orders.filter((o) => o.status === 5).length,
  }

  const filtered = orders.filter((o) => {
    if (originFilter === 'entrega' && o.tipo_entrega !== 'entrega') return false
    if (originFilter === 'balcao' && o.tipo_entrega === 'entrega') return false

    if (viewMode !== 'kanban') {
      if (statusFilter === 'all' && o.status === 5) return false
      if (statusFilter === 'new' && o.status !== 1 && o.status !== 7) return false
      if (statusFilter === 'prep' && o.status !== 2 && o.status !== 8) return false
      if (statusFilter === 'delivery' && o.status !== 3 && o.status !== 11) return false
      if (statusFilter === 'ready' && o.status !== 12 && o.status !== 4) return false
      if (statusFilter === 'canceled' && o.status !== 5) return false
    }

    const normSearch = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    const terms = normSearch(search.trim())
      .split(/\s+/)
      .filter(Boolean)
    if (terms.length === 0) return true

    const d = o.dados_entrega as Record<string, unknown> | null
    const haystack = normSearch(
      [
        `#${o.pedido_sequencial}`,
        String(o.pedido_sequencial),
        o.customer_name || '',
        o.customer_phone || '',
        o.nome_retirada || '',
        o.meio_pagamento || '',
        o.driver_name || '',
        o.tipo_entrega || '',
        d ? Object.values(d).filter((v) => typeof v === 'string').join(' ') : '',
        ...(o.items || []).flatMap((i) => [
          i.prd_descr || '',
          i.prd_obs || '',
          ...(i.adicionais || []).map((a) => a.adc_descr || ''),
        ]),
      ].join(' '),
    )
    return terms.every((t) => haystack.includes(t))
  })

  // Keep drawer synced with latest order state
  const activeDrawerOrder = detailModalOrder
    ? orders.find((o) => o.pedido_num === detailModalOrder.pedido_num) || detailModalOrder
    : null

  const openDriverModal = (order: OrderExtended) => {
    setDriverModalOrder(order)
    setModalDriverId(order.entregador_id ? String(order.entregador_id) : '')
    const currentFee = order.valor_corrida_cents ?? 0
    setModalCortesia(order.entregador_id !== null && currentFee === 0)
    setModalRideFee(
      currentFee > 0 ? (currentFee / 100).toFixed(2).replace('.', ',') : '',
    )
  }

  const getOrderCoords = (order: OrderExtended): { lat: string; lng: string } | null => {
    const d = (order.dados_entrega || {}) as Record<string, string | boolean | undefined>
    const lat = (typeof d.lat === 'string' && d.lat.trim()) || (order.customer_lat || '').trim()
    const lng = (typeof d.lng === 'string' && d.lng.trim()) || (order.customer_lng || '').trim()
    if (lat && lng) return { lat, lng }
    return null
  }

  const sendRouteToDriverWhatsApp = (order: OrderExtended) => {
    const coords = getOrderCoords(order)
    const addr = formatFullAddress(order)
    const mapsLink = coords
      ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`
    const wazeLink = coords
      ? `https://waze.com/ul?ll=${coords.lat},${coords.lng}&navigate=yes`
      : ''

    const driverObj = drivers.find((d) => d.id === order.entregador_id)
    const driverPhone = (driverObj?.celular || '').replace(/\D/g, '')

    const lines = [
      `🛵 *ENTREGA — PEDIDO #${order.pedido_sequencial}*`,
      `👤 Cliente: *${order.customer_name}*`,
      order.customer_phone ? `📞 Tel: ${order.customer_phone}` : '',
      `📍 Endereço: ${addr}`,
      `💳 Pagamento: *${order.meio_pagamento.toUpperCase()}* — Total: *${formatBRL(order.total_cents)}*`,
      order.troco ? `💵 Troco para: ${order.troco}` : '',
      '',
      `🗺️ *Abrir no Google Maps:* ${mapsLink}`,
      wazeLink ? `🚗 *Abrir no Waze:* ${wazeLink}` : '',
    ].filter(Boolean)

    const base = driverPhone ? `https://wa.me/55${driverPhone}` : 'https://wa.me/'
    window.open(`${base}?text=${encodeURIComponent(lines.join('\n'))}`, '_blank')
  }

  const sendWhatsAppSummary = (order: OrderExtended) => {
    const phone = order.customer_phone.replace(/\D/g, '')
    if (!phone) return
    const lines = [
      `✅ *PEDIDO #${order.pedido_sequencial}*`,
      `Olá, ${order.customer_name}!`,
      '',
      ...(order.items || []).map(
        (i) => `▪️ ${i.prd_qtd}x ${i.prd_descr} — ${formatBRL(i.prd_valor * i.prd_qtd)}`,
      ),
      '',
      `Entrega: ${order.frete_cents === 0 ? 'GRÁTIS' : formatBRL(order.frete_cents)}`,
      `*TOTAL: ${formatBRL(order.total_cents)}* (${order.meio_pagamento.toUpperCase()})`,
      order.rastreio
        ? `\nAcompanhe em tempo real: ${window.location.origin}/pedido/${order.rastreio}`
        : '',
    ]
    window.open(
      `https://wa.me/55${phone}?text=${encodeURIComponent(lines.join('\n'))}`,
      '_blank',
    )
  }

  const printReceipt = async (order: OrderExtended, trigger: 'manual' | 'auto' = 'manual') => {
    const brand = await getPrintStoreBrand()
    const fullStoreAddr = [brand.endereco, brand.numero, brand.bairro]
      .filter(Boolean)
      .join(', ')
    const freshLayout = await apiFetch<ReceiptLayoutConfig>('/api/admin/settings/receipt-layout').catch(
      () => receiptLayout,
    )
    const layoutCfg: ReceiptLayoutConfig = {
      ...DEFAULT_RECEIPT_LAYOUT,
      ...(freshLayout || {}),
    }
    const renderItemsHtml = (itemsList: OrderExtended['items'], showPrice: boolean) =>
      (itemsList || [])
        .map(
          (i) =>
            `<div class="item-row">
              <div class="item-left"><span class="item-qty">${i.prd_qtd}x</span><b>${i.prd_descr}</b></div>
              ${showPrice ? `<div class="item-price">${formatBRL(i.prd_valor * i.prd_qtd)}</div>` : ''}
            </div>` +
            (i.adicionais || [])
              .map(
                (a) =>
                  `<div class="item-addon">+ ${a.adc_descr}${showPrice ? ` (${formatBRL(a.adc_valor)})` : ''}</div>`,
              )
              .join('') +
            (layoutCfg.show_item_obs && i.prd_obs ? `<div class="item-obs">Obs: ${i.prd_obs}</div>` : ''),
        )
        .join('')

    const schedLabel = getOrderScheduleLabel(order)
    const baseBadge =
      order.tipo_entrega === 'mesa'
        ? 'CONSUMO NA MESA'
        : order.tipo_entrega === 'balcao'
          ? 'RETIRADA NO BALCÃO'
          : 'DELIVERY'
    const badgeText = schedLabel ? `${baseBadge} · AGENDADO ${schedLabel}` : baseBadge

    const subtotalCents = Math.max(
      0,
      order.total_cents - order.frete_cents + order.desconto_cents,
    )

    const allActiveSectorPrinters = sectorPrinters.filter((sp) => sp.ativo)
    const activePrinters =
      trigger === 'auto'
        ? allActiveSectorPrinters.filter((sp) => sp.auto_print)
        : allActiveSectorPrinters

    // Em modo automático, se houver impressoras cadastradas mas nenhuma marcada como Automática, não imprime nada
    if (trigger === 'auto' && allActiveSectorPrinters.length > 0 && activePrinters.length === 0) {
      return
    }

    // 1) Tenta impressão térmica silenciosa via QZ Tray (ESC/POS) primeiro!
    const isMesaOrder = order.tipo_entrega === 'mesa'
    const mesaLabel =
      (order.dados_entrega as Record<string, string> | null)?.mesa
        ? `Mesa ${(order.dados_entrega as Record<string, string>).mesa}`
        : order.customer_name || `Mesa #${order.pedido_sequencial}`

    const buildMainLines = (widthMm: number, sectorName?: string) => {
      if (isMesaOrder) {
        return buildEscPosTableBill({
          storeName: brand.nome,
          storeAddress: fullStoreAddr || undefined,
          storePhone: brand.whatsapp || undefined,
          storeDoc: brand.doc || undefined,
          attendantName: 'Caixa',
          tableName: mesaLabel,
          dateText: order.data_pedido,
          items: order.items,
          subtotalCents,
          totalCents: order.total_cents,
          paymentMethod: order.meio_pagamento,
          widthMm,
          layout: { ...layoutCfg, paper_width_mm: widthMm },
        })
      }
      return buildEscPosReceipt({
        storeName: brand.nome,
        storeAddress: fullStoreAddr || undefined,
        storePhone: brand.whatsapp || undefined,
        storeDoc: brand.doc || undefined,
        attendantName: 'Caixa',
        sectorName,
        orderNumber: order.pedido_sequencial,
        badgeText,
        dateText: order.data_pedido,
        customerName: order.customer_name,
        customerPhone: order.customer_phone || undefined,
        addressText: formatFullAddress(order),
        items: order.items,
        showPrices: true,
        subtotalCents,
        freteCents: order.frete_cents,
        descontoCents: order.desconto_cents,
        cupom: order.cupom,
        totalCents: order.total_cents,
        paymentMethod: order.meio_pagamento,
        footerNote: layoutCfg.footer_message || 'Obrigado pela preferência!',
        widthMm,
        openDrawer: layoutCfg.open_drawer,
        layout: { ...layoutCfg, paper_width_mm: widthMm },
      })
    }

    try {
      await connectQz()
      if (activePrinters.length === 0) {
        const w = layoutCfg.paper_width_mm || 80
        const lines = buildMainLines(w)
        await printEscPosSilent(settingsData?.printer || null, lines, 1, {
          logoUrl: brand.logo,
          showLogo: layoutCfg.show_store_logo !== false,
          widthMm: w,
        })
        if (!isMesaOrder && layoutCfg.print_kitchen_ticket !== false) {
          const kitchenCopies = Math.max(1, layoutCfg.kitchen_ticket_copies || 1)
          const splits = splitProductionTickets(order.items, 'COZINHA')
          for (const part of splits) {
            const kLines = buildEscPosProductionTicket({
              orderNumber: order.pedido_sequencial,
              stationLabel: splits.length > 1 ? part.stationLabel : undefined,
              scheduleText: schedLabel || undefined,
              items: part.items,
              widthMm: w,
              layout: { ...layoutCfg, paper_width_mm: w },
            })
            await printEscPosSilent(settingsData?.printer || null, kLines, kitchenCopies, {
              showLogo: false,
              widthMm: w,
            })
          }
        }
        return
      }

      let printedAny = false
      for (const sp of activePrinters) {
        const copies = Math.max(1, sp.vias || 1)
        const w = sp.largura_mm || layoutCfg.paper_width_mm || 80
        if (sp.modo === 'completa' || sp.modo === 'ambas') {
          const lines = buildMainLines(w)
          await printEscPosSilent(sp.printer_name, lines, copies, {
            logoUrl: brand.logo,
            showLogo: layoutCfg.show_store_logo !== false,
            widthMm: w,
          })
          printedAny = true
        }
        if (sp.modo === 'categoria' || (sp.modo === 'ambas' && !isMesaOrder)) {
          const matchedItems =
            sp.modo === 'ambas' || sp.categoria_ids.length === 0
              ? order.items || []
              : (order.items || []).filter((it) => {
                  const cid =
                    (it as unknown as { cat_id?: number }).cat_id ??
                    productCatMap.get(it.prd_id) ??
                    0
                  return sp.categoria_ids.includes(cid)
                })
          if (matchedItems.length === 0) continue
          const isRawPrinterName =
            !sp.nome.trim() ||
            sp.nome.trim().toLowerCase() === (sp.printer_name || '').trim().toLowerCase()
          const baseStation =
            sp.modo === 'ambas' || isRawPrinterName ? 'COZINHA' : sp.nome.trim()
          const spW = sp.largura_mm || layoutCfg.paper_width_mm || 80
          const kCopies =
            sp.modo === 'ambas'
              ? Math.max(1, layoutCfg.kitchen_ticket_copies || 1)
              : copies
          const splits =
            sp.modo === 'ambas' || sp.categoria_ids.length === 0
              ? splitProductionTickets(matchedItems, baseStation)
              : [{ stationLabel: baseStation, items: matchedItems }]
          for (const part of splits) {
            const lines = buildEscPosProductionTicket({
              orderNumber: order.pedido_sequencial,
              stationLabel: splits.length > 1 || sp.categoria_ids.length > 0 ? part.stationLabel : undefined,
              scheduleText: schedLabel || undefined,
              items: part.items,
              widthMm: spW,
              layout: { ...layoutCfg, paper_width_mm: spW },
            })
            await printEscPosSilent(sp.printer_name, lines, kCopies, {
              showLogo: false,
              widthMm: spW,
            })
          }
          printedAny = true
        }
      }
      if (printedAny) return
    } catch {
      // QZ Tray offline ou não instalado neste computador -> fallback automático para janela do navegador
    }

    // 2) Fallback: Se não houver impressoras de setor configuradas, imprime o cupom completo padrão no navegador
    if (activePrinters.length === 0) {
      const html = buildThermalReceiptHtml({
        brand,
        title: `Pedido #${order.pedido_sequencial} — ${layoutCfg.header_title || brand.nome}`,
        orderNumber: order.pedido_sequencial,
        badgeText,
        dateText: order.data_pedido,
        customerBlockHtml: `
          <div><b>Cliente:</b> ${order.customer_name}</div>
          ${layoutCfg.show_customer_phone && order.customer_phone ? `<div><b>Fone:</b> ${order.customer_phone}</div>` : ''}
          ${layoutCfg.show_customer_address ? `<div><b>Local:</b> ${formatFullAddress(order)}</div>` : ''}
        `,
        itemsHtml: renderItemsHtml(order.items, true),
        totalsHtml: `
          <div class="total-row"><span>Subtotal:</span><span>${formatBRL(subtotalCents)}</span></div>
          ${order.tipo_entrega === 'entrega' || order.frete_cents > 0 ? `<div class="total-row"><span>Entrega:</span><span>${order.frete_cents > 0 ? formatBRL(order.frete_cents) : 'Grátis'}</span></div>` : ''}
          ${order.desconto_cents > 0 ? `<div class="total-row"><span>Desconto${order.cupom ? ` (${order.cupom})` : ''}:</span><span>-${formatBRL(order.desconto_cents)}</span></div>` : ''}
          <div class="grand-total"><span>TOTAL:</span><span>${formatBRL(order.total_cents)}</span></div>
        `,
        paymentHtml: `PAGAMENTO: ${order.meio_pagamento.toUpperCase()}`,
        footerNote: layoutCfg.footer_message || 'Obrigado pela preferência!',
        layout: layoutCfg,
      })
      openBrandedPrintWindow(html, 400, 680)
      return
    }

    // Roteamento inteligente por impressora de setor:
    // - modo 'completa' recebe o pedido inteiro (com valores e endereço)
    // - modo 'categoria' recebe APENAS os itens das categorias configuradas
    const tickets: string[] = []
    for (const sp of activePrinters) {
      const copies = Math.max(1, sp.vias || 1)
      if (sp.modo === 'completa' || sp.modo === 'ambas') {
        const html = buildThermalReceiptHtml({
          brand,
          title: `Pedido #${order.pedido_sequencial} — ${layoutCfg.header_title || brand.nome}`,
          orderNumber: order.pedido_sequencial,
          badgeText,
          dateText: order.data_pedido,
          customerBlockHtml: `
            <div><b>Cliente:</b> ${order.customer_name}</div>
            ${layoutCfg.show_customer_phone && order.customer_phone ? `<div><b>Fone:</b> ${order.customer_phone}</div>` : ''}
            ${layoutCfg.show_customer_address ? `<div><b>Local:</b> ${formatFullAddress(order)}</div>` : ''}
          `,
          itemsHtml: renderItemsHtml(order.items, true),
          totalsHtml: `
            <div class="total-row"><span>Subtotal:</span><span>${formatBRL(subtotalCents)}</span></div>
            ${order.tipo_entrega === 'entrega' || order.frete_cents > 0 ? `<div class="total-row"><span>Entrega:</span><span>${order.frete_cents > 0 ? formatBRL(order.frete_cents) : 'Grátis'}</span></div>` : ''}
            ${order.desconto_cents > 0 ? `<div class="total-row"><span>Desconto${order.cupom ? ` (${order.cupom})` : ''}:</span><span>-${formatBRL(order.desconto_cents)}</span></div>` : ''}
            <div class="grand-total"><span>TOTAL:</span><span>${formatBRL(order.total_cents)}</span></div>
          `,
          paymentHtml: `PAGAMENTO: ${order.meio_pagamento.toUpperCase()}`,
          footerNote: layoutCfg.footer_message || 'Obrigado pela preferência!',
          layout: { ...layoutCfg, paper_width_mm: sp.largura_mm || layoutCfg.paper_width_mm },
        })
        for (let c = 0; c < copies; c++) tickets.push(html)
      }
      if (sp.modo === 'categoria' || (sp.modo === 'ambas' && !isMesaOrder)) {
        const matchedItems =
          sp.modo === 'ambas' || sp.categoria_ids.length === 0
            ? order.items || []
            : (order.items || []).filter((it) => {
                const cid =
                  (it as unknown as { cat_id?: number }).cat_id ??
                  productCatMap.get(it.prd_id) ??
                  0
                return sp.categoria_ids.includes(cid)
              })
        if (matchedItems.length === 0) continue

        const html = buildThermalReceiptHtml({
          brand,
          title: `[${sp.nome}] Produção #${order.pedido_sequencial}`,
          orderNumber: order.pedido_sequencial,
          badgeText: `PRODUÇÃO • ${sp.nome.toUpperCase()}`,
          dateText: order.data_pedido,
          customerBlockHtml: `
            <div><b>Setor:</b> ${sp.nome}${sp.printer_name ? ` (${sp.printer_name})` : ''}</div>
            <div><b>Modalidade:</b> ${badgeText}</div>
            <div><b>Cliente:</b> ${order.customer_name}</div>
          `,
          itemsHtml: renderItemsHtml(matchedItems, false),
          totalsHtml: `<div class="total-row"><span>Total de itens do setor</span><span><b>${matchedItems.reduce((s, x) => s + x.prd_qtd, 0)}</b></span></div>`,
          paymentHtml: `<b>Comanda de Preparo — somente itens de ${sp.nome}</b>`,
          footerNote: 'Via de Produção',
          layout: { ...layoutCfg, paper_width_mm: sp.largura_mm || layoutCfg.paper_width_mm },
        })
        for (let c = 0; c < copies; c++) tickets.push(html)
      }
    }

    if (tickets.length === 0) {
      const html = buildThermalReceiptHtml({
        brand,
        title: `Pedido #${order.pedido_sequencial} — ${layoutCfg.header_title || brand.nome}`,
        orderNumber: order.pedido_sequencial,
        badgeText,
        dateText: order.data_pedido,
        customerBlockHtml: `
          <div><b>Cliente:</b> ${order.customer_name}</div>
          ${layoutCfg.show_customer_phone && order.customer_phone ? `<div><b>Fone:</b> ${order.customer_phone}</div>` : ''}
          ${layoutCfg.show_customer_address ? `<div><b>Local:</b> ${formatFullAddress(order)}</div>` : ''}
        `,
        itemsHtml: renderItemsHtml(order.items, true),
        totalsHtml: `<div class="grand-total"><span>TOTAL:</span><span>${formatBRL(order.total_cents)}</span></div>`,
        paymentHtml: `PAGAMENTO: ${order.meio_pagamento.toUpperCase()}`,
        footerNote: layoutCfg.footer_message || 'Obrigado pela preferência!',
        layout: layoutCfg,
      })
      openBrandedPrintWindow(html, 400, 680)
      return
    }

    tickets.forEach((tHtml, idx) => {
      setTimeout(() => {
        openBrandedPrintWindow(tHtml, 400, 680)
      }, idx * 250)
    })
  }

  const printKitchenTicket = async (order: OrderExtended) => {
    const brand = await getPrintStoreBrand()
    const layoutCfg: ReceiptLayoutConfig = {
      ...DEFAULT_RECEIPT_LAYOUT,
      ...(receiptLayout || {}),
    }
    const schedLabel = getOrderScheduleLabel(order)
    const baseBadge =
      order.tipo_entrega === 'mesa'
        ? 'CONSUMO NA MESA'
        : order.tipo_entrega === 'balcao'
          ? 'RETIRADA NO BALCÃO'
          : 'DELIVERY'
    const badgeText = schedLabel ? `${baseBadge} · AGENDADO ${schedLabel}` : baseBadge
    const copies = Math.max(1, layoutCfg.kitchen_ticket_copies || 1)
    const w = layoutCfg.paper_width_mm || 80

    // Se houver impressoras de setor modo 'categoria' configuradas, envia para elas; senão, para a principal
    const kitchenPrinters = sectorPrinters.filter(
      (sp) => sp.ativo && (sp.modo === 'categoria' || sp.modo === 'ambas'),
    )

    try {
      await connectQz()
      if (kitchenPrinters.length > 0) {
        let printedAny = false
        for (const sp of kitchenPrinters) {
          const matchedItems =
            sp.categoria_ids.length === 0
              ? order.items || []
              : (order.items || []).filter((it) => {
                  const cid =
                    (it as unknown as { cat_id?: number }).cat_id ??
                    productCatMap.get(it.prd_id) ??
                    0
                  return sp.categoria_ids.includes(cid)
                })
          if (matchedItems.length === 0) continue
          const spW = sp.largura_mm || w
          const isRawPrinterName =
            !sp.nome.trim() ||
            sp.nome.trim().toLowerCase() === (sp.printer_name || '').trim().toLowerCase()
          const baseStation =
            sp.modo === 'ambas' || isRawPrinterName ? 'COZINHA' : sp.nome.trim()
          const splits =
            sp.modo === 'ambas' || sp.categoria_ids.length === 0
              ? splitProductionTickets(matchedItems, baseStation)
              : [{ stationLabel: baseStation, items: matchedItems }]
          for (const part of splits) {
            const lines = buildEscPosProductionTicket({
              orderNumber: order.pedido_sequencial,
              stationLabel: splits.length > 1 || sp.categoria_ids.length > 0 ? part.stationLabel : undefined,
              scheduleText: schedLabel || undefined,
              items: part.items,
              widthMm: spW,
              layout: { ...layoutCfg, paper_width_mm: spW },
            })
            await printEscPosSilent(sp.printer_name, lines, Math.max(1, sp.vias || copies), {
              showLogo: false,
              widthMm: spW,
            })
          }
          printedAny = true
        }
        if (printedAny) return
      }

      const splits = splitProductionTickets(order.items, 'COZINHA')
      for (const part of splits) {
        const lines = buildEscPosProductionTicket({
          orderNumber: order.pedido_sequencial,
          stationLabel: splits.length > 1 ? part.stationLabel : undefined,
          scheduleText: schedLabel || undefined,
          items: part.items,
          widthMm: w,
          layout: { ...layoutCfg, paper_width_mm: w },
        })
        await printEscPosSilent(settingsData?.printer || null, lines, copies, {
          showLogo: false,
          widthMm: w,
        })
      }
      return
    } catch {
      // Fallback para impressão no navegador
    }

    const kitchenFontPx = (layoutCfg.kitchen_font_size || 'grande') === 'grande' ? '18px' : '14px'
    const itemsHtml = (order.items || [])
      .map(
        (i) =>
          `<div class="item-row" style="font-size:${kitchenFontPx};line-height:1.25;">
            <div class="item-left"><span class="item-qty">${i.prd_qtd}x</span><b>${i.prd_descr.toUpperCase()}</b></div>
            ${layoutCfg.kitchen_show_prices ? `<div class="item-price">${formatBRL(i.prd_valor * i.prd_qtd)}</div>` : ''}
          </div>` +
          (i.adicionais || [])
            .map((a) => `<div class="item-addon" style="font-size:15px;font-weight:800;">+ ${a.adc_descr}</div>`)
            .join('') +
          (layoutCfg.show_item_obs && i.prd_obs ? `<div class="item-obs" style="font-size:15px;font-weight:800;">OBS: ${i.prd_obs}</div>` : ''),
      )
      .join('')

    const html = buildThermalReceiptHtml({
      brand,
      title: `Produção Cozinha #${order.pedido_sequencial}`,
      orderNumber: order.pedido_sequencial,
      badgeText: `PRODUÇÃO COZINHA • ${badgeText}`,
      dateText: order.data_pedido,
      customerBlockHtml: `<div><b>Cliente:</b> ${order.customer_name}</div>`,
      itemsHtml,
      totalsHtml: '',
      paymentHtml: '',
      footerNote: 'Comanda de Produção — Cozinha',
      layout: { ...layoutCfg, show_store_logo: false, font_size: 'grande' },
    })
    openBrandedPrintWindow(html, 400, 620)
  }

  const activeOrdersCount = orders.filter(
    (o) => o.status !== 4 && o.status !== 5 && o.status !== 6,
  ).length
  const delayedOrdersCount = orders.filter(
    (o) =>
      o.status !== 4 &&
      o.status !== 5 &&
      o.status !== 6 &&
      getElapsedMinutes(o.data_pedido) >= 20,
  ).length
  const deliveryOriginCount = orders.filter((o) => o.tipo_entrega === 'entrega').length
  const balcaoOriginCount = orders.length - deliveryOriginCount
  const freeDriversCount = drivers.filter((d) => {
    const st = (d.status || '').toUpperCase()
    const cap = d.capacidade_bag ?? 3
    const active = d.active_orders_count ?? 0
    return st !== 'INDISPONIVEL' && st !== 'DESATIVADO' && st !== 'SUSPENSO' && active < cap
  }).length
  const automationsActiveCount =
    (flags?.status_alerta === 1 ? 1 : 0) + (flags?.status_impressao === 1 ? 1 : 0)

  return (
    <div className="p-2.5 sm:p-3 lg:p-3.5 w-full max-w-full overflow-x-hidden space-y-3">
      {/* Modern SaaS Operations Command Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-visible">
        {/* Top Row: Live Operational Pulse + Quick Actions */}
        <div className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Live Sync Pulse Pill (replaces legacy 10s countdown) */}
            <button
              type="button"
              onClick={() => refetch()}
              title={`Última atualização às ${lastSyncedAt.toLocaleTimeString('pt-BR')} — clique para sincronizar agora`}
              className="group inline-flex items-center gap-2 pl-2.5 pr-3 py-1.5 rounded-full bg-emerald-50/90 hover:bg-emerald-100/80 border border-emerald-200/70 text-emerald-800 text-xs font-bold transition cursor-pointer"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span>Ao vivo</span>
              <RefreshCw
                className={`w-3 h-3 text-emerald-600/80 group-hover:text-emerald-800 transition ${
                  isFetching ? 'animate-spin' : ''
                }`}
              />
            </button>

            <span className="hidden sm:inline-block h-4 w-px bg-slate-200" />

            {/* Real-time Operational Metrics */}
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-700 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                <strong className="text-slate-900 tabular-nums">{activeOrdersCount}</strong> em
                andamento
              </span>

              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70 text-slate-700 font-semibold">
                <Bike className="w-3.5 h-3.5 text-indigo-500" />
                <strong className="text-slate-900 tabular-nums">{freeDriversCount}</strong>{' '}
                {freeDriversCount === 1 ? 'motoboy disponível' : 'motoboys disponíveis'}
              </span>

              {delayedOrdersCount > 0 && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-bold animate-pulse">
                  <Flame className="w-3.5 h-3.5 text-rose-600" />
                  {delayedOrdersCount} em atenção (+20m)
                </span>
              )}
            </div>
          </div>

          {/* Right Quick Actions: Live Map + Station Automation Popover */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAllMapOpen(true)}
              title="Abrir Mapa Geral de Entregas"
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              <MapIcon className="w-3.5 h-3.5 text-rose-600" />
              <span className="hidden sm:inline">Mapa ao vivo</span>
              {deliveryOriginCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-700 text-[10px] font-extrabold tabular-nums">
                  {deliveryOriginCount}
                </span>
              )}
            </button>

            {/* Unified Station Automation Control Popover */}
            <div className="relative" ref={stationMenuRef}>
              <button
                type="button"
                onClick={() => setStationMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                  stationMenuOpen
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Estação</span>
                <span className="flex items-center gap-1 pl-1 border-l border-current/15">
                  <span
                    title={flags?.status_alerta === 1 ? 'Som ativo' : 'Som silenciado'}
                    className={`inline-flex items-center justify-center w-4 h-4 rounded-full ${
                      flags?.status_alerta === 1
                        ? stationMenuOpen
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-700'
                        : stationMenuOpen
                          ? 'bg-white/10 text-slate-400'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {flags?.status_alerta === 1 ? (
                      <Volume2 className="w-2.5 h-2.5" />
                    ) : (
                      <VolumeX className="w-2.5 h-2.5" />
                    )}
                  </span>
                  <span
                    title={
                      flags?.status_impressao === 1
                        ? 'Impressão automática ativa'
                        : 'Impressão automática desativada'
                    }
                    className={`inline-flex items-center justify-center w-4 h-4 rounded-full ${
                      flags?.status_impressao === 1
                        ? stationMenuOpen
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-100 text-emerald-700'
                        : stationMenuOpen
                          ? 'bg-white/10 text-slate-400'
                          : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    <Printer className="w-2.5 h-2.5" />
                  </span>
                </span>
              </button>

              {stationMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-white border border-slate-200/90 shadow-xl shadow-slate-900/10 p-4 z-40 space-y-3.5">
                  <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
                    <div>
                      <p className="text-xs font-extrabold text-slate-900">
                        Automações da Estação
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {automationsActiveCount} de 2 recursos ativos neste balcão
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStationMenuOpen(false)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Sound Alert Switch */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          flags?.status_alerta === 1
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        {flags?.status_alerta === 1 ? (
                          <Volume2 className="w-4 h-4" />
                        ) : (
                          <VolumeX className="w-4 h-4" />
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">Alerta Sonoro</p>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          Tocar aviso ao receber novo pedido
                        </p>
                        <button
                          type="button"
                          onClick={() => playBeep()}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          <Play className="w-2.5 h-2.5 fill-current" /> Testar som
                        </button>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={flags?.status_alerta === 1}
                      onClick={() =>
                        flagMut.mutate({
                          status_alerta: flags?.status_alerta === 1 ? 0 : 1,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                        flags?.status_alerta === 1 ? 'bg-emerald-500' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform mt-0.5 ${
                          flags?.status_alerta === 1 ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Auto Print Switch */}
                  <div className="flex items-start justify-between gap-3 pt-2 border-t border-slate-100">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                          flags?.status_impressao === 1
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        <Printer className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Impressão Automática
                        </p>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          Enviar comanda térmica 80mm na chegada do pedido
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={flags?.status_impressao === 1}
                      onClick={() =>
                        flagMut.mutate({
                          status_impressao: flags?.status_impressao === 1 ? 0 : 1,
                        })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                        flags?.status_impressao === 1 ? 'bg-emerald-500' : 'bg-slate-200'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform mt-0.5 ${
                          flags?.status_impressao === 1 ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Reinício Diário da Numeração */}
                  <div className="pt-2.5 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900">
                          Reinício Diário (#1)
                        </p>
                        <p className="text-[11px] text-slate-500 leading-snug">
                          Painel e senha reiniciam automaticamente todo dia às 00:00
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={resetSeqMut.isPending}
                      onClick={() => resetSeqMut.mutate()}
                      className={`w-full py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        seqResetDone
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${resetSeqMut.isPending ? 'animate-spin' : ''}`} />
                      {seqResetDone
                        ? 'Próximo pedido começará em #1!'
                        : resetSeqMut.isPending
                          ? 'Reiniciando...'
                          : 'Reiniciar numeração agora (#1)'}
                    </button>
                  </div>

                  {/* Live Sync Footer */}
                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      Sincronizado às{' '}
                      <strong className="text-slate-700 tabular-nums">
                        {lastSyncedAt.toLocaleTimeString('pt-BR')}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => refetch()}
                      className="inline-flex items-center gap-1 font-bold text-slate-700 hover:text-rose-600 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
                      Atualizar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Row: Unified Search + Origin Filter + Modern View Switcher */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-50/60 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 rounded-b-2xl">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {/* Search Input */}
            <div className="relative flex-1 sm:max-w-xs min-w-[210px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar #pedido, cliente ou item..."
                className="w-full pl-8 pr-8 py-1.5 rounded-xl border border-slate-200/90 bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/10 focus:border-rose-400 text-xs font-medium transition"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Origin Segmented Filter with Live Counts */}
            <div className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-200/60 border border-slate-200/80">
              {(
                [
                  { id: 'all', label: 'Todos', count: orders.length },
                  { id: 'entrega', label: 'Delivery', count: deliveryOriginCount },
                  { id: 'balcao', label: 'Balcão', count: balcaoOriginCount },
                ] as const
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setOriginFilter(o.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                    originFilter === o.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>{o.label}</span>
                  <span
                    className={`text-[10px] tabular-nums px-1.5 py-0.2 rounded-md ${
                      originFilter === o.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-300/60 text-slate-600'
                    }`}
                  >
                    {o.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Modern View Mode Switcher */}
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            {/* Histórico de Pedidos: Hoje | Dia | Semana | Mês */}
            <div className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-xl bg-slate-200/60 border border-slate-200/80">
              {(
                [
                  { id: 'today', label: 'Hoje' },
                  { id: 'day', label: 'Por Dia' },
                  { id: 'week', label: 'Semana' },
                  { id: 'month', label: 'Mês' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDayScope(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    dayScope === opt.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {dayScope === 'day' && (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:border-rose-400 cursor-pointer"
              />
            )}

            {dayScope === 'month' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:border-rose-400 cursor-pointer"
              />
            )}

            {counts.canceled > 0 && (
              <button
                type="button"
                onClick={() => {
                  setViewMode('list')
                  setStatusFilter('canceled')
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  viewMode === 'list' && statusFilter === 'canceled'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                }`}
              >
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancelados ({counts.canceled})</span>
              </button>
            )}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-200/60 border border-slate-200/80">
              {(
                [
                  { id: 'kanban', label: 'Kanban', icon: Columns3, activeCls: 'bg-slate-900 text-white shadow-xs' },
                  { id: 'kds', label: 'Cozinha KDS', icon: ChefHat, activeCls: 'bg-rose-600 text-white shadow-xs' },
                  { id: 'list', label: 'Lista', icon: List, activeCls: 'bg-slate-900 text-white shadow-xs' },
                ] as const
              ).map((m) => {
                const Icon = m.icon
                const active = viewMode === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setViewMode(m.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      active ? m.activeCls : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{m.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Faixa de Resumo do Histórico (quando vendo Por Dia, Semana ou Mês) */}
      {dayScope !== 'today' && (
        <div className="bg-white rounded-2xl border border-slate-200/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs shadow-2xs">
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-extrabold uppercase text-[10px] tracking-wider">
              {dayScope === 'day'
                ? `Dia ${selectedDate.split('-').reverse().join('/')}`
                : dayScope === 'week'
                  ? 'Últimos 7 dias'
                  : `Mês ${selectedMonth.split('-').reverse().join('/')}`}
            </span>
            <span className="text-slate-600 font-semibold">
              <strong className="text-slate-900">{counts.all}</strong> pedido(s) válido(s)
              {counts.canceled > 0 && (
                <span className="text-rose-600 ml-1.5">
                  · {counts.canceled} cancelado(s)
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-slate-500">
              Total do período:{' '}
              <strong className="text-emerald-700 font-black text-sm tabular-nums">
                {formatBRL(
                  orders
                    .filter((o) => o.status !== 5)
                    .reduce((acc, o) => acc + o.total_cents, 0),
                )}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => setDayScope('today')}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer transition"
            >
              Voltar para Hoje
            </button>
          </div>
        </div>
      )}

      {/* Status Filter Pills (for Cozinha KDS / Lista modes) */}
      {viewMode !== 'kanban' && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[
            { id: 'all', label: 'Ativos', count: counts.all },
            { id: 'new', label: 'Novos', count: counts.new },
            { id: 'prep', label: 'Preparo', count: counts.prep },
            { id: 'delivery', label: 'Entrega', count: counts.delivery },
            { id: 'ready', label: 'Concluídos', count: counts.ready },
            { id: 'canceled', label: 'Cancelados', count: counts.canceled },
          ].map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id as typeof statusFilter)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f.label}
                <span
                  className={`px-1.5 rounded-full text-[10px] ${
                    statusFilter === f.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {f.count}
                </span>
              </button>
            ))}
          </div>
        )}

      {/* Seção dedicada de Pedidos Agendados (separados da fila imediata) */}
      {(() => {
        const scheduledPending = filtered
          .filter((o) => {
            if (o.status !== 1 && o.status !== 7) return false
            return getOrderScheduleInfo(o).isScheduled
          })
          .sort((a, b) => {
            const da = getOrderScheduleInfo(a).diffMinutes ?? 999999
            const db = getOrderScheduleInfo(b).diffMinutes ?? 999999
            return da - db
          })
        if (scheduledPending.length === 0) return null
        const urgentCount = scheduledPending.filter((o) => {
          const u = getOrderScheduleInfo(o).urgency
          return u === 'overdue' || u === 'soon'
        }).length

        return (
          <section
            className={`rounded-2xl border p-4 space-y-3 ${
              urgentCount > 0
                ? 'bg-rose-50/70 border-rose-300 shadow-xs'
                : 'bg-indigo-50/60 border-indigo-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="text-lg">{urgentCount > 0 ? '🚨' : '📅'}</span>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                    <span>Pedidos Agendados ({scheduledPending.length})</span>
                    {urgentCount > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold uppercase animate-pulse">
                        {urgentCount} próximo(s) da hora!
                      </span>
                    )}
                  </h2>
                  <p className="text-[11px] text-slate-600">
                    Separados da fila imediata para a cozinha não preparar antes da hora. Quando chegar perto do horário, o sistema avisa aqui.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
              {scheduledPending.map((order) => {
                const info = getOrderScheduleInfo(order)
                const origin = getOrderOrigin(order)
                const isUrgent = info.urgency === 'overdue' || info.urgency === 'soon'
                return (
                  <article
                    key={`sched-${order.pedido_num}`}
                    onClick={() => setDetailModalOrder(order)}
                    className={`bg-white rounded-2xl border p-3.5 transition cursor-pointer space-y-2.5 ${
                      isUrgent
                        ? 'border-rose-400 ring-2 ring-rose-200 shadow-sm'
                        : 'border-indigo-200/90 hover:border-indigo-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-base font-extrabold text-slate-900 tabular-nums">
                          #{order.pedido_sequencial}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-50 text-indigo-700">
                          {origin.isBalcao ? <Store className="w-3 h-3" /> : <Bike className="w-3 h-3" />}
                          {origin.label}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          info.urgency === 'overdue'
                            ? 'bg-rose-600 text-white animate-pulse'
                            : info.urgency === 'soon'
                              ? 'bg-amber-500 text-white animate-pulse'
                              : info.urgency === 'today'
                                ? 'bg-indigo-600 text-white'
                                : 'bg-indigo-100 text-indigo-800'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {info.countdownText}
                      </span>
                    </div>

                    <div>
                      <div className="font-bold text-sm text-slate-900 truncate">
                        {order.customer_name}
                      </div>
                      <div className="text-[11px] font-extrabold text-indigo-700 mt-0.5">
                        📅 Para: {info.label}
                      </div>
                    </div>

                    <div className="bg-slate-50 rounded-xl p-2 space-y-0.5 text-xs text-slate-700">
                      {(order.items || []).slice(0, 2).map((it, idx) => (
                        <div key={idx} className="truncate">
                          <b>{it.prd_qtd}x</b> {it.prd_descr}
                        </div>
                      ))}
                      {(order.items || []).length > 2 && (
                        <div className="text-[10px] text-slate-400 font-bold">
                          +{order.items.length - 2} item(ns)
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-bold uppercase text-[10px]">
                        {order.meio_pagamento}
                      </span>
                      <span className="font-extrabold text-slate-900 tabular-nums">
                        {formatBRL(order.total_cents)}
                      </span>
                    </div>

                    <div
                      className="pt-2 border-t border-slate-100 flex items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order, 2)}
                        className={`flex-1 py-2 px-3 rounded-xl text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 transition cursor-pointer ${
                          isUrgent
                            ? 'bg-rose-600 hover:bg-rose-700'
                            : 'bg-indigo-600 hover:bg-indigo-700'
                        }`}
                      >
                        Iniciar Preparo
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => printKitchenTicket(order)}
                        title="Imprimir Comanda de Produção (Cozinha)"
                        className="p-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 transition cursor-pointer"
                      >
                        <ChefHat className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => printReceipt(order)}
                        title="Imprimir via completa"
                        className="p-2 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openCancelModal(order)}
                        title="Cancelar pedido"
                        className="p-2 rounded-xl border border-rose-200/80 text-rose-500 hover:bg-rose-50 hover:text-rose-700 transition cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>
        )
      })()}

      {/* Main Views: Kanban | Cozinha (KDS) | Lista */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-72 rounded-2xl bg-white border border-slate-200/70 animate-pulse"
            />
          ))}
        </div>
      ) : viewMode === 'kanban' ? (
        (() => {
          const allCols = [
            {
              id: 'new',
              title: 'Novos Pedidos',
              dot: 'bg-amber-500',
              headerBg: 'bg-amber-50/70 border-amber-200/70',
              items: filtered.filter(
                (o) => (o.status === 1 || o.status === 7) && !getOrderScheduleInfo(o).isScheduled,
              ),
            },
            {
              id: 'prep',
              title: 'Em Preparo',
              dot: 'bg-sky-500',
              headerBg: 'bg-sky-50/70 border-sky-200/70',
              items: filtered.filter((o) => o.status === 2 || o.status === 8),
            },
            {
              id: 'delivery',
              title: 'Entrega / Retirada',
              dot: 'bg-indigo-500',
              headerBg: 'bg-indigo-50/70 border-indigo-200/70',
              items: filtered.filter(
                (o) => o.status === 3 || o.status === 11 || o.status === 12,
              ),
            },
            {
              id: 'done',
              title: 'Concluídos',
              dot: 'bg-emerald-500',
              headerBg: 'bg-emerald-50/70 border-emerald-200/70',
              items: filtered.filter((o) => o.status === 4 || o.status === 6),
            },
          ] as const

          const visibleCols = allCols.filter((c) => c.items.length > 0)

          if (visibleCols.length === 0) {
            return (
              <div className="bg-white rounded-2xl border border-slate-200/80 p-14 text-center space-y-2">
                <div className="font-display font-bold text-slate-800 text-sm">
                  Nenhum pedido na fila imediata
                </div>
                <p className="text-xs text-slate-400">
                  Assim que chegar um novo pedido ou um pedido agendado entrar em preparo, a coluna aparecerá aqui automaticamente.
                </p>
              </div>
            )
          }

          const gridCls =
            visibleCols.length === 1
              ? 'grid-cols-1'
              : visibleCols.length === 2
                ? 'grid-cols-1 md:grid-cols-2'
                : visibleCols.length === 3
                  ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
                  : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4'

          const singleColCardsCls =
            visibleCols.length === 1
              ? 'grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3'
              : 'space-y-2.5'

          return (
            <div className={`grid ${gridCls} gap-3 items-start`}>
              {visibleCols.map((col) => (
                <section
                  key={col.id}
                  className="min-w-0 bg-slate-100/70 rounded-2xl border border-slate-200/80 p-3 space-y-3"
                >
                  <div
                    className={`flex items-center justify-between px-3 py-2 rounded-xl border ${col.headerBg}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${col.dot}`} />
                      <h2 className="font-display text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        {col.title}
                      </h2>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-white text-slate-700 text-[11px] font-extrabold shadow-2xs tabular-nums">
                      {col.items.length}
                    </span>
                  </div>

                  <div className={singleColCardsCls}>
                  {col.items.map((order) => {
                    const style = cardStyleByStatus(order.status, order.tipo_entrega)
                    const mins = getElapsedMinutes(order.data_pedido)
                    const sla = getSlaBadge(mins, order.status === 4 || order.status === 6)
                    const origin = getOrderOrigin(order)
                    const totalQty = (order.items || []).reduce(
                      (s, i) => s + (i.prd_qtd || 1),
                      0,
                    )

                    const orderTime = (order.data_pedido || '').slice(11, 16)
                    const customerInitial = (order.customer_name || 'C').trim().charAt(0).toUpperCase()
                    const schedLabel = getOrderScheduleLabel(order)
                    const pickupData = order.dados_entrega as Record<string, unknown> | null
                    const pickupNome =
                      pickupData && typeof pickupData.retirada_nome === 'string'
                        ? pickupData.retirada_nome.trim()
                        : ''
                    const pickupTel =
                      pickupData && typeof pickupData.retirada_telefone === 'string'
                        ? pickupData.retirada_telefone.trim()
                        : ''

                    const ifoodDisplayId =
                      pickupData && typeof pickupData.ifood_display_id === 'string' && pickupData.ifood_display_id.trim()
                        ? pickupData.ifood_display_id.trim()
                        : String(order.rastreio || '').toUpperCase().startsWith('IFOOD-')
                          ? String(order.rastreio || '').slice(6).trim()
                          : ''
                    const ifoodPickupCode =
                      pickupData && typeof pickupData.ifood_pickup_code === 'string'
                        ? pickupData.ifood_pickup_code.trim()
                        : ''

                    const leftAccent = origin.isIfood
                      ? 'border-l-[#EA1D2C]'
                      : col.id === 'new'
                        ? 'border-l-amber-500'
                        : col.id === 'prep'
                          ? 'border-l-sky-500'
                          : col.id === 'delivery'
                            ? 'border-l-indigo-500'
                            : 'border-l-emerald-500'

                    return (
                      <article
                        key={order.pedido_num}
                        onClick={() => setDetailModalOrder(order)}
                        className={`group bg-white rounded-2xl border ${
                          origin.isIfood
                            ? 'border-[#EA1D2C]/40 border-l-[4px] shadow-sm shadow-[#EA1D2C]/10 hover:border-[#EA1D2C]/70'
                            : 'border-slate-200/90 border-l-[3.5px] hover:border-slate-300 shadow-2xs'
                        } ${leftAccent} hover:shadow-md transition-all cursor-pointer overflow-hidden`}
                      >
                        {origin.isIfood && (
                          <div className="px-3.5 py-1.5 bg-[#EA1D2C] text-white flex items-center justify-between gap-2 text-[11px] font-black tracking-wide">
                            <span className="inline-flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-white inline-flex items-center justify-center shadow-2xs">
                                <img
                                  src="https://upload.wikimedia.org/wikipedia/commons/9/90/IFood_logo.svg"
                                  alt="iFood"
                                  className="h-3.5 w-auto object-contain"
                                />
                              </span>
                              {ifoodDisplayId && <span className="tabular-nums">#{ifoodDisplayId}</span>}
                            </span>
                            <span className="text-[10px] font-extrabold text-white/95 uppercase tabular-nums">
                              {ifoodPickupCode ? `Coleta: ${ifoodPickupCode}` : 'Pedido iFood'}
                            </span>
                          </div>
                        )}
                        {/* Faixa de cabeçalho sutil */}
                        <div className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${
                          origin.isIfood
                            ? 'bg-rose-50/40 border-rose-100'
                            : 'bg-slate-50/80 border-slate-100'
                        }`}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-display text-base font-extrabold text-slate-900 tabular-nums tracking-tight">
                              #{order.pedido_sequencial}
                            </span>
                            {orderTime && (
                              <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                                · {orderTime}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                origin.isIfood
                                  ? 'bg-white text-[#EA1D2C] border-[#EA1D2C]/35 shadow-2xs'
                                  : origin.isTotem
                                    ? 'bg-indigo-50 text-indigo-700 border-indigo-200/70'
                                    : origin.isMesa
                                      ? 'bg-violet-50 text-violet-700 border-violet-200/70'
                                      : origin.isBalcao
                                        ? 'bg-amber-50 text-amber-800 border-amber-200/70'
                                        : 'bg-sky-50 text-sky-700 border-sky-200/70'
                              }`}
                            >
                              {origin.isIfood ? (
                                <>
                                  <img
                                    src="https://upload.wikimedia.org/wikipedia/commons/9/90/IFood_logo.svg"
                                    alt="iFood"
                                    className="h-3 w-auto object-contain"
                                  />
                                  <span className="text-slate-300">·</span>
                                  {origin.isBalcao ? (
                                    <span className="inline-flex items-center gap-0.5 text-amber-700 font-extrabold">
                                      <Store className="w-3 h-3" />
                                      Retirada
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-0.5 text-sky-700 font-extrabold">
                                      <Bike className="w-3 h-3" />
                                      Delivery
                                    </span>
                                  )}
                                </>
                              ) : (
                                <>
                                  {origin.isTotem ? (
                                    <Monitor className="w-3 h-3" />
                                  ) : origin.isBalcao ? (
                                    <Store className="w-3 h-3" />
                                  ) : (
                                    <Bike className="w-3 h-3" />
                                  )}
                                  {origin.label}
                                </>
                              )}
                            </span>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0 ${sla.cls}`}
                          >
                            <Clock className="w-3 h-3" />
                            {sla.label}
                          </span>
                        </div>

                        <div className="p-3.5 space-y-3">
                          {/* Cliente + Telefone + Local / Retirada */}
                          <div className="space-y-2">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-rose-50 border border-rose-200/70 text-[#bd1826] text-xs font-extrabold flex items-center justify-center shrink-0">
                                {customerInitial}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="font-bold text-[13.5px] text-slate-900 truncate leading-tight">
                                  {order.customer_name}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                                  {order.customer_phone && (
                                    <span className="inline-flex items-center gap-1 tabular-nums">
                                      <Phone className="w-3 h-3 text-slate-400" />
                                      {order.customer_phone}
                                    </span>
                                  )}
                                  {origin.attendant && (
                                    <span className="inline-flex items-center gap-1 text-slate-500">
                                      <UserCheck className="w-3 h-3 text-slate-400" />
                                      {origin.attendant}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {order.tipo_entrega === 'entrega' && (
                              <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-700 font-medium flex items-start gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0 mt-0.5" />
                                <span className="line-clamp-2 leading-snug">
                                  {formatFullAddress(order)}
                                </span>
                              </div>
                            )}

                            {order.tipo_entrega === 'balcao' && (pickupNome || pickupTel) && (
                              <div className="px-2.5 py-1.5 rounded-xl bg-amber-50/50 border border-amber-200/60 text-[11px] text-slate-700 leading-snug">
                                <span className="font-bold text-amber-900">Retirar:</span>{' '}
                                <span className="font-semibold text-slate-800">
                                  {pickupNome || order.customer_name}
                                </span>
                                {pickupTel ? (
                                  <span className="text-slate-500"> · {pickupTel}</span>
                                ) : null}
                              </div>
                            )}

                            {schedLabel && (
                              <div className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200/80 text-indigo-700 text-[11px] font-bold inline-flex items-center gap-1.5">
                                <Clock className="w-3 h-3" />
                                Agendado: {schedLabel}
                              </div>
                            )}
                          </div>

                          {/* Lista Detalhada de Itens */}
                          <div className="bg-slate-50/80 border border-slate-200/60 rounded-xl p-2.5 space-y-2">
                            <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              <span>Itens</span>
                              <span className="tabular-nums">{totalQty} un.</span>
                            </div>
                            <div className="space-y-1.5">
                              {(order.items || []).slice(0, 3).map((it, idx) => (
                                <div key={idx} className="space-y-0.5">
                                  <div className="text-xs flex items-start justify-between gap-2">
                                    <div className="flex items-start gap-1.5 min-w-0">
                                      <span className="px-1.5 py-0.2 rounded bg-rose-50 border border-rose-200/70 text-[#bd1826] text-[10px] font-extrabold tabular-nums shrink-0 mt-0.5">
                                        {it.prd_qtd}x
                                      </span>
                                      <span className="font-semibold text-slate-800 leading-snug line-clamp-2">
                                        {it.prd_descr}
                                      </span>
                                    </div>
                                    <span className="text-[11px] font-bold text-slate-700 tabular-nums shrink-0">
                                      {formatBRL((it.prd_valor || 0) * (it.prd_qtd || 1))}
                                    </span>
                                  </div>
                                  {it.adicionais && it.adicionais.length > 0 && (
                                    <div className="pl-6 text-[10.5px] text-slate-500 truncate">
                                      + {it.adicionais.map((a) => a.adc_descr).join(', ')}
                                    </div>
                                  )}
                                  {it.prd_obs && it.prd_obs.trim() && (
                                    <div className="pl-6 text-[10.5px] text-slate-500 line-clamp-2 leading-snug">
                                      {it.prd_obs.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').trim()}
                                    </div>
                                  )}
                                </div>
                              ))}
                              {(order.items || []).length > 3 && (
                                <div className="pt-1 border-t border-slate-200/70 text-[11px] font-semibold text-[#bd1826] text-center">
                                  +{(order.items || []).length - 3} outro(s) item(ns)
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Resumo Financeiro + Pagamento + Entregador */}
                          <div className="flex items-end justify-between gap-2 pt-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-[10px] font-extrabold uppercase">
                                {order.meio_pagamento}
                              </span>
                              {order.tipo_entrega === 'entrega' && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                  {order.frete_cents > 0
                                    ? `Frete ${formatBRL(order.frete_cents)}`
                                    : 'Frete Grátis'}
                                </span>
                              )}
                              {order.desconto_cents > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-rose-50 text-[#bd1826] text-[10px] font-bold">
                                  -{formatBRL(order.desconto_cents)}
                                </span>
                              )}
                              {order.driver_name && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200/70 text-sky-800 text-[10px] font-semibold truncate">
                                  <Bike className="w-3 h-3" />
                                  {order.driver_name}
                                </span>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                Total
                              </div>
                              <div className="font-display font-extrabold text-[15px] text-slate-900 tabular-nums leading-none">
                                {formatBRL(order.total_cents)}
                              </div>
                            </div>
                          </div>

                          {/* Ações Rápidas */}
                          <div
                            className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {style.nextStatus ? (
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusChange(order, style.nextStatus!.id)
                                }
                                className={`flex-1 py-2 px-3 rounded-xl text-white text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer ${style.nextStatus.color}`}
                              >
                                {style.nextStatus.label}
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <span className="flex-1 py-2 px-3 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-xs font-bold text-center">
                                {order.status_descr}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => printKitchenTicket(order)}
                              title="Imprimir Comanda de Produção (Cozinha)"
                              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 transition cursor-pointer"
                            >
                              <ChefHat className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => printReceipt(order)}
                              title="Imprimir via completa do pedido"
                              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>

                            {order.status !== 5 && (
                              <button
                                type="button"
                                onClick={() => openCancelModal(order)}
                                title="Cancelar pedido"
                                className="p-2 rounded-xl border border-slate-200 bg-white text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 transition cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    )
                  })}
                  </div>
                </section>
              ))}
            </div>
          )
        })()
      ) : viewMode === 'kds' ? (
        /* Modo Cozinha / Tablet KDS — Foco total em preparo por setor */
        (() => {
          const activeSector = lockedKdsSector || kdsSectorView
          const kdsCards = filtered
            .filter((o) => {
              if (o.status !== 1 && o.status !== 2 && o.status !== 7 && o.status !== 8) {
                return false
              }
              const sInfo = getOrderScheduleInfo(o)
              if (sInfo.isScheduled && sInfo.diffMinutes !== null && sInfo.diffMinutes > 60) {
                return false
              }
              return true
            })
            .map((order) => {
              let sectorItems = order.items || []
              if (activeSector === 'cozinha' || activeSector === 'bebidas') {
                const splits = splitProductionTickets(sectorItems, 'COZINHA')
                const wanted = activeSector === 'cozinha' ? 'COZINHA' : 'BEBIDAS'
                const found = splits.find((s) => s.stationLabel === wanted)
                sectorItems = (found?.items || []) as typeof sectorItems
              } else if (activeSector === 'categorias' && lockedKdsCatIds.length > 0) {
                sectorItems = sectorItems.filter((it) => {
                  const cid =
                    (it as unknown as { cat_id?: number }).cat_id ??
                    productCatMap.get(it.prd_id) ??
                    0
                  return lockedKdsCatIds.includes(cid)
                })
              }
              return { order, sectorItems }
            })
            .filter((entry) => entry.sectorItems.length > 0)

          return (
            <div className="space-y-4">
              {/* Barra compacta de Busca + Setor KDS */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {lockedKdsSector && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-extrabold">
                    <ChefHat className="w-3.5 h-3.5" />
                    {lockedKdsSector === 'cozinha'
                      ? 'Setor: Cozinha'
                      : lockedKdsSector === 'bebidas'
                        ? 'Setor: Bebidas'
                        : 'Setor Personalizado'}
                  </span>
                )}

                {/* Busca em tempo real nos pedidos da cozinha/KDS */}
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar sabor, bebida, obs, cliente ou #pedido..."
                    className="w-full pl-9 pr-16 py-2 rounded-xl border border-slate-200 bg-white focus:border-[#bd1826] outline-none text-xs font-semibold text-slate-800 transition"
                  />
                  {search.trim() && (
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                      <span className="text-[10px] font-extrabold text-slate-500 tabular-nums">
                        {kdsCards.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearch('')}
                        title="Limpar busca"
                        className="p-0.5 rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Alternar Completo / Resumido */}
                  <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setKdsCompactMode(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                        !kdsCompact
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Completo
                    </button>
                    <button
                      type="button"
                      onClick={() => setKdsCompactMode(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                        kdsCompact
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Resumido
                    </button>
                  </div>

                  {!lockedKdsSector && (
                    <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                      {(
                        [
                          { id: 'all', label: 'Todos os Itens' },
                          { id: 'cozinha', label: '🍳 Cozinha' },
                          { id: 'bebidas', label: '🍹 Bebidas' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setKdsSectorView(opt.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                            kdsSectorView === opt.id
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {kdsCards.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center space-y-2">
                  <ChefHat className="w-10 h-10 text-emerald-500 mx-auto" />
                  <div className="font-display font-bold text-slate-800">
                    Setor em dia!
                  </div>
                  <p className="text-xs text-slate-400">
                    Nenhum item pendente para este setor no momento.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-3.5 items-start">
                  {kdsCards.map(({ order, sectorItems }) => {
                    const mins = getElapsedMinutes(order.data_pedido)
                    const sla = getSlaBadge(mins, false)
                    const origin = getOrderOrigin(order)
                    const isNew = order.status === 1 || order.status === 7
                    const isExpanded = kdsCompact
                      ? Boolean(kdsToggledIds[order.pedido_num])
                      : !kdsToggledIds[order.pedido_num]
                    const orderDateTime = formatOrderDateTime(order.data_pedido)
                    const kdsDados =
                      order.dados_entrega && typeof order.dados_entrega === 'object'
                        ? (order.dados_entrega as Record<string, unknown>)
                        : null
                    const kdsIfoodId =
                      kdsDados && typeof kdsDados.ifood_display_id === 'string' && kdsDados.ifood_display_id.trim()
                        ? kdsDados.ifood_display_id.trim()
                        : String(order.rastreio || '').toUpperCase().startsWith('IFOOD-')
                          ? String(order.rastreio || '').slice(6).trim()
                          : ''
                    const kdsIfoodPickup =
                      kdsDados && typeof kdsDados.ifood_pickup_code === 'string'
                        ? kdsDados.ifood_pickup_code.trim()
                        : ''
                    return (
                      <article
                        key={order.pedido_num}
                        className={`min-w-0 bg-white rounded-2xl border-2 shadow-sm overflow-hidden flex flex-col ${
                          origin.isIfood
                            ? 'border-[#EA1D2C]'
                            : mins >= 30
                              ? 'border-rose-500'
                              : isNew
                                ? 'border-amber-400'
                                : 'border-sky-400'
                        }`}
                      >
                        {origin.isIfood && (
                          <div className="px-4 py-1.5 bg-[#EA1D2C] text-white flex items-center justify-between gap-2 text-[11px] font-black tracking-wide">
                            <span className="inline-flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-md bg-white inline-flex items-center justify-center shadow-2xs">
                                <img
                                  src="https://upload.wikimedia.org/wikipedia/commons/9/90/IFood_logo.svg"
                                  alt="iFood"
                                  className="h-3.5 w-auto object-contain"
                                />
                              </span>
                              {kdsIfoodId && <span className="tabular-nums">#{kdsIfoodId}</span>}
                            </span>
                            {kdsIfoodPickup && (
                              <span className="text-[10px] font-extrabold uppercase tabular-nums">
                                Coleta: {kdsIfoodPickup}
                              </span>
                            )}
                          </div>
                        )}
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            setKdsToggledIds((prev) => ({
                              ...prev,
                              [order.pedido_num]: !prev[order.pedido_num],
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              setKdsToggledIds((prev) => ({
                                ...prev,
                                [order.pedido_num]: !prev[order.pedido_num],
                              }))
                            }
                          }}
                          title={isExpanded ? 'Recolher pedido' : 'Expandir pedido'}
                          className={`px-4 py-3 flex items-center justify-between gap-2 cursor-pointer select-none transition ${
                            origin.isIfood
                              ? 'bg-rose-50/70 hover:bg-rose-100/60'
                              : isNew
                                ? 'bg-amber-50 hover:bg-amber-100/70'
                                : 'bg-sky-50 hover:bg-sky-100/70'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-display text-2xl font-black text-slate-900 leading-none">
                                #{order.pedido_sequencial}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold uppercase ${
                                  origin.isIfood
                                    ? 'bg-[#EA1D2C] text-white'
                                    : 'bg-white text-slate-700'
                                }`}
                              >
                                {origin.label}
                              </span>
                            </div>
                            <div className="text-xs font-bold text-slate-700 mt-1 truncate">
                              {order.customer_name}
                            </div>
                            {orderDateTime && (
                              <div className="text-[11px] font-semibold text-slate-500 mt-0.5 tabular-nums">
                                {orderDateTime}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-extrabold ${sla.cls}`}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              {sla.label}
                            </span>
                            <span className="w-7 h-7 rounded-lg bg-white/80 border border-slate-200/80 text-slate-600 flex items-center justify-center">
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </span>
                          </div>
                        </div>

                        {isExpanded && (
                          <>
                            <div className="p-5 flex-1 space-y-3">
                              {sectorItems.map((item, idx) => (
                                <div
                                  key={idx}
                                  className="pb-2.5 border-b border-slate-100 last:border-none last:pb-0"
                                >
                                  <div className="text-lg font-black text-slate-900 uppercase leading-snug">
                                    <span className="text-[#bd1826]">{item.prd_qtd}x</span>{' '}
                                    {item.prd_descr}
                                  </div>
                                  {item.adicionais && item.adicionais.length > 0 && (
                                    <div className="mt-1 pl-4 space-y-0.5">
                                      {item.adicionais.map((a, i) => (
                                        <div
                                          key={i}
                                          className="text-sm font-bold text-slate-700"
                                        >
                                          + {a.adc_descr} ({a.adc_qtd}x)
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                  {item.prd_obs && (() => {
                                    const parsed = parseKitchenObs(item.prd_obs, item.prd_descr)
                                    if (parsed.choices.length === 0 && parsed.notes.length === 0) return null
                                    return (
                                      <div className="mt-1.5 space-y-1">
                                        {parsed.choices.length > 0 && (
                                          <div className="pl-3 space-y-0.5">
                                            {parsed.choices.map((ch, cIdx) => (
                                              <div
                                                key={cIdx}
                                                className="text-[15px] font-extrabold text-slate-800 leading-snug"
                                              >
                                                • {ch}
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                        {parsed.notes.map((nt, nIdx) => (
                                          <div
                                            key={nIdx}
                                            className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs font-extrabold flex items-start gap-1.5"
                                          >
                                            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                                            <span>OBS: {nt}</span>
                                          </div>
                                        ))}
                                      </div>
                                    )
                                  })()}
                                </div>
                              ))}
                            </div>

                            <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusChange(
                                    order,
                                    isNew ? 2 : origin.isBalcao ? 12 : 3,
                                  )
                                }
                                className={`flex-1 py-3 rounded-xl text-white text-sm font-extrabold transition cursor-pointer ${
                                  isNew
                                    ? 'bg-sky-600 hover:bg-sky-700'
                                    : 'bg-emerald-600 hover:bg-emerald-700'
                                }`}
                              >
                                {isNew
                                  ? 'Iniciar Preparo'
                                  : origin.isBalcao
                                    ? 'Pronto para Retirada ✓'
                                    : 'Pronto p/ Entrega ✓'}
                              </button>
                              <button
                                type="button"
                                onClick={() => printKitchenTicket(order)}
                                title="Imprimir comanda de produção"
                                className="p-3 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                            </div>
                          </>
                        )}
                      </article>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })()
      ) : (
        /* Modo Lista Responsiva */
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-4 py-3">Pedido</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Origem</th>
                  <th className="px-4 py-3">Tempo</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((order) => {
                  const style = cardStyleByStatus(order.status, order.tipo_entrega)
                  const mins = getElapsedMinutes(order.data_pedido)
                  const sla = getSlaBadge(mins, order.status === 4 || order.status === 6)
                  const origin = getOrderOrigin(order)
                  return (
                    <tr
                      key={order.pedido_num}
                      onClick={() => setDetailModalOrder(order)}
                      className="hover:bg-slate-50/80 transition cursor-pointer"
                    >
                      <td className="px-4 py-3 font-display font-extrabold text-slate-900">
                        #{order.pedido_sequencial}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-800">{order.customer_name}</div>
                        <div className="text-xs text-slate-400">{order.customer_phone}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold ${
                            origin.isBalcao
                              ? 'bg-orange-50 text-orange-700'
                              : 'bg-sky-50 text-sky-700'
                          }`}
                        >
                          {origin.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${sla.cls}`}
                        >
                          {sla.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-bold ${style.badge}`}
                        >
                          {order.status_descr}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-extrabold text-slate-900 tabular-nums">
                        {formatBRL(order.total_cents)}
                      </td>
                      <td
                        className="px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {style.nextStatus && (
                            <button
                              type="button"
                              onClick={() =>
                                handleStatusChange(order, style.nextStatus!.id)
                              }
                              className={`px-2.5 py-1.5 rounded-lg text-white text-xs font-bold cursor-pointer ${style.nextStatus.color}`}
                            >
                              {style.nextStatus.label}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => printReceipt(order)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal 1: Mapa do Cliente (estilo Uber — arrastar para ajustar pino) */}
      {mapModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900">
                  Localização — Pedido #{mapModalOrder.pedido_sequencial} ({mapModalOrder.customer_name})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatFullAddress(mapModalOrder)}
                </p>
              </div>
              <button
                onClick={() => setMapModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="text-xs text-slate-500 bg-sky-50 border border-sky-100 rounded-xl px-3 py-2">
                Arraste o mapa para ajustar o pino exato da entrega e clique em <b>Salvar Coordenadas</b>.
              </div>
              <div
                ref={singleMapContainerRef}
                className="h-[340px] w-full rounded-2xl border border-slate-200 overflow-hidden"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${mapCoords.lat},${mapCoords.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Navigation className="w-3.5 h-3.5 text-sky-600" />
                  Abrir no Google Maps
                </a>
                <button
                  type="button"
                  disabled={mapSaving}
                  onClick={saveAdjustedCoords}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {mapSaving ? 'Salvando...' : 'Salvar Coordenadas'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Mapa Geral de Todos os Pedidos Ativos */}
      {allMapOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900">
                  Mapa Geral de Entregas Ativas
                </h3>
                <p className="text-xs text-slate-500">
                  Clique nos pinos numerados para ver detalhes de cada entrega
                </p>
              </div>
              <button
                onClick={() => setAllMapOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4">
              <div
                ref={allMapContainerRef}
                className="h-[440px] w-full rounded-2xl border border-slate-200 overflow-hidden"
              />
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Detail Drawer */}
      {activeDrawerOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex justify-end"
          onClick={() => setDetailModalOrder(null)}
        >
          <div
            className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col anim-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-lg font-extrabold text-slate-900">
                    Pedido #{activeDrawerOrder.pedido_sequencial}
                  </h3>
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                    {getOrderOrigin(activeDrawerOrder).label}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Recebido em {activeDrawerOrder.data_pedido}
                </p>
              </div>
              <button
                onClick={() => setDetailModalOrder(null)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Drawer Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {activeDrawerOrder.status === 5 && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3">
                  <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-extrabold uppercase text-rose-800">
                      Pedido Cancelado
                    </div>
                    <p className="text-xs text-rose-700 mt-0.5">
                      {(activeDrawerOrder.dados_entrega as Record<string, string> | null)
                        ?.motivo_cancelamento ||
                        'Cancelado pelo painel administrativo.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Status Selector */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Status do Pedido
                </label>
                <select
                  value={activeDrawerOrder.status}
                  onChange={(e) =>
                    handleStatusChange(activeDrawerOrder, Number(e.target.value))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 font-bold text-sm text-slate-800 outline-none focus:border-rose-400 cursor-pointer"
                >
                  {statuses.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.status_descr}
                    </option>
                  ))}
                </select>
              </div>

              {/* Customer & Contact */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Cliente
                    </div>
                    <div className="font-bold text-slate-900 text-sm">
                      {activeDrawerOrder.customer_name}
                    </div>
                    {activeDrawerOrder.customer_phone && (
                      <div className="text-xs text-slate-500">
                        {activeDrawerOrder.customer_phone}
                      </div>
                    )}
                    {getOrderOrigin(activeDrawerOrder).attendant && (
                      <div className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 mt-1">
                        <UserCheck className="w-3.5 h-3.5" />
                        Atendente: {getOrderOrigin(activeDrawerOrder).attendant}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => sendWhatsAppSummary(activeDrawerOrder)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    WhatsApp
                  </button>
                </div>

                {getOrderScheduleLabel(activeDrawerOrder) && (
                  <div className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-extrabold">
                    📅 Pedido Agendado para: {getOrderScheduleLabel(activeDrawerOrder)}
                  </div>
                )}

                {activeDrawerOrder.tipo_entrega === 'balcao' && (
                  <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                    🛡️ {formatFullAddress(activeDrawerOrder)}
                  </div>
                )}

                {activeDrawerOrder.tipo_entrega === 'entrega' && (
                  <div className="pt-2 border-t border-slate-200/70 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs text-slate-600">
                        <span className="font-bold text-slate-700">Endereço: </span>
                        {formatFullAddress(activeDrawerOrder)}
                        {getOrderCoords(activeDrawerOrder) && (
                          <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                            <Navigation className="w-3 h-3" />
                            GPS compartilhado pelo cliente
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setMapModalOrder(activeDrawerOrder)}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-sky-600 hover:bg-sky-50 cursor-pointer shrink-0"
                        title="Ver / ajustar pino no mapa"
                      >
                        <MapPin className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Ações de Rota para o Motoboy */}
                    <div className="grid grid-cols-2 gap-2">
                      <a
                        href={
                          getOrderCoords(activeDrawerOrder)
                            ? `https://www.google.com/maps/dir/?api=1&destination=${getOrderCoords(activeDrawerOrder)!.lat},${getOrderCoords(activeDrawerOrder)!.lng}`
                            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(formatFullAddress(activeDrawerOrder))}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="py-2 px-2.5 rounded-xl bg-white hover:bg-sky-50 border border-slate-200 text-sky-700 text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Abrir no Maps
                      </a>
                      <button
                        type="button"
                        onClick={() => sendRouteToDriverWhatsApp(activeDrawerOrder)}
                        className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Bike className="w-3.5 h-3.5" />
                        Enviar p/ Motoboy
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Items */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Itens do Pedido
                </div>
                <div className="rounded-2xl border border-slate-200/80 divide-y divide-slate-100">
                  {(activeDrawerOrder.items || []).map((item, idx) => (
                    <div key={idx} className="p-3.5 text-xs space-y-1">
                      <div className="flex justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {item.prd_qtd}x {item.prd_descr}
                        </span>
                        <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                          {formatBRL(item.prd_valor * item.prd_qtd)}
                        </span>
                      </div>
                      {item.adicionais?.map((a, i) => (
                        <div
                          key={i}
                          className="flex justify-between pl-3 text-[11px] text-slate-500"
                        >
                          <span>
                            + {a.adc_descr} ({a.adc_qtd}x)
                          </span>
                          <span>+{formatBRL(a.adc_valor)}</span>
                        </div>
                      ))}
                      {item.prd_obs && (
                        <div className="pl-3 text-[11px] text-rose-600 font-semibold">
                          Obs: {item.prd_obs}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Financial & Logistics */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-slate-600">Taxa de Entrega</span>
                    <button
                      type="button"
                      onClick={() =>
                        feeMut.mutate({
                          pedido_num: activeDrawerOrder.pedido_num,
                          frete_cents: 0,
                        })
                      }
                      className="text-[11px] font-bold text-emerald-600 hover:underline cursor-pointer"
                    >
                      (Grátis)
                    </button>
                  </div>
                  <input
                    value={feeDrafts[activeDrawerOrder.pedido_num] ?? '0,00'}
                    onChange={(e) =>
                      setFeeDrafts((prev) => ({
                        ...prev,
                        [activeDrawerOrder.pedido_num]: e.target.value,
                      }))
                    }
                    onBlur={() => {
                      const cents = parseReaisToCents(
                        feeDrafts[activeDrawerOrder.pedido_num] || '0',
                      )
                      if (cents !== activeDrawerOrder.frete_cents) {
                        feeMut.mutate({
                          pedido_num: activeDrawerOrder.pedido_num,
                          frete_cents: cents,
                        })
                      }
                    }}
                    className="w-20 px-2 py-1 rounded-lg border border-slate-200 bg-white text-right font-bold text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600">
                    Cupom {activeDrawerOrder.cupom ? `(${activeDrawerOrder.cupom})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCouponModalOrder(activeDrawerOrder)
                      setCouponCode(activeDrawerOrder.cupom || '')
                      setCouponFeedback('')
                    }}
                    className="inline-flex items-center gap-1 text-rose-600 font-bold hover:underline cursor-pointer"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    {activeDrawerOrder.desconto_cents > 0
                      ? `-${formatBRL(activeDrawerOrder.desconto_cents)}`
                      : 'Aplicar cupom'}
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-600">Entregador</span>
                  <button
                    type="button"
                    onClick={() => openDriverModal(activeDrawerOrder)}
                    className="inline-flex items-center gap-1 font-bold text-slate-800 hover:text-rose-600 cursor-pointer"
                  >
                    <Bike className="w-3.5 h-3.5 text-emerald-600" />
                    {activeDrawerOrder.driver_name || 'Atribuir entregador'}
                  </button>
                </div>

                <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      Pagamento · {activeDrawerOrder.meio_pagamento}
                    </div>
                    <div className="font-display text-xl font-extrabold text-slate-900 tabular-nums">
                      {formatBRL(activeDrawerOrder.total_cents)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => printKitchenTicket(activeDrawerOrder)}
                      title="Imprimir Comanda de Produção (Cozinha)"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100 text-amber-800 text-xs font-extrabold cursor-pointer"
                    >
                      <ChefHat className="w-4 h-4" />
                      Cozinha
                    </button>
                    <button
                      type="button"
                      onClick={() => printReceipt(activeDrawerOrder)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      Imprimir
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Drawer Footer */}
            <div className="p-4 border-t border-slate-100 shrink-0 space-y-2">
              {activeDrawerOrder.rastreio && (
                <Link
                  to={`/pedido/${activeDrawerOrder.rastreio}`}
                  target="_blank"
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir Acompanhamento do Cliente
                </Link>
              )}
              {activeDrawerOrder.status !== 5 && (
                <button
                  type="button"
                  onClick={() => openCancelModal(activeDrawerOrder)}
                  className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Cancelar Pedido
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Cancelamento de Pedido */}
      {cancelModalOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCancelModalOrder(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden anim-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-gradient-to-r from-rose-600 to-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                  <XCircle className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-widest text-white/80">
                    Cancelamento pelo Sistema
                  </div>
                  <h3 className="font-display text-lg font-extrabold">
                    Cancelar Pedido #{cancelModalOrder.pedido_sequencial}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCancelModalOrder(null)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-extrabold text-slate-900 truncate">
                    {cancelModalOrder.customer_name}
                  </div>
                  <div className="text-slate-500 mt-0.5">
                    {cancelModalOrder.meio_pagamento.toUpperCase()} ·{' '}
                    {cancelModalOrder.tipo_entrega === 'entrega' ? 'Entrega' : 'Balcão / Retirada'}
                  </div>
                </div>
                <span className="font-display font-black text-base text-rose-600 tabular-nums shrink-0">
                  {formatBRL(cancelModalOrder.total_cents)}
                </span>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Motivo do cancelamento
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    'Cliente desistiu',
                    'Falta de ingrediente',
                    'Fora da área de entrega',
                    'Pedido duplicado',
                    'Erro no pagamento',
                    'Outro motivo',
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setCancelReason(reason)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold text-left transition cursor-pointer ${
                        cancelReason === reason
                          ? 'border-rose-500 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                  Observação adicional (opcional)
                </label>
                <input
                  value={cancelCustomReason}
                  onChange={(e) => setCancelCustomReason(e.target.value)}
                  placeholder="Ex: cliente ligou pedindo para refazer o pedido..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-rose-400 text-xs outline-none transition"
                />
              </div>

              {cancelPinError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {cancelPinError}
                </div>
              )}

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-[11px] text-amber-900 leading-relaxed">
                O pedido será removido do faturamento do dia, o cliente verá <b>Cancelado</b> no acompanhamento e o motoboy (se houver) ficará livre automaticamente.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCancelModalOrder(null)
                    setCancelSecurityPin('')
                    setCancelPinError('')
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={statusMut.isPending}
                  onClick={() => {
                    const finalMotivo = cancelCustomReason.trim()
                      ? `${cancelReason} — ${cancelCustomReason.trim()}`
                      : cancelReason
                    statusMut.mutate({
                      pedido_num: cancelModalOrder.pedido_num,
                      status: 5,
                      motivo: finalMotivo,
                      security_pin: cancelSecurityPin.trim() || undefined,
                    })
                  }}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-md shadow-rose-600/20 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  <XCircle className="w-4 h-4" />
                  {statusMut.isPending ? 'Cancelando...' : 'Confirmar Cancelamento'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Smart Dispatch: Selecionar Motorista Disponível antes de enviar p/ Rota */}
      {dispatchModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDispatchModal(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden anim-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-gradient-to-r from-indigo-600 to-sky-600 text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-widest text-white/80">
                  Despacho Inteligente
                </div>
                <h3 className="font-display text-lg font-extrabold">
                  Pedido #{dispatchModal.order.pedido_sequencial} · Enviar p/ Rota
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDispatchModal(null)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">
                    {dispatchModal.order.customer_name}
                  </div>
                  <div className="text-slate-500 mt-0.5 truncate">
                    {formatFullAddress(dispatchModal.order)}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-orange-100 text-orange-800 text-[11px] font-extrabold shrink-0">
                  +
                  {(dispatchModal.order.items || []).reduce(
                    (s, i) => s + (i.prd_qtd || 1),
                    0,
                  )}{' '}
                  comida(s)
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Entregadores com Espaço na Bag ({availableDrivers.length})
                  </label>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Livres ou em rota c/ vaga
                  </span>
                </div>

                {availableDrivers.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                    <div className="font-bold">
                      Nenhum entregador com espaço disponível no momento.
                    </div>
                    <p className="text-amber-800/80">
                      Todos os entregadores estão com a <b>bag cheia</b> ou <b>Offline</b>.
                      Assim que um pedido for concluído, o espaço e o status são liberados
                      automaticamente.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 max-h-60 overflow-y-auto pr-1">
                    {availableDrivers.map((d) => {
                      const picked = dispatchDriverId === d.id
                      const activeOrd = d.active_orders_count ?? 0
                      const activeFoods = d.active_items_count ?? 0
                      const cap = d.capacidade_bag ?? 3
                      const rotasHoje = d.rotas_hoje ?? 0
                      const pct = Math.min(100, Math.round((activeOrd / cap) * 100))

                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setDispatchDriverId(d.id)}
                          className={`p-3 rounded-2xl border-2 text-left space-y-2 transition cursor-pointer ${
                            picked
                              ? 'border-indigo-600 bg-indigo-50/70'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                  picked
                                    ? 'bg-indigo-600 text-white'
                                    : activeOrd > 0
                                      ? 'bg-sky-50 text-sky-600'
                                      : 'bg-emerald-50 text-emerald-600'
                                }`}
                              >
                                <Bike className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-extrabold text-slate-900 truncate">
                                  {d.nome}
                                </div>
                                <div className="text-[11px] text-slate-500">
                                  {activeOrd === 0
                                    ? 'Livre · Bag vazia'
                                    : `Levando ${activeOrd} pedido(s) · ${activeFoods} comida(s)`}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                  activeOrd === 0
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-sky-100 text-sky-700'
                                }`}
                              >
                                {activeOrd}/{cap} bag
                              </span>
                              <div className="text-[10px] font-semibold text-slate-400 mt-0.5">
                                {rotasHoje} rota(s) hoje
                              </div>
                            </div>
                          </div>

                          <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                activeOrd === 0 ? 'bg-emerald-500' : 'bg-sky-500'
                              }`}
                              style={{ width: `${Math.max(8, pct)}%` }}
                            />
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>

              {availableDrivers.length > 0 && (
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Valor da Corrida (R$)
                    </label>
                    <input
                      disabled={dispatchCortesia}
                      value={dispatchCortesia ? '0,00' : dispatchRideFee}
                      onChange={(e) => setDispatchRideFee(e.target.value)}
                      placeholder="Ex: 7,00"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold disabled:opacity-50"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setDispatchCortesia((v) => !v)}
                    className={`mt-4 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      dispatchCortesia
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    Cortesia
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDispatchModal(null)}
                  className="px-4 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                {availableDrivers.length > 0 ? (
                  <button
                    type="button"
                    disabled={!dispatchDriverId || statusMut.isPending}
                    onClick={() =>
                      statusMut.mutate({
                        pedido_num: dispatchModal.order.pedido_num,
                        status: dispatchModal.targetStatus,
                        entregador_id: dispatchDriverId!,
                        valor_corrida_cents: dispatchCortesia
                          ? 0
                          : parseReaisToCents(dispatchRideFee),
                      })
                    }
                    className="flex-1 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-md transition cursor-pointer disabled:opacity-50"
                  >
                    {statusMut.isPending
                      ? 'Despachando...'
                      : 'Confirmar Motorista & Sair p/ Rota'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={statusMut.isPending}
                    onClick={() =>
                      statusMut.mutate({
                        pedido_num: dispatchModal.order.pedido_num,
                        status: dispatchModal.targetStatus,
                      })
                    }
                    className="flex-1 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Enviar p/ Rota sem motorista
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Atribuir Entregador */}
      {driverModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                Logística — Pedido #{driverModalOrder.pedido_sequencial}
              </h3>
              <button
                onClick={() => setDriverModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Entregador
                </label>
                <select
                  value={modalDriverId}
                  onChange={(e) => setModalDriverId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Selecione o entregador disponível...</option>
                  {drivers
                    .filter(
                      (d) =>
                        d.status === 'DISPONIVEL' ||
                        d.status === 'ATIVO' ||
                        d.id === driverModalOrder.entregador_id,
                    )
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nome} ({d.status === 'ATIVO' ? 'DISPONÍVEL' : d.status})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Valor da corrida (R$)
                </label>
                <input
                  disabled={modalCortesia}
                  value={modalCortesia ? '0,00' : modalRideFee}
                  onChange={(e) => setModalRideFee(e.target.value)}
                  placeholder="Ex: 7,00"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm disabled:opacity-50"
                />
              </div>

              <button
                type="button"
                onClick={() => setModalCortesia((v) => !v)}
                className={`w-full py-2.5 px-4 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer ${
                  modalCortesia
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                {modalCortesia ? (
                  <>
                    <Check className="w-4 h-4" /> Cortesia ativada — custo grátis
                  </>
                ) : (
                  <>
                    <Gift className="w-4 h-4" /> Cortesia (custo grátis)
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!modalDriverId || logisticsMut.isPending}
                onClick={() =>
                  logisticsMut.mutate({
                    pedido_num: driverModalOrder.pedido_num,
                    entregador_id: Number(modalDriverId),
                    valor_corrida_cents: modalCortesia
                      ? 0
                      : parseReaisToCents(modalRideFee),
                  })
                }
                className="w-full py-3 rounded-xl bg-gradient-to-r from-orange-500 to-rose-600 text-white font-bold text-sm shadow-md disabled:opacity-50 cursor-pointer"
              >
                Confirmar Logística
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 5: Aplicar Cupom */}
      {couponModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">
                Aplicar Cupom — Pedido #{couponModalOrder.pedido_sequencial}
              </h3>
              <button
                onClick={() => setCouponModalOrder(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <input
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Ex: BEMVINDO10"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm uppercase font-mono"
              />
              {couponFeedback && (
                <div className="text-xs text-rose-600 font-semibold">{couponFeedback}</div>
              )}
              <button
                type="button"
                disabled={!couponCode.trim() || couponMut.isPending}
                onClick={() =>
                  couponMut.mutate({
                    pedido_num: couponModalOrder.pedido_num,
                    cupom: couponCode,
                  })
                }
                className="w-full py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                Aplicar Cupom
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
