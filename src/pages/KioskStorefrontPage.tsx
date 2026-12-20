import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  ChefHat,
  CreditCard,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Tag,
  Trash2,
  UserCheck,
  UtensilsCrossed,
  X,
} from 'lucide-react'
import { apiFetch, Combo, getStoredUser, Storefront, TrackOrderData } from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'
import {
  buildHighResQrUrl,
  buildThermalReceiptHtml,
  openBrandedPrintWindow,
} from '../lib/printTemplates'

interface CartEntry {
  key: string
  prd_id: number
  combo_id?: number
  name: string
  img: string
  unitCents: number
  size_label?: string
  addons: Array<{ adc_id: number; adc_descr: string; adc_valor: number }>
  obs: string
  qtd: number
}

interface ParsedProductCfg {
  only_addon?: boolean
  size_variants?: Array<{ label: string; price_cents: number }>
  single_options?: string[]
  volumes?: string[]
  versions?: string[]
  size_prices?: Record<string, number>
  quick_options?: string[]
}

function parseProductCfg(p: Storefront['products'][number]): ParsedProductCfg {
  if (!p.config_json) return {}
  try {
    return JSON.parse(p.config_json) || {}
  } catch {
    return {}
  }
}

function getEffectiveProductPrice(p: Storefront['products'][number]): {
  priceCents: number
  originalCents: number
  hasPromo: boolean
  isFrom: boolean
  sizes: Array<{ label: string; cents: number }>
  versions: string[]
  quickOptions: string[]
} {
  const cfg = parseProductCfg(p)
  const promo = p.prd_preco_promo || 0
  const hasPromo = promo > 0 && promo < p.prd_preco
  const basePrice = hasPromo ? promo : p.prd_preco

  const variantEntries = Array.isArray(cfg.size_variants)
    ? cfg.size_variants
        .map((v) => ({ label: String(v?.label || '').trim(), cents: Number(v?.price_cents) || 0 }))
        .filter((x) => x.label && x.cents > 0)
    : []

  const rawVolumes = Array.isArray(cfg.volumes) ? cfg.volumes.filter((v) => String(v).trim()) : []
  const sp = cfg.size_prices && typeof cfg.size_prices === 'object' ? cfg.size_prices : {}
  const spEntries = Object.entries(sp)
    .map(([label, cents]) => ({ label: String(label).trim(), cents: Number(cents) || 0 }))
    .filter((x) => x.label && x.cents > 0)

  const sizes: Array<{ label: string; cents: number }> =
    variantEntries.length > 0
      ? variantEntries
      : spEntries.length > 0
        ? spEntries
        : rawVolumes.map((v) => ({ label: String(v).trim(), cents: basePrice }))

  const versions = Array.isArray(cfg.single_options) && cfg.single_options.length > 0
    ? cfg.single_options.map((v) => String(v).trim()).filter(Boolean)
    : Array.isArray(cfg.versions)
      ? cfg.versions.map((v) => String(v).trim()).filter(Boolean)
      : []
  const quickOptions = Array.isArray(cfg.quick_options)
    ? cfg.quick_options.map((v) => String(v).trim()).filter(Boolean)
    : []

  if (sizes.length > 0 && (variantEntries.length > 0 || spEntries.length > 0)) {
    const minCents = Math.min(...sizes.map((s) => s.cents))
    const maxCents = Math.max(...sizes.map((s) => s.cents))
    return {
      priceCents: minCents,
      originalCents: p.prd_preco,
      hasPromo: false,
      isFrom: maxCents > minCents || p.prd_apartir === 1,
      sizes,
      versions,
      quickOptions,
    }
  }

  return {
    priceCents: basePrice,
    originalCents: p.prd_preco,
    hasPromo,
    isFrom: p.prd_apartir === 1,
    sizes,
    versions,
    quickOptions,
  }
}

function resolveImg(img: string | null | undefined): string | null {
  if (!img || !img.trim()) return null
  if (img.startsWith('http://') || img.startsWith('https://') || img.startsWith('/')) {
    return img
  }
  return `/uploads/${img}`
}

function maskMoney(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  return (Number(digits) / 100).toFixed(2).replace('.', ',')
}

