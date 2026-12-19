import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Bike,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  CreditCard,
  FileText,
  Info,
  MapPin,
  MessageCircle,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  Star,
  Store,
  Tag,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react'
import { apiFetch, TrackOrderData } from '../lib/api'
import { formatBRL } from '../lib/format'
import { resolveStatusTheme } from '../lib/statusTheme'
import { buildPixBrCode, getPixQrImageUrl } from '../lib/pixUtils'

interface TimelineStep {
  id: number
  key: string
  label: string
  icon: typeof FileText
  statuses: number[]
  message: string
}

type OrderMode = 'entrega' | 'mesa' | 'balcao'

function resolveOrderMode(tipo?: string): OrderMode {
  const t = (tipo || '').toLowerCase().trim()
  if (t === 'mesa') return 'mesa'
  if (t === 'balcao' || t === 'retirada') return 'balcao'
  return 'entrega'
}

function getTimelineSteps(mode: OrderMode): TimelineStep[] {
  if (mode === 'mesa') {
    return [
      {
        id: 1,
        key: 'pedido',
        label: 'PEDIDO',
        icon: FileText,
        statuses: [1, 7],
        message: 'Recebemos o pedido da sua mesa! Aguardando confirmação.',
      },
      {
        id: 2,
        key: 'preparo',
        label: 'PREPARO',
        icon: ChefHat,
        statuses: [8, 2],
        message: 'Sua comida está sendo preparada na cozinha!',
      },
      {
        id: 3,
        key: 'mesa',
        label: 'NA MESA',
        icon: UtensilsCrossed,
        statuses: [12, 3, 11, 4, 6],
        message: 'Pedido pronto! Estamos levando até a sua mesa.',
      },
    ]
  }
  if (mode === 'balcao') {
    return [
      {
        id: 1,
        key: 'pedido',
        label: 'PEDIDO',
        icon: FileText,
        statuses: [1, 7],
        message: 'Recebemos seu pedido! Aguardando confirmação da cozinha.',
      },
      {
        id: 2,
        key: 'preparo',
        label: 'PREPARO',
        icon: ChefHat,
        statuses: [8, 2],
        message: 'Seu pedido está sendo preparado para retirada no balcão!',
      },
      {
        id: 3,
        key: 'retirada',
        label: 'RETIRADA',
        icon: Store,
        statuses: [12, 3, 11, 4, 6],
        message: 'Seu pedido está pronto! Já pode retirar no balcão.',
      },
    ]
  }
  return [
    {
      id: 1,
      key: 'pedido',
      label: 'PEDIDO',
      icon: FileText,
      statuses: [1, 7],
      message: 'Recebemos seu pedido! Aguardando confirmação da cozinha.',
    },
    {
      id: 2,
      key: 'aceito',
      label: 'ACEITO',
      icon: Check,
      statuses: [8],
      message: 'Pedido confirmado! Logo começaremos o preparo.',
    },
    {
      id: 3,
      key: 'preparo',
      label: 'PREPARO',
      icon: ChefHat,
      statuses: [2, 12],
      message: 'Sua comida está sendo preparada com todo capricho!',
    },
    {
      id: 4,
      key: 'entrega',
      label: 'ENTREGA',
      icon: Bike,
      statuses: [3, 11, 4, 6],
      message: 'Seu pedido saiu para entrega e já está a caminho!',
    },
  ]
}

function stepRank(status: number, mode: OrderMode): number {
  if (mode === 'mesa' || mode === 'balcao') {
    if (status === 1 || status === 7) return 1
    if (status === 8 || status === 2) return 2
    if (status === 12 || status === 3 || status === 11 || status === 4 || status === 6) return 3
    return 0
  }
  if (status === 1 || status === 7) return 1
  if (status === 8) return 2
  if (status === 2 || status === 12) return 3
  if (status === 3 || status === 11 || status === 4 || status === 6) return 4
  return 0
}

function getDisplayStatusLabel(status: number, fallback: string, mode: OrderMode): string {
  if (mode === 'mesa') {
    if (status === 12 || status === 3 || status === 11) return 'Pronto — Indo para a mesa'
    if (status === 4 || status === 6) return 'Servido na mesa'
  }
  if (mode === 'balcao') {
    if (status === 12 || status === 3 || status === 11) return 'Pronto para retirada'
    if (status === 4 || status === 6) return 'Retirado no balcão'
  }
  return fallback
}

function extractHour(isoOrBr: string | undefined): string {
  if (!isoOrBr) return '--:--'
  const m = isoOrBr.match(/(\d{2}:\d{2})/)
  return m ? m[1] : '--:--'
}

function formatDateBR(raw: string | undefined): string {
  if (!raw) return ''
  const m = raw.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/)
  if (m) return `${m[3]}/${m[2]}/${m[1]} às ${m[4]}`
  return raw
}