export function KioskStorefrontPage({ forceBalcao = false }: { forceBalcao?: boolean }) {
  const params = useParams()
  const [searchParams] = useSearchParams()
  const attendantParam = (searchParams.get('atendente') || '').trim()
  const qc = useQueryClient()
  const loggedUser = getStoredUser()
  const sigla = params.sigla || loggedUser?.store_sigla || 'fortal'
  const isBalcaoMode = forceBalcao
  const isTotemMode = !isBalcaoMode

  const { data, isLoading, error } = useQuery({
    queryKey: ['storefront', sigla],
    queryFn: () => apiFetch<Storefront>(`/api/public/stores/${sigla}`),
    refetchInterval: 60000,
  })

  // Tela inicial de boas-vindas (pulada automaticamente no Modo Balcão)
  const [welcomeScreen, setWelcomeScreen] = useState(!isBalcaoMode)
  const [consumeMode, setConsumeMode] = useState<'local' | 'viagem'>('local')
  const [isFullscreen, setIsFullscreen] = useState(false)

  // Identificação do Atendente e Pagamento no Balcão
  const [attendantName, setAttendantName] = useState<string>(
    () => attendantParam || localStorage.getItem('fortal_balcao_attendant') || '',
  )
  const [showAttendantPicker, setShowAttendantPicker] = useState<boolean>(
    isBalcaoMode && !attendantParam,
  )
  const [paymentRegistered, setPaymentRegistered] = useState(true)
  const [sendToKitchen, setSendToKitchen] = useState(true)
  const [cashReceived, setCashReceived] = useState('')

  const [activeCat, setActiveCat] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [modalProduct, setModalProduct] = useState<Storefront['products'][number] | null>(
    null,
  )
  const [modalAddons, setModalAddons] = useState<number[]>([])
  const [modalSize, setModalSize] = useState<string>('')
  const [modalVersion, setModalVersion] = useState<string>('')
  const [modalQuickOpt, setModalQuickOpt] = useState<string>('')
  const [modalObs, setModalObs] = useState('')
  const [modalQtd, setModalQtd] = useState(1)

  const [cart, setCart] = useState<CartEntry[]>([])
  const [mobileCartOpen, setMobileCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [payment, setPayment] = useState<string>('pix')
  const [onlinePay, setOnlinePay] = useState<TrackOrderData['online_payment']>(null)
  const [onlinePayLoading, setOnlinePayLoading] = useState(false)
  const [onlinePayError, setOnlinePayError] = useState('')
  const [totemPaySecondsLeft, setTotemPaySecondsLeft] = useState(180)
  const [showCoupon, setShowCoupon] = useState(false)
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{
    cupom: string
    percent_bps: number
  } | null>(null)
  const [couponError, setCouponError] = useState('')
  const [checkoutError, setCheckoutError] = useState('')
  const [totemAccountMode, setTotemAccountMode] = useState<'guest' | 'login'>('guest')
  const [totemLoginPhone, setTotemLoginPhone] = useState('')
  const [totemLoginPass, setTotemLoginPass] = useState('')
  const [totemLoginBusy, setTotemLoginBusy] = useState(false)
  const [totemLoginError, setTotemLoginError] = useState('')
  const [totemAccount, setTotemAccount] = useState<{
    nome: string
    telefone: string
    loyalty_points: number
    session_token: string
  } | null>(null)
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false)

  // Tela de Sucesso (Número para Retirada + Reset automático)
  const [completedOrder, setCompletedOrder] = useState<{
    pedido_sequencial: number
    pedido_num: number
    rastreio: string
    totalCents: number
    customerName: string
    attendantName: string
    paymentMethod: string
    paymentLabel: string
    paymentRegistered: boolean
    trocoCents: number
    items: CartEntry[]
  } | null>(null)
  const [resetCountdown, setResetCountdown] = useState(15)

  useEffect(() => {
    if (attendantName.trim()) {
      localStorage.setItem('fortal_balcao_attendant', attendantName.trim())
    }
  }, [attendantName])

  // Garante que apenas atendentes cadastrados e ativos possam ser usados no Balcão
  useEffect(() => {
    if (!isBalcaoMode || !data?.sellers) return
    const validNames = new Set(data.sellers.map((s) => s.vend_nome.trim().toLowerCase()))
    if (attendantName && !validNames.has(attendantName.trim().toLowerCase())) {
      setAttendantName('')
      localStorage.removeItem('fortal_balcao_attendant')
      setShowAttendantPicker(true)
    }
  }, [isBalcaoMode, data?.sellers, attendantName])

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  // Sincronização em tempo real com alterações de preços, fotos, categorias e pagamentos no Admin
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel('fortal-live-sync')
    ch.onmessage = (ev) => {
      if (ev.data?.type === 'storefront-updated') {
        qc.invalidateQueries({ queryKey: ['storefront', sigla] })
      }
    }
    return () => ch.close()
  }, [qc, sigla])

  // Auto-reset por inatividade (90s) no Modo Totem para o próximo cliente
  useEffect(() => {
    if (!isTotemMode || welcomeScreen || completedOrder) return
    let timer = setTimeout(() => {
      resetForNextCustomer()
    }, 90000)
    const bump = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        resetForNextCustomer()
      }, 90000)
    }
    window.addEventListener('pointerdown', bump)
    window.addEventListener('keydown', bump)
    window.addEventListener('scroll', bump, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('pointerdown', bump)
      window.removeEventListener('keydown', bump)
      window.removeEventListener('scroll', bump, true)
    }
  }, [isTotemMode, welcomeScreen, completedOrder])

  const isAwaitingOnlinePay = Boolean(
    completedOrder &&
      (completedOrder.paymentMethod === 'pix_online' ||
        completedOrder.paymentMethod === 'cartao_online') &&
      onlinePay?.status !== 'approved',
  )

  useEffect(() => {
    if (!completedOrder || isAwaitingOnlinePay) return
    setResetCountdown(15)
    const interval = setInterval(() => {
      setResetCountdown((c) => {
        if (c <= 1) {
          clearInterval(interval)
          resetForNextCustomer()
          return 0
        }
        return c - 1
      })
    }, 1000)
    return () => clearInterval(interval)
  }, [completedOrder, isAwaitingOnlinePay])

  // Cria cobrança oficial no Mercado Pago / PagSeguro e consulta confirmação automática no Totem
  useEffect(() => {
    if (!completedOrder) return
    const pm = completedOrder.paymentMethod
    if (pm !== 'pix_online' && pm !== 'cartao_online') return

    let cancelled = false
    setOnlinePay(null)
    setOnlinePayError('')
    setOnlinePayLoading(true)
    setTotemPaySecondsLeft(180)

    apiFetch<NonNullable<TrackOrderData['online_payment']>>(
      `/api/public/payment/create/${completedOrder.rastreio}`,
      { method: 'POST' },
    )
      .then((res) => {
        if (!cancelled) setOnlinePay(res)
      })
      .catch((err) => {
        if (!cancelled) {
          setOnlinePayError(
            err instanceof Error ? err.message : 'Erro ao gerar cobrança online',
          )
        }
      })
      .finally(() => {
        if (!cancelled) setOnlinePayLoading(false)
      })

    const countdown = setInterval(() => {
      setTotemPaySecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(countdown)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    const poll = setInterval(() => {
      apiFetch<NonNullable<TrackOrderData['online_payment']>>(
        `/api/public/payment/status/${completedOrder.rastreio}`,
      )
        .then((res) => {
          if (!cancelled) {
            setOnlinePay(res)
            if (res.status === 'approved' || res.status === 'expired') {
              clearInterval(poll)
              clearInterval(countdown)
              qc.invalidateQueries({ queryKey: ['admin-orders'] })
              if (typeof BroadcastChannel !== 'undefined') {
                const ch = new BroadcastChannel('fortal-live-sync')
                ch.postMessage({ type: 'order-updated' })
                ch.close()
              }
            }
          }
        })
        .catch(() => {
          // ignore transient poll errors
        })
    }, 3000)

    return () => {
      cancelled = true
      clearInterval(poll)
      clearInterval(countdown)
    }
  }, [completedOrder?.rastreio, completedOrder?.paymentMethod, qc])

  // Auto-reset do Totem 4s após expirar o tempo limite de pagamento
  useEffect(() => {
    if (!isAwaitingOnlinePay) return
    if (totemPaySecondsLeft > 0 && onlinePay?.status !== 'expired') return
    const t = setTimeout(() => {
      resetForNextCustomer()
    }, 4000)
    return () => clearTimeout(t)
  }, [isAwaitingOnlinePay, totemPaySecondsLeft, onlinePay?.status])

  const resetForNextCustomer = () => {
    setCompletedOrder(null)
    setOnlinePay(null)
    setOnlinePayError('')
    setOnlinePayLoading(false)
    setCheckoutOpen(false)
    setCart([])
    setCustomerName('')
    setCustomerPhone('')
    setTotemAccount(null)
    setUseLoyaltyPoints(false)
    setTotemAccountMode('guest')
    setTotemLoginPhone('')
    setTotemLoginPass('')
    setTotemLoginError('')
    setPayment(availablePaymentOptions[0]?.id || 'pix')
    setCashReceived('')
    setCouponInput('')
    setAppliedCoupon(null)
    setCouponError('')
    setCheckoutError('')
    setSearch('')
    setActiveCat(null)
    setWelcomeScreen(!isBalcaoMode)
  }

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
      } else {
        await document.exitFullscreen()
      }
    } catch {
      // ignore
    }
  }

  const subtotalCents = useMemo(
    () =>
      cart.reduce((acc, item) => {
        const addonsSum = item.addons.reduce((s, a) => s + a.adc_valor, 0)
        return acc + (item.unitCents + addonsSum) * item.qtd
      }, 0),
    [cart],
  )

  const discountCents = appliedCoupon
    ? Math.round((subtotalCents * appliedCoupon.percent_bps) / 10000)
    : 0
  const loyaltyCfg = data?.loyalty
  const canRedeemLoyalty = Boolean(
    loyaltyCfg?.ativo &&
      totemAccount?.session_token &&
      totemAccount.loyalty_points >= (loyaltyCfg.pontos_min_resgate || 100) &&
      (loyaltyCfg.valor_desconto_cents || 0) > 0,
  )
  const loyaltyDiscountCents =
    useLoyaltyPoints && canRedeemLoyalty && loyaltyCfg
      ? Math.min(
          loyaltyCfg.valor_desconto_cents,
          Math.floor((subtotalCents * (loyaltyCfg.max_desconto_percent || 50)) / 100),
          Math.max(0, subtotalCents - discountCents),
        )
      : 0
  const totalCents = Math.max(0, subtotalCents - discountCents - loyaltyDiscountCents)
  const totalItems = cart.reduce((acc, i) => acc + i.qtd, 0)
  const receivedCents = parseReaisToCents(cashReceived)
  const trocoCents =
    payment === 'dinheiro' && receivedCents > totalCents
      ? receivedCents - totalCents
      : 0

  const availablePaymentOptions = useMemo(() => {
    const payCfg = data?.payments
    const gw = payCfg?.gateway
    const gwPolicy = isBalcaoMode ? 'optional' : gw?.policy || 'optional'
    const hasActiveGateway =
      gw?.active_provider === 'mercadopago' || gw?.active_provider === 'pagseguro'
    const matrix = payCfg?.formas_pagamento || {}

    const checkAllowed = (key: string, fallbackFlag: boolean): boolean => {
      const row = matrix[key]
      if (!row) return fallbackFlag
      if (row.habilitado === false) return false
      return row.retirada !== false
    }
    const getMomento = (
      key: string,
      defaultMomento: 'online' | 'presencial',
    ): 'online' | 'presencial' => {
      const m = matrix[key]?.momento
      return m === 'online' || m === 'presencial' ? m : defaultMomento
    }

    const opts: Array<{
      id: string
      label: string
      shortLabel: string
      momento: 'online' | 'presencial'
      icon: typeof QrCode
    }> = []

    // Opções Online do Gateway (Mercado Pago / PagSeguro)
    if (!isBalcaoMode && gwPolicy !== 'presencial_only' && hasActiveGateway) {
      if (gw?.accept_online_pix !== false) {
        opts.push({
          id: 'pix_online',
          label: 'PIX Online',
          shortLabel: 'PIX Online',
          momento: 'online',
          icon: QrCode,
        })
      }
      if (gw?.accept_online_card !== false) {
        opts.push({
          id: 'cartao_online',
          label: 'Cartão Online',
          shortLabel: 'Cartão',
          momento: 'online',
          icon: CreditCard,
        })
      }
    } else if (gwPolicy !== 'presencial_only') {
      if ((payCfg?.aceita_pix ?? true) && checkAllowed('pix', true)) {
        const m = getMomento('pix', 'online')
        if (m === 'online') {
          opts.push({
            id: 'pix',
            label: 'PIX',
            shortLabel: 'PIX',
            momento: 'online',
            icon: QrCode,
          })
        }
      }
    }

    if (
      gwPolicy !== 'presencial_only' &&
      payCfg?.enable_picpay &&
      Boolean(payCfg.picpay?.trim()) &&
      checkAllowed('picpay', true)
    ) {
      const m = getMomento('picpay', 'online')
      if (m === 'online' || gwPolicy !== 'mandatory') {
        opts.push({
          id: 'picpay',
          label: 'PicPay',
          shortLabel: 'PicPay',
          momento: m,
          icon: QrCode,
        })
      }
    }

    // Opções presenciais (Caixa / Maquininha)
    if (gwPolicy !== 'mandatory' || isBalcaoMode) {
      if (
        (payCfg?.aceita_pix ?? true) &&
        checkAllowed('pix', true) &&
        !opts.some((o) => o.id === 'pix') &&
        (isBalcaoMode || getMomento('pix', 'online') === 'presencial')
      ) {
        opts.push({
          id: 'pix',
          label: 'PIX',
          shortLabel: 'PIX',
          momento: 'presencial',
          icon: QrCode,
        })
      }
      if ((payCfg?.aceita_cartao ?? true) && checkAllowed('credito', true)) {
        opts.push({
          id: 'credito',
          label: 'Crédito',
          shortLabel: 'Crédito',
          momento: getMomento('credito', 'presencial'),
          icon: CreditCard,
        })
      }
      if ((payCfg?.aceita_cartao ?? true) && checkAllowed('debito', true)) {
        opts.push({
          id: 'debito',
          label: 'Débito',
          shortLabel: 'Débito',
          momento: getMomento('debito', 'presencial'),
          icon: CreditCard,
        })
      }
      if ((payCfg?.aceita_dinheiro ?? true) && checkAllowed('dinheiro', true)) {
        opts.push({
          id: 'dinheiro',
          label: 'Dinheiro',
          shortLabel: 'Dinheiro',
          momento: getMomento('dinheiro', 'presencial'),
          icon: Banknote,
        })
      }
      if (checkAllowed('vale_refeicao', false)) {
        opts.push({
          id: 'vale_refeicao',
          label: 'Vale Refeição',
          shortLabel: 'VR',
          momento: getMomento('vale_refeicao', 'presencial'),
          icon: ShoppingBag,
        })
      }
      if (checkAllowed('vale_alimentacao', false)) {
        opts.push({
          id: 'vale_alimentacao',
          label: 'Vale Aliment.',
          shortLabel: 'VA',
          momento: getMomento('vale_alimentacao', 'presencial'),
          icon: ShoppingBag,
        })
      }
    }

    if (opts.length === 0) {
      opts.push(
        { id: 'pix', label: 'PIX', shortLabel: 'PIX', momento: 'online', icon: QrCode },
        { id: 'credito', label: 'Crédito', shortLabel: 'Crédito', momento: 'presencial', icon: CreditCard },
        { id: 'debito', label: 'Débito', shortLabel: 'Débito', momento: 'presencial', icon: CreditCard },
        { id: 'dinheiro', label: 'Dinheiro', shortLabel: 'Dinheiro', momento: 'presencial', icon: Banknote },
      )
    }

    return opts
  }, [data?.payments, isBalcaoMode])

  useEffect(() => {
    if (
      availablePaymentOptions.length > 0 &&
      !availablePaymentOptions.some((o) => o.id === payment)
    ) {
      setPayment(availablePaymentOptions[0].id)
    }
  }, [availablePaymentOptions, payment])

  const paymentLabels: Record<string, string> = {
    pix_online: 'PIX Online (aprovação automática)',
    cartao_online: 'Cartão Online',
    pix: 'PIX',
    picpay: 'PicPay',
    dinheiro: 'Dinheiro',
    debito: 'Cartão de Débito',
    credito: 'Cartão de Crédito',
    vale_refeicao: 'Vale Refeição',
    vale_alimentacao: 'Vale Alimentação',
    vale: 'Vale Alimentação/Refeição',
  }

  const validateCouponMut = useMutation({
    mutationFn: () =>
      apiFetch<{ valid: boolean; cupom: string; percent_bps: number }>(
        `/api/public/stores/${sigla}/validate-coupon`,
        {
          method: 'POST',
          body: JSON.stringify({
            cupom: couponInput,
            subtotal_cents: subtotalCents,
          }),
        },
      ),
    onSuccess: (res) => {
      setAppliedCoupon({ cupom: res.cupom, percent_bps: res.percent_bps })
      setCouponError('')
    },
    onError: (err) => {
      setAppliedCoupon(null)
      setCouponError(err instanceof Error ? err.message : 'Cupom inválido')
    },
  })

  const placeOrderMut = useMutation({
    mutationFn: () => {
      const effectiveCustomer =
        customerName.trim() || (isBalcaoMode ? 'Consumidor Balcão' : 'Cliente')
      const modeLabel = consumeMode === 'local' ? 'Comer Aqui' : 'Para Viagem'
      return apiFetch<{
        pedido_num: number
        pedido_sequencial: number
        rastreio: string
      }>(`/api/public/stores/${sigla}/orders`, {
        method: 'POST',
        body: JSON.stringify({
          customer_name: isBalcaoMode
            ? effectiveCustomer
            : `${effectiveCustomer} (${modeLabel})`,
          customer_phone: customerPhone.replace(/\D/g, ''),
          tipo_entrega: 'balcao',
          origem: isBalcaoMode ? 'balcao' : 'totem',
          attendant_name: isBalcaoMode ? attendantName.trim() : null,
          payment_registered: isBalcaoMode ? paymentRegistered : false,
          status_inicial: isBalcaoMode ? (sendToKitchen ? 1 : 6) : 1,
          meio_pagamento: payment,
          troco:
            payment === 'dinheiro' && receivedCents > 0
              ? formatBRL(receivedCents)
              : '',
          cupom: appliedCoupon?.cupom || null,
          use_loyalty_points: Boolean(totemAccount?.session_token && useLoyaltyPoints && canRedeemLoyalty),
          customer_session_token: totemAccount?.session_token || undefined,
          bairro_id: null,
          endereco: '',
          numero: '',
          bairro: '',
          complemento: isBalcaoMode
            ? `Balcão • ${modeLabel}${attendantName.trim() ? ` • Atendente: ${attendantName.trim()}` : ''}`
            : `Totem - ${modeLabel}`,
          items: cart.map((c) => ({
            prd_id: c.prd_id,
            combo_id: c.combo_id,
            qtd: c.qtd,
            obs: c.obs,
            size_label: c.size_label || undefined,
            addon_ids: c.addons.map((a) => a.adc_id),
          })),
        }),
      })
    },
    onSuccess: (res) => {
      setCompletedOrder({
        pedido_sequencial: res.pedido_sequencial || res.pedido_num,
        pedido_num: res.pedido_num,
        rastreio: res.rastreio,
        totalCents,
        customerName:
          customerName.trim() || (isBalcaoMode ? 'Consumidor Balcão' : 'Cliente'),
        attendantName: isBalcaoMode ? attendantName.trim() : '',
        paymentMethod: payment,
        paymentLabel: paymentLabels[payment] || payment,
        paymentRegistered: isBalcaoMode ? paymentRegistered : false,
        trocoCents,
        items: [...cart],
      })
      setCheckoutOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-orders'] })
      qc.invalidateQueries({ queryKey: ['header-stats'] })
      qc.invalidateQueries({ queryKey: ['report-sales'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'order-updated' })
        ch.close()
      }
    },
    onError: (err) => {
      setCheckoutError(err instanceof Error ? err.message : 'Erro ao enviar pedido')
    },
  })

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-4">
        <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#bd1826] to-[#e87238] flex items-center justify-center animate-pulse shadow-2xl">
          <Monitor className="w-8 h-8" />
        </div>
        <p className="text-base font-bold text-slate-300">
          Preparando Totem de Autoatendimento...
        </p>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center max-w-md">
          <h1 className="text-xl font-extrabold">Loja não encontrada</h1>
          <p className="text-sm text-slate-400 mt-2">
            Verifique o endereço configurado para este monitor.
          </p>
        </div>
      </div>
    )
  }

  const { store, is_open, categories, products: rawProducts } = data
  const theme = data.theme
  const accent = theme?.primary_color || '#bd1826'

  const products = rawProducts.filter((p) => !parseProductCfg(p).only_addon)
  const visibleCategories = categories.filter((c) => {
    if (c.is_combo_cat === 1) return true
    const name = c.cat_descr.trim()
    if (/^acompanhamentos?$/i.test(name)) {
      if (c.cat_emoji === '🥜') return false
      const catProds = products.filter((p) => p.prd_categoria === c.cat_id)
      const hasSweet = catProds.some((p) =>
        /(granola|paçoca|leite em pó|leite condensado|confete|ovomaltine|castanha|amendoim|farofa doce|sucrilhos|jujuba|chocoball)/i.test(
          p.prd_descr,
        ),
      )
      return !hasSweet
    }
    return !/^(bases?\s*(&|e)?\s*cremes?|sabores?\s*(de\s*sorvete)?|frutas?|caldas?\s*(&|e)?\s*coberturas?|coberturas?|adicionais?|toppings?)$/i.test(
      name,
    )
  })

  const catShowImg = new Map<number, boolean>()
  for (const c of visibleCategories) catShowImg.set(c.cat_id, c.show_img !== 0)

  const filteredProducts = products.filter((p) => {
    if (activeCat !== null && p.prd_categoria !== activeCat) return false
    const q = search.trim().toLowerCase()
    if (!q) return true
    return (
      p.prd_descr.toLowerCase().includes(q) ||
      (p.prd_obs || '').toLowerCase().includes(q)
    )
  })

  const openProductModal = (p: Storefront['products'][number]) => {
    const info = getEffectiveProductPrice(p)
    setModalProduct(p)
    setModalAddons([])
    setModalSize(info.sizes[0]?.label || '')
    setModalVersion(info.versions[0] || '')
    setModalQuickOpt('')
    setModalObs('')
    setModalQtd(1)
  }

  const quickAddProduct = (p: Storefront['products'][number]) => {
    const info = getEffectiveProductPrice(p)
    const hasOptions =
      p.addons.length > 0 ||
      (p.groups && p.groups.length > 0) ||
      info.sizes.length > 0 ||
      info.versions.length > 0 ||
      info.quickOptions.length > 0
    if (hasOptions) {
      openProductModal(p)
      return
    }
    const key = `${p.prd_id}--`
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.key === key)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = { ...copy[idx], qtd: copy[idx].qtd + 1 }
        return copy
      }
      return [
        ...prev,
        {
          key,
          prd_id: p.prd_id,
          name: p.prd_descr,
          img: p.prd_img,
          unitCents: info.priceCents,
          addons: [],
          obs: '',
          qtd: 1,
        },
      ]
    })
  }

  const addToCartFromModal = () => {
    if (!modalProduct) return
    const info = getEffectiveProductPrice(modalProduct)
    const selectedSizeObj = info.sizes.find((s) => s.label === modalSize)
    const unitCents = selectedSizeObj ? selectedSizeObj.cents : info.priceCents

    const allPossibleAddons = [
      ...modalProduct.addons,
      ...(modalProduct.groups || []).flatMap((g) => g.addons),
    ]
    const seen = new Set<number>()
    const chosenAddons = allPossibleAddons.filter((a) => {
      if (!modalAddons.includes(a.adc_id) || seen.has(a.adc_id)) return false
      seen.add(a.adc_id)
      return true
    })

    const obsParts: string[] = []
    if (modalSize) obsParts.push(`Tamanho: ${modalSize}`)
    if (modalVersion) obsParts.push(`Versão: ${modalVersion}`)
    if (modalQuickOpt) obsParts.push(modalQuickOpt)
    if (modalObs.trim()) obsParts.push(modalObs.trim())
    const finalObs = obsParts.join(' | ')
    const displayName = modalSize
      ? `${modalProduct.prd_descr} (${modalSize})`
      : modalProduct.prd_descr

    const key = `${modalProduct.prd_id}-${modalSize}-${modalVersion}-${[...modalAddons].sort().join(',')}-${finalObs}`
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.key === key)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = { ...copy[idx], qtd: copy[idx].qtd + modalQtd }
        return copy
      }
      return [
        ...prev,
        {
          key,
          prd_id: modalProduct.prd_id,
          name: displayName,
          img: modalProduct.prd_img,
          unitCents,
          size_label: modalSize || undefined,
          addons: chosenAddons,
          obs: finalObs,
          qtd: modalQtd,
        },
      ]
    })
    setModalProduct(null)
  }

  const updateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, qtd: c.qtd + delta } : c))
        .filter((c) => c.qtd > 0),
    )
  }

  const printKioskTicket = () => {
    if (!completedOrder) return
    const itemsHtml = completedOrder.items
      .map((i) => {
        const adds = i.addons.reduce((s, a) => s + a.adc_valor, 0)
        const lineTotal = (i.unitCents + adds) * i.qtd
        return (
          `<div class="item-row">
            <div class="item-left"><span class="item-qty">${i.qtd}x</span><b>${i.name}</b></div>
            <div class="item-price">${formatBRL(lineTotal)}</div>
          </div>` +
          i.addons
            .map(
              (a) =>
                `<div class="item-addon">+ ${a.adc_descr} (${formatBRL(a.adc_valor)})</div>`,
            )
            .join('') +
          (i.obs ? `<div class="item-obs">Obs: ${i.obs}</div>` : '')
        )
      })
      .join('')

    const html = buildThermalReceiptHtml({
      brand: {
        nome: store.nome,
        logo: store.logo,
        endereco: store.endereco_completo,
        whatsapp: store.whatsapp,
      },
      title: `Comanda #${completedOrder.pedido_sequencial} — ${store.nome}`,
      orderNumber: completedOrder.pedido_sequencial,
      badgeText: `${isBalcaoMode ? 'BALCÃO PDV' : 'AUTOATENDIMENTO'} • ${consumeMode === 'local' ? 'COMER AQUI' : 'PARA VIAGEM'}`,
      dateText: new Date().toLocaleString('pt-BR'),
      subHeaderHtml: completedOrder.attendantName
        ? `<div style="font-size:10px;color:#e2e8f0;margin-top:2px;">Atendente: <b>${completedOrder.attendantName}</b></div>`
        : undefined,
      customerBlockHtml: `<div><b>Cliente:</b> ${completedOrder.customerName}</div>`,
      itemsHtml,
      totalsHtml: `<div class="grand-total"><span>TOTAL</span><span>${formatBRL(completedOrder.totalCents)}</span></div>`,
      paymentHtml: `
        <div><b>Pagamento:</b> ${completedOrder.paymentLabel} ${completedOrder.paymentRegistered ? '<span style="color:#15803d;font-weight:800;">(PAGO)</span>' : '<span style="color:#b45309;font-weight:800;">(A RECEBER)</span>'}</div>
        ${completedOrder.trocoCents > 0 ? `<div style="margin-top:3px;"><b>Troco:</b> ${formatBRL(completedOrder.trocoCents)}</div>` : ''}
      `,
      footerNote: 'Aguarde chamar seu número para retirada!',
    })
    openBrandedPrintWindow(html, 400, 680)
  }

  const onSubmitCheckout = (e: FormEvent) => {
    e.preventDefault()
    if (!isBalcaoMode && !customerName.trim()) {
      setCheckoutError('Informe seu nome para chamarmos sua senha.')
      return
    }
    if (isBalcaoMode && !attendantName.trim()) {
      setCheckoutError('Informe ou selecione o nome do atendente.')
      return
    }
    setCheckoutError('')
    placeOrderMut.mutate()
  }

  // ==================== 1. TELA DE BOAS-VINDAS DO TOTEM ====================
  if (welcomeScreen) {
    return (
      <div className="h-dvh w-screen max-w-full bg-gradient-to-br from-slate-950 via-[#1f0d10] to-slate-950 text-white flex flex-col justify-between p-5 sm:p-8 lg:p-10 relative overflow-y-auto overflow-x-hidden select-none">
        {/* Glow decorativo */}
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-[#bd1826]/25 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-[#e87238]/25 blur-3xl pointer-events-none" />

        {/* Barra superior limpa (sem botões de admin/saída no Totem) */}
        <div className="relative z-10 flex items-center justify-center shrink-0">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-bold">
            <Monitor className="w-4 h-4 text-orange-400" />
            Autoatendimento
          </div>
        </div>

        {/* Centro: Convite para pedir */}
        <div className="relative z-10 max-w-3xl mx-auto text-center space-y-8 my-auto py-8">
          <div className="w-24 h-24 rounded-3xl bg-gradient-to-br from-[#bd1826] to-[#e87238] mx-auto flex items-center justify-center shadow-2xl shadow-rose-600/40 overflow-hidden ring-4 ring-white/15">
            {resolveImg(store.logo) ? (
              <img
                src={resolveImg(store.logo)!}
                alt={store.nome}
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src="/assets/img/fortaldelivery/logo_new.png"
                alt="FortalDelivery"
                className="w-16 h-16 object-contain"
              />
            )}
          </div>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-xs font-extrabold uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {is_open ? 'Faça seu pedido sem fila' : 'Loja fechada no momento'}
            </span>
            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight">
              {store.nome}
            </h1>
            <p className="text-base sm:text-lg text-slate-300">
              Escolha onde você vai saborear seu pedido para começar
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-2xl mx-auto pt-2">
            <button
              type="button"
              onClick={() => {
                setConsumeMode('local')
                setWelcomeScreen(false)
              }}
              className="group p-7 rounded-3xl bg-gradient-to-br from-[#bd1826] to-[#e87238] hover:brightness-110 text-white shadow-2xl shadow-rose-600/30 flex flex-col items-center gap-3 transition active:scale-95 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center">
                <UtensilsCrossed className="w-9 h-9 anim-pop" />
              </div>
              <div className="text-2xl font-extrabold">Comer Aqui</div>
              <div className="text-xs text-white/85 font-medium">
                Retire no balcão • {store.tempo_balcao}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setConsumeMode('viagem')
                setWelcomeScreen(false)
              }}
              className="group p-7 rounded-3xl bg-white/10 hover:bg-white/15 border-2 border-white/20 hover:border-orange-400 text-white shadow-xl flex flex-col items-center gap-3 transition active:scale-95 cursor-pointer"
            >
              <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center">
                <ShoppingBag className="w-9 h-9 anim-bag" />
              </div>
              <div className="text-2xl font-extrabold">Para Viagem</div>
              <div className="text-xs text-slate-300 font-medium">
                Embalado para levar • {store.tempo_balcao}
              </div>
            </button>
          </div>
        </div>

        <div className="relative z-10 text-center text-xs text-slate-500">
          Toque em uma das opções acima • FortalDelivery Autoatendimento
        </div>
      </div>
    )
  }

  // ==================== 2. TELA DE SENHA / PEDIDO CONFIRMADO ====================
  if (completedOrder) {
    const trackUrl = `${window.location.origin}/pedido/${completedOrder.rastreio}`
    const qrUrl = buildHighResQrUrl(trackUrl)
    const isOnlineGatewayOrder =
      completedOrder.paymentMethod === 'pix_online' ||
      completedOrder.paymentMethod === 'cartao_online'
    const isOnlineApproved = onlinePay?.status === 'approved'
    const waitingGateway = isOnlineGatewayOrder && !isOnlineApproved
    const gatewayProvName =
      (onlinePay?.provider || data?.payments?.gateway?.active_provider) === 'pagseguro'
        ? 'PagSeguro'
        : 'Mercado Pago'
    const onlineQrSrc = onlinePay?.qr_code_base64
      ? `data:image/png;base64,${onlinePay.qr_code_base64}`
      : onlinePay?.qr_code
        ? buildHighResQrUrl(onlinePay.qr_code)
        : onlinePay?.checkout_url
          ? buildHighResQrUrl(onlinePay.checkout_url)
          : ''

    return (
      <div className="h-dvh w-screen max-w-full overflow-y-auto bg-gradient-to-br from-emerald-950 via-slate-950 to-slate-950 text-white flex items-center justify-center p-4 sm:p-6">
        <div className="bg-white text-slate-900 rounded-[32px] shadow-2xl max-w-lg w-full p-6 sm:p-8 text-center space-y-5 my-auto animate-[fadeIn_0.2s_ease-out]">
          {waitingGateway ? (
            <>
              <div className="w-16 h-16 rounded-3xl bg-amber-100 text-amber-600 mx-auto flex items-center justify-center">
                <QrCode className="w-9 h-9" />
              </div>
              <div>
                <span className="text-xs font-extrabold uppercase tracking-widest text-amber-600">
                  Aguardando Pagamento • {gatewayProvName}
                </span>
                <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
                  {completedOrder.paymentMethod === 'pix_online'
                    ? 'Escaneie o QR Code PIX para pagar'
                    : 'Escaneie para pagar com Cartão'}
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  Assim que o pagamento for confirmado, sua senha <b>#{completedOrder.pedido_sequencial}</b> vai direto para a cozinha!
                </p>
              </div>

              <div className="rounded-3xl bg-slate-50 border-2 border-emerald-200 p-5 flex flex-col items-center gap-3">
                {totemPaySecondsLeft <= 0 || onlinePay?.status === 'expired' ? (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-extrabold space-y-1">
                    <div>Tempo limite esgotado</div>
                    <p className="text-xs font-medium text-rose-600">
                      Este pedido foi cancelado automaticamente. Voltando para o início...
                    </p>
                  </div>
                ) : (
                  <>
                    {onlinePayLoading && !onlineQrSrc ? (
                      <div className="w-48 h-48 rounded-2xl bg-slate-200/70 animate-pulse flex items-center justify-center text-xs font-bold text-slate-500">
                        Gerando QR Code...
                      </div>
                    ) : onlineQrSrc ? (
                      <img
                        src={onlineQrSrc}
                        alt="QR Code Pagamento"
                        className="w-52 h-52 rounded-2xl bg-white p-2 border border-slate-200 shadow-sm object-contain"
                      />
                    ) : (
                      <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                        {onlinePayError || 'Não foi possível gerar o QR Code online.'}
                      </div>
                    )}

                    <div className="text-lg font-black text-emerald-700 tabular-nums">
                      Total: {formatBRL(completedOrder.totalCents)}
                    </div>

                    <div
                      className={`inline-flex items-center gap-2 text-xs font-extrabold px-3.5 py-1.5 rounded-full border tabular-nums ${
                        totemPaySecondsLeft <= 60
                          ? 'text-rose-700 bg-rose-50 border-rose-200'
                          : 'text-amber-700 bg-amber-50 border-amber-200'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full animate-ping ${
                          totemPaySecondsLeft <= 60 ? 'bg-rose-500' : 'bg-amber-500'
                        }`}
                      />
                      <span>
                        Aguardando confirmação automática •{' '}
                        {String(Math.floor(totemPaySecondsLeft / 60)).padStart(2, '0')}:
                        {String(totemPaySecondsLeft % 60).padStart(2, '0')}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1">
                <button
                  type="button"
                  onClick={resetForNextCustomer}
                  className="py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer"
                >
                  Cancelar e iniciar novo pedido
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="w-20 h-20 rounded-3xl bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center">
                <CheckCircle2 className="w-11 h-11" />
              </div>

              <div>
                <span className="text-xs font-extrabold uppercase tracking-widest text-emerald-600">
                  {isOnlineApproved
                    ? 'Pagamento Aprovado • Pedido Enviado para a Cozinha!'
                    : isBalcaoMode
                      ? 'Pedido Balcão Registrado no Painel & Financeiro!'
                      : 'Pedido Enviado para a Cozinha!'}
                </span>
                <h1 className="text-3xl font-extrabold text-slate-900 mt-1">
                  {isBalcaoMode
                    ? completedOrder.customerName
                    : `Obrigado, ${completedOrder.customerName}!`}
                </h1>
                {completedOrder.attendantName && (
                  <div className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
                    <UserCheck className="w-3.5 h-3.5 text-[#bd1826]" />
                    Atendente: {completedOrder.attendantName} • Origem: Balcão
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-gradient-to-r from-[#bd1826] to-[#e87238] text-white p-6 shadow-lg">
                <div className="text-xs font-extrabold uppercase tracking-widest text-white/80">
                  Número do Pedido para Retirada
                </div>
                <div className="text-6xl font-black tracking-tight mt-1">
                  #{completedOrder.pedido_sequencial}
                </div>
                <div className="text-sm font-bold text-white/90 mt-2">
                  Total: {formatBRL(completedOrder.totalCents)} • {completedOrder.paymentLabel}
                  {completedOrder.paymentRegistered || isOnlineApproved ? ' (Pago)' : ''}
                </div>
                {completedOrder.trocoCents > 0 && (
                  <div className="inline-block mt-2 px-3 py-1 rounded-xl bg-black/25 text-xs font-extrabold">
                    Troco: {formatBRL(completedOrder.trocoCents)}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-center gap-4 bg-slate-50 rounded-2xl p-4 border border-slate-200">
                <img
                  src={qrUrl}
                  alt="QR Acompanhar Pedido"
                  className="w-24 h-24 rounded-xl border border-slate-200 bg-white p-1"
                />
                <div className="text-left text-xs text-slate-600 space-y-1">
                  <div className="font-extrabold text-slate-900 text-sm">
                    Acompanhe no seu celular
                  </div>
                  <p>Aponte a câmera para o QR Code e veja quando seu pedido ficar pronto.</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={printKioskTicket}
                  className="group py-3.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4 anim-print" />
                  Imprimir Senha
                </button>
                <button
                  type="button"
                  onClick={resetForNextCustomer}
                  className="py-3.5 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-extrabold cursor-pointer"
                >
                  Novo Pedido ({resetCountdown}s)
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  // ==================== 3. TELA PRINCIPAL 2-COLUNAS FAST POS ====================
  const qtyByProductId = new Map<number, number>()
  for (const item of cart) {
    qtyByProductId.set(item.prd_id, (qtyByProductId.get(item.prd_id) || 0) + item.qtd)
  }

  const groupedCatalog = (() => {
    if (activeCat !== null || search.trim() !== '') {
      return [
        {
          catId: activeCat ?? -1,
          title:
            search.trim() !== ''
              ? `Resultados para "${search.trim()}"`
              : categories.find((c) => c.cat_id === activeCat)?.cat_descr || 'Produtos',
          items: filteredProducts,
        },
      ]
    }
    const groups: Array<{
      catId: number
      title: string
      items: Storefront['products']
    }> = []
    for (const c of visibleCategories) {
      const items = filteredProducts.filter((p) => p.prd_categoria === c.cat_id)
      if (items.length > 0) {
        groups.push({ catId: c.cat_id, title: c.cat_descr, items })
      }
    }
    const uncategorized = filteredProducts.filter(
      (p) => !categories.some((c) => c.cat_id === p.prd_categoria),
    )
    if (uncategorized.length > 0) {
      groups.push({ catId: 0, title: 'Outros', items: uncategorized })
    }
    return groups
  })()

  const handleDirectBalcaoCheckout = () => {
    if (cart.length === 0 || placeOrderMut.isPending) return
    if (isBalcaoMode && !attendantName.trim()) {
      setShowAttendantPicker(true)
      return
    }
    setCheckoutError('')
    placeOrderMut.mutate()
  }

  return (
    <div
      className={`h-dvh w-screen max-w-full flex flex-col bg-[#f4f6f9] overflow-hidden select-none touch-manipulation overscroll-none ${
        isTotemMode ? 'text-[15px]' : ''
      }`}
    >
      {/* Top Bar Vibrante da Marca Fortal */}
      <header className="bg-gradient-to-r from-[#bd1826] via-[#d93329] to-[#ef6824] text-white px-3 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3 shadow-md shadow-rose-900/15 shrink-0 z-20">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white p-1 flex items-center justify-center overflow-hidden shadow-sm shrink-0">
            {resolveImg(store.logo) ? (
              <img
                src={resolveImg(store.logo)!}
                alt={store.nome}
                className="w-full h-full object-contain rounded-lg"
              />
            ) : (
              <Store className="w-5 h-5 text-[#bd1826]" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-black text-sm sm:text-lg leading-tight truncate tracking-tight">
                {store.nome}
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 backdrop-blur-xs text-white text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                {isBalcaoMode ? 'PDV Balcão' : 'Totem'}
              </span>
            </div>
            <p className="text-[11px] text-white/80 font-medium hidden md:block">
              {isBalcaoMode
                ? 'Venda rápida no caixa · 1 toque para lançar e finalizar'
                : 'Toque nos itens para montar seu pedido e retire no balcão'}
            </p>
          </div>
        </div>

        {/* Atendente ativo + Ações rápidas */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {isBalcaoMode && (
            <button
              type="button"
              onClick={() => setShowAttendantPicker(true)}
              className="flex items-center gap-1.5 sm:gap-2 bg-black/20 hover:bg-black/30 border border-white/20 rounded-xl px-2.5 sm:px-3 py-2 text-white transition cursor-pointer"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              <UserCheck className="w-3.5 h-3.5 text-white/90 shrink-0 hidden sm:block" />
              <span className="text-xs font-extrabold max-w-[90px] sm:max-w-[140px] truncate">
                {attendantName || 'Atendente'}
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-white/20 text-white hidden sm:inline">
                Trocar
              </span>
            </button>
          )}

          {isBalcaoMode && (
            <a
              href={`/totem/${sigla}`}
              target="_blank"
              rel="noreferrer"
              title="Abrir link público do Totem em nova aba"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-extrabold text-white transition"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Link Totem</span>
            </a>
          )}

          {isBalcaoMode && (
            <Link
              to="/admin/pedidos"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-extrabold text-white transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Painel</span>
            </Link>
          )}

          {isBalcaoMode && (
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Tela Cheia"
              className="flex p-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white transition cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={resetForNextCustomer}
            className="px-2.5 sm:px-3 py-2 rounded-xl bg-black/20 hover:bg-black/30 border border-white/15 text-white text-xs font-extrabold transition cursor-pointer"
          >
            {isBalcaoMode ? 'Nova Venda' : 'Recomeçar'}
          </button>
        </div>
      </header>

      {/* Corpo Responsivo: 2 Colunas em Desktop/Landscape | Full-Width + Barra Inferior em Portrait/Totem Vertical */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* COLUNA ESQUERDA: Busca + Pills de Categorias + Grid Agrupado */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Barra Sticky de Busca e Categorias */}
          <div className="bg-white border-b border-slate-200/80 px-4 sm:px-6 py-3 space-y-3 shrink-0 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              {/* Busca */}
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar lanche, bebida ou acompanhamento..."
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-100/90 focus:bg-white text-slate-900 placeholder:text-slate-400 text-xs sm:text-sm font-medium outline-none border border-transparent focus:border-[#d93329] focus:ring-2 focus:ring-[#d93329]/15 transition"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Categorias (Círculos com Foto no estilo da loja ou Pills Clássicas) */}
              {(theme?.category_style || 'circles') === 'circles' ? (
                <div className="flex items-start gap-3 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setActiveCat(null)}
                    className="group flex flex-col items-center gap-1 w-[78px] shrink-0 cursor-pointer"
                  >
                    <div
                      className={`w-14 h-14 rounded-full p-[2.5px] transition ${
                        activeCat === null ? 'shadow-md scale-[1.03]' : 'bg-slate-200'
                      }`}
                      style={
                        activeCat === null
                          ? { background: `linear-gradient(135deg, ${accent}, #f97316)` }
                          : undefined
                      }
                    >
                      <div className="w-full h-full rounded-full overflow-hidden bg-white border-2 border-white flex items-center justify-center">
                        {resolveImg(theme?.category_all_img) || resolveImg(store.logo) ? (
                          <img
                            src={(resolveImg(theme?.category_all_img) || resolveImg(store.logo))!}
                            alt="Todos"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xl">🍽️</span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`text-[11px] leading-tight text-center line-clamp-2 w-full ${
                        activeCat === null ? 'font-extrabold' : 'font-semibold text-slate-600'
                      }`}
                      style={activeCat === null ? { color: accent } : undefined}
                    >
                      {theme?.category_all_label?.trim() || 'Todos'}
                    </span>
                  </button>
                  {visibleCategories.map((cat) => {
                    const count = products.filter((p) => p.prd_categoria === cat.cat_id).length
                    if (count === 0) return null
                    const active = activeCat === cat.cat_id
                    const thumb =
                      resolveImg(cat.cat_img) ||
                      resolveImg(products.find((p) => p.prd_categoria === cat.cat_id && p.prd_img)?.prd_img) ||
                      resolveImg((data.combos || []).find((cb) => cb.categoria_id === cat.cat_id && cb.img)?.img)
                    return (
                      <button
                        key={cat.cat_id}
                        type="button"
                        onClick={() => setActiveCat(cat.cat_id)}
                        className="group flex flex-col items-center gap-1 w-[82px] shrink-0 cursor-pointer"
                      >
                        <div
                          className={`w-14 h-14 rounded-full p-[2.5px] transition ${
                            active ? 'shadow-md scale-[1.03]' : 'bg-slate-200'
                          }`}
                          style={
                            active
                              ? { background: `linear-gradient(135deg, ${accent}, #f97316)` }
                              : undefined
                          }
                        >
                          <div className="w-full h-full rounded-full overflow-hidden bg-white border-2 border-white flex items-center justify-center">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={cat.cat_descr}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-xl">{cat.cat_emoji || '🍴'}</span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] leading-tight text-center line-clamp-2 w-full ${
                            active ? 'font-extrabold' : 'font-semibold text-slate-600'
                          }`}
                          style={active ? { color: accent } : undefined}
                        >
                          {cat.cat_descr}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:pb-0 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setActiveCat(null)}
                    className={`${
                      isTotemMode ? 'px-4 sm:px-5 py-2.5 sm:py-3 text-sm' : 'px-3.5 py-2 text-xs'
                    } rounded-xl font-extrabold whitespace-nowrap transition cursor-pointer inline-flex items-center gap-1.5 ${
                      activeCat === null
                        ? 'text-white shadow-sm'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                    }`}
                    style={activeCat === null ? { backgroundColor: accent } : undefined}
                  >
                    <span>{theme?.category_all_label?.trim() || 'Todos'}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-md tabular-nums ${
                        activeCat === null ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                      }`}
                    >
                      {products.length}
                    </span>
                  </button>
                  {visibleCategories.map((cat) => {
                    const count = products.filter((p) => p.prd_categoria === cat.cat_id).length
                    if (count === 0) return null
                    const active = activeCat === cat.cat_id
                    return (
                      <button
                        key={cat.cat_id}
                        type="button"
                        onClick={() => setActiveCat(cat.cat_id)}
                        className={`${
                          isTotemMode ? 'px-4 sm:px-5 py-2.5 sm:py-3 text-sm' : 'px-3.5 py-2 text-xs'
                        } rounded-xl font-bold whitespace-nowrap transition cursor-pointer inline-flex items-center gap-1.5 ${
                          active
                            ? 'text-white shadow-sm'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                        }`}
                        style={active ? { backgroundColor: accent } : undefined}
                      >
                        <span>{cat.cat_descr}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md tabular-nums ${
                            active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Grid de Produtos Agrupado por Categoria */}
          <main
            className={`flex-1 overflow-y-auto p-3 sm:p-5 space-y-5 ${
              isTotemMode ? 'pb-28 landscape:lg:pb-6' : 'pb-24 lg:pb-6'
            }`}
          >
            {/* Combos Promocionais no Balcão PDV */}
            {activeCat === null && (data?.combos || []).length > 0 && (() => {
              const q = search.trim().toLowerCase()
              const visibleCombos = (data?.combos || []).filter((c) => {
                if (!q) return true
                return (
                  c.nome.toLowerCase().includes(q) ||
                  c.descricao.toLowerCase().includes(q) ||
                  c.items.some((i) => i.prd_descr.toLowerCase().includes(q))
                )
              })
              if (visibleCombos.length === 0) return null
              const addComboQuick = (c: Combo) => {
                const key = `combo-${c.id}-`
                setCart((prev) => {
                  const idx = prev.findIndex((i) => i.key === key)
                  if (idx >= 0) {
                    const copy = [...prev]
                    copy[idx] = { ...copy[idx], qtd: copy[idx].qtd + 1 }
                    return copy
                  }
                  return [
                    ...prev,
                    {
                      key,
                      prd_id: 0,
                      combo_id: c.id,
                      name: `Combo: ${c.nome}`,
                      img: c.img || '',
                      unitCents: c.preco_cents,
                      addons: [],
                      obs: '',
                      qtd: 1,
                    },
                  ]
                })
              }
              return (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-rose-700">
                      Combos Promocionais
                    </h2>
                    <span className="text-xs font-bold text-slate-400">
                      {visibleCombos.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                    {visibleCombos.map((c) => {
                      const cImg = resolveImg(c.img)
                      const inBag = cart
                        .filter((i) => i.combo_id === c.id)
                        .reduce((s, i) => s + i.qtd, 0)
                      const summary = c.items
                        .map((i) => `${i.qtd}x ${i.prd_descr}`)
                        .join(' + ')
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => addComboQuick(c)}
                          className="text-left p-3.5 rounded-2xl bg-white border border-rose-200/80 hover:border-rose-400 shadow-2xs flex items-center justify-between gap-3 transition cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-extrabold text-sm text-slate-900 truncate">
                                {c.nome}
                              </span>
                              {inBag > 0 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold">
                                  {inBag}x
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                              {summary}
                            </p>
                            <div className="mt-2 flex items-baseline gap-1.5">
                              <span className="text-sm font-black text-rose-700 tabular-nums">
                                {formatBRL(c.preco_cents)}
                              </span>
                              {c.preco_original_cents > c.preco_cents && (
                                <span className="text-[11px] text-slate-400 line-through tabular-nums">
                                  {formatBRL(c.preco_original_cents)}
                                </span>
                              )}
                            </div>
                          </div>
                          {cImg && (
                            <img
                              src={cImg}
                              alt={c.nome}
                              className="w-16 h-16 rounded-xl object-cover shrink-0"
                            />
                          )}
                        </button>
                      )
                    })}
                  </div>
                </section>
              )
            })()}

            {groupedCatalog.length === 0 ||
            groupedCatalog.every((g) => g.items.length === 0) ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-16 text-slate-400">
                <Search className="w-10 h-10 text-slate-300 mb-3" />
                <p className="text-sm font-extrabold text-slate-600">
                  Nenhum produto encontrado
                </p>
                <p className="text-xs mt-1">
                  Tente buscar por outro termo ou limpe o filtro de categoria.
                </p>
              </div>
            ) : (
              groupedCatalog.map((group) => (
                <section key={group.catId} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-5 rounded-full bg-gradient-to-b from-[#bd1826] to-[#ef6824]" />
                      <h2 className="text-sm font-black text-slate-800 uppercase tracking-wide">
                        {group.title}
                      </h2>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 tabular-nums">
                        {group.items.length}
                      </span>
                    </div>
                  </div>

                  <div
                    className={
                      isTotemMode
                        ? 'grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 landscape:lg:grid-cols-2 landscape:xl:grid-cols-3 2xl:grid-cols-4 gap-3.5 sm:gap-4'
                        : 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3'
                    }
                  >
                    {group.items.map((p) => {
                      const showPhoto =
                        (catShowImg.get(p.prd_categoria) ?? true) && resolveImg(p.prd_img)
                      const inBagQty = qtyByProductId.get(p.prd_id) || 0
                      const hasExtras =
                        p.addons.length > 0 || (p.groups?.length ?? 0) > 0
                      const simpleKey = `${p.prd_id}--`

                      // Card visual grande com foto no topo para Totem Touch
                      if (isTotemMode) {
                        const pInfo = getEffectiveProductPrice(p)
                        const hasCustomizable =
                          hasExtras ||
                          pInfo.sizes.length > 0 ||
                          pInfo.versions.length > 0 ||
                          pInfo.quickOptions.length > 0
                        const isDrink = p.tipo_produto === 'bebida'
                        return (
                          <div
                            key={p.prd_id}
                            onClick={() => quickAddProduct(p)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                quickAddProduct(p)
                              }
                            }}
                            className={`group relative bg-white rounded-3xl border-2 overflow-hidden text-left flex flex-col justify-between transition-all cursor-pointer hover:shadow-lg active:scale-[0.98] ${
                              inBagQty > 0
                                ? 'border-[#d93329] ring-4 ring-[#d93329]/15 bg-gradient-to-b from-white to-rose-50/30'
                                : 'border-slate-200/90 hover:border-rose-300'
                            }`}
                          >
                            {showPhoto ? (
                              <div
                                className={`relative aspect-[16/10] w-full overflow-hidden shrink-0 ${
                                  isDrink ? 'bg-slate-50 p-2' : 'bg-slate-100'
                                }`}
                              >
                                <img
                                  src={showPhoto}
                                  alt={p.prd_descr}
                                  className={`w-full h-full transition-transform duration-300 group-hover:scale-105 ${
                                    isDrink ? 'object-contain' : 'object-cover'
                                  }`}
                                />
                                {inBagQty > 0 && (
                                  <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-[#bd1826] text-white text-xs font-black shadow-md tabular-nums">
                                    {inBagQty}x
                                  </span>
                                )}
                                {hasCustomizable && (
                                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-black/65 backdrop-blur-xs text-white text-[10px] font-extrabold">
                                    {pInfo.sizes.length > 0
                                      ? pInfo.sizes.map((s) => s.label).join(' • ')
                                      : 'Personalizável'}
                                  </span>
                                )}
                              </div>
                            ) : null}

                            <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                              <div>
                                {!showPhoto && (hasCustomizable || inBagQty > 0) && (
                                  <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                                    {hasCustomizable && (
                                      <span className="px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200/60 text-[10px] font-extrabold">
                                        {pInfo.sizes.length > 0
                                          ? pInfo.sizes.map((s) => s.label).join(' • ')
                                          : '+ Opções'}
                                      </span>
                                    )}
                                    {inBagQty > 0 && (
                                      <span className="px-2 py-0.5 rounded-md bg-[#bd1826] text-white text-[10px] font-extrabold">
                                        {inBagQty}x
                                      </span>
                                    )}
                                  </div>
                                )}
                                <h3 className="font-extrabold text-slate-900 text-sm sm:text-base leading-snug line-clamp-2 group-hover:text-[#bd1826] transition">
                                  {p.prd_descr}
                                </h3>
                                {p.prd_obs && (
                                  <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                                    {p.prd_obs}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                                <div>
                                  {pInfo.isFrom && (
                                    <span className="block text-[9px] font-bold uppercase text-slate-400 leading-none mb-0.5">
                                      a partir de
                                    </span>
                                  )}
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="text-base sm:text-lg font-black text-slate-900 tabular-nums">
                                      {formatBRL(pInfo.priceCents)}
                                    </span>
                                    {pInfo.hasPromo && (
                                      <span className="text-xs text-slate-400 line-through tabular-nums">
                                        {formatBRL(pInfo.originalCents)}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {!hasCustomizable && inBagQty > 0 ? (
                                  <div
                                    className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-2xl p-1"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => updateCartQty(simpleKey, -1)}
                                      className="w-9 h-9 rounded-xl bg-white hover:bg-rose-100 text-[#bd1826] flex items-center justify-center shadow-2xs transition cursor-pointer"
                                    >
                                      <Minus className="w-4 h-4" />
                                    </button>
                                    <span className="w-7 text-center text-sm font-black text-[#bd1826] tabular-nums">
                                      {inBagQty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateCartQty(simpleKey, 1)}
                                      className="w-9 h-9 rounded-xl bg-gradient-to-r from-[#bd1826] to-[#ef6824] text-white flex items-center justify-center shadow-xs transition cursor-pointer"
                                    >
                                      <Plus className="w-4 h-4" />
                                    </button>
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-rose-50 text-[#bd1826] group-hover:bg-gradient-to-r group-hover:from-[#bd1826] group-hover:to-[#ef6824] group-hover:text-white text-xs sm:text-sm font-extrabold transition shadow-2xs">
                                    <Plus className="w-4 h-4" />
                                    {hasCustomizable ? 'Escolher' : 'Pedir'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      }

                      return (
                        <div
                          key={p.prd_id}
                          onClick={() => quickAddProduct(p)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              quickAddProduct(p)
                            }
                          }}
                          className={`group relative bg-white rounded-2xl border p-3.5 text-left flex flex-col justify-between gap-3 transition-all cursor-pointer hover:shadow-md active:scale-[0.99] ${
                            inBagQty > 0
                              ? 'border-[#d93329] ring-2 ring-[#d93329]/15 bg-gradient-to-b from-white to-rose-50/30'
                              : 'border-slate-200/90 hover:border-rose-300'
                          }`}
                        >
                          {/* Topo do Card: Info + Miniatura (só se houver foto) */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                {hasExtras && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-orange-50 text-orange-700 border border-orange-200/60 text-[10px] font-extrabold">
                                    + Opções
                                  </span>
                                )}
                                {inBagQty > 0 && hasExtras && (
                                  <span className="px-1.5 py-0.5 rounded-md bg-[#bd1826] text-white text-[10px] font-extrabold tabular-nums">
                                    {inBagQty}x
                                  </span>
                                )}
                              </div>
                              <h3 className="font-extrabold text-slate-900 text-sm leading-snug line-clamp-2 group-hover:text-[#bd1826] transition">
                                {p.prd_descr}
                              </h3>
                              {p.prd_obs && (
                                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                                  {p.prd_obs}
                                </p>
                              )}
                            </div>

                            {showPhoto ? (
                              <div className="w-18 h-18 rounded-xl bg-slate-100 overflow-hidden shrink-0 border border-slate-100">
                                <img
                                  src={showPhoto}
                                  alt={p.prd_descr}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>
                            ) : (
                              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-rose-50 to-orange-50 border border-rose-100/80 text-[#d93329] flex items-center justify-center shrink-0 font-black text-sm">
                                {p.prd_descr.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </div>

                          {/* Rodapé do Card: Preço (Promo + Tamanhos de Bebida) + Controle Rápido Inline */}
                          {(() => {
                            const pInfo = getEffectiveProductPrice(p)
                            const hasCustomizable =
                              hasExtras ||
                              pInfo.sizes.length > 0 ||
                              pInfo.versions.length > 0 ||
                              pInfo.quickOptions.length > 0
                            return (
                              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                                <div>
                                  {pInfo.isFrom && (
                                    <span className="block text-[9px] font-bold uppercase text-slate-400 leading-none mb-0.5">
                                      a partir de
                                    </span>
                                  )}
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="text-base font-black text-slate-900 tabular-nums">
                                      {formatBRL(pInfo.priceCents)}
                                    </span>
                                    {pInfo.hasPromo && (
                                      <span className="text-[11px] text-slate-400 line-through tabular-nums">
                                        {formatBRL(pInfo.originalCents)}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {!hasCustomizable && inBagQty > 0 ? (
                                  <div
                                    className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-xl p-0.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => updateCartQty(simpleKey, -1)}
                                      className="w-7 h-7 rounded-lg bg-white hover:bg-rose-100 text-[#bd1826] flex items-center justify-center shadow-2xs transition cursor-pointer"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                    <span className="w-6 text-center text-xs font-black text-[#bd1826] tabular-nums">
                                      {inBagQty}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateCartQty(simpleKey, 1)}
                                      className="w-7 h-7 rounded-lg bg-gradient-to-r from-[#bd1826] to-[#ef6824] text-white flex items-center justify-center shadow-xs hover:brightness-110 transition cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 text-[#bd1826] group-hover:bg-gradient-to-r group-hover:from-[#bd1826] group-hover:to-[#ef6824] group-hover:text-white text-xs font-extrabold transition shadow-2xs">
                                    <Plus className="w-3.5 h-3.5" />
                                    {hasCustomizable ? 'Escolher' : 'Adicionar'}
                                  </span>
                                )}
                              </div>
                            )
                          })()}
                        </div>
                      )
                    })}
                  </div>
                </section>
              ))
            )}
          </main>
        </div>

        {/* COLUNA DIREITA: Comanda Ao Vivo + Caixa Integrado (Fixa em Desktop/Landscape | Slide-over em Mobile e Totem Vertical) */}
        <aside
          className={`${
            mobileCartOpen
              ? 'fixed inset-0 z-40 flex w-full h-dvh bg-white'
              : isTotemMode
                ? 'hidden landscape:lg:flex w-[350px] xl:w-[400px] h-full bg-white border-l border-slate-200/90 shadow-xl shadow-slate-900/5'
                : 'hidden lg:flex w-[340px] lg:w-[365px] xl:w-[400px] 2xl:w-[425px] h-full bg-white border-l border-slate-200/90 shadow-xl shadow-slate-900/5'
          } flex-col shrink-0 min-h-0`}
        >
          {/* Cabeçalho da Comanda + Modo Consumo + Cliente */}
          <div className="p-3 sm:p-4 border-b border-slate-100 space-y-2.5 bg-white shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#bd1826] to-[#ef6824] text-white flex items-center justify-center shadow-sm shadow-rose-500/20">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-black text-slate-900 text-sm leading-tight">
                    {isBalcaoMode ? 'Comanda do Caixa' : 'Seu Pedido'}
                  </h2>
                  <p className="text-[11px] font-semibold text-slate-400">
                    {totalItems} {totalItems === 1 ? 'item' : 'itens'} lançados
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-[#bd1826] text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Limpar
                  </button>
                )}
                {mobileCartOpen && (
                  <button
                    type="button"
                    onClick={() => setMobileCartOpen(false)}
                    className="lg:hidden p-2 rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Toggle Comer Aqui / Para Viagem */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                onClick={() => setConsumeMode('local')}
                className={`py-2 px-2.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  consumeMode === 'local'
                    ? 'bg-white text-[#bd1826] shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <UtensilsCrossed className="w-3.5 h-3.5" />
                Comer Aqui
              </button>
              <button
                type="button"
                onClick={() => setConsumeMode('viagem')}
                className={`py-2 px-2.5 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  consumeMode === 'viagem'
                    ? 'bg-white text-[#bd1826] shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Para Viagem
              </button>
            </div>

            {/* Nome do cliente / Senha inline no Balcão */}
            {isBalcaoMode && (
              <input
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nome do cliente ou senha (opcional)"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#d93329] text-xs font-semibold text-slate-900 placeholder:text-slate-400 outline-none transition"
              />
            )}
          </div>

          {/* Lista de Itens da Comanda */}
          <div className="flex-1 min-h-[110px] overflow-y-auto px-3.5 sm:px-4 py-2.5 space-y-2 bg-slate-50/40">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-400 px-6 py-8">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-300 flex items-center justify-center mb-3">
                  <ShoppingBag className="w-7 h-7" />
                </div>
                <p className="font-extrabold text-slate-700 text-sm">
                  Comanda aberta
                </p>
                <p className="text-xs mt-1 text-slate-400 max-w-[220px]">
                  Toque nos produtos ao lado para lançar itens instantaneamente.
                </p>
              </div>
            ) : (
              cart.map((item) => {
                const addonsSum = item.addons.reduce((s, a) => s + a.adc_valor, 0)
                const lineTotal = (item.unitCents + addonsSum) * item.qtd
                return (
                  <div
                    key={item.key}
                    className="rounded-xl bg-white border border-slate-200/80 px-3 py-2.5 shadow-2xs flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-extrabold text-slate-900 text-xs leading-snug truncate">
                        {item.name}
                      </div>
                      {item.addons.length > 0 && (
                        <div className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">
                          + {item.addons.map((a) => a.adc_descr).join(', ')}
                        </div>
                      )}
                      {item.obs && (
                        <div className="text-[10px] text-amber-700 font-medium italic mt-0.5 line-clamp-1">
                          Obs: {item.obs}
                        </div>
                      )}
                      <div className="text-xs font-black text-[#bd1826] mt-1 tabular-nums">
                        {formatBRL(lineTotal)}
                      </div>
                    </div>

                    <div className="inline-flex items-center gap-1 bg-slate-100 rounded-xl p-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.key, -1)}
                        className="w-7 h-7 rounded-lg bg-white hover:bg-rose-50 hover:text-rose-600 text-slate-600 flex items-center justify-center shadow-2xs cursor-pointer transition"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-black text-slate-900 tabular-nums">
                        {item.qtd}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.key, 1)}
                        className="w-7 h-7 rounded-lg bg-white hover:bg-emerald-50 hover:text-emerald-600 text-slate-600 flex items-center justify-center shadow-2xs cursor-pointer transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Rodapé: Pagamento Integrado (Balcão) + Cupom + Total + CTA (com scroll interno seguro em telas baixas) */}
          <div className="p-3 sm:p-4 border-t border-slate-200 bg-white space-y-2.5 shrink-0 max-h-[60%] overflow-y-auto shadow-[0_-4px_16px_rgba(15,23,42,0.04)]">
            {/* Pagamento 1-Toque direto no painel no Modo Balcão */}
            {isBalcaoMode && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Forma de Pagamento
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCoupon((v) => !v)}
                    className={`text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                      appliedCoupon
                        ? 'text-emerald-600'
                        : 'text-[#d93329] hover:text-[#bd1826]'
                    }`}
                  >
                    <Tag className="w-3 h-3" />
                    {appliedCoupon ? `${appliedCoupon.cupom} (-${formatBRL(discountCents)})` : 'Cupom'}
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                  {availablePaymentOptions.map((opt) => {
                    const Icon = opt.icon
                    const active = payment === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPayment(opt.id)}
                        className={`py-2 px-1.5 rounded-xl border text-[11px] font-extrabold flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                          active
                            ? 'border-[#d93329] bg-rose-50 text-[#bd1826] shadow-2xs'
                            : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="truncate max-w-full">{opt.shortLabel}</span>
                      </button>
                    )
                  })}
                </div>

                {/* Calculadora de Troco Inline quando Dinheiro */}
                {payment === 'dinheiro' && (
                  <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-2.5 space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <span className="text-[11px] font-extrabold text-amber-800 absolute left-2.5 top-1/2 -translate-y-1/2">
                          R$
                        </span>
                        <input
                          value={cashReceived}
                          onChange={(e) => setCashReceived(maskMoney(e.target.value))}
                          placeholder="Recebido"
                          className="w-full pl-8 pr-2 py-1.5 rounded-lg bg-white border border-amber-200 text-xs font-extrabold text-slate-900 outline-none focus:border-amber-500 tabular-nums"
                        />
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-[9px] font-bold uppercase text-amber-700 leading-none">
                          Troco
                        </div>
                        <div className="text-sm font-black text-emerald-700 tabular-nums">
                          {formatBRL(trocoCents)}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {[2000, 5000, 10000].map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() =>
                            setCashReceived((val / 100).toFixed(2).replace('.', ','))
                          }
                          className="flex-1 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-200/80 text-[10px] font-extrabold text-amber-900 cursor-pointer transition"
                        >
                          R$ {val / 100}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Opções do pedido (switches claros de liga/desliga) */}
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 divide-y divide-slate-200/70">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sendToKitchen}
                    onClick={() => setSendToKitchen((v) => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 transition cursor-pointer rounded-t-xl"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ChefHat
                        className={`w-4 h-4 shrink-0 ${
                          sendToKitchen ? 'text-orange-600' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-800 leading-tight">
                          Mandar para cozinha
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {sendToKitchen
                            ? 'Vai para a fila de preparo'
                            : 'Venda rápida (já sai pronta)'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                        sendToKitchen ? 'bg-orange-500 justify-end' : 'bg-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={paymentRegistered}
                    onClick={() => setPaymentRegistered((v) => !v)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 transition cursor-pointer rounded-b-xl"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          paymentRegistered ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-800 leading-tight">
                          Pagamento recebido
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {paymentRegistered
                            ? 'Cliente já pagou no balcão'
                            : 'A receber na retirada'}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                        paymentRegistered
                          ? 'bg-emerald-500 justify-end'
                          : 'bg-slate-300 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Cupom expansível (ou direto no modo totem) */}
            {cart.length > 0 && (!isBalcaoMode || showCoupon) && (
              <div className="space-y-1">
                <div className="flex gap-1.5">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="Código do cupom"
                      className="w-full pl-8 pr-2 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold uppercase outline-none focus:border-[#d93329]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => validateCouponMut.mutate()}
                    disabled={!couponInput.trim() || validateCouponMut.isPending}
                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                  >
                    Aplicar
                  </button>
                </div>
                {appliedCoupon && (
                  <div className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    Cupom {appliedCoupon.cupom} aplicado (-{formatBRL(discountCents)})
                  </div>
                )}
                {couponError && (
                  <div className="text-[11px] font-bold text-rose-600">{couponError}</div>
                )}
              </div>
            )}

            {checkoutError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">
                {checkoutError}
              </div>
            )}

            {/* Total + Botão Finalizar */}
            <div className="pt-1 space-y-2.5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wide text-slate-500">
                  Total a Pagar
                </span>
                <span className="text-2xl font-black text-slate-900 tabular-nums">
                  {formatBRL(totalCents)}
                </span>
              </div>

              <button
                type="button"
                disabled={cart.length === 0 || placeOrderMut.isPending}
                onClick={() => {
                  setMobileCartOpen(false)
                  if (isBalcaoMode) {
                    handleDirectBalcaoCheckout()
                  } else {
                    setCheckoutOpen(true)
                  }
                }}
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#bd1826] via-[#d93329] to-[#ef6824] hover:brightness-105 text-white text-sm font-black uppercase tracking-wide shadow-lg shadow-rose-600/25 disabled:opacity-40 transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
              >
                {placeOrderMut.isPending ? (
                  'Registrando venda...'
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isBalcaoMode
                        ? `Finalizar Venda · ${formatBRL(totalCents)}`
                        : `Finalizar Pedido · ${formatBRL(totalCents)}`}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Dock Inferior Fixo para Totem Vertical/Portrait e Mobile */}
      {!mobileCartOpen && (isTotemMode || cart.length > 0) && (
        <div
          className={`${
            isTotemMode ? 'landscape:lg:hidden' : 'lg:hidden'
          } fixed bottom-0 inset-x-0 z-30 p-3 sm:p-4 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-8px_28px_rgba(15,23,42,0.12)]`}
        >
          {cart.length === 0 ? (
            <div className="flex items-center justify-between gap-3 py-1 px-2 text-slate-500">
              <span className="inline-flex items-center gap-2 text-sm font-bold">
                <ShoppingBag className="w-5 h-5 text-[#bd1826]" />
                Toque nos produtos acima para montar seu pedido
              </span>
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                {consumeMode === 'local' ? 'Comer Aqui' : 'Para Viagem'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileCartOpen(true)}
                className="flex-1 py-4 px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-sm sm:text-base flex items-center justify-between cursor-pointer active:scale-[0.98] transition"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center text-sm font-black">
                    {totalItems}
                  </span>
                  <span>{isTotemMode ? 'Ver Pedido' : 'Ver Sacola'}</span>
                </div>
                <span className="tabular-nums font-black">{formatBRL(totalCents)}</span>
              </button>
              {isTotemMode && (
                <button
                  type="button"
                  onClick={() => setCheckoutOpen(true)}
                  className="py-4 px-6 sm:px-8 rounded-2xl bg-gradient-to-r from-[#bd1826] to-[#e87238] text-white font-black text-sm sm:text-base uppercase tracking-wide shadow-lg shadow-rose-600/30 cursor-pointer active:scale-[0.98] transition shrink-0"
                >
                  Finalizar →
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal Personalizar Produto (Adicionais + Grupos + Obs) */}
      {modalProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalProduct(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {resolveImg(modalProduct.prd_img) ? (
              <>
                <div className="relative h-48 w-full bg-slate-100 shrink-0 overflow-hidden">
                  <img
                    src={resolveImg(modalProduct.prd_img)!}
                    alt={modalProduct.prd_descr}
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/40 to-transparent" />
                  <button
                    onClick={() => setModalProduct(null)}
                    aria-label="Fechar"
                    className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-800 shadow-md flex items-center justify-center cursor-pointer transition"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <div className="px-5 pt-4 pb-3.5 border-b border-slate-100">
                  <h3 className="text-xl font-extrabold text-slate-900">
                    {modalProduct.prd_descr}
                  </h3>
                  {modalProduct.prd_obs && (
                    <p className="text-xs text-slate-500 mt-1">{modalProduct.prd_obs}</p>
                  )}
                </div>
              </>
            ) : (
              <div className="p-5 border-b border-slate-100 flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xl font-extrabold text-slate-900">
                    {modalProduct.prd_descr}
                  </h3>
                  {modalProduct.prd_obs && (
                    <p className="text-xs text-slate-500 mt-1">{modalProduct.prd_obs}</p>
                  )}
                </div>
                <button
                  onClick={() => setModalProduct(null)}
                  className="p-2 rounded-xl bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            )}

            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {(() => {
                const mInfo = getEffectiveProductPrice(modalProduct)
                return (
                  <>
                    {mInfo.sizes.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold uppercase text-slate-700">
                            Escolha o Tamanho
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                            Obrigatório
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {mInfo.sizes.map((sz) => {
                            const active = modalSize === sz.label
                            return (
                              <button
                                key={sz.label}
                                type="button"
                                onClick={() => setModalSize(sz.label)}
                                className={`p-3 rounded-2xl border text-left flex items-center justify-between transition cursor-pointer ${
                                  active
                                    ? 'border-[#bd1826] bg-rose-50 text-[#bd1826]'
                                    : 'border-slate-200 hover:bg-slate-50'
                                }`}
                              >
                                <span className="text-xs font-extrabold">{sz.label}</span>
                                <span className="text-xs font-black tabular-nums">
                                  {formatBRL(sz.cents)}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {mInfo.versions.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-extrabold uppercase text-slate-700 block">
                          Versão
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {mInfo.versions.map((ver) => {
                            const active = modalVersion === ver
                            return (
                              <button
                                key={ver}
                                type="button"
                                onClick={() => setModalVersion(ver)}
                                className={`px-3.5 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                                  active
                                    ? 'border-[#bd1826] bg-rose-50 text-[#bd1826]'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {ver}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {mInfo.quickOptions.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-extrabold uppercase text-slate-700 block">
                          Preferência
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {mInfo.quickOptions.map((opt) => {
                            const active = modalQuickOpt === opt
                            return (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setModalQuickOpt(active ? '' : opt)}
                                className={`px-3.5 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                                  active
                                    ? 'border-[#bd1826] bg-rose-50 text-[#bd1826]'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                {opt}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </>
                )
              })()}

              {(modalProduct.groups || []).map((grp) => (
                <div key={grp.grp_id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-slate-700">
                      {grp.grp_titulo}
                    </span>
                    {grp.min_qtd > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                        Mín. {grp.min_qtd}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {grp.addons.map((a) => {
                      const picked = modalAddons.includes(a.adc_id)
                      return (
                        <button
                          key={a.adc_id}
                          type="button"
                          onClick={() =>
                            setModalAddons((prev) =>
                              picked
                                ? prev.filter((x) => x !== a.adc_id)
                                : [...prev, a.adc_id],
                            )
                          }
                          className={`p-3 rounded-2xl border text-left flex items-center justify-between transition cursor-pointer ${
                            picked
                              ? 'border-[#bd1826] bg-rose-50 text-[#bd1826]'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span className="text-xs font-bold">{a.adc_descr}</span>
                          <span className="text-xs font-extrabold text-emerald-600">
                            +{formatBRL(a.adc_valor)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}

              {modalProduct.addons.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold uppercase text-slate-700">
                    Adicionais
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {modalProduct.addons.map((a) => {
                      const picked = modalAddons.includes(a.adc_id)
                      return (
                        <button
                          key={a.adc_id}
                          type="button"
                          onClick={() =>
                            setModalAddons((prev) =>
                              picked
                                ? prev.filter((x) => x !== a.adc_id)
                                : [...prev, a.adc_id],
                            )
                          }
                          className={`p-3 rounded-2xl border text-left flex items-center justify-between transition cursor-pointer ${
                            picked
                              ? 'border-[#bd1826] bg-rose-50 text-[#bd1826]'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <span className="text-xs font-bold">{a.adc_descr}</span>
                          <span className="text-xs font-extrabold text-emerald-600">
                            +{formatBRL(a.adc_valor)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase text-slate-500 mb-1.5">
                  Observações (opcional)
                </label>
                <input
                  value={modalObs}
                  onChange={(e) => setModalObs(e.target.value)}
                  placeholder="Ex: sem cebola, carne ao ponto..."
                  className="w-full px-4 py-3 rounded-2xl border border-slate-200 text-sm outline-none focus:border-[#bd1826]"
                />
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 flex items-center gap-3">
              <div className="flex items-center bg-slate-100 rounded-2xl p-1">
                <button
                  type="button"
                  onClick={() => setModalQtd((q) => Math.max(1, q - 1))}
                  className="w-10 h-10 rounded-xl bg-white text-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-10 text-center font-black text-base">
                  {modalQtd}
                </span>
                <button
                  type="button"
                  onClick={() => setModalQtd((q) => q + 1)}
                  className="w-10 h-10 rounded-xl bg-white text-slate-700 flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={addToCartFromModal}
                className="flex-1 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#bd1826] to-[#e87238] text-white font-extrabold text-sm flex items-center justify-between cursor-pointer"
              >
                <span>Adicionar ao Pedido</span>
                <span>
                  {(() => {
                    const mInfo = getEffectiveProductPrice(modalProduct)
                    const chosenSz = mInfo.sizes.find((s) => s.label === modalSize)
                    const unit = chosenSz ? chosenSz.cents : mInfo.priceCents
                    const addonsTotal = [
                      ...modalProduct.addons,
                      ...(modalProduct.groups || []).flatMap((g) => g.addons),
                    ]
                      .filter((a) => modalAddons.includes(a.adc_id))
                      .reduce((s, a) => s + a.adc_valor, 0)
                    return formatBRL((unit + addonsTotal) * modalQtd)
                  })()}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Finalizar Pedido (Rápido para Totem / Balcão) */}
      {checkoutOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setCheckoutOpen(false)}
        >
          <form
            onSubmit={onSubmitCheckout}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden"
          >
            <div className="bg-gradient-to-r from-[#bd1826] to-[#e87238] px-6 py-4 text-white flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-lg">
                    {isBalcaoMode ? 'Finalizar Pedido no Balcão' : 'Finalizar Pedido'}
                  </h3>
                  {isBalcaoMode && (
                    <span className="px-2 py-0.5 rounded-full bg-black/25 text-[10px] font-extrabold uppercase">
                      Origem: Balcão
                    </span>
                  )}
                </div>
                <p className="text-xs text-white/80">
                  Total: {formatBRL(totalCents)} •{' '}
                  {consumeMode === 'local' ? 'Comer Aqui' : 'Para Viagem'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {isBalcaoMode && (
                <div>
                  <label className="block text-xs font-extrabold uppercase text-slate-600 mb-1.5">
                    Atendente Responsável *
                  </label>
                  {data.sellers && data.sellers.length > 0 ? (
                    <select
                      required
                      value={attendantName}
                      onChange={(e) => setAttendantName(e.target.value)}
                      className="w-full px-4 py-3 rounded-2xl border-2 border-slate-200 focus:border-[#bd1826] outline-none text-sm font-bold bg-white"
                    >
                      <option value="">Selecione o atendente...</option>
                      {data.sellers.map((s) => (
                        <option key={s.vend_id} value={s.vend_nome}>
                          {s.vend_nome}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                      Nenhum atendente ativo cadastrado.{' '}
                      <Link to="/admin/vendedores" className="underline font-extrabold">
                        Cadastre em Vendedores
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {!isBalcaoMode && (
                <div className="space-y-3">
                  {totemAccount ? (
                    <div className="space-y-2.5">
                      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                            ✓ Conta do Cardápio Conectada
                          </div>
                          <div className="text-sm font-black text-slate-900 truncate">
                            {totemAccount.nome}
                          </div>
                          <div className="text-[11px] font-bold text-emerald-800">
                            {totemAccount.telefone}
                            {loyaltyCfg?.ativo
                              ? ` • ⭐ ${totemAccount.loyalty_points}/${loyaltyCfg.pontos_min_resgate} ${
                                  loyaltyCfg.modo === 'carimbos' ? 'carimbos' : 'pts'
                                }`
                              : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setTotemAccount(null)
                            setUseLoyaltyPoints(false)
                            setCustomerName('')
                            setCustomerPhone('')
                            setTotemAccountMode('guest')
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 text-[11px] font-extrabold text-slate-600 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          Trocar
                        </button>
                      </div>

                      {canRedeemLoyalty && loyaltyCfg && (
                        <label className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-amber-50 border-2 border-amber-300 cursor-pointer">
                          <span className="text-xs font-extrabold text-amber-950">
                            🎉 Trocar {loyaltyCfg.pontos_min_resgate}{' '}
                            {loyaltyCfg.modo === 'carimbos' ? 'carimbos' : 'pts'} por{' '}
                            <b className="text-emerald-700">
                              {formatBRL(loyaltyCfg.valor_desconto_cents)} OFF
                            </b>
                          </span>
                          <input
                            type="checkbox"
                            checked={useLoyaltyPoints}
                            onChange={(e) => setUseLoyaltyPoints(e.target.checked)}
                            className="w-4 h-4 accent-emerald-600 shrink-0"
                          />
                        </label>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setTotemAccountMode('guest')
                            setTotemLoginError('')
                          }}
                          className={`py-2 px-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                            totemAccountMode === 'guest'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          👤 Pedido Rápido
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTotemAccountMode('login')
                            setTotemLoginError('')
                          }}
                          className={`py-2 px-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                            totemAccountMode === 'login'
                              ? 'bg-white text-[#bd1826] shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          🔑 Tenho conta no Cardápio
                        </button>
                      </div>

                      {totemAccountMode === 'login' && (
                        <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-200/80 space-y-2.5">
                          <div className="text-[11px] font-bold text-rose-900">
                            Entre com o WhatsApp e senha da sua conta do cardápio para pontuar no fidelidade e acompanhar nos seus pedidos.
                          </div>
                          <input
                            type="tel"
                            value={totemLoginPhone}
                            onChange={(e) => setTotemLoginPhone(e.target.value)}
                            placeholder="Seu WhatsApp (ex: 85999999999)"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#bd1826] outline-none text-sm font-semibold"
                          />
                          <input
                            type="password"
                            value={totemLoginPass}
                            onChange={(e) => setTotemLoginPass(e.target.value)}
                            placeholder="Sua senha do cardápio"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#bd1826] outline-none text-sm font-semibold"
                          />
                          {totemLoginError && (
                            <div className="text-xs font-bold text-rose-700">
                              {totemLoginError}
                            </div>
                          )}
                          <button
                            type="button"
                            disabled={totemLoginBusy}
                            onClick={async () => {
                              const digits = totemLoginPhone.replace(/\D/g, '')
                              if (digits.length < 10) {
                                setTotemLoginError('Informe seu WhatsApp com DDD.')
                                return
                              }
                              if (totemLoginPass.trim().length < 4) {
                                setTotemLoginError('Informe sua senha do cardápio.')
                                return
                              }
                              setTotemLoginBusy(true)
                              setTotemLoginError('')
                              try {
                                const res = await apiFetch<{
                                  customer: {
                                    nome: string
                                    celular?: string
                                    telefone?: string
                                  }
                                  loyalty_points?: number
                                  session_token?: string
                                }>(`/api/public/stores/${sigla}/customer`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    phone: digits,
                                    password: totemLoginPass.trim(),
                                  }),
                                })
                                const pts = res.loyalty_points ?? 0
                                const phoneClean = res.customer.celular || res.customer.telefone || digits
                                setTotemAccount({
                                  nome: res.customer.nome,
                                  telefone: phoneClean,
                                  loyalty_points: pts,
                                  session_token: res.session_token || '',
                                })
                                if (
                                  loyaltyCfg?.ativo &&
                                  loyaltyCfg.resgate_automatico !== false &&
                                  pts >= (loyaltyCfg.pontos_min_resgate || 100) &&
                                  (loyaltyCfg.valor_desconto_cents || 0) > 0
                                ) {
                                  setUseLoyaltyPoints(true)
                                }
                                setCustomerName(res.customer.nome)
                                setCustomerPhone(phoneClean)
                                setTotemLoginPass('')
                              } catch (err) {
                                setTotemLoginError(
                                  err instanceof Error
                                    ? err.message
                                    : 'WhatsApp ou senha inválidos.',
                                )
                              } finally {
                                setTotemLoginBusy(false)
                              }
                            }}
                            className="w-full py-2.5 rounded-xl bg-[#bd1826] hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 transition"
                          >
                            {totemLoginBusy ? 'Entrando...' : 'Entrar na minha conta'}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {(isBalcaoMode || (!totemAccount && totemAccountMode === 'guest')) && (
                <>
                  <div>
                    <label className="block text-xs font-extrabold uppercase text-slate-600 mb-1.5">
                      {isBalcaoMode
                        ? 'Nome do Cliente (para retirada — opcional)'
                        : 'Seu Nome (para chamar sua senha) *'}
                    </label>
                    <input
                      required={!isBalcaoMode}
                      autoFocus
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={
                        isBalcaoMode
                          ? 'Ex: João Silva (ou deixe vazio para Balcão)'
                          : 'Digite seu nome...'
                      }
                      className="w-full px-4 py-3 rounded-2xl border-2 border-slate-200 focus:border-[#bd1826] outline-none text-sm font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase text-slate-500 mb-1.5">
                      WhatsApp (opcional — para receber o status)
                    </label>
                    <input
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="(85) 99999-9999"
                      className="w-full px-4 py-2.5 rounded-2xl border border-slate-200 focus:border-[#bd1826] outline-none text-sm"
                    />
                  </div>
                </>
              )}

              {(data.coupons || []).length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                    Cupom de Desconto
                  </label>
                  {appliedCoupon ? (
                    <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-2 rounded-xl font-bold">
                      <span>
                        🎟️ {appliedCoupon.cupom} ({(appliedCoupon.percent_bps / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% OFF • -{formatBRL(discountCents)})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null)
                          setCouponInput('')
                        }}
                        className="text-rose-600 hover:underline cursor-pointer"
                      >
                        Remover
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {(data.coupons || []).map((c) => {
                        const pct = (c.percent_bps / 100).toLocaleString('pt-BR', {
                          maximumFractionDigits: 1,
                        })
                        return (
                          <button
                            key={c.cupom_codigo}
                            type="button"
                            onClick={() => {
                              setCouponInput(c.cupom_codigo)
                              setAppliedCoupon({
                                cupom: c.cupom_codigo,
                                percent_bps: c.percent_bps,
                              })
                            }}
                            className="px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-extrabold text-orange-800 cursor-pointer transition"
                          >
                            🎟️ Aplicar {c.cupom_codigo} ({pct}% OFF)
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-3">
                <label className="block text-xs font-extrabold uppercase text-slate-600">
                  Forma de Pagamento
                </label>
                {(() => {
                  const onlineOpts = availablePaymentOptions.filter((o) => o.momento === 'online')
                  const presentialOpts = availablePaymentOptions.filter(
                    (o) => o.momento === 'presencial',
                  )
                  const gwName =
                    data.payments?.gateway?.active_provider === 'mercadopago'
                      ? 'Mercado Pago'
                      : data.payments?.gateway?.active_provider === 'pagseguro'
                        ? 'PagSeguro'
                        : ''

                  return (
                    <div className="space-y-3">
                      {onlineOpts.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                            <span>⚡ Pagar Agora no Totem</span>
                            {gwName && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200">
                                {gwName}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {onlineOpts.map((pm) => {
                              const Icon = pm.icon
                              const active = payment === pm.id
                              return (
                                <button
                                  key={pm.id}
                                  type="button"
                                  onClick={() => setPayment(pm.id)}
                                  className={`py-3 px-3 rounded-2xl border-2 flex items-center justify-center gap-2 text-xs font-extrabold transition cursor-pointer ${
                                    active
                                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 shadow-xs'
                                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  <Icon className="w-4 h-4 shrink-0" />
                                  <span>{pm.label}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {presentialOpts.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            🏪 Pagar no Caixa / Maquininha
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {presentialOpts.map((pm) => {
                              const Icon = pm.icon
                              const active = payment === pm.id
                              return (
                                <button
                                  key={pm.id}
                                  type="button"
                                  onClick={() => setPayment(pm.id)}
                                  className={`py-3 px-2 rounded-2xl border-2 flex flex-col items-center gap-1 text-[11px] font-extrabold transition cursor-pointer ${
                                    active
                                      ? 'border-[#bd1826] bg-rose-50 text-[#bd1826]'
                                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <Icon className="w-4 h-4" />
                                  <span className="text-center leading-tight">{pm.label}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })()}
              </div>

              {payment === 'pix_online' && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                  <div className="font-extrabold">
                    ⚡ PIX Online com aprovação automática
                  </div>
                  <p className="text-[11px] text-emerald-800 leading-relaxed">
                    Ao confirmar, geraremos o <b>QR Code PIX oficial</b> na tela. Assim que você pagar, o pedido vai direto para a cozinha!
                  </p>
                </div>
              )}

              {payment === 'cartao_online' && (
                <div className="p-3.5 rounded-2xl bg-sky-50/90 border border-sky-200 text-xs text-sky-900 space-y-1">
                  <div className="font-extrabold">
                    💳 Cartão Online (QR Code seguro)
                  </div>
                  <p className="text-[11px] text-sky-800 leading-relaxed">
                    Ao confirmar, exibiremos o QR Code seguro para pagamento com Cartão de Crédito ou Débito direto pelo seu celular.
                  </p>
                </div>
              )}

              {payment === 'pix' && data.payments?.chave_pix && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/90 border border-emerald-200 flex items-center gap-3">
                  <img
                    src={buildHighResQrUrl(data.payments.chave_pix)}
                    alt="QR Code PIX"
                    className="w-18 h-18 rounded-xl bg-white p-1 border border-emerald-200 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-extrabold uppercase text-emerald-800">
                      Pague via PIX na tela
                    </div>
                    <div className="text-xs font-bold text-slate-800 truncate mt-0.5">
                      Chave: {data.payments.chave_pix}
                    </div>
                    {data.payments.nome_beneficiario && (
                      <div className="text-[11px] text-slate-600 truncate">
                        {data.payments.nome_beneficiario}
                      </div>
                    )}
                    <div className="text-xs font-black text-emerald-700 mt-1 tabular-nums">
                      Valor: {formatBRL(totalCents)}
                    </div>
                  </div>
                </div>
              )}

              {!is_open && isTotemMode && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
                  A loja está fechada no momento.{' '}
                  {data.next_open_label || 'Confira nossos horários de funcionamento.'}
                </div>
              )}

              {payment === 'dinheiro' && isBalcaoMode && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-emerald-900">
                      Valor Recebido (R$)
                    </span>
                    <div className="flex gap-1">
                      {[2000, 5000, 10000].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            setCashReceived((v / 100).toFixed(2).replace('.', ','))
                          }
                          className="px-2 py-1 rounded-lg bg-white border border-emerald-200 text-[10px] font-extrabold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        >
                          R$ {v / 100}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    value={cashReceived}
                    onChange={(e) => setCashReceived(maskMoney(e.target.value))}
                    placeholder="0,00"
                    className="w-full px-3.5 py-2 rounded-xl bg-white border border-emerald-300 text-sm font-extrabold text-slate-900 outline-none"
                  />
                  {trocoCents > 0 && (
                    <div className="flex items-center justify-between text-xs font-extrabold text-emerald-800">
                      <span>Troco a devolver:</span>
                      <span className="text-base">{formatBRL(trocoCents)}</span>
                    </div>
                  )}
                </div>
              )}

              {isBalcaoMode && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentRegistered((v) => !v)}
                    className={`p-2.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                      paymentRegistered
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    {paymentRegistered ? 'Pagamento Recebido' : 'Pagar na Retirada'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendToKitchen((v) => !v)}
                    className={`p-2.5 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                      sendToKitchen
                        ? 'bg-orange-50 border-orange-300 text-orange-800'
                        : 'bg-slate-900 border-slate-900 text-white'
                    }`}
                  >
                    <ChefHat className="w-4 h-4" />
                    {sendToKitchen ? 'Enviar p/ Cozinha' : 'Já Finalizar'}
                  </button>
                </div>
              )}

              {checkoutError && (
                <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold">
                  {checkoutError}
                </div>
              )}

              <button
                type="submit"
                disabled={placeOrderMut.isPending}
                className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-green-600 hover:brightness-105 text-white text-base font-extrabold uppercase shadow-lg disabled:opacity-50 cursor-pointer"
              >
                {placeOrderMut.isPending
                  ? 'Registrando...'
                  : isBalcaoMode
                    ? 'Confirmar & Gerar Nº de Retirada'
                    : 'Confirmar Pedido'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 1-Toque: Escolher Atendente ao abrir o Balcão */}
      {isBalcaoMode && showAttendantPicker && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-slate-900 leading-tight">
                    Quem está atendendo no Balcão?
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Toque no seu nome para registrar suas vendas automaticamente
                  </p>
                </div>
              </div>
              {attendantName && (
                <button
                  type="button"
                  onClick={() => setShowAttendantPicker(false)}
                  className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {data?.sellers && data.sellers.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {data.sellers.map((s) => {
                    const isSelected = attendantName === s.vend_nome
                    const initials = s.vend_nome
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((p) => p[0]?.toUpperCase() || '')
                      .join('')
                    return (
                      <button
                        key={s.vend_id}
                        type="button"
                        onClick={() => {
                          setAttendantName(s.vend_nome)
                          setShowAttendantPicker(false)
                        }}
                        className={`group p-3.5 rounded-2xl border-2 text-left flex items-center gap-3 transition cursor-pointer ${
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/70'
                            : 'border-slate-200 hover:border-slate-900 hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl font-extrabold text-xs flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-900 text-white group-hover:bg-rose-600'
                          }`}
                        >
                          {initials || 'AT'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-extrabold text-slate-900 truncate">
                            {s.vend_nome}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-500">
                            {isSelected ? 'Selecionado agora' : 'Toque para entrar'}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="text-center py-6 px-4 space-y-3 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <p className="text-xs font-semibold text-slate-600">
                    Nenhum atendente ativo cadastrado ainda. Somente atendentes cadastrados podem operar o Balcão.
                  </p>
                  <Link
                    to="/admin/vendedores"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold"
                  >
                    Cadastrar Atendente em Vendedores →
                  </Link>
                </div>
              )}

              <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100">
                <Link
                  to="/admin/pedidos"
                  className="inline-flex items-center gap-1 font-bold text-slate-500 hover:text-slate-800"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Voltar aos Pedidos
                </Link>
                <Link
                  to="/admin/vendedores"
                  className="font-bold text-rose-600 hover:underline"
                >
                  Gerenciar equipe →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