export function TrackOrderPage() {
  const { rastreio = '' } = useParams()
  const [copied, setCopied] = useState(false)
  const [pixCopied, setPixCopied] = useState<'code' | 'key' | null>(null)
  const [manualPixSent, setManualPixSent] = useState(false)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [onlinePay, setOnlinePay] = useState<TrackOrderData['online_payment']>(null)
  const [onlinePayLoading, setOnlinePayLoading] = useState(false)
  const [onlinePayError, setOnlinePayError] = useState<string | null>(null)
  const [payCountdownSecs, setPayCountdownSecs] = useState<number | null>(null)
  const onlinePayRequestedRef = useRef(false)
  const prevStatusRef = useRef<number | null>(null)

  // Avaliação pós-entrega (sobe automaticamente quando o pedido chega em Entregue/Finalizado)
  const [reviewModalOpen, setReviewModalOpen] = useState(false)
  const [reviewAutoOpened, setReviewAutoOpened] = useState(false)
  const [reviewRating, setReviewRating] = useState(5)
  const [reviewTags, setReviewTags] = useState<string[]>([])
  const [reviewComment, setReviewComment] = useState('')
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const [reviewDone, setReviewDone] = useState<{ rating: number; comment: string } | null>(null)

  const { data, isLoading, error, isFetching, refetch } = useQuery({
    queryKey: ['track-order', rastreio],
    queryFn: () => apiFetch<TrackOrderData>(`/api/public/track/${rastreio}`),
    refetchInterval: 2500,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    staleTime: 0,
    enabled: Boolean(rastreio),
  })

  const isOrderDelivered = Boolean(data && (data.status === 4 || data.status === 6))

  const { data: existingReview, refetch: refetchReview } = useQuery<{
    reviewed: boolean
    review: { rating: number; comment: string } | null
  }>({
    queryKey: ['track-order-review', rastreio],
    queryFn: () => apiFetch(`/api/public/track/${rastreio}/review`),
    enabled: Boolean(rastreio && isOrderDelivered),
  })

  useEffect(() => {
    if (existingReview?.reviewed && existingReview.review) {
      setReviewDone(existingReview.review)
      setReviewModalOpen(false)
    } else if (isOrderDelivered && existingReview && !existingReview.reviewed && !reviewAutoOpened) {
      setReviewAutoOpened(true)
      setReviewModalOpen(true)
    }
  }, [existingReview, isOrderDelivered, reviewAutoOpened])

  const submitReview = async () => {
    if (!rastreio || reviewSubmitting) return
    setReviewSubmitting(true)
    try {
      await apiFetch(`/api/public/track/${rastreio}/review`, {
        method: 'POST',
        body: JSON.stringify({
          rating: reviewRating,
          tags: reviewTags,
          comment: reviewComment.trim(),
        }),
      })
      setReviewDone({ rating: reviewRating, comment: reviewComment.trim() })
      setReviewModalOpen(false)
      void refetchReview()
    } catch {
      // ignore
    } finally {
      setReviewSubmitting(false)
    }
  }

  // Sincronização instantânea entre abas quando a loja altera o status no Painel
  useEffect(() => {
    if (!data) return
    if (data.online_payment) {
      setOnlinePay(data.online_payment)
      return
    }
    const pm = (data.meio_pagamento || '').toLowerCase()
    const wantsGateway = pm === 'pix_online' || pm === 'cartao_online'
    const hasGw = data.gateway_provider === 'mercadopago' || data.gateway_provider === 'pagseguro'
    if (
      wantsGateway &&
      hasGw &&
      data.status !== 5 &&
      data.status !== 4 &&
      data.status !== 6 &&
      !onlinePayRequestedRef.current
    ) {
      onlinePayRequestedRef.current = true
      setOnlinePayLoading(true)
      setOnlinePayError(null)
      apiFetch<NonNullable<TrackOrderData['online_payment']>>(
        `/api/public/payment/create/${rastreio}`,
        { method: 'POST' },
      )
        .then((res) => {
          setOnlinePay(res)
          refetch()
        })
        .catch((err: Error) => {
          setOnlinePayError(err.message || 'Erro ao gerar cobrança online')
        })
        .finally(() => setOnlinePayLoading(false))
    }
  }, [data, rastreio, refetch])

  // Contagem regressiva de 10 minutos para pagamento online no Cardápio
  useEffect(() => {
    if (!data || data.status !== 7) {
      setPayCountdownSecs(null)
      return
    }
    const calcRemaining = () => {
      const raw = (data.data_pedido || '').trim()
      if (!raw) return 600
      const iso = raw.includes('Z') || raw.includes('+') ? raw : `${raw.replace(' ', 'T')}Z`
      const parsed = Date.parse(iso)
      if (Number.isNaN(parsed)) return 600
      const elapsed = Math.floor((Date.now() - parsed) / 1000)
      return Math.max(0, 600 - Math.max(0, elapsed))
    }
    setPayCountdownSecs(calcRemaining())
    const tick = setInterval(() => {
      const rem = calcRemaining()
      setPayCountdownSecs(rem)
      if (rem <= 0) {
        clearInterval(tick)
        refetch()
      }
    }, 1000)
    return () => clearInterval(tick)
  }, [data?.status, data?.data_pedido, refetch])

  // Polling automático de confirmação do pagamento online (Mercado Pago / PagSeguro)
  const onlinePayStatus = onlinePay?.status
  useEffect(() => {
    if (!rastreio || !onlinePayStatus || onlinePayStatus === 'approved' || onlinePayStatus === 'expired') return
    const t = setInterval(() => {
      apiFetch<NonNullable<TrackOrderData['online_payment']>>(
        `/api/public/payment/status/${rastreio}`,
      )
        .then((res) => {
          setOnlinePay(res)
          if (res.status === 'approved' || res.status === 'expired') refetch()
        })
        .catch(() => {})
    }, 3500)
    return () => clearInterval(t)
  }, [rastreio, onlinePayStatus, refetch])

  // Sincronização de notificações de status
  useEffect(() => {
    try {
      const ch = new BroadcastChannel('fortal-live-sync')
      ch.onmessage = () => {
        refetch()
      }
      return () => ch.close()
    } catch {
      return undefined
    }
  }, [refetch])

  // Aviso visual ao vivo sempre que o status mudar
  useEffect(() => {
    if (!data) return
    if (prevStatusRef.current !== null && prevStatusRef.current !== data.status) {
      setStatusNotice(`Status atualizado: ${data.status_descr}`)
      const t = setTimeout(() => setStatusNotice(null), 5000)
      prevStatusRef.current = data.status
      return () => clearTimeout(t)
    }
    prevStatusRef.current = data.status
  }, [data?.status, data?.status_descr])

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-500">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#bd1826] to-[#e87238] text-white flex items-center justify-center animate-pulse shadow-lg">
          <ShoppingBag className="w-7 h-7" />
        </div>
        <p className="text-sm font-semibold">Buscando status do seu pedido...</p>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center max-w-md shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-[#bd1826] mx-auto flex items-center justify-center mb-3">
            <XCircle className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">
            Pedido não encontrado
          </h1>
          <p className="text-sm text-slate-500 mt-2">
            Verifique o link de acompanhamento enviado pela loja.
          </p>
        </div>
      </div>
    )
  }

  const orderMode = resolveOrderMode(data.tipo_entrega)
  const timelineSteps = getTimelineSteps(orderMode)
  const totalSteps = timelineSteps.length
  const currentRank = stepRank(data.status, orderMode)
  const isCanceled = data.status === 5
  const isFinished = data.status === 4 || data.status === 6
  const firstName = data.customer_name?.trim().split(/\s+/)[0] || 'Cliente'
  const orderNum = data.pedido_sequencial || data.pedido_num
  const grandTotal = data.total_cents
  const subtotalProducts = Math.max(
    0,
    data.total_cents - data.frete_cents + data.desconto_cents,
  )
  const displayStatusLabel = getDisplayStatusLabel(
    data.status,
    data.status_descr,
    orderMode,
  )

  const theme = data.theme
  const resolvedTheme = resolveStatusTheme(theme)
  const accentColor = resolvedTheme.accent
  const isDark = resolvedTheme.isDark
  const headerStyle = resolvedTheme.headerStyle
  const showLogo = resolvedTheme.showLogo && Boolean(data.store_logo)
  const greetingText = resolvedTheme.greeting.replace(/\{nome\}/gi, firstName)

  const defaultStageMsg =
    timelineSteps[Math.max(0, currentRank - 1)]?.message ||
    'Acompanhe o andamento em tempo real.'

  const currentMessage = isCanceled
    ? 'Este pedido foi cancelado.'
    : isFinished
      ? theme?.status_msg_finished?.trim() ||
        (orderMode === 'mesa'
          ? 'Pedido servido na mesa! Bom apetite.'
          : orderMode === 'balcao'
            ? 'Pedido retirado! Esperamos que aproveite.'
            : 'Pedido entregue e finalizado! Esperamos que aproveite.')
      : currentRank === 1 && theme?.status_msg_pending?.trim()
        ? theme.status_msg_pending.trim()
        : ((orderMode === 'entrega' && currentRank === 3) ||
              (orderMode !== 'entrega' && currentRank === 2)) &&
            theme?.status_msg_preparing?.trim()
          ? theme.status_msg_preparing.trim()
          : currentRank === totalSteps && theme?.status_msg_delivery?.trim()
            ? theme.status_msg_delivery.trim()
            : defaultStageMsg

  const timeForStep = (step: TimelineStep): string => {
    if (step.id === 1) return extractHour(data.data_pedido)
    const ev = (data.events || []).find((e) => step.statuses.includes(e.status))
    if (ev) return extractHour(ev.data_evento)
    if (currentRank >= step.id && isFinished && step.id === totalSteps) {
      const last = data.events?.[data.events.length - 1]
      return extractHour(last?.data_evento)
    }
    return '--:--'
  }

  const copyTrackLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // ignore
    }
  }

  const addr = data.dados_entrega
  const fullAddress = addr
    ? [addr.endereco, addr.numero].filter(Boolean).join(', ')
    : ''

  const addrRec = addr as Record<string, unknown> | null
  const schedDateIso =
    addrRec && typeof addrRec.agendamento_data === 'string'
      ? addrRec.agendamento_data.trim()
      : ''
  const schedTimeStr =
    addrRec && typeof addrRec.agendamento_hora === 'string'
      ? addrRec.agendamento_hora.trim()
      : ''
  const schedLabel =
    (addrRec && typeof addrRec.agendamento_label === 'string' && addrRec.agendamento_label.trim()) ||
    (schedDateIso && schedTimeStr
      ? `${schedDateIso.split('-').reverse().join('/')} às ${schedTimeStr}`
      : '')
  const isScheduledOrder = Boolean(addrRec?.agendado || schedLabel)
  const isScheduledPending =
    isScheduledOrder && (data.status === 1 || data.status === 7) && !isCanceled && !isFinished

  const pmLower = (data.meio_pagamento || '').toLowerCase()
  const isOnlinePayMethod =
    pmLower === 'pix_online' ||
    pmLower === 'cartao_online' ||
    pmLower.includes('pix') ||
    pmLower.includes('picpay') ||
    Boolean(onlinePay)
  const isOnlinePaid = onlinePay?.status === 'approved'
  const isAwaitingOnlinePayment =
    isOnlinePayMethod &&
    !isOnlinePaid &&
    (data.status === 1 || data.status === 7) &&
    !isCanceled &&
    !isFinished

  let schedCountdown = ''
  if (isScheduledPending && schedDateIso && schedTimeStr) {
    const target = new Date(`${schedDateIso}T${schedTimeStr}:00`)
    if (!Number.isNaN(target.getTime())) {
      const diffMin = Math.round((target.getTime() - Date.now()) / 60000)
      if (diffMin <= 0) {
        schedCountdown = 'Chegou o horário! Em breve a cozinha inicia o preparo.'
      } else if (diffMin < 60) {
        schedCountdown = `Faltam ${diffMin} min para o horário agendado`
      } else if (diffMin < 1440) {
        const h = Math.floor(diffMin / 60)
        const m = diffMin % 60
        schedCountdown = `Faltam ${h}h${m > 0 ? ` e ${m} min` : ''} para o horário agendado`
      } else {
        const d = Math.floor(diffMin / 1440)
        const h = Math.floor((diffMin % 1440) / 60)
        schedCountdown = `Falta${d > 1 ? 'm' : ''} ${d} dia${d > 1 ? 's' : ''}${h > 0 ? ` e ${h}h` : ''}`
      }
    }
  }

  return (
    <div
      className={`min-h-screen pb-28 transition-colors ${
        isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-100/80 text-slate-900'
      }`}
    >
      {statusNotice && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-2xl bg-slate-900 text-white text-xs font-extrabold shadow-2xl flex items-center gap-2 border border-emerald-400/40 anim-fade-in">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
          {statusNotice}
        </div>
      )}
      {/* Faixa superior da marca personalizada */}
      <div
        className="w-full relative overflow-hidden pt-4 pb-16"
        style={{
          background: resolvedTheme.headerBg,
          borderBottom:
            headerStyle === 'minimal'
              ? isDark
                ? '1px solid rgba(255,255,255,0.08)'
                : '1px solid #e2e8f0'
              : undefined,
        }}
      >
        {headerStyle !== 'minimal' && (
          <div
            className="absolute inset-0 opacity-20 bg-repeat-x bg-bottom pointer-events-none"
            style={{
              backgroundImage:
                "url('/assets/img/fortaldelivery/fortaldeliverycity.png')",
              backgroundSize: 'auto 78px',
            }}
          />
        )}
        <div
          className={`relative max-w-3xl mx-auto px-4 flex flex-wrap items-center justify-between gap-3 ${
            headerStyle === 'minimal'
              ? isDark
                ? 'text-slate-100'
                : 'text-slate-800'
              : 'text-white'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {showLogo && (
              <img
                src={data.store_logo}
                alt={data.store_name}
                className="w-8 h-8 rounded-full object-cover ring-2 ring-white/80 shadow-xs bg-white shrink-0"
              />
            )}
            <span
              className={`inline-flex items-center gap-2 px-3 py-1 rounded-full backdrop-blur-xs text-xs font-bold ${
                headerStyle === 'minimal'
                  ? isDark
                    ? 'bg-white/10 text-slate-200'
                    : 'bg-slate-100 text-slate-700'
                  : 'bg-black/20 text-white'
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Acompanhamento em tempo real
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={copyTrackLink}
              className={`group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-xs text-[11px] font-bold transition cursor-pointer ${
                headerStyle === 'minimal'
                  ? isDark
                    ? 'bg-white/10 hover:bg-white/20 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Copiado!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 anim-pop" /> Copiar Link
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => refetch()}
              title="Atualizar status agora"
              className={`group w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                headerStyle === 'minimal'
                  ? isDark
                    ? 'bg-white/10 hover:bg-white/20 text-slate-200'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : 'anim-spin'}`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Conteúdo Principal */}
      <div className="max-w-3xl mx-auto px-4 -mt-10 relative z-10 space-y-5">
        {/* Card 1: Status + Saudação + Timeline Horizontal Moderna */}
        <div
          className={`rounded-3xl border shadow-xl overflow-hidden ${
            isDark
              ? 'bg-slate-900 border-slate-800 shadow-black/40'
              : 'bg-white border-slate-200/70 shadow-slate-900/8'
          }`}
        >
          {/* Barra superior fina de destaque por estado */}
          <div
            className="h-1.5 w-full"
            style={{
              background: isCanceled
                ? '#e11d48'
                : isFinished
                  ? '#10b981'
                  : isAwaitingOnlinePayment
                    ? 'linear-gradient(90deg, #f59e0b, #ea580c)'
                    : isScheduledPending
                      ? 'linear-gradient(90deg, #6366f1, #8b5cf6)'
                      : resolvedTheme.progressBg,
            }}
          />

          <div className="p-5 sm:p-7 space-y-5">
            {/* Cabeçalho limpo: saudação + badge de status */}
            <div className="flex flex-col items-center text-center gap-2">
              <span
                className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border shadow-2xs"
                style={
                  isCanceled
                    ? {
                        backgroundColor: isDark ? 'rgba(225,29,72,0.18)' : '#fff1f2',
                        color: isDark ? '#fda4af' : '#be123c',
                        borderColor: isDark ? 'rgba(225,29,72,0.35)' : '#fecdd3',
                      }
                    : isFinished
                      ? {
                          backgroundColor: isDark ? 'rgba(16,185,129,0.18)' : '#ecfdf5',
                          color: isDark ? '#6ee7b7' : '#047857',
                          borderColor: isDark ? 'rgba(16,185,129,0.35)' : '#a7f3d0',
                        }
                      : isAwaitingOnlinePayment
                        ? {
                            backgroundColor: isDark ? 'rgba(245,158,11,0.18)' : '#fffbeb',
                            color: isDark ? '#fcd34d' : '#b45309',
                            borderColor: isDark ? 'rgba(245,158,11,0.4)' : '#fde68a',
                          }
                        : isScheduledPending
                          ? {
                              backgroundColor: isDark ? 'rgba(99,102,241,0.18)' : '#eef2ff',
                              color: isDark ? '#c7d2fe' : '#4338ca',
                              borderColor: isDark ? 'rgba(99,102,241,0.4)' : '#c7d2fe',
                            }
                          : {
                              backgroundColor: isDark ? `${accentColor}26` : `${accentColor}12`,
                              color: isDark ? '#ffffff' : accentColor,
                              borderColor: `${accentColor}38`,
                            }
                }
              >
                <span className="relative flex h-2 w-2">
                  {!isCanceled && !isFinished && (
                    <span
                      className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                      style={{
                        backgroundColor: isAwaitingOnlinePayment
                          ? '#f59e0b'
                          : isScheduledPending
                            ? '#6366f1'
                            : accentColor,
                      }}
                    />
                  )}
                  <span
                    className="relative inline-flex rounded-full h-2 w-2"
                    style={{
                      backgroundColor: isCanceled
                        ? '#e11d48'
                        : isFinished
                          ? '#10b981'
                          : isAwaitingOnlinePayment
                            ? '#f59e0b'
                            : isScheduledPending
                              ? '#6366f1'
                              : accentColor,
                    }}
                  />
                </span>
                {isAwaitingOnlinePayment
                  ? 'Aguardando Pagamento'
                  : isScheduledPending
                    ? '📅 Pedido Agendado'
                    : displayStatusLabel}
              </span>

              <div>
                <h1
                  className={`text-2xl sm:text-3xl font-black tracking-tight ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {greetingText}
                </h1>
                <div className="flex items-center justify-center gap-2 mt-1 text-xs font-medium text-slate-500">
                  <span
                    className={`px-2 py-0.5 rounded-md font-extrabold tabular-nums ${
                      isDark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-800'
                    }`}
                  >
                    Pedido #{orderNum}
                  </span>
                  {data.data_pedido && (
                    <>
                      <span>·</span>
                      <span>{formatDateBR(data.data_pedido)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Banner elegante do status atual */}
            {isAwaitingOnlinePayment ? (
              <div
                className={`rounded-2xl border p-4 flex items-start gap-3.5 text-left ${
                  isDark
                    ? 'bg-amber-950/35 border-amber-700/60 text-amber-100'
                    : 'bg-gradient-to-br from-amber-50 to-orange-50/70 border-amber-200/90 text-amber-950'
                }`}
              >
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Pagamento pendente
                  </div>
                  <p className="text-sm font-extrabold leading-snug">
                    Aguardando pagamento para confirmação
                  </p>
                  <p
                    className={`text-xs leading-relaxed ${
                      isDark ? 'text-amber-200/80' : 'text-amber-900/80'
                    }`}
                  >
                    Conclua o pagamento online abaixo para liberarmos seu pedido imediatamente para a cozinha.
                  </p>
                </div>
              </div>
            ) : isScheduledPending ? (
              <div
                className={`rounded-2xl border p-4 space-y-2.5 text-left ${
                  isDark
                    ? 'bg-indigo-950/50 border-indigo-700/70 text-indigo-100'
                    : 'bg-indigo-50/90 border-indigo-200 text-indigo-950'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs text-lg">
                    📅
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-500">
                      Agendamento Confirmado
                    </div>
                    <div className="text-sm sm:text-base font-extrabold leading-tight mt-0.5">
                      {schedLabel || 'Horário agendado confirmado'}
                    </div>
                  </div>
                </div>
                {schedCountdown && (
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${
                      isDark
                        ? 'bg-indigo-900/80 text-indigo-200 border border-indigo-700'
                        : 'bg-white text-indigo-700 border border-indigo-200'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {schedCountdown}
                  </div>
                )}
                <p
                  className={`text-xs leading-relaxed ${
                    isDark ? 'text-indigo-200/90' : 'text-indigo-900/80'
                  }`}
                >
                  Seu pedido está reservado com segurança! Ele entrará em preparo próximo ao horário combinado.
                </p>
              </div>
            ) : (
              <div
                className={`rounded-2xl border px-4 py-3.5 flex items-center gap-3.5 text-left ${
                  isCanceled
                    ? isDark
                      ? 'bg-rose-950/35 border-rose-800/60 text-rose-200'
                      : 'bg-rose-50/80 border-rose-200/80 text-rose-900'
                    : isFinished
                      ? isDark
                        ? 'bg-emerald-950/35 border-emerald-800/60 text-emerald-200'
                        : 'bg-emerald-50/80 border-emerald-200/80 text-emerald-950'
                      : isDark
                        ? 'bg-slate-800/70 border-slate-700/80 text-slate-100'
                        : 'bg-slate-50/90 border-slate-200/80 text-slate-900'
                }`}
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-xs"
                  style={
                    isCanceled
                      ? { backgroundColor: '#e11d48', color: '#ffffff' }
                      : isFinished
                        ? { backgroundColor: '#10b981', color: '#ffffff' }
                        : { backgroundColor: accentColor, color: '#ffffff' }
                  }
                >
                  {isCanceled ? (
                    <XCircle className="w-5 h-5" />
                  ) : isFinished ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : currentRank >= 4 ? (
                    <Bike className="w-5 h-5" />
                  ) : currentRank === 3 || (orderMode !== 'entrega' && currentRank === 2) ? (
                    <ChefHat className="w-5 h-5" />
                  ) : (
                    <Clock className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    {isCanceled
                      ? 'Pedido cancelado'
                      : isFinished
                        ? 'Pedido concluído'
                        : `Etapa ${Math.max(1, currentRank)} de ${totalSteps}`}
                  </div>
                  <p className="text-xs sm:text-sm font-bold leading-snug mt-0.5">
                    {currentMessage}
                  </p>
                </div>
              </div>
            )}

            {/* Timeline Horizontal Limpa e Moderna */}
            {!isScheduledPending && (
              isCanceled ? (
                <div
                  className={`p-3.5 rounded-2xl border text-center text-xs font-semibold ${
                    isDark
                      ? 'bg-rose-950/40 border-rose-800/70 text-rose-300'
                      : 'bg-rose-50/70 border-rose-200/80 text-rose-700'
                  }`}
                >
                  Entre em contato com o estabelecimento pelo botão abaixo se precisar de ajuda.
                </div>
              ) : (
                <div className="pt-2 pb-1 relative px-1 sm:px-6">
                  {/* Trilho de progresso */}
                  <div
                    className={`absolute top-[28px] h-1 rounded-full ${
                      isDark ? 'bg-slate-800' : 'bg-slate-200/90'
                    } ${
                      totalSteps === 3 ? 'left-[16.66%] right-[16.66%]' : 'left-[12.5%] right-[12.5%]'
                    }`}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${
                          isAwaitingOnlinePayment
                            ? 0
                            : totalSteps <= 1
                              ? 100
                              : Math.min(
                                  100,
                                  Math.max(0, ((currentRank - 1) / (totalSteps - 1)) * 100),
                                )
                        }%`,
                        background: isFinished ? '#10b981' : resolvedTheme.progressBg,
                      }}
                    />
                  </div>

                  <div
                    className={`relative grid gap-2 ${
                      totalSteps === 3 ? 'grid-cols-3' : 'grid-cols-4'
                    }`}
                  >
                    {timelineSteps.map((step) => {
                      const isPayStep = isAwaitingOnlinePayment && step.id === 1
                      const Icon = isPayStep ? CreditCard : step.icon
                      const reached = currentRank >= step.id
                      const isCurrent = currentRank === step.id && !isFinished
                      const isCompleted = reached && !isCurrent
                      const isLast = step.id === totalSteps
                      const stepTime = timeForStep(step)
                      const activeCol = isPayStep ? '#f59e0b' : accentColor
                      return (
                        <div
                          key={step.key}
                          className="flex flex-col items-center text-center"
                        >
                          <div
                            className={`w-11 h-11 rounded-full flex items-center justify-center transition-all duration-300 border-2 ${
                              isCurrent ? 'scale-105 shadow-md' : isCompleted ? 'shadow-xs' : ''
                            }`}
                            style={
                              isCurrent
                                ? {
                                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                                    borderColor: activeCol,
                                    color: activeCol,
                                    boxShadow: `0 0 0 4px ${activeCol}20`,
                                  }
                                : isCompleted
                                  ? {
                                      backgroundColor: isFinished ? '#10b981' : accentColor,
                                      borderColor: isFinished ? '#10b981' : accentColor,
                                      color: '#ffffff',
                                    }
                                  : {
                                      backgroundColor: isDark ? '#0f172a' : '#f8fafc',
                                      borderColor: isDark ? '#334155' : '#e2e8f0',
                                      color: '#94a3b8',
                                    }
                            }
                          >
                            {isCompleted && isLast && isFinished ? (
                              <PackageCheck className="w-5 h-5" />
                            ) : isCompleted ? (
                              <Check className="w-4 h-4 stroke-[2.75]" />
                            ) : (
                              <Icon className="w-4 h-4" />
                            )}
                          </div>
                          <span
                            className={`mt-2 text-[10.5px] font-extrabold tracking-wide ${
                              !reached
                                ? 'text-slate-400'
                                : isFinished
                                  ? isDark
                                    ? 'text-emerald-400'
                                    : 'text-emerald-700'
                                  : isCurrent
                                    ? ''
                                    : isDark
                                      ? 'text-slate-200'
                                      : 'text-slate-800'
                            }`}
                            style={isCurrent ? { color: isDark ? '#ffffff' : activeCol } : undefined}
                          >
                            {isPayStep ? 'PAGAMENTO' : step.label}
                          </span>
                          {reached && stepTime !== '--:--' && (
                            <span
                              className={`text-[10px] font-mono mt-0.5 ${
                                isDark ? 'text-slate-400' : 'text-slate-500'
                              }`}
                            >
                              {stepTime}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            )}
          </div>

          {/* Card ao vivo do Entregador quando a loja despachar (apenas para Delivery) */}
          {orderMode === 'entrega' && data.driver_name && !isCanceled && (
            <div className="px-6 py-4 bg-sky-50/90 border-t border-sky-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Bike className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-700">
                    {isFinished ? 'Entregue por' : 'Entregador na sua rota'}
                  </div>
                  <div className="font-extrabold text-sm text-slate-900 truncate">
                    {data.driver_name}
                  </div>
                  {(data.driver_vehicle || data.driver_plate) && (
                    <div className="text-xs text-slate-600 truncate">
                      {[data.driver_vehicle, data.driver_plate].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              </div>
              {!isFinished && (
                <span className="px-2.5 py-1 rounded-full bg-sky-600 text-white text-[10px] font-extrabold uppercase shrink-0 animate-pulse">
                  A caminho
                </span>
              )}
            </div>
          )}
        </div>

        {/* Card de Avaliação pós-entrega (inline caso feche o modal ou após avaliar) */}
        {isFinished && (
          <div
            className={`rounded-3xl border shadow-xs p-5 flex flex-wrap items-center justify-between gap-3 ${
              reviewDone
                ? isDark
                  ? 'bg-emerald-950/35 border-emerald-800/70'
                  : 'bg-emerald-50/80 border-emerald-200'
                : isDark
                  ? 'bg-amber-950/30 border-amber-800/70'
                  : 'bg-gradient-to-r from-amber-50 to-orange-50/70 border-amber-200'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-amber-400 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Star className="w-5 h-5 fill-white" />
              </div>
              <div className="min-w-0">
                <div className={`text-sm font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {reviewDone
                    ? `Obrigado pela sua avaliação! (${reviewDone.rating}/5 ⭐)`
                    : 'Como foi seu pedido?'}
                </div>
                <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  {reviewDone
                    ? 'Seu feedback ajuda muito a nossa loja a melhorar sempre.'
                    : 'Conte em 10 segundos o que você achou da comida e da entrega!'}
                </p>
              </div>
            </div>
            {!reviewDone && (
              <button
                type="button"
                onClick={() => setReviewModalOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold cursor-pointer shadow-sm shrink-0"
              >
                ⭐ Avaliar agora
              </button>
            )}
          </div>
        )}

        {/* Card de Pagamento Online via Gateway (Mercado Pago / PagSeguro) */}
        {!isCanceled &&
          (data.meio_pagamento === 'pix_online' || data.meio_pagamento === 'cartao_online') &&
          (data.gateway_provider === 'mercadopago' ||
            data.gateway_provider === 'pagseguro' ||
            Boolean(onlinePay || data.online_payment)) && (() => {
            const activePay = onlinePay || data.online_payment
            const provName =
              (activePay?.provider || data.gateway_provider) === 'mercadopago'
                ? 'Mercado Pago'
                : 'PagSeguro / PagBank'
            const isApproved = activePay?.status === 'approved'
            const isExpired =
              activePay?.status === 'expired' ||
              (data.status === 7 && payCountdownSecs !== null && payCountdownSecs <= 0)
            const qrImg = activePay?.qr_code_base64
              ? `data:image/png;base64,${activePay.qr_code_base64}`
              : activePay?.qr_code
                ? getPixQrImageUrl(activePay.qr_code, 210)
                : ''

            return (
              <div
                className={`rounded-3xl border shadow-xs overflow-hidden p-5 sm:p-6 space-y-4 ${
                  isApproved
                    ? 'bg-emerald-50 border-emerald-300'
                    : isDark
                      ? 'bg-slate-900 border-sky-800/70'
                      : 'bg-gradient-to-br from-sky-50 via-white to-emerald-50/40 border-sky-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-sky-700">
                      {isApproved
                        ? '✅ Pagamento Online Confirmado'
                        : `💳 Pagamento Online · ${provName}`}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {isApproved
                        ? 'Seu pagamento foi aprovado automaticamente!'
                        : activePay?.method === 'pix'
                          ? 'Escaneie o QR Code ou copie o código PIX abaixo (aprovação automática)'
                          : 'Finalize o pagamento com Cartão no ambiente seguro'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Valor</div>
                    <div className="font-display text-lg font-black text-slate-900 tabular-nums">
                      {formatBRL(data.total_cents)}
                    </div>
                  </div>
                </div>

                {onlinePayLoading && !activePay && (
                  <div className="py-4 text-center text-xs font-bold text-slate-500">
                    Gerando cobrança segura no {provName}...
                  </div>
                )}

                {onlinePayError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 space-y-2">
                    <div>⚠️ {onlinePayError}</div>
                    <button
                      type="button"
                      onClick={() => {
                        onlinePayRequestedRef.current = false
                        setOnlinePayError(null)
                        setOnlinePayLoading(true)
                        apiFetch<NonNullable<TrackOrderData['online_payment']>>(
                          `/api/public/payment/create/${rastreio}`,
                          { method: 'POST' },
                        )
                          .then((res) => {
                            setOnlinePay(res)
                            refetch()
                          })
                          .catch((err: Error) => {
                            setOnlinePayError(err.message || 'Erro ao gerar cobrança online')
                          })
                          .finally(() => setOnlinePayLoading(false))
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Tentar gerar novamente
                    </button>
                  </div>
                )}

                {activePay && !isApproved && (
                  <div className="space-y-3">
                    {activePay.method === 'pix' && (
                      <div className="flex flex-col sm:flex-row items-center gap-4">
                        {qrImg && (
                          <div className="p-2.5 rounded-2xl bg-white border border-slate-200 shadow-xs shrink-0">
                            <img src={qrImg} alt="QR Code PIX" className="w-44 h-44 object-contain" />
                          </div>
                        )}
                        <div className="flex-1 w-full space-y-2.5">
                          {activePay.qr_code && (
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(activePay.qr_code || '')
                                setPixCopied('code')
                                setTimeout(() => setPixCopied(null), 2500)
                              }}
                              className="w-full px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
                            >
                              {pixCopied === 'code' ? (
                                <>
                                  <Check className="w-4 h-4" />
                                  PIX Copia e Cola copiado!
                                </>
                              ) : (
                                <>
                                  <Copy className="w-4 h-4" />
                                  Copiar PIX Copia e Cola
                                </>
                              )}
                            </button>
                          )}
                          <div
                            className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-2 tabular-nums ${
                              isExpired
                                ? 'bg-rose-50 border-rose-200 text-rose-700'
                                : payCountdownSecs !== null && payCountdownSecs <= 120
                                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                                  : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            {isExpired ? (
                              <span>Tempo limite expirado — Pedido cancelado</span>
                            ) : (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                <span>
                                  Confirmação automática • Expira em{' '}
                                  {payCountdownSecs !== null
                                    ? `${String(Math.floor(payCountdownSecs / 60)).padStart(2, '0')}:${String(payCountdownSecs % 60).padStart(2, '0')}`
                                    : '10:00'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {activePay.method === 'card' && (
                      <div className="flex flex-wrap items-center gap-2.5">
                        {activePay.checkout_url && (
                          <a
                            href={activePay.checkout_url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex-1 px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold text-center shadow-sm transition"
                          >
                            💳 Pagar com Cartão no {provName}
                          </a>
                        )}
                        <div
                          className={`w-full px-3.5 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-2 tabular-nums ${
                            isExpired
                              ? 'bg-rose-50 border-rose-200 text-rose-700'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          {isExpired ? (
                            <span>Tempo limite expirado — Pedido cancelado</span>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5" />
                              <span>
                                Confirmação automática • Expira em{' '}
                                {payCountdownSecs !== null
                                  ? `${String(Math.floor(payCountdownSecs / 60)).padStart(2, '0')}:${String(payCountdownSecs % 60).padStart(2, '0')}`
                                  : '10:00'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })()}

        {/* Card de Pagamento PIX Manual (QR Code + Copia e Cola EMV) — também cobre pix_online quando sem gateway */}
        {!isCanceled &&
          !isFinished &&
          (data.status === 1 || data.status === 7) &&
          data.meio_pagamento.toLowerCase().includes('pix') &&
          !(
            data.meio_pagamento.toLowerCase() === 'pix_online' &&
            (data.gateway_provider === 'mercadopago' ||
              data.gateway_provider === 'pagseguro' ||
              Boolean(onlinePay || data.online_payment))
          ) && (() => {
            const hasPixKey = Boolean(data.pix_key?.trim())
            const brCode = hasPixKey
              ? buildPixBrCode({
                  chavePix: data.pix_key || '',
                  beneficiario: data.pix_beneficiario || data.store_name,
                  valorCents: data.total_cents,
                  txid: `PED${orderNum}`,
                })
              : ''
            const qrUrl = brCode ? getPixQrImageUrl(brCode, 200) : ''
            const copyText = (text: string, kind: 'code' | 'key') => {
              navigator.clipboard?.writeText(text)
              setPixCopied(kind)
              setTimeout(() => setPixCopied(null), 2500)
            }
            if (!hasPixKey) {
              const cleanDigits = (data.store_whatsapp || '').replace(/\D/g, '')
              const waPhone =
                cleanDigits.startsWith('55') && cleanDigits.length >= 12
                  ? cleanDigits
                  : `55${cleanDigits}`
              const askPixMsg = `Olá! Fiz o pedido *#${orderNum}* (${formatBRL(data.total_cents)}) na *${data.store_name}* com pagamento via PIX. Pode me enviar a chave PIX para eu pagar agora?`
              return (
                <div
                  className={`rounded-3xl border shadow-xs overflow-hidden p-5 sm:p-6 space-y-3 ${
                    isDark
                      ? 'bg-amber-950/30 border-amber-800/70'
                      : 'bg-gradient-to-br from-amber-50 via-white to-orange-50/40 border-amber-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-amber-700">
                        ⚡ Pagamento via PIX
                      </div>
                      <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        Esta loja ainda não cadastrou a chave PIX no painel. Solicite a chave pelo WhatsApp abaixo para concluir o pagamento.
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] font-bold uppercase text-slate-400">Valor</div>
                      <div className="font-display text-lg font-black text-amber-700 tabular-nums">
                        {formatBRL(data.total_cents)}
                      </div>
                    </div>
                  </div>
                  {cleanDigits && (
                    <a
                      href={`https://wa.me/${waPhone}?text=${encodeURIComponent(askPixMsg)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition shadow-xs"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Pedir Chave PIX no WhatsApp da Loja
                    </a>
                  )}
                </div>
              )
            }
            return (
              <div
                className={`rounded-3xl border shadow-xs overflow-hidden p-5 sm:p-6 space-y-4 ${
                  isDark
                    ? 'bg-emerald-950/30 border-emerald-800/70'
                    : 'bg-gradient-to-br from-emerald-50 via-white to-teal-50/40 border-emerald-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-emerald-700">
                      ⚡ Pagamento via PIX
                    </div>
                    <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                      Escaneie o QR Code ou copie o código abaixo no app do seu banco
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Valor exato</div>
                    <div className="font-display text-lg font-black text-emerald-700 tabular-nums">
                      {formatBRL(data.total_cents)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {qrUrl && (
                    <div className="p-2.5 rounded-2xl bg-white border border-emerald-200 shadow-xs shrink-0">
                      <img
                        src={qrUrl}
                        alt="QR Code PIX"
                        className="w-40 h-40 object-contain"
                      />
                    </div>
                  )}

                  <div className="flex-1 w-full space-y-2.5 min-w-0">
                    <div className={`p-3 rounded-2xl border text-xs space-y-1 ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-emerald-100'}`}>
                      <div className="text-[10px] font-bold uppercase text-slate-400">Beneficiário</div>
                      <div className={`font-extrabold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        {data.pix_beneficiario || data.store_name}
                      </div>
                      <div className="text-[10px] font-bold uppercase text-slate-400 pt-1">Chave PIX</div>
                      <div className={`font-mono text-xs break-all ${isDark ? 'text-emerald-300' : 'text-slate-700'}`}>
                        {data.pix_key}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => copyText(brCode, 'code')}
                        className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
                      >
                        {pixCopied === 'code' ? (
                          <>
                            <Check className="w-4 h-4" />
                            PIX Copia e Cola copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            Copiar PIX Copia e Cola
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => copyText(data.pix_key || '', 'key')}
                        className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                          isDark
                            ? 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {pixCopied === 'key' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        {pixCopied === 'key' ? 'Chave copiada!' : 'Copiar chave'}
                      </button>
                    </div>

                    {/* Ação pós-pagamento PIX manual: enviar comprovante para a loja confirmar */}
                    {data.store_whatsapp && (() => {
                      const cleanDigits = data.store_whatsapp.replace(/\D/g, '')
                      const waPhone = cleanDigits.startsWith('55') && cleanDigits.length >= 12 ? cleanDigits : `55${cleanDigits}`
                      const receiptMsg = [
                        `*COMPROVANTE DE PIX — PEDIDO #${orderNum}*`,
                        `Loja: *${data.store_name}*`,
                        `Valor pago: *${formatBRL(data.total_cents)}*`,
                        '',
                        'Acabei de concluir o PIX e estou enviando o comprovante logo abaixo para liberação do pedido!',
                      ].join('\n')
                      return (
                        <div className="pt-1 space-y-2">
                          <a
                            href={`https://wa.me/${waPhone}?text=${encodeURIComponent(receiptMsg)}`}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() => setManualPixSent(true)}
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 transition shadow-xs"
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            Já fiz o PIX · Enviar comprovante no WhatsApp
                          </a>
                          {manualPixSent ? (
                            <div className="p-2.5 rounded-xl bg-emerald-100/80 border border-emerald-200 text-emerald-900 text-[11px] font-bold">
                              ✅ Comprovante encaminhado! Assim que a loja confirmar o recebimento e aceitar o pedido, esta tela atualiza automaticamente.
                            </div>
                          ) : (
                            <p className={`text-[11px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                              ℹ️ Como este PIX é direto na chave da loja, envie o comprovante acima para a loja confirmar e liberar seu pedido na cozinha.
                            </p>
                          )}
                        </div>
                      )
                    })()}
                  </div>
                </div>
              </div>
            )
          })()}

        {!isCanceled &&
          !isFinished &&
          data.meio_pagamento.toLowerCase().includes('picpay') &&
          Boolean(data.picpay_link?.trim()) && (
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50/70 p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-black uppercase tracking-wider text-emerald-700">
                  💚 Pagamento via PicPay
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Valor do pedido: <b>{formatBRL(data.total_cents)}</b>
                </p>
              </div>
              <a
                href={
                  data.picpay_link!.startsWith('http')
                    ? data.picpay_link!
                    : `https://${data.picpay_link!}`
                }
                target="_blank"
                rel="noreferrer"
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold transition shadow-xs"
              >
                Abrir PicPay e Pagar
              </a>
            </div>
          )}

        {/* Card 2: Itens da Loja + Total */}
        <div
          className={`rounded-3xl border shadow-xs overflow-hidden ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80'
          }`}
        >
          <div
            className={`px-5 sm:px-6 py-4 border-b flex items-center justify-between gap-3 ${
              isDark ? 'border-slate-800' : 'border-slate-100'
            }`}
          >
            <div className="group flex items-center gap-2.5 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: isDark ? `${accentColor}26` : `${accentColor}15`,
                  color: isDark ? '#ffffff' : accentColor,
                }}
              >
                <Store className="w-4 h-4 anim-pop" />
              </div>
              <div className="min-w-0">
                <h2
                  className={`font-extrabold text-sm sm:text-base truncate ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {data.store_name}
                </h2>
                <p
                  className={`text-[11px] font-medium ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {(data.items || []).reduce((acc, it) => acc + (it.prd_qtd || 1), 0)}{' '}
                  {(data.items || []).reduce((acc, it) => acc + (it.prd_qtd || 1), 0) === 1
                    ? 'item no pedido'
                    : 'itens no pedido'}
                </p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase shrink-0 ${
                isDark ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5 opacity-70" />
              {data.meio_pagamento}
            </span>
          </div>

          <div className="p-5 sm:p-6 space-y-4">
            {(data.items || []).map((item, idx) => {
              const parsedSections = (() => {
                const raw = (item.prd_obs || '').trim()
                if (!raw) return []
                const rawParts = raw
                  .split(/\s*\|\s*/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                const seen = new Set<string>()
                const deduped: Array<{ label: string; value: string; isNote: boolean }> = []
                for (const part of rawParts) {
                  let cleaned = part
                  let isObsPrefix = false
                  if (/^obs\s*:/i.test(cleaned)) {
                    isObsPrefix = true
                    cleaned = cleaned.replace(/^obs\s*:/i, '').trim()
                  }
                  if (!cleaned) continue
                  const norm = cleaned.toLowerCase().replace(/\s+/g, ' ')
                  if (seen.has(norm)) continue
                  // Evita duplicação legada quando Obs repetia o bloco anterior do combo
                  if (
                    isObsPrefix &&
                    Array.from(seen).some((prev) => prev.startsWith(norm) || norm.startsWith(prev))
                  ) {
                    continue
                  }
                  seen.add(norm)
                  const colonIdx = cleaned.indexOf(':')
                  if (!isObsPrefix && colonIdx > 0 && colonIdx < 65) {
                    deduped.push({
                      label: cleaned.slice(0, colonIdx).trim(),
                      value: cleaned.slice(colonIdx + 1).trim(),
                      isNote: false,
                    })
                  } else {
                    deduped.push({
                      label: 'Observação',
                      value: cleaned,
                      isNote: true,
                    })
                  }
                }
                return deduped
              })()

              return (
                <div
                  key={idx}
                  className={`space-y-2.5 pb-4 border-b last:border-0 last:pb-0 ${
                    isDark ? 'border-slate-800' : 'border-slate-100'
                  }`}
                >
                  {/* Linha principal: quantidade + nome + preço */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="inline-flex items-center justify-center px-2 py-0.5 rounded-lg border font-extrabold text-xs shrink-0 mt-0.5 tabular-nums"
                        style={{
                          backgroundColor: isDark ? `${accentColor}26` : `${accentColor}14`,
                          borderColor: `${accentColor}38`,
                          color: isDark ? '#ffffff' : accentColor,
                        }}
                      >
                        {item.prd_qtd}x
                      </span>
                      <span
                        className={`text-[14.5px] font-extrabold leading-snug ${
                          isDark ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {item.prd_cod ? `#${item.prd_cod} - ` : ''}
                        {item.prd_descr}
                      </span>
                    </div>
                    <span
                      className={`text-[14.5px] font-extrabold whitespace-nowrap tabular-nums shrink-0 ${
                        isDark ? 'text-white' : 'text-slate-900'
                      }`}
                    >
                      {formatBRL(item.prd_valor * item.prd_qtd)}
                    </span>
                  </div>

                  {/* Adicionais do item */}
                  {item.adicionais && item.adicionais.length > 0 && (
                    <div
                      className={`rounded-xl border px-3 py-2 space-y-1 ${
                        isDark
                          ? 'bg-slate-800/70 border-slate-700'
                          : 'bg-slate-50/80 border-slate-100'
                      }`}
                    >
                      {item.adicionais.map((a, i) => (
                        <div
                          key={i}
                          className={`flex items-center justify-between gap-2 text-xs ${
                            isDark ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          <span>
                            + {a.adc_qtd}x {a.adc_descr}
                          </span>
                          <span className="opacity-75 font-semibold tabular-nums">
                            {formatBRL(a.adc_valor)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Escolhas do combo / detalhes estruturados */}
                  {parsedSections.length > 0 && (
                    <div
                      className={`rounded-2xl border p-3 space-y-2.5 ${
                        isDark
                          ? 'bg-slate-800/60 border-slate-700/80'
                          : 'bg-slate-50/90 border-slate-200/70'
                      }`}
                    >
                      {parsedSections.map((sec, sIdx) =>
                        sec.isNote ? (
                          <div
                            key={sIdx}
                            className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                              isDark
                                ? 'bg-amber-950/50 border-amber-800/70 text-amber-200'
                                : 'bg-amber-50/90 border-amber-200/70 text-amber-900'
                            }`}
                          >
                            <span className="font-extrabold mr-1">Obs:</span>
                            {sec.value}
                          </div>
                        ) : (
                          <div key={sIdx} className="space-y-1.5">
                            <div
                              className={`text-[11px] font-extrabold leading-snug ${
                                isDark ? 'text-slate-300' : 'text-slate-700'
                              }`}
                            >
                              {sec.label}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {sec.value
                                .split(/\s*,\s*/)
                                .map((chip) => chip.trim())
                                .filter(Boolean)
                                .map((chip, cIdx) => (
                                  <span
                                    key={cIdx}
                                    className={`inline-flex items-center px-2.5 py-1 rounded-lg border text-[11.5px] font-semibold shadow-2xs ${
                                      isDark
                                        ? 'bg-slate-900 border-slate-700 text-slate-200'
                                        : 'bg-white border-slate-200/80 text-slate-700'
                                    }`}
                                  >
                                    {chip}
                                  </span>
                                ))}
                            </div>
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </div>
              )
            })}

            {/* Resumo Financeiro */}
            <div
              className={`mt-2 rounded-2xl border p-4 space-y-2.5 text-sm ${
                isDark
                  ? 'bg-slate-800/60 border-slate-700/80'
                  : 'bg-slate-50/90 border-slate-200/70'
              }`}
            >
              <div
                className={`flex items-center justify-between text-xs font-semibold ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                <span>Subtotal dos produtos</span>
                <span
                  className={`font-bold tabular-nums ${
                    isDark ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  {formatBRL(subtotalProducts)}
                </span>
              </div>
              {(orderMode === 'entrega' || data.frete_cents > 0) && (
                <div
                  className={`flex items-center justify-between text-xs font-semibold ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  <span>Taxa de entrega</span>
                  <span
                    className={
                      data.frete_cents === 0
                        ? isDark
                          ? 'px-2 py-0.5 rounded-md bg-emerald-950/80 text-emerald-300 font-extrabold'
                          : 'px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-extrabold'
                        : isDark
                          ? 'text-slate-200 font-bold tabular-nums'
                          : 'text-slate-700 font-bold tabular-nums'
                    }
                  >
                    {data.frete_cents > 0 ? formatBRL(data.frete_cents) : 'Grátis'}
                  </span>
                </div>
              )}
              {data.desconto_cents > 0 && (
                <div className="flex items-center justify-between text-amber-500 text-xs font-bold">
                  <span className="inline-flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5" /> Desconto aplicado
                  </span>
                  <span className="tabular-nums">-{formatBRL(data.desconto_cents)}</span>
                </div>
              )}
              <div
                className={`flex items-center justify-between pt-3 border-t ${
                  isDark ? 'border-slate-700/80' : 'border-slate-200/80'
                }`}
              >
                <span
                  className={`font-extrabold text-[15px] ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  Total
                </span>
                <span
                  className={`font-black text-xl tracking-tight tabular-nums ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {formatBRL(grandTotal)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Detalhes do Recebimento */}
        <div
          className={`rounded-3xl border shadow-xs p-6 space-y-4 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200/80'
          }`}
        >
          <div
            className={`flex items-center gap-2 font-extrabold text-sm ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
          >
            <Info className="w-4 h-4 text-blue-500" />
            Detalhes do Recebimento
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div
              className={`group rounded-2xl border p-3.5 space-y-1 ${
                isDark
                  ? 'bg-slate-800/60 border-slate-700/80'
                  : 'bg-slate-50 border-slate-100'
              }`}
            >
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                {orderMode === 'mesa' ? (
                  <UtensilsCrossed className="w-3.5 h-3.5" style={{ color: accentColor }} />
                ) : orderMode === 'balcao' ? (
                  <Store className="w-3.5 h-3.5" style={{ color: accentColor }} />
                ) : (
                  <MapPin className="w-3.5 h-3.5 anim-pin" style={{ color: accentColor }} />
                )}
                {orderMode === 'mesa'
                  ? 'Consumo na Mesa'
                  : orderMode === 'balcao'
                    ? 'Retirada no Balcão'
                    : 'Endereço de Entrega'}
              </div>
              <div
                className={`font-bold text-sm ${
                  isDark ? 'text-slate-100' : 'text-slate-800'
                }`}
              >
                {orderMode === 'mesa'
                  ? (addr as Record<string, string> | null)?.mesa
                    ? `Mesa ${(addr as Record<string, string>).mesa}`
                    : 'Pedido para consumo no local'
                  : orderMode === 'balcao'
                    ? 'Retirada no estabelecimento'
                    : fullAddress || 'Endereço informado no pedido'}
              </div>
              {(addr as Record<string, string> | null)?.agendamento_label && (
                <div className={isDark ? 'text-indigo-300 text-xs font-extrabold' : 'text-indigo-700 text-xs font-extrabold'}>
                  📅 Agendado para: {(addr as Record<string, string>).agendamento_label}
                </div>
              )}
              {orderMode === 'balcao' && (addr as Record<string, string> | null)?.retirada_nome && (
                <div className={isDark ? 'text-amber-300 text-xs font-semibold' : 'text-amber-800 text-xs font-semibold'}>
                  🛡️ Retirada autorizada: {(addr as Record<string, string>).retirada_nome}
                  {(addr as Record<string, string>).retirada_telefone
                    ? ` · ${(addr as Record<string, string>).retirada_telefone}`
                    : ''}
                </div>
              )}
              {addr?.bairro && (
                <div className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                  {addr.bairro}
                  {addr.complemento ? ` • ${addr.complemento}` : ''}
                </div>
              )}
            </div>

            <div
              className={`group rounded-2xl border p-3.5 space-y-1 ${
                isDark
                  ? 'bg-slate-800/60 border-slate-700/80'
                  : 'bg-slate-50 border-slate-100'
              }`}
            >
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-emerald-500 anim-spin" />
                Cliente & Pagamento
              </div>
              <div
                className={`font-bold text-sm ${
                  isDark ? 'text-slate-100' : 'text-slate-800'
                }`}
              >
                {data.customer_name}
              </div>
              <div
                className={`uppercase font-semibold ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {data.tipo_entrega} • {data.meio_pagamento}
              </div>
            </div>
          </div>

          {/* Histórico detalhado */}
          {data.events && data.events.length > 0 && (
            <div
              className={`pt-3 border-t ${
                isDark ? 'border-slate-800' : 'border-slate-100'
              }`}
            >
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                Histórico de Atualizações
              </div>
              <div className="space-y-1.5">
                {data.events.map((ev, i) => (
                  <div
                    key={i}
                    className={`flex items-center justify-between text-xs py-1 ${
                      isDark ? 'text-slate-300' : 'text-slate-600'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      {getDisplayStatusLabel(ev.status, ev.status_descr, orderMode)}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {formatDateBR(ev.data_evento)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Automático de Avaliação Pós-Entrega */}
      {reviewModalOpen && isFinished && !reviewDone && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 w-full max-w-md rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
            <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center">
                  <Star className="w-5 h-5 fill-white text-white" />
                </div>
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-100">
                    Pedido #{orderNum} Entregue
                  </div>
                  <h3 className="text-base font-black leading-tight">
                    Avalie sua experiência!
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReviewModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="text-center space-y-2">
                <div className="text-xs font-bold text-slate-500">
                  Toque nas estrelas para dar sua nota para <b>{data.store_name}</b>
                </div>
                <div className="flex items-center justify-center gap-2 py-1">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setReviewRating(s)}
                      className="p-1 transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                    >
                      <Star
                        className={`w-9 h-9 transition ${
                          s <= reviewRating
                            ? 'text-amber-400 fill-amber-400 drop-shadow-xs'
                            : 'text-slate-200'
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <div className="text-xs font-extrabold text-amber-600">
                  {reviewRating === 5
                    ? 'Excelente! Adorei 😍'
                    : reviewRating === 4
                      ? 'Muito bom! 😊'
                      : reviewRating === 3
                        ? 'Bom 🙂'
                        : reviewRating === 2
                          ? 'Pode melhorar 😕'
                          : 'Não gostei 😔'}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  O que você mais gostou? (opcional)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    '🔥 Comida quentinha',
                    '⚡ Entrega rápida',
                    '📦 Bem embalado',
                    '😋 Sabor incrível',
                    '💚 Atendimento nota 10',
                    '💰 Preço justo',
                  ].map((tag) => {
                    const active = reviewTags.includes(tag)
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setReviewTags((prev) =>
                            active ? prev.filter((x) => x !== tag) : [...prev, tag],
                          )
                        }
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-amber-300'
                        }`}
                      >
                        {tag}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  Deixe um comentário (opcional)
                </label>
                <textarea
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Conte como foi seu pedido..."
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-amber-400 outline-none text-xs leading-relaxed"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setReviewModalOpen(false)}
                  className="px-4 py-3 rounded-xl border border-slate-200 text-slate-600 text-xs font-extrabold hover:bg-slate-50 cursor-pointer"
                >
                  Agora não
                </button>
                <button
                  type="button"
                  disabled={reviewSubmitting}
                  onClick={() => void submitReview()}
                  className="flex-1 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-white text-sm font-extrabold shadow-lg shadow-amber-500/25 cursor-pointer disabled:opacity-60"
                >
                  {reviewSubmitting ? 'Enviando...' : 'Enviar Avaliação ⭐'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Botão Flutuante Fixo: Enviar Resumo do Pedido no WhatsApp do Restaurante */}
      {data.store_whatsapp && (() => {
        const cleanDigits = data.store_whatsapp.replace(/\D/g, '')
        const waPhone = cleanDigits.startsWith('55') && cleanDigits.length >= 12 ? cleanDigits : `55${cleanDigits}`
        const addrObj = (addr || {}) as Record<string, string>
        const paymentNames: Record<string, string> = {
          pix_online: 'PIX Online (Pago)',
          cartao_online: 'Cartão Online',
          pix: 'PIX',
          picpay: 'PicPay',
          credito: 'Cartão de Crédito',
          debito: 'Cartão de Débito',
          dinheiro: 'Dinheiro',
          vale_refeicao: 'Vale Refeição',
          vale_alimentacao: 'Vale Alimentação',
        }
        const rawPayKey = (data.meio_pagamento || '').toLowerCase().trim()
        const payLabel = paymentNames[rawPayKey] || data.meio_pagamento
        const modeLabel =
          orderMode === 'mesa'
            ? `🍽️ Consumo na Mesa${addrObj.mesa ? ` ${addrObj.mesa}` : ''}`
            : orderMode === 'balcao'
              ? '🏪 Retirada no Balcão'
              : '🛵 Delivery (Entrega)'

        const lines: string[] = [
          `🔥 *${data.store_name.toUpperCase()}*`,
          `🛒 *RESUMO DO PEDIDO #${orderNum}*`,
          ...(data.data_pedido ? [`🕒 _${formatDateBR(data.data_pedido)}_`] : []),
          '--------------------------------',
          `*Modalidade:* ${modeLabel}`,
        ]
        if (data.customer_name) {
          lines.push(`👤 *Cliente:* ${data.customer_name}`)
        }
        if (orderMode === 'balcao' && (addrObj.retirada_nome || addrObj.retirada_telefone)) {
          lines.push(
            `🙋 *Quem retira:* ${addrObj.retirada_nome || 'Cliente'}${addrObj.retirada_telefone ? ` (${addrObj.retirada_telefone})` : ''}`,
          )
        } else if (orderMode === 'entrega') {
          const endParts = [
            addrObj.rua || addrObj.endereco,
            addrObj.numero ? `nº ${addrObj.numero}` : '',
            addrObj.bairro,
            addrObj.complemento,
          ].filter(Boolean)
          if (endParts.length > 0) {
            lines.push(`📍 *Endereço:* ${endParts.join(', ')}`)
          }
          if (addrObj.ponto_referencia) {
            lines.push(`📌 *Referência:* ${addrObj.ponto_referencia}`)
          }
          if (addrObj.lat && addrObj.lng) {
            lines.push(`🗺️ *Localização GPS:* https://maps.google.com/?q=${addrObj.lat},${addrObj.lng}`)
          }
        }
        if (addrObj.agendamento_data || addrObj.agendamento_hora) {
          lines.push(
            `📅 *Agendamento:* ${[addrObj.agendamento_data.split('-').reverse().join('/'), addrObj.agendamento_hora].filter(Boolean).join(' às ')}`,
          )
        }

        lines.push('', '🧾 *ITENS DO PEDIDO*', '--------------------------------')
        for (const it of data.items || []) {
          const unitPrice = formatBRL(it.prd_valor * it.prd_qtd)
          lines.push(`▪️ *${it.prd_qtd}x ${it.prd_descr}* — ${unitPrice}`)
          if (it.adicionais && it.adicionais.length > 0) {
            for (const a of it.adicionais) {
              lines.push(`   ➕ ${a.adc_qtd}x ${a.adc_descr}${a.adc_valor > 0 ? ` (${formatBRL(a.adc_valor * a.adc_qtd)})` : ''}`)
            }
          }
          if (it.prd_obs && it.prd_obs.trim()) {
            const parts = it.prd_obs.split(/\s*\|\s*/).map((s) => s.trim()).filter(Boolean)
            for (const p of parts) {
              lines.push(`   📝 ${p}`)
            }
          }
        }

        lines.push('--------------------------------')
        lines.push(`• Subtotal: ${formatBRL(subtotalProducts)}`)
        if (data.frete_cents > 0) {
          lines.push(`• 🛵 Taxa de entrega: ${formatBRL(data.frete_cents)}`)
        } else if (orderMode === 'entrega') {
          lines.push(`• 🛵 Taxa de entrega: Grátis`)
        }
        if (data.desconto_cents > 0) {
          lines.push(`• 🏷️ Desconto: -${formatBRL(data.desconto_cents)}`)
        }
        lines.push(`💰 *TOTAL DO PEDIDO: ${formatBRL(grandTotal)}*`)
        if (payLabel) {
          lines.push(`💳 *Forma de pagamento:* ${payLabel}`)
        }
        if (addrObj.troco && Number(addrObj.troco.replace(',', '.')) > 0) {
          lines.push(`💵 *Troco para:* R$ ${addrObj.troco}`)
        }
        lines.push('', `🔗 *Acompanhar pedido:*`, `${window.location.origin}/pedido/${rastreio}`)
        const summaryUrl = `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(lines.join('\n'))}`

        return (
          <div className="fixed bottom-5 inset-x-0 z-30 flex justify-center px-4 pointer-events-none">
            <a
              href={summaryUrl}
              target="_blank"
              rel="noreferrer"
              className="group pointer-events-auto w-full max-w-md py-3.5 px-6 rounded-2xl bg-gradient-to-r from-emerald-500 to-green-600 hover:brightness-105 text-white font-extrabold text-sm shadow-xl shadow-emerald-600/30 flex items-center justify-center gap-2.5 transition active:scale-95"
            >
              <MessageCircle className="w-5 h-5 anim-pop" />
              Enviar Resumo no WhatsApp da Loja
            </a>
          </div>
        )
      })()}
    </div>
  )
}
