import { FormEvent, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Clock,
  MapPin,
  ShoppingBag,
  Plus,
  Minus,
  X,
  Bike,
  Store,
  Check,
  Search,
  Image as ImageIcon,
  UtensilsCrossed,
  Navigation,
  Crosshair,
  Flame,
  Star,
  Share2,
  MessageCircle,
  Sparkles,
  Ticket,
  Megaphone,
  User,
  Receipt,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ShieldCheck,
  Gift,
  Home,
} from 'lucide-react'
import { apiFetch, Combo, Storefront } from '../lib/api'
import { formatBRL } from '../lib/format'
import {
  getProductActionLabel,
  getProductSmartBadges,
  getSegmentConfig,
} from '../lib/segmentConfig'
import {
  normalizeSingleOptions,
  parseVolumeMl,
  sortAndDedupeSizeVariants,
  stripAccentsLower,
} from '../lib/drinkUtils'
import {
  CustomerAddress,
  CustomerPhoneModal,
  CustomerSessionData,
  formatPhoneBR,
} from '../components/CustomerPhoneModal'
import { LocationConfirmMap } from '../components/LocationConfirmMap'

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLng = ((lng2 - lng1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2)
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function isPointInPolygon(
  pt: { lat: number; lng: number },
  poly: Array<{ lat: number; lng: number }>,
): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].lat
    const yi = poly[i].lng
    const xj = poly[j].lat
    const yj = poly[j].lng
    const intersect =
      yi > pt.lng !== yj > pt.lng &&
      pt.lat < ((xj - xi) * (pt.lng - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

interface CartEntry {
  key: string
  prd_id: number
  combo_id?: number
  name: string
  unitCents: number
  addons: Array<{ adc_id: number; adc_descr: string; adc_valor: number }>
  flavor_prd_ids?: number[]
  size_label?: string
  combo_choices?: Array<{
    group_id: string
    option_name: string
    prd_id: number
    qtd: number
  }>
  qtdStep?: number
  qtdMin?: number
  unidadeLabel?: string
  obs: string
  userObs?: string
  qtd: number
}

export function StorefrontPage() {
  return <MobileStorefrontView />
}

function MobileStorefrontView() {
  const { sigla = 'fortal' } = useParams()
  const [searchParams] = useSearchParams()
  const mesaParam = (searchParams.get('mesa') || '').trim()
  const vendedorParam = (searchParams.get('vendedor') || '').trim()
  const isMesaMode = mesaParam.length > 0
  const isVendedorMode = vendedorParam.length > 0
  const navigate = useNavigate()

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['storefront', sigla],
    queryFn: () => apiFetch<Storefront>(`/api/public/stores/${sigla}`),
    refetchInterval: 5000,
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel('fortal-live-sync')
    ch.onmessage = (ev) => {
      if (ev.data?.type === 'storefront-updated') {
        refetch()
      }
    }
    return () => ch.close()
  }, [refetch])

  const [activeCat, setActiveCat] = useState<number | 'combos' | 'promos' | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [shareCopied, setShareCopied] = useState(false)
  const [sharedCoords, setSharedCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [modalProduct, setModalProduct] = useState<Storefront['products'][number] | null>(
    null,
  )
  const [modalCombo, setModalCombo] = useState<Combo | null>(null)
  const [modalAddons, setModalAddons] = useState<number[]>([])
  const [modalFlavorIds, setModalFlavorIds] = useState<number[]>([])
  const [modalMeatPoint, setModalMeatPoint] = useState<string>('')
  const [modalSizeOpt, setModalSizeOpt] = useState<string>('')
  const [modalSingleOpt, setModalSingleOpt] = useState<string>('')
  const [modalIceCreamFlavors, setModalIceCreamFlavors] = useState<string[]>([])
  const [modalQuickOpts, setModalQuickOpts] = useState<string[]>([])
  const [modalComboChoices, setModalComboChoices] = useState<
    Record<string, Record<string, number>>
  >({})
  const [modalObs, setModalObs] = useState('')
  const [modalQtd, setModalQtd] = useState(1)
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false)
  const loyaltyAutoAppliedRef = useRef(false)

  const [cart, setCart] = useState<CartEntry[]>([])
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutStep, setCheckoutStep] = useState<1 | 2 | 3 | 4>(1)
  const [customerModalOpen, setCustomerModalOpen] = useState(false)
  const [customerModalAddAddr, setCustomerModalAddAddr] = useState(false)
  const [loyaltyCardModalOpen, setLoyaltyCardModalOpen] = useState(false)
  const [ordersSheetOpen, setOrdersSheetOpen] = useState(false)
  const [locationConfirmed, setLocationConfirmed] = useState(false)
  const [uberPickupMode, setUberPickupMode] = useState(false)
  const [switchingAddrId, setSwitchingAddrId] = useState<number | null>(null)
  const [customerSession, setCustomerSession] = useState<CustomerSessionData | null>(null)
  const [mesaComandaOpen, setMesaComandaOpen] = useState(false)
  const [mesaRoundToast, setMesaRoundToast] = useState('')

  const { data: mesaComanda, refetch: refetchMesaComanda } = useQuery({
    queryKey: ['public-mesa-comanda', sigla, mesaParam],
    queryFn: () =>
      apiFetch<{
        open: boolean
        mesa: string
        pedido_num?: number
        pedido_sequencial?: number
        total_cents: number
        desconto_cents: number
        rodadas: number
        opened_at?: string
        items: Array<{
          prd_descr: string
          prd_qtd: number
          prd_valor: number
          prd_obs?: string
          rodada?: number
          adicionado_em?: string
          adicionais?: Array<{ adc_descr: string; adc_valor: number; adc_qtd?: number }>
        }>
      }>(`/api/public/stores/${sigla}/mesa/${encodeURIComponent(mesaParam)}`),
    enabled: isMesaMode,
    refetchInterval: 8000,
  })

  // Checkout state (defaults to 'balcao' when opened via an attendant/seller link)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryType, setDeliveryType] = useState<'entrega' | 'balcao'>(
    isVendedorMode ? 'balcao' : 'entrega',
  )
  const [pickupOtherPerson, setPickupOtherPerson] = useState(false)
  const [pickupPersonName, setPickupPersonName] = useState('')
  const [pickupPersonPhone, setPickupPersonPhone] = useState('')
  const [scheduleMode, setScheduleMode] = useState<'agora' | 'agendar'>('agora')
  const [scheduleDate, setScheduleDate] = useState('')
  const [scheduleTime, setScheduleTime] = useState('')
  const [bairroId, setBairroId] = useState<number | ''>('')
  const [selectedKmTier, setSelectedKmTier] = useState<number>(0)
  const [selectedAreaId, setSelectedAreaId] = useState<number | ''>('')
  const [geoLoading, setGeoLoading] = useState(false)
  const [geoError, setGeoError] = useState('')
  const [resolvedDistKm, setResolvedDistKm] = useState<number | null>(null)
  const [resolvedLabel, setResolvedLabel] = useState<string>('')
  const [matchedAreaName, setMatchedAreaName] = useState<string>('')
  const [outOfRange, setOutOfRange] = useState(false)
  const [cepInput, setCepInput] = useState('')
  const [bairroText, setBairroText] = useState('')
  const [endereco, setEndereco] = useState('')
  const [numero, setNumero] = useState('')
  const [complemento, setComplemento] = useState('')
  const [pontoReferencia, setPontoReferencia] = useState('')
  const [payment, setPayment] = useState('pix')
  const [trocoInput, setTrocoInput] = useState('')
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{
    cupom: string
    percent_bps: number
  } | null>(null)
  const [couponToast, setCouponToast] = useState('')
  const [showAllCatsGrid, setShowAllCatsGrid] = useState(false)
  const [hoursModalOpen, setHoursModalOpen] = useState(false)
  const catCarouselRef = useRef<HTMLDivElement>(null)
  const [couponError, setCouponError] = useState('')
  const [checkoutError, setCheckoutError] = useState('')

  const applyCustomerToCheckout = (session: CustomerSessionData) => {
    const c = session.customer
    if (!c) return
    setCustomerName(c.nome || '')
    setCustomerPhone(formatPhoneBR(c.celular || ''))
    setEndereco(c.endereco || '')
    setNumero(c.numero || '')
    setBairroText(c.bairro || '')
    if (c.bairro) {
      const matched = data?.neighborhoods?.find(
        (n) => n.bairro.trim().toLowerCase() === c.bairro.trim().toLowerCase(),
      )
      setBairroId(matched ? matched.bairro_id : '')
    } else {
      setBairroId('')
    }
    setComplemento(c.complemento || '')
    setPontoReferencia(c.ponto_referencia || '')
    if (c.lat && c.lng) {
      const latN = Number(c.lat)
      const lngN = Number(c.lng)
      if (Number.isFinite(latN) && Number.isFinite(lngN)) {
        setSharedCoords({ lat: latN, lng: lngN })
      } else {
        setSharedCoords(null)
      }
    } else {
      setSharedCoords(null)
    }
  }

  const handleQuickSelectSavedAddress = async (addr: CustomerAddress) => {
    if (!customerSession?.customer) return
    setSwitchingAddrId(addr.id)
    try {
      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer/addresses/${addr.id}/select`,
        {
          method: 'PUT',
          body: JSON.stringify({
            phone: customerSession.customer.celular.replace(/\D/g, ''),
          }),
        },
      )
      if (res.customer) {
        setCustomerSession(res)
        applyCustomerToCheckout(res)
        setCheckoutError('')
      }
    } catch {
      // fallback local caso falhe a rede
      setEndereco(addr.endereco || '')
      setNumero(addr.numero || '')
      setBairroText(addr.bairro || '')
      setComplemento(addr.complemento || '')
      setPontoReferencia(addr.ponto_referencia || '')
      if (addr.lat && addr.lng && Number.isFinite(Number(addr.lat)) && Number.isFinite(Number(addr.lng))) {
        setSharedCoords({ lat: Number(addr.lat), lng: Number(addr.lng) })
      }
    } finally {
      setSwitchingAddrId(null)
    }
  }

  // Restaura login por telefone salvo no navegador (validado pelo session_token)
  useEffect(() => {
    const savedPhone = localStorage.getItem(`fortal_customer_phone_${sigla}`)
    const savedToken = localStorage.getItem(`fortal_customer_token_${sigla}`) || ''
    if (!savedPhone) return
    const qs = new URLSearchParams({ phone: savedPhone })
    if (savedToken) qs.set('token', savedToken)
    apiFetch<CustomerSessionData>(
      `/api/public/stores/${sigla}/customer?${qs.toString()}`,
    )
      .then((res) => {
        if (res.found && res.customer) {
          setCustomerSession(res)
          applyCustomerToCheckout(res)
        }
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sigla, Boolean(data?.neighborhoods?.length)])

  // Auto-seleciona modalidade habilitada pela loja (Delivery / Retirada / Uber)
  useEffect(() => {
    const st = data?.store
    if (!st || isMesaMode) return
    if (st.enable_entrega === false && deliveryType === 'entrega') {
      if (st.enable_balcao !== false || st.enable_uber) {
        setDeliveryType('balcao')
        setUberPickupMode(st.enable_balcao === false && Boolean(st.enable_uber))
      }
    } else if (st.enable_balcao === false && !st.enable_uber && deliveryType === 'balcao') {
      if (st.enable_entrega !== false) {
        setDeliveryType('entrega')
        setUberPickupMode(false)
      }
    }
  }, [data?.store, deliveryType, isMesaMode])

  const handleCustomerAuthenticated = (res: CustomerSessionData) => {
    setCustomerSession(res)
    if (res.customer?.celular) {
      localStorage.setItem(
        `fortal_customer_phone_${sigla}`,
        res.customer.celular.replace(/\D/g, ''),
      )
    }
    if (res.session_token) {
      localStorage.setItem(`fortal_customer_token_${sigla}`, res.session_token)
    }
    applyCustomerToCheckout(res)
  }

  const handleCustomerLogout = () => {
    localStorage.removeItem(`fortal_customer_phone_${sigla}`)
    localStorage.removeItem(`fortal_customer_token_${sigla}`)
    setCustomerSession(null)
    setCustomerName('')
    setCustomerPhone('')
    setEndereco('')
    setNumero('')
    setBairroText('')
    setBairroId('')
    setComplemento('')
    setPontoReferencia('')
    setSharedCoords(null)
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

  const activeSeller = isVendedorMode
    ? data?.sellers?.find(
        (s) =>
          String(s.vend_id) === vendedorParam ||
          s.vend_nome.toLowerCase() === vendedorParam.toLowerCase(),
      ) || null
    : null
  const activeAttendantName = activeSeller?.vend_nome || (isVendedorMode ? `Atendente #${vendedorParam}` : '')

  const placeOrderMut = useMutation({
    mutationFn: () => {
      const selectedBairro = data?.neighborhoods.find((b) => b.bairro_id === bairroId)
      const effectiveType = isMesaMode ? 'mesa' : deliveryType
      return apiFetch<{
        pedido_num: number
        pedido_sequencial: number
        rastreio: string
        merged?: boolean
        rodada?: number
      }>(`/api/public/stores/${sigla}/orders`, {
        method: 'POST',
        body: JSON.stringify({
          customer_name: customerName,
          customer_phone: customerPhone,
          tipo_entrega: effectiveType,
          mesa: isMesaMode ? mesaParam : null,
          attendant_name: activeAttendantName || undefined,
          origem: isMesaMode
            ? 'mesa'
            : isVendedorMode
              ? effectiveType === 'balcao'
                ? 'balcao'
                : 'vendedor'
              : undefined,
          meio_pagamento: isMesaMode ? 'mesa' : payment,
          troco:
            !isMesaMode && payment === 'dinheiro'
              ? (() => {
                  const cleaned = trocoInput.replace(/[^\d.,]/g, '').replace(',', '.')
                  const val = parseFloat(cleaned)
                  if (!cleaned || Number.isNaN(val) || val <= 0) return 'Valor exato (sem troco)'
                  const paidCents = Math.round(val * 100)
                  if (paidCents === totalCents) return 'Valor exato (sem troco)'
                  if (paidCents > totalCents) {
                    return `Para ${formatBRL(paidCents)} (troco ${formatBRL(paidCents - totalCents)})`
                  }
                  return trocoInput.trim()
                })()
              : null,
          cupom: appliedCoupon?.cupom || null,
          use_loyalty_points: useLoyaltyPoints,
          bairro_id:
            !isMesaMode && deliveryType === 'entrega' && bairroId
              ? Number(bairroId)
              : null,
          distancia_km:
            !isMesaMode &&
            deliveryType === 'entrega' &&
            data?.store.tipo_frete === 'faixas_km'
              ? resolvedDistKm ??
                (data.km_ranges && data.km_ranges[selectedKmTier]
                  ? (data.km_ranges[selectedKmTier].km_min +
                      data.km_ranges[selectedKmTier].km_max) /
                    2
                  : null)
              : null,
          area_id:
            !isMesaMode &&
            deliveryType === 'entrega' &&
            data?.store.tipo_frete === 'areas' &&
            selectedAreaId !== ''
              ? Number(selectedAreaId)
              : null,
          endereco: isMesaMode || deliveryType !== 'entrega' ? '' : endereco,
          numero: isMesaMode || deliveryType !== 'entrega' ? '' : numero,
          bairro:
            isMesaMode || deliveryType !== 'entrega'
              ? ''
              : selectedBairro?.bairro || bairroText.trim(),
          complemento,
          ponto_referencia: isMesaMode || deliveryType !== 'entrega' ? '' : pontoReferencia.trim(),
          customer_lat:
            !isMesaMode && deliveryType === 'entrega' && sharedCoords
              ? String(sharedCoords.lat)
              : null,
          customer_lng:
            !isMesaMode && deliveryType === 'entrega' && sharedCoords
              ? String(sharedCoords.lng)
              : null,
          retirada_nome:
            !isMesaMode && deliveryType === 'balcao'
              ? pickupPersonName.trim()
              : null,
          retirada_telefone:
            !isMesaMode && deliveryType === 'balcao'
              ? pickupPersonPhone.trim()
              : null,
          agendamento_data:
            !isMesaMode && scheduleMode === 'agendar' && scheduleDate
              ? scheduleDate
              : null,
          agendamento_hora:
            !isMesaMode && scheduleMode === 'agendar' && scheduleTime
              ? scheduleTime
              : null,
          items: cart.map((c) => ({
            prd_id: c.prd_id,
            combo_id: c.combo_id,
            qtd: c.qtd,
            obs: c.combo_id ? c.userObs || '' : c.obs,
            addon_ids: c.addons.map((a) => a.adc_id),
            flavor_prd_ids: c.flavor_prd_ids && c.flavor_prd_ids.length > 0 ? c.flavor_prd_ids : undefined,
            size_label: c.size_label || undefined,
            combo_choices: c.combo_choices && c.combo_choices.length > 0 ? c.combo_choices : undefined,
          })),
        }),
      })
    },
    onSuccess: (res) => {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'order-updated' })
        ch.close()
      }
      setCart([])
      setCartOpen(false)
      setPickupOtherPerson(false)
      setPickupPersonName('')
      setPickupPersonPhone('')
      setScheduleMode('agora')
      setScheduleDate('')
      setScheduleTime('')
      if (isMesaMode) {
        refetchMesaComanda()
        const rdLabel = res.rodada && res.rodada > 1 ? `Rodada ${res.rodada} adicionada` : 'Pedido enviado'
        setMesaRoundToast(
          `${rdLabel} na Comanda da Mesa ${mesaParam}! Pode continuar pedindo quando quiser.`,
        )
        setTimeout(() => setMesaRoundToast(''), 5500)
        return
      }
      navigate(`/pedido/${res.rastreio}`)
    },
    onError: (err) => {
      setCheckoutError(err instanceof Error ? err.message : 'Erro ao enviar pedido')
    },
  })

  // Sincroniza bairroId automaticamente quando bairroText combina com um bairro cadastrado na loja
  useEffect(() => {
    const list = data?.neighborhoods || []
    if (list.length === 0) return
    const norm = stripAccentsLower(bairroText.trim())
    if (!norm) return
    const currentObj = list.find((b) => b.bairro_id === bairroId)
    if (currentObj && stripAccentsLower(currentObj.bairro) === norm) return
    const matched = list.find(
      (b) =>
        stripAccentsLower(b.bairro) === norm ||
        stripAccentsLower(b.bairro).includes(norm) ||
        norm.includes(stripAccentsLower(b.bairro)),
    )
    if (matched && matched.bairro_id !== bairroId) {
      setBairroId(matched.bairro_id)
    }
  }, [bairroText, data?.neighborhoods, bairroId])

  // Aplica o desconto do Cartão Fidelidade automaticamente quando o cliente atinge a meta
  useEffect(() => {
    const cfg = data?.loyalty
    const pts = customerSession?.loyalty_points ?? 0
    const eligible = Boolean(
      cfg?.ativo &&
        cfg.resgate_automatico !== false &&
        customerSession?.customer &&
        pts >= (cfg.pontos_min_resgate || 100) &&
        (cfg.valor_desconto_cents || 0) > 0,
    )
    if (eligible) {
      if (!loyaltyAutoAppliedRef.current) {
        setUseLoyaltyPoints(true)
        loyaltyAutoAppliedRef.current = true
      }
    } else {
      loyaltyAutoAppliedRef.current = false
    }
  }, [data?.loyalty, customerSession?.customer, customerSession?.loyalty_points])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400">
        Carregando cardápio...
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-md">
          <h1 className="text-xl font-bold text-slate-900">Loja não encontrada</h1>
          <p className="text-sm text-slate-500 mt-2">
            Verifique o endereço da loja ou tente novamente.
          </p>
        </div>
      </div>
    )
  }

  const { store, is_open, categories, products, neighborhoods } = data
  const theme = {
    primary_color: '#bd1826',
    surface_mode: 'light' as const,
    card_layout: 'list' as const,
    button_radius: 'rounded' as const,
    banner_enabled: false,
    banner_text: '',
    show_search: true,
    show_address: true,
    show_whatsapp_btn: true,
    show_coupons: true,
    show_featured: true,
    featured_title: 'Destaques da Casa',
    featured_mode: 'auto' as const,
    featured_product_ids: [] as number[],
    ...(data.theme ?? {}),
  }
  const isDark = theme.surface_mode === 'dark'
  const isGrid = theme.card_layout === 'grid'
  const accent = theme.primary_color || '#bd1826'
  const cardRadiusCls =
    theme.button_radius === 'sharp'
      ? 'rounded-lg'
      : theme.button_radius === 'pill'
        ? 'rounded-3xl'
        : 'rounded-2xl'
  const btnRadiusCls =
    theme.button_radius === 'sharp'
      ? 'rounded-md'
      : theme.button_radius === 'pill'
        ? 'rounded-full'
        : 'rounded-xl'

  const qtyInCartByProduct = new Map<number, number>()
  for (const c of cart) {
    qtyInCartByProduct.set(c.prd_id, (qtyInCartByProduct.get(c.prd_id) || 0) + c.qtd)
  }

  const isProductOnlyAddon = (p: Storefront['products'][number]): boolean => {
    try {
      return Boolean(p.config_json && JSON.parse(p.config_json)?.only_addon)
    } catch {
      return false
    }
  }

  const featuredProducts = (() => {
    if (!theme.show_featured) return []
    const ids = theme.featured_product_ids || []
    if (ids.length === 0) return []
    const byId = new Map(products.map((p) => [p.prd_id, p]))
    return ids
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => p != null && !isProductOnlyAddon(p))
  })()
  const whatsappDigits = (store.whatsapp || '').replace(/\D/g, '')
  const handleShareStore = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: store.nome, url: window.location.href })
        return
      }
      await navigator.clipboard.writeText(window.location.href)
      setShareCopied(true)
      setTimeout(() => setShareCopied(false), 2000)
    } catch {
      // ignore
    }
  }

  const openProductModal = (p: Storefront['products'][number]) => {
    setModalCombo(null)
    setModalProduct(p)
    setModalAddons([])
    setModalFlavorIds([])
    setModalMeatPoint(p.exige_ponto_carne === 1 ? 'Ao ponto' : '')
    let firstSingle = ''
    try {
      const parsed = p.config_json ? JSON.parse(p.config_json) : {}
      if (Array.isArray(parsed.single_options) && parsed.single_options.length > 0) {
        const cleaned = normalizeSingleOptions(
          parsed.single_options,
          p.prd_descr,
          p.tipo_produto === 'bebida',
        )
        firstSingle = cleaned[0] || ''
      }
    } catch {
      firstSingle = ''
    }
    setModalSingleOpt(firstSingle)
    const isMultiBaseOrIce =
      p.tipo_produto === 'sorvete' || (p.tipo_produto === 'acai' && (p.max_sabores || 1) > 1)
    setModalIceCreamFlavors(isMultiBaseOrIce && firstSingle ? [firstSingle] : [])
    const variantSizes = getProductSizeVariants(p).map((v) => v.label)
    const multiSizes =
      variantSizes.length > 0
        ? variantSizes
        : (p.tipo_produto === 'bebida' ||
              p.tipo_produto === 'acai' ||
              p.tipo_produto === 'sorvete' ||
              p.tipo_produto === 'prato' ||
              (p.tipo_produto === 'sushi' && (p.qtd_step || 1) <= 1)) &&
            p.unidade_label
          ? p.unidade_label
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : []
    setModalSizeOpt(multiSizes[0] || '')
    setModalQuickOpts([])
    setModalObs('')
    const step = Math.max(1, p.qtd_step || 1)
    const minQ = Math.max(step, p.qtd_min || step)
    setModalQtd(minQ)
  }

  const openComboModal = (c: Combo) => {
    setModalProduct(null)
    setModalCombo(c)
    setModalAddons([])
    setModalComboChoices({})
    setModalObs('')
    setModalQtd(1)
  }

  const getComboChoiceStats = (c: Combo) => {
    const groups = c.groups || []
    let extraCents = 0
    let allRequiredMet = true
    const flatChoices: Array<{
      group_id: string
      option_name: string
      prd_id: number
      qtd: number
    }> = []
    const summaryParts: string[] = []

    for (const grp of groups) {
      const pickedMap = modalComboChoices[grp.id] || {}
      const unit = (grp.unit_label || '').trim()
      const isPieces = unit.toLowerCase() === 'peças' || unit.toLowerCase() === 'pecas'
      const step = Math.max(1, grp.step_qtd || 1)
      let totalInGroup = 0
      const pickedEntries: Array<{ nome: string; qtd: number }> = []
      for (const opt of grp.options) {
        const q = pickedMap[opt.nome] || 0
        if (q > 0) {
          totalInGroup += q
          extraCents +=
            step > 1
              ? Math.round(((opt.extra_cents || 0) * q) / step)
              : (opt.extra_cents || 0) * q
          flatChoices.push({
            group_id: grp.id,
            option_name: opt.nome,
            prd_id: opt.prd_id || 0,
            qtd: q,
          })
          pickedEntries.push({ nome: opt.nome, qtd: q })
        }
      }
      if (totalInGroup < (grp.min_qtd || 0) || (grp.max_qtd > 0 && totalInGroup > grp.max_qtd)) {
        allRequiredMet = false
      }
      if (pickedEntries.length > 0) {
        if (grp.fraction_mode && pickedEntries.length > 1) {
          const frac = `1/${pickedEntries.length}`
          summaryParts.push(
            `${grp.titulo}: ${pickedEntries.map((e) => `${frac} ${e.nome}`).join(' + ')}`,
          )
        } else {
          summaryParts.push(
            `${grp.titulo}: ${pickedEntries
              .map((e) => {
                if (isPieces) {
                  return `${e.qtd} ${e.qtd === 1 ? 'peça' : 'peças'} ${e.nome}`
                }
                if (unit && (e.qtd > 1 || step > 1)) {
                  return `${e.qtd} ${unit} ${e.nome}`
                }
                return e.qtd > 1 ? `${e.qtd}x ${e.nome}` : e.nome
              })
              .join(', ')}`,
          )
        }
      }
    }
    return { extraCents, allRequiredMet, flatChoices, summaryParts }
  }

  const addComboToCart = () => {
    if (!modalCombo) return
    const { extraCents, allRequiredMet, flatChoices, summaryParts } =
      getComboChoiceStats(modalCombo)
    if (!allRequiredMet) return
    const obsCombined = [...summaryParts, modalObs.trim()].filter(Boolean).join(' | ')
    const key = `combo-${modalCombo.id}-${JSON.stringify(flatChoices)}-${modalObs}`
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.key === key)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = { ...copy[idx], qtd: copy[idx].qtd + modalQtd }
        return copy
      }
      return [
        ...prev,
        {
          key,
          prd_id: 0,
          combo_id: modalCombo.id,
          name: `Combo: ${modalCombo.nome}`,
          unitCents: modalCombo.preco_cents + extraCents,
          addons: [],
          combo_choices: flatChoices,
          obs: obsCombined,
          userObs: modalObs.trim(),
          qtd: modalQtd,
        },
      ]
    })
    setModalCombo(null)
  }

  const isDrinkVersionLabel = (label: string) =>
    /^(normal|tradicional|original|sem\s*a[çc][úu]car|zero(\s*a[çc][úu]car)?|diet|light|sem\s*g[aá]s|com\s*g[aá]s|com\s*lim[aã]o)$/i.test(
      label.trim(),
    )

  const formatComboStartPrice = (c: Combo): string => {
    if (c.preco_cents > 0) return formatBRL(c.preco_cents)
    const minExtra = (c.groups || [])
      .filter((g) => g.min_qtd > 0)
      .flatMap((g) => g.options.map((o) => o.extra_cents || 0))
      .filter((v) => v > 0)
      .sort((a, b) => a - b)[0]
    return minExtra ? `A partir de ${formatBRL(minExtra)}` : formatBRL(0)
  }

  const getProductEffectivePrice = (p: Storefront['products'][number]) =>
    (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco
      ? p.prd_preco_promo!
      : p.prd_preco

  const getProductSizeVariants = (
    p: Storefront['products'][number],
  ): Array<{ label: string; price_cents: number }> => {
    try {
      const parsed = p.config_json ? JSON.parse(p.config_json) : {}
      if (Array.isArray(parsed.size_variants) && parsed.size_variants.length > 0) {
        return sortAndDedupeSizeVariants(
          parsed.size_variants
            .filter((v: { label?: string }) => v?.label)
            .map((v: { label: string; price_cents?: number }) => ({
              label: String(v.label),
              price_cents: Number(v.price_cents) || getProductEffectivePrice(p),
            })),
        )
      }
    } catch {
      // ignore
    }
    return []
  }

  const computeModalUnitCents = (p: Storefront['products'][number]) => {
    const base = getProductEffectivePrice(p)
    const variants = getProductSizeVariants(p)
    if (variants.length > 0 && modalSizeOpt) {
      const matched = variants.find((v) => v.label === modalSizeOpt)
      if (matched && matched.price_cents > 0) return matched.price_cents
    }
    if (p.tipo_produto === 'pizza' && (p.max_sabores || 1) > 1 && modalFlavorIds.length > 0) {
      const others = modalFlavorIds
        .map((fid) => products.find((x) => x.prd_id === fid))
        .filter((x): x is Storefront['products'][number] => Boolean(x))
      const prices = [base, ...others.map(getProductEffectivePrice)]
      if (p.regra_preco_sabores === 'media') {
        return Math.round(prices.reduce((s, v) => s + v, 0) / prices.length)
      }
      return Math.max(...prices)
    }
    return base
  }

  const addToCart = () => {
    if (!modalProduct) return
    const allModalAddons = [
      ...modalProduct.addons,
      ...(modalProduct.groups || []).flatMap((g) => g.addons),
    ]
    const seenAddonIds = new Set<number>()
    const chosenAddons = allModalAddons.filter((a) => {
      if (!modalAddons.includes(a.adc_id) || seenAddonIds.has(a.adc_id)) return false
      seenAddonIds.add(a.adc_id)
      return true
    })
    const effectiveUnitCents = computeModalUnitCents(modalProduct)
    const extraFlavors = modalFlavorIds
      .map((fid) => products.find((x) => x.prd_id === fid))
      .filter((x): x is Storefront['products'][number] => Boolean(x))

    let displayName = modalProduct.prd_descr
    if (modalSizeOpt && getProductSizeVariants(modalProduct).length > 0) {
      displayName = `${modalProduct.prd_descr} (${modalSizeOpt})`
    }
    if (extraFlavors.length > 0) {
      const allNames = [modalProduct.prd_descr, ...extraFlavors.map((f) => f.prd_descr)]
      const frac = `1/${allNames.length}`
      displayName = allNames.map((n) => `${frac} ${n}`).join(' + ')
    }

    const obsParts: string[] = []
    if (modalProduct.exige_ponto_carne === 1 && modalMeatPoint) {
      obsParts.push(`Ponto: ${modalMeatPoint}`)
    }
    if (
      (modalProduct.tipo_produto === 'bebida' ||
        modalProduct.tipo_produto === 'acai' ||
        modalProduct.tipo_produto === 'sorvete' ||
        (modalProduct.tipo_produto === 'sushi' && (modalProduct.qtd_step || 1) <= 1)) &&
      modalSizeOpt
    ) {
      obsParts.push(`Tamanho: ${modalSizeOpt}`)
    }
    if (
      modalProduct.tipo_produto === 'sorvete' ||
      (modalProduct.tipo_produto === 'acai' && (modalProduct.max_sabores || 1) > 1)
    ) {
      if (modalIceCreamFlavors.length > 0) {
        const prefix = modalProduct.tipo_produto === 'acai' ? 'Bases' : 'Sabores'
        obsParts.push(`${prefix}: ${modalIceCreamFlavors.join(' + ')}`)
      }
    } else if (modalSingleOpt) {
      const isDrinkVersion =
        modalProduct.tipo_produto === 'bebida' && isDrinkVersionLabel(modalSingleOpt)
      const singlePrefix =
        modalProduct.tipo_produto === 'pizza'
          ? 'Massa'
          : modalProduct.tipo_produto === 'burger'
            ? 'Pão'
            : modalProduct.tipo_produto === 'bebida'
              ? isDrinkVersion
                ? 'Versão'
                : 'Sabor'
              : modalProduct.tipo_produto === 'acai'
                ? 'Base'
                : 'Escolha'
      obsParts.push(`${singlePrefix}: ${modalSingleOpt}`)
    }
    if (modalQuickOpts.length > 0) {
      const quickPrefix =
        modalProduct.tipo_produto === 'pizza'
          ? 'Borda'
          : modalProduct.tipo_produto === 'sushi'
            ? 'Molhos/Pref.'
            : modalProduct.tipo_produto === 'acai'
              ? 'Acompanhamentos'
              : modalProduct.tipo_produto === 'sorvete'
                ? 'Caldas/Coberturas'
                : modalProduct.tipo_produto === 'prato'
                  ? 'Guarnições'
                  : 'Opções'
      obsParts.push(`${quickPrefix}: ${modalQuickOpts.join(', ')}`)
    }
    if (modalObs.trim()) {
      obsParts.push(modalObs.trim())
    }
    const finalObs = obsParts.join(' | ')
    const key = `${modalProduct.prd_id}-${modalSizeOpt}-${[...modalFlavorIds].sort().join(',')}-${[...modalAddons].sort().join(',')}-${finalObs}`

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
          unitCents: effectiveUnitCents,
          addons: chosenAddons,
          flavor_prd_ids: extraFlavors.map((f) => f.prd_id),
          size_label: modalSizeOpt || undefined,
          qtdStep: Math.max(1, modalProduct.qtd_step || 1),
          qtdMin: Math.max(1, modalProduct.qtd_min || modalProduct.qtd_step || 1),
          unidadeLabel: modalProduct.unidade_label || '',
          obs: finalObs,
          qtd: modalQtd,
        },
      ]
    })
    setModalProduct(null)
  }

  const subtotalCents = cart.reduce((acc, item) => {
    const addonsSum = item.addons.reduce((s, a) => s + a.adc_valor, 0)
    return acc + (item.unitCents + addonsSum) * item.qtd
  }, 0)

  const selectedBairro = neighborhoods.find((b) => b.bairro_id === bairroId)
  const kmRanges = data.km_ranges ?? []
  const deliveryAreas = data.areas ?? []
  const activeFreightMode = store.tipo_frete || 'bairro'
  const segmentCfg = getSegmentConfig(store.segmento)
  const freeThresholdCents = store.frete_gratis_acima_cents ?? 0
  const freeUnlocked = freeThresholdCents > 0 && subtotalCents >= freeThresholdCents

  const feeCents = (() => {
    if (isMesaMode || deliveryType !== 'entrega') return 0
    if (freeUnlocked) return 0
    switch (activeFreightMode) {
      case 'gratis':
      case 'combinar':
        return 0
      case 'fixa':
      case 'taxa_fixa':
        return store.taxa_fixa_cents ?? 0
      case 'distancia':
        return store.default_fee_cents
      case 'faixas_km': {
        const tier = kmRanges[selectedKmTier] || kmRanges[0]
        if (!tier) return store.default_fee_cents
        if (tier.gratis_acima_cents > 0 && subtotalCents >= tier.gratis_acima_cents) return 0
        return tier.valor_cents
      }
      case 'areas': {
        const picked =
          deliveryAreas.find((a) => a.id === selectedAreaId) || deliveryAreas[0]
        return picked ? picked.valor_cents : store.default_fee_cents
      }
      default:
        return selectedBairro?.valor_cents ?? store.default_fee_cents
    }
  })()
  const discountCents = appliedCoupon
    ? Math.round((subtotalCents * appliedCoupon.percent_bps) / 10000)
    : 0
  const loyaltyCfg = data.loyalty
  const customerPoints = customerSession?.loyalty_points ?? 0
  const canRedeemLoyalty = Boolean(
    loyaltyCfg?.ativo &&
      customerSession?.customer &&
      customerPoints >= (loyaltyCfg.pontos_min_resgate || 100) &&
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
  const freightSummaryBadge = (() => {
    switch (activeFreightMode) {
      case 'gratis':
        return 'Frete Grátis'
      case 'combinar':
        return 'Frete a combinar'
      case 'fixa':
      case 'taxa_fixa': {
        const fee = store.taxa_fixa_cents ?? 0
        return fee === 0 ? 'Frete Grátis' : `Frete fixo ${formatBRL(fee)}`
      }
      case 'distancia':
        return `Frete ${formatBRL(store.default_fee_cents)} (até ${store.distancia_max_km ?? 12}km)`
      case 'faixas_km': {
        const minFee = kmRanges.length > 0 ? Math.min(...kmRanges.map((r) => r.valor_cents)) : store.default_fee_cents
        return `Frete por KM a partir de ${formatBRL(minFee)}`
      }
      case 'areas': {
        const minFee = deliveryAreas.length > 0 ? Math.min(...deliveryAreas.map((a) => a.valor_cents)) : store.default_fee_cents
        return `Frete por região a partir de ${formatBRL(minFee)}`
      }
      default: {
        const minFee = neighborhoods.length > 0 ? Math.min(...neighborhoods.map((b) => b.valor_cents)) : store.default_fee_cents
        return `Entrega por bairro (a partir de ${formatBRL(minFee)})`
      }
    }
  })()

  const totalCents = Math.max(0, subtotalCents - discountCents - loyaltyDiscountCents + feeCents)
  const totalItems = cart.reduce((acc, i) => acc + i.qtd, 0)

  const isInternalIngredientCategory = (cat: Storefront['categories'][number]) => {
    if (cat.is_combo_cat === 1) return false
    const name = cat.cat_descr.trim()
    if (
      /^(bases?\s*(&|e)?\s*cremes?|sabores?\s*(de\s*sorvete)?|frutas?|caldas?\s*(&|e)?\s*coberturas?|coberturas?|adicionais?|toppings?)$/i.test(
        name,
      )
    ) {
      return true
    }
    if (/^acompanhamentos?$/i.test(name)) {
      if (cat.cat_emoji === '🥜') return true
      const catProds = products.filter((p) => p.prd_categoria === cat.cat_id)
      const hasSweetItems = catProds.some((p) =>
        /(granola|pa[çc]oca|leite\s*em\s*p[oó]|confete|ovomaltine|granulado|farofa\s*doce|jujuba|chocoball|amendoim|castanha|sucrilhos)/i.test(
          p.prd_descr,
        ),
      )
      return (
        catProds.length === 0 ||
        hasSweetItems ||
        catProds.every((p) => (p.prd_preco || 0) <= 0)
      )
    }
    return false
  }

  const publicCategories = categories.filter((c) => !isInternalIngredientCategory(c))
  const hasUncategorizedProducts = products.some(
    (p) => (p.prd_categoria || 0) === 0 && !isProductOnlyAddon(p),
  )
  const effectivePublicCategories: Storefront['categories'] =
    hasUncategorizedProducts && !publicCategories.some((c) => c.cat_id === 0)
      ? [
          ...publicCategories,
          {
            cat_id: 0,
            cat_descr: 'Cardápio',
            cat_prioridade: 0,
            show_img: 1,
            display_mode: 'default',
            is_combo_cat: 0,
            cat_emoji: segmentCfg.emoji || '',
          },
        ]
      : publicCategories

  const visibleCategories = activeCat !== null
    ? effectivePublicCategories.filter((c) => c.cat_id === activeCat)
    : effectivePublicCategories

  const matchCoordinatesToFreight = (pt: { lat: number; lng: number }): { inRange: boolean; distKm: number } => {
    const storeLat = store.lat && store.lat.trim() ? parseFloat(store.lat) : -3.7319
    const storeLng = store.lng && store.lng.trim() ? parseFloat(store.lng) : -38.5267
    const dist = haversineKm(storeLat, storeLng, pt.lat, pt.lng)
    const distRounded = Number(dist.toFixed(2))
    setResolvedDistKm(distRounded)
    setGeoError('')

    if (activeFreightMode === 'areas') {
      let matched: (typeof deliveryAreas)[number] | null = null
      for (const a of deliveryAreas) {
        let parsed: unknown = null
        if (a.coordenadas) {
          try {
            parsed = JSON.parse(a.coordenadas)
          } catch {
            parsed = null
          }
        }
        if (a.tipo === 'POLYGON' && Array.isArray(parsed) && parsed.length >= 3) {
          if (isPointInPolygon(pt, parsed as Array<{ lat: number; lng: number }>)) {
            matched = a
            break
          }
        } else {
          let cLat = storeLat
          let cLng = storeLng
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const c = parsed as { lat?: number; lng?: number }
            if (typeof c.lat === 'number' && typeof c.lng === 'number') {
              cLat = c.lat
              cLng = c.lng
            }
          }
          const dMeters = haversineKm(cLat, cLng, pt.lat, pt.lng) * 1000
          if (a.raio > 0 && dMeters <= a.raio) {
            matched = a
            break
          }
        }
      }

      if (matched) {
        setSelectedAreaId(matched.id)
        setMatchedAreaName(matched.nome)
        setOutOfRange(false)
        return { inRange: true, distKm: distRounded }
      } else {
        setSelectedAreaId('')
        setMatchedAreaName('')
        setOutOfRange(true)
        return { inRange: false, distKm: distRounded }
      }
    }

    if (activeFreightMode === 'faixas_km') {
      const idx = kmRanges.findIndex((r) => dist >= r.km_min && dist <= r.km_max)
      if (idx >= 0) {
        setSelectedKmTier(idx)
        setMatchedAreaName(`${kmRanges[idx].km_min}–${kmRanges[idx].km_max} km`)
        setOutOfRange(false)
        return { inRange: true, distKm: distRounded }
      } else {
        setMatchedAreaName('')
        setOutOfRange(true)
        return { inRange: false, distKm: distRounded }
      }
    }

    if (activeFreightMode === 'distancia') {
      const maxKm = store.distancia_max_km ?? 12
      if (dist <= maxKm) {
        setMatchedAreaName(`Até ${maxKm} km`)
        setOutOfRange(false)
        return { inRange: true, distKm: distRounded }
      } else {
        setMatchedAreaName('')
        setOutOfRange(true)
        return { inRange: false, distKm: distRounded }
      }
    }

    setOutOfRange(false)
    return { inRange: true, distKm: distRounded }
  }

  const handleCepLookup = async (rawCep: string) => {
    const digits = rawCep.replace(/\D/g, '').slice(0, 8)
    const masked = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits
    setCepInput(masked)
    if (digits.length !== 8) return
    setGeoLoading(true)
    setGeoError('')
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
      const addr = await res.json()
      if (!addr.erro) {
        const nextRua = addr.logradouro || endereco
        const nextBairro = addr.bairro || bairroText
        setEndereco(nextRua)
        setBairroText(nextBairro)
        if (activeFreightMode === 'bairro' && nextBairro && neighborhoods.length > 0) {
          const targetNorm = stripAccentsLower(nextBairro)
          const foundB = neighborhoods.find(
            (b) =>
              stripAccentsLower(b.bairro) === targetNorm ||
              stripAccentsLower(b.bairro).includes(targetNorm) ||
              targetNorm.includes(stripAccentsLower(b.bairro)),
          )
          if (foundB) setBairroId(foundB.bairro_id)
        }
        if (
          activeFreightMode === 'areas' ||
          activeFreightMode === 'faixas_km' ||
          activeFreightMode === 'distancia'
        ) {
          await locateCustomerAddress(nextRua, numero, nextBairro)
        }
      }
    } catch {
      // ignore offline
    } finally {
      setGeoLoading(false)
    }
  }

  const locateCustomerAddress = async (
    ruaOverride?: string,
    numOverride?: string,
    bairroOverride?: string,
  ): Promise<{ ok: boolean; outOfRange: boolean }> => {
    const ruaVal = (ruaOverride ?? endereco).trim()
    const numVal = (numOverride ?? numero).trim()
    const bairroVal = (bairroOverride ?? bairroText).trim()
    if (!ruaVal) {
      setGeoError('Digite o CEP ou a Rua / Avenida para localizar no mapa.')
      return { ok: false, outOfRange: false }
    }
    setGeoLoading(true)
    setGeoError('')
    const city = store.cidade || 'Fortaleza'
    const uf = store.estado || 'CE'
    const queries = [
      [ruaVal, numVal, bairroVal, city, uf, 'Brasil'].filter(Boolean).join(', '),
      [ruaVal, bairroVal, city, uf, 'Brasil'].filter(Boolean).join(', '),
      [ruaVal, city, uf, 'Brasil'].filter(Boolean).join(', '),
    ]
    try {
      let found: { lat: number; lng: number; label: string } | null = null
      for (const q of queries) {
        const r = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(q)}&limit=1`,
          { headers: { 'Accept-Language': 'pt-BR' } },
        )
        const items = await r.json()
        if (Array.isArray(items) && items.length > 0) {
          const item = items[0]
          const a = item.address || {}
          const label = [
            a.road || ruaVal,
            numVal || a.house_number || '',
            a.suburb || a.neighbourhood || bairroVal || '',
          ]
            .filter(Boolean)
            .join(', ')
          found = {
            lat: parseFloat(item.lat),
            lng: parseFloat(item.lon),
            label,
          }
          break
        }
      }
      if (found) {
        setResolvedLabel(found.label)
        setSharedCoords({ lat: found.lat, lng: found.lng })
        const res = matchCoordinatesToFreight({ lat: found.lat, lng: found.lng })
        return { ok: res.inRange, outOfRange: !res.inRange }
      } else {
        setGeoError('Endereço não localizado no mapa. Informe o CEP ou toque em "Usar minha localização (GPS)".')
        return { ok: false, outOfRange: false }
      }
    } catch {
      setGeoError('Não foi possível consultar o mapa agora. Toque em "Usar minha localização (GPS)".')
      return { ok: false, outOfRange: false }
    } finally {
      setGeoLoading(false)
    }
  }

  const locateCustomerGps = () => {
    if (!navigator.geolocation) {
      setGeoError('GPS não suportado neste aparelho.')
      return
    }
    setGeoLoading(true)
    setGeoError('')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setSharedCoords(pt)
        matchCoordinatesToFreight(pt)
        try {
          const r = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${pt.lat}&lon=${pt.lng}&addressdetails=1`,
            { headers: { 'Accept-Language': 'pt-BR' } },
          )
          const rev = await r.json()
          const a = rev?.address || {}
          if (a.road) setEndereco(a.road)
          if (a.house_number && !numero) setNumero(a.house_number)
          if (a.suburb || a.neighbourhood) setBairroText(a.suburb || a.neighbourhood)
          if (a.postcode) setCepInput(a.postcode)
          setResolvedLabel(
            [a.road, a.house_number, a.suburb || a.neighbourhood].filter(Boolean).join(', '),
          )
        } catch {
          // keep GPS match even if reverse fails
        } finally {
          setGeoLoading(false)
        }
      },
      () => {
        setGeoError('Permissão de GPS negada. Digite seu CEP ou endereço acima.')
        setGeoLoading(false)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const handleCheckout = (e: FormEvent) => {
    e.preventDefault()
    setCheckoutError('')
    if (!is_open && !isMesaMode && !isVendedorMode) {
      const canScheduleNow = Boolean(store.enable_agendamento) && scheduleMode === 'agendar' && Boolean(scheduleDate && scheduleTime)
      if (!canScheduleNow) {
        if (store.enable_agendamento) {
          setCheckoutError('A loja está fechada no momento. Selecione "Agendar" na etapa de entrega para programar seu pedido.')
        } else {
          setCheckoutError(
            data?.next_open_label
              ? `A loja está fechada no momento. ${data.next_open_label}.`
              : 'A loja está fechada no momento. Confira nossos horários de funcionamento.',
          )
        }
        return
      }
    }
    if (
      !isMesaMode &&
      deliveryType === 'entrega' &&
      (activeFreightMode === 'areas' ||
        activeFreightMode === 'faixas_km' ||
        activeFreightMode === 'distancia')
    ) {
      if (outOfRange) {
        setCheckoutError('Seu endereço está fora das áreas de entrega cadastradas pela loja.')
        return
      }
      if (resolvedDistKm === null) {
        setCheckoutError('Clique em "Calcular Frete pelo Endereço" (ou "Usar GPS") antes de confirmar.')
        return
      }
    }
    placeOrderMut.mutate()
  }

  return (
    <div
      className={`min-h-screen pb-28 transition-colors ${
        isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Capa Compacta (estilo iFood real) */}
      <div
        className="relative h-32 sm:h-44 w-full overflow-hidden"
        style={
          store.bkg
            ? {
                backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.22), rgba(0,0,0,0.52)), url('${store.bkg}')`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : {
                background: `linear-gradient(135deg, #171717 0%, ${accent} 100%)`,
              }
        }
      >
        {/* Ações discretas no canto superior direito */}
        <div className="relative z-10 max-w-5xl mx-auto px-4 pt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setCustomerModalOpen(true)}
            title={
              customerSession?.customer
                ? `Logado como ${customerSession.customer.nome}`
                : 'Entrar com seu telefone'
            }
            className={`h-8 px-3.5 rounded-full text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-md transition cursor-pointer ${
              customerSession?.customer
                ? 'bg-black/60 hover:bg-black/75 backdrop-blur-md text-white'
                : 'bg-white/95 hover:bg-white text-slate-900'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span className="max-w-[120px] truncate">
              {customerSession?.customer
                ? customerSession.customer.nome.split(/\s+/)[0]
                : 'Entrar'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleShareStore}
            title="Compartilhar cardápio"
            className="w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {shareCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" />
                <span className="hidden sm:inline">Copiado</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Compartilhar</span>
              </>
            )}
          </button>

          {theme.show_whatsapp_btn && whatsappDigits && (
            <a
              href={`https://wa.me/55${whatsappDigits}`}
              target="_blank"
              rel="noreferrer"
              title="Falar no WhatsApp"
              className="w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-full bg-emerald-600/95 hover:bg-emerald-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">WhatsApp</span>
            </a>
          )}
        </div>
      </div>

      {/* Cabeçalho Compacto da Loja (igual iFood / Uber Eats — sem card gigante ocupando a tela) */}
      <div
        className={`border-b ${
          isDark ? 'bg-slate-950 border-neutral-800' : 'bg-white border-neutral-200/80'
        }`}
      >
        <div className="max-w-5xl mx-auto px-4 pb-4">
          <div className="flex items-end justify-between gap-3 -mt-8 relative z-10">
            <div
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white p-1 flex items-center justify-center shadow-md shrink-0 overflow-hidden border-2 ${
                isDark ? 'border-slate-950' : 'border-white'
              }`}
            >
              <img
                src={store.logo || '/assets/img/fortaldelivery/logo_new.png'}
                alt={store.nome}
                className="w-full h-full object-contain rounded-xl"
              />
            </div>

            <button
              type="button"
              onClick={() => setHoursModalOpen(true)}
              title="Ver horários de funcionamento"
              className={`mb-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition hover:brightness-95 ${
                is_open
                  ? isDark
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-emerald-50 text-emerald-700'
                  : isDark
                    ? 'bg-rose-500/15 text-rose-400'
                    : 'bg-rose-50 text-rose-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  is_open ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
              <span>{is_open ? 'Aberto' : 'Fechado'}</span>
              {data.today_hours_label && (
                <span className="opacity-75 font-semibold hidden sm:inline">
                  • {data.today_hours_label}
                </span>
              )}
              <Clock className="w-3 h-3 opacity-70" />
            </button>
          </div>

          {!is_open && !isMesaMode && !isVendedorMode && (
            <div
              className={`mt-2.5 px-3 py-2 rounded-xl border flex items-center justify-between gap-2 ${
                isDark
                  ? 'bg-rose-950/35 border-rose-900/60 text-rose-200'
                  : 'bg-rose-50/90 border-rose-200/80 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 text-[11px] sm:text-xs">
                <Clock className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <span className="truncate">
                  <b className="font-extrabold">Fechado</b>
                  {' · '}
                  {data.next_open_label ||
                    (store.enable_agendamento ? 'Agendamento disponível' : 'Apenas visualização')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setHoursModalOpen(true)}
                className="text-[11px] font-extrabold text-rose-600 hover:underline shrink-0 cursor-pointer"
              >
                Horários
              </button>
            </div>
          )}

          {hoursModalOpen && (
            <div
              className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={() => setHoursModalOpen(false)}
            >
              <div
                className={`w-full max-w-sm rounded-3xl border shadow-2xl p-5 space-y-4 ${
                  isDark
                    ? 'bg-slate-900 border-slate-800 text-white'
                    : 'bg-white border-slate-200 text-slate-900'
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-xl text-white flex items-center justify-center"
                      style={{ backgroundColor: accent }}
                    >
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold leading-tight">
                        Horários de Funcionamento
                      </h3>
                      <p className="text-[11px] opacity-70">
                        {is_open
                          ? `Aberto agora (${data.today_hours_label || 'hoje'})`
                          : data.next_open_label || 'Fechado no momento'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHoursModalOpen(false)}
                    className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  {(data.business_hours || []).map((d) => (
                    <div
                      key={d.day_index}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs ${
                        d.is_today
                          ? isDark
                            ? 'bg-slate-800 ring-1 ring-emerald-500/40 font-extrabold'
                            : 'bg-slate-100 ring-1 ring-slate-300 font-extrabold'
                          : isDark
                            ? 'bg-slate-950/40 text-slate-300'
                            : 'bg-slate-50/80 text-slate-700'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {d.day_name}
                        {d.is_today && (
                          <span
                            className="px-1.5 py-0.5 rounded-full text-[9px] font-extrabold text-white"
                            style={{ backgroundColor: accent }}
                          >
                            Hoje
                          </span>
                        )}
                      </span>
                      <span
                        className={
                          d.enabled
                            ? 'tabular-nums font-bold'
                            : 'text-rose-500 font-semibold'
                        }
                      >
                        {d.enabled ? `${d.open} às ${d.close}` : 'Fechado'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="mt-2.5 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1
                className={`font-display text-xl sm:text-2xl font-bold tracking-tight ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {store.nome}
              </h1>
              {segmentCfg.storefrontBadge && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    isDark
                      ? 'bg-neutral-800 text-neutral-300 border border-neutral-700'
                      : 'bg-neutral-100 text-neutral-700 border border-neutral-200/80'
                  }`}
                >
                  <span>{segmentCfg.emoji}</span>
                  <span>{segmentCfg.storefrontBadge}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-500">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {data?.rating_count && data.rating_count > 0
                  ? `${data.rating_avg?.toFixed(1).replace('.', ',')} (${data.rating_count})`
                  : '4,9'}
              </span>
            </div>

            {store.desc_landpage && (
              <p
                className={`text-xs leading-relaxed max-w-2xl line-clamp-2 ${
                  isDark ? 'text-neutral-400' : 'text-neutral-500'
                }`}
              >
                {store.desc_landpage}
              </p>
            )}

            {/* Linha única compacta de informações (Tempo · Frete · Endereço) */}
            <div
              className={`flex items-center flex-wrap gap-x-2 gap-y-1 pt-1 text-xs ${
                isDark ? 'text-neutral-400' : 'text-neutral-500'
              }`}
            >
              <span className="inline-flex items-center gap-1 font-medium">
                <Clock className="w-3.5 h-3.5 text-neutral-400" />
                {store.tempo_entrega}
              </span>
              {!isMesaMode && (
                <>
                  <span>·</span>
                  <span
                    className={`font-semibold ${
                      isDark ? 'text-emerald-400' : 'text-emerald-700'
                    }`}
                  >
                    {freightSummaryBadge}
                  </span>
                </>
              )}
              {theme.show_address && store.endereco_completo && (
                <>
                  <span className="hidden sm:inline">·</span>
                  <span className="w-full sm:w-auto inline-flex items-center gap-1 truncate text-[11px] text-neutral-400">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span className="truncate">{store.endereco_completo}</span>
                  </span>
                </>
              )}
            </div>

            {/* Banners sutis de Brinde Promocional e Cartão Fidelidade na vitrine */}
            {((data?.gifts && data.gifts.length > 0) || loyaltyCfg?.ativo) && (
              <div className="pt-2 flex flex-wrap items-center gap-2">
                {loyaltyCfg?.ativo && (() => {
                  const isStamps = loyaltyCfg.modo === 'carimbos'
                  const unitShort = isStamps ? 'carimbos' : 'pts'
                  const cardBg = loyaltyCfg.cartao_cor_fundo || '#0f172a'
                  const cardAccent = loyaltyCfg.cartao_cor_destaque || '#f59e0b'
                  const cardIcon = loyaltyCfg.cartao_icone || '★'
                  const cardTitle = loyaltyCfg.cartao_titulo || 'Cartão Fidelidade'
                  const goal = Math.max(1, loyaltyCfg.pontos_min_resgate || (isStamps ? 10 : 100))
                  return (
                    <button
                      type="button"
                      onClick={() => setLoyaltyCardModalOpen(true)}
                      className="w-full sm:w-auto inline-flex items-center justify-between gap-3 px-3.5 py-2 rounded-2xl border text-left text-white cursor-pointer transition hover:brightness-110 active:scale-[0.99] shadow-md relative overflow-hidden"
                      style={{
                        background: `linear-gradient(135deg, ${cardBg} 0%, ${cardBg}ee 70%, ${cardAccent}55 100%)`,
                        borderColor: `${cardAccent}66`,
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-8 h-8 rounded-xl flex items-center justify-center text-sm font-black shrink-0 shadow-xs"
                          style={{ background: `${cardAccent}28`, color: cardAccent, border: `1px solid ${cardAccent}55` }}
                        >
                          {cardIcon}
                        </span>
                        <div className="min-w-0">
                          <div
                            className="text-[10px] font-black uppercase tracking-wider truncate"
                            style={{ color: cardAccent }}
                          >
                            {cardTitle}
                          </div>
                          <div className="text-xs font-bold text-white/95 truncate">
                            {customerSession?.customer ? (
                              <>
                                <b>{customerPoints}/{goal} {unitShort}</b>
                                {canRedeemLoyalty
                                  ? ` · ${formatBRL(loyaltyCfg.valor_desconto_cents)} OFF liberado!`
                                  : ` · Prêmio ${formatBRL(loyaltyCfg.valor_desconto_cents)} OFF`}
                              </>
                            ) : (
                              <>
                                Junte <b>{goal} {unitShort}</b> e ganhe <b>{formatBRL(loyaltyCfg.valor_desconto_cents)} OFF</b>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <span
                        className="shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-black text-slate-950 shadow-xs"
                        style={{ background: cardAccent }}
                      >
                        Acessar meu cartão →
                      </span>
                    </button>
                  )
                })()}

                {data?.gifts && data.gifts.length > 0 && (() => {
                  const firstGift = [...data.gifts].sort((a, b) => a.valor_minimo_cents - b.valor_minimo_cents)[0]
                  return (
                    <div
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold ${
                        isDark
                          ? 'bg-pink-950/40 border-pink-800/70 text-pink-200'
                          : 'bg-gradient-to-r from-pink-50 to-rose-50 border-pink-200/80 text-rose-800'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      <span>
                        Ganhe <b>{firstGift.nome} GRÁTIS</b>{' '}
                        {firstGift.valor_minimo_cents > 0
                          ? `em pedidos acima de ${formatBRL(firstGift.valor_minimo_cents)}!`
                          : 'neste pedido!'}
                      </span>
                    </div>
                  )
                })()}
              </div>
            )}
          </div>

          {/* Barra de Comanda Aberta da Mesa (Autoatendimento no Salão) */}
          {isMesaMode && (
            <div className="mt-3 p-3 rounded-2xl bg-violet-600 text-white flex items-center justify-between gap-3 shadow-md">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <UtensilsCrossed className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold tracking-tight flex items-center gap-1.5">
                    <span>Mesa {mesaParam}</span>
                    {mesaComanda?.open && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-400/25 text-emerald-100 text-[10px] font-extrabold">
                        Comanda aberta
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-violet-100 truncate">
                    {mesaComanda?.open
                      ? `${mesaComanda.items.reduce((s, i) => s + i.prd_qtd, 0)} item(ns) · Total ${formatBRL(mesaComanda.total_cents)}`
                      : 'Peça quantas rodadas quiser — tudo vai para a mesma comanda'}
                  </div>
                </div>
              </div>
              {mesaComanda?.open && (
                <button
                  type="button"
                  onClick={() => setMesaComandaOpen(true)}
                  className="px-3 py-2 rounded-xl bg-white text-violet-700 hover:bg-violet-50 text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  Ver Comanda
                </button>
              )}
            </div>
          )}

          {mesaRoundToast && (
            <div className="mt-3 p-3 rounded-2xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-between gap-2 shadow-md">
              <span className="inline-flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                {mesaRoundToast}
              </span>
              <button
                type="button"
                onClick={() => setMesaComandaOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-[11px] font-extrabold shrink-0 cursor-pointer"
              >
                Ver Comanda
              </button>
            </div>
          )}

          {/* Barra de Progresso de Frete Grátis (compacta) */}
          {!isMesaMode &&
            freeThresholdCents > 0 &&
            activeFreightMode !== 'gratis' &&
            activeFreightMode !== 'combinar' && (
              <div className="mt-3 pt-2.5 border-t border-neutral-100">
                <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                  <span
                    className={
                      subtotalCents >= freeThresholdCents
                        ? 'text-emerald-600'
                        : isDark
                          ? 'text-neutral-300'
                          : 'text-neutral-600'
                    }
                  >
                    {subtotalCents >= freeThresholdCents
                      ? 'Frete grátis desbloqueado neste pedido!'
                      : `Faltam ${formatBRL(freeThresholdCents - subtotalCents)} para frete grátis`}
                  </span>
                  <span className="tabular-nums text-[10px] text-neutral-400">
                    {Math.min(100, Math.round((subtotalCents / freeThresholdCents) * 100))}%
                  </span>
                </div>
                <div
                  className={`h-1.5 rounded-full overflow-hidden ${
                    isDark ? 'bg-neutral-800' : 'bg-neutral-100'
                  }`}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.round((subtotalCents / freeThresholdCents) * 100))}%`,
                      backgroundColor:
                        subtotalCents >= freeThresholdCents ? '#10b981' : accent,
                    }}
                  />
                </div>
              </div>
            )}
        </div>
      </div>

      {/* Banner de Campanha Promocional (logo acima dos Cupons) */}
      {theme.banner_enabled && theme.banner_text.trim() && (
        <div className="max-w-5xl mx-auto px-4 pt-4">
          <div
            className={`relative overflow-hidden ${cardRadiusCls} px-5 py-4 text-white shadow-md`}
            style={{
              background: `linear-gradient(125deg, #18181b 0%, #27272a 48%, ${accent} 100%)`,
            }}
          >
            {/* Detalhe geométrico sutil no fundo */}
            <div
              className="pointer-events-none absolute -right-8 -top-8 w-36 h-36 rounded-full opacity-25"
              style={{ backgroundColor: accent }}
            />
            <div className="pointer-events-none absolute right-10 -bottom-10 w-24 h-24 rounded-full bg-white/10" />

            <div className="relative z-10 flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="inline-flex items-center gap-1.5">
                  <span
                    className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider text-white"
                    style={{ backgroundColor: accent }}
                  >
                    Promoção
                  </span>
                  <span className="text-[11px] font-medium text-white/70">
                    {store.nome}
                  </span>
                </div>
                <p className="text-sm sm:text-base font-bold leading-snug tracking-tight text-white">
                  {theme.banner_text}
                </p>
              </div>

              <div className="hidden sm:flex w-10 h-10 rounded-full bg-white/15 backdrop-blur-xs items-center justify-center shrink-0">
                <Megaphone className="w-4 h-4 text-white" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Vitrine de Cupons Ativos (Estilo iFood limpo — aplicar em 1 clique) */}
      {theme.show_coupons !== false && (data.coupons?.length ?? 0) > 0 && (
        <div className="max-w-5xl mx-auto px-4 pt-4 pb-1">
          <div className="flex items-baseline justify-between mb-2">
            <h2
              className={`font-display text-sm font-bold tracking-tight ${
                isDark ? 'text-white' : 'text-neutral-900'
              }`}
            >
              Cupons disponíveis
            </h2>
            <span className="text-[11px] font-medium text-neutral-400">
              Toque para aplicar
            </span>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1.5 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(data.coupons || []).map((c) => {
              const pct = (c.percent_bps / 100).toLocaleString('pt-BR', {
                maximumFractionDigits: 1,
              })
              const isApplied =
                appliedCoupon?.cupom.toUpperCase() === c.cupom_codigo.toUpperCase()
              return (
                <button
                  key={c.cupom_codigo}
                  type="button"
                  onClick={() => {
                    if (isApplied) {
                      setAppliedCoupon(null)
                      setCouponInput('')
                      setCouponError('')
                      setCouponToast(`Cupom ${c.cupom_codigo} removido.`)
                      setTimeout(() => setCouponToast(''), 3000)
                    } else {
                      setCouponInput(c.cupom_codigo)
                      setAppliedCoupon({
                        cupom: c.cupom_codigo,
                        percent_bps: c.percent_bps,
                      })
                      setCouponError('')
                      const estOff = Math.round((subtotalCents * c.percent_bps) / 10000)
                      setCouponToast(
                        estOff > 0
                          ? `🎉 Cupom ${c.cupom_codigo} (${pct}% OFF) aplicado! Você economiza ${formatBRL(estOff)}.`
                          : `🎉 Cupom ${c.cupom_codigo} (${pct}% OFF) ativado! O desconto será aplicado ao adicionar itens.`,
                      )
                      setTimeout(() => setCouponToast(''), 3800)
                    }
                  }}
                  className={`group relative shrink-0 rounded-2xl border overflow-hidden flex items-stretch text-left transition-all duration-200 cursor-pointer hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] ${
                    isApplied
                      ? isDark
                        ? 'border-emerald-500/70 bg-emerald-950/35 shadow-sm shadow-emerald-500/15'
                        : 'border-emerald-400 bg-emerald-50/60 shadow-sm shadow-emerald-500/10'
                      : isDark
                        ? 'bg-neutral-900 border-neutral-800 hover:border-neutral-700'
                        : 'bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
                  }`}
                >
                  {/* Canhoto esquerdo estilo voucher com % OFF em destaque */}
                  <div
                    className="relative px-3.5 py-2.5 flex flex-col items-center justify-center min-w-[74px] text-white shrink-0"
                    style={{
                      background: isApplied
                        ? 'linear-gradient(135deg, #059669, #10b981)'
                        : `linear-gradient(135deg, ${accent}, #f97316)`,
                    }}
                  >
                    <Ticket className="w-3.5 h-3.5 opacity-80 mb-0.5" />
                    <span className="text-base font-black leading-none tracking-tight tabular-nums">
                      {pct}%
                    </span>
                    <span className="text-[9px] font-extrabold uppercase tracking-widest opacity-90 mt-0.5">
                      OFF
                    </span>
                  </div>

                  {/* Linha picotada + recortes de ingresso (topo e base) */}
                  <div className="relative flex items-center">
                    <span
                      className={`absolute -top-2 -left-2 w-4 h-4 rounded-full border ${
                        isDark
                          ? 'bg-slate-950 border-neutral-800'
                          : 'bg-slate-50 border-slate-200/90'
                      }`}
                    />
                    <div
                      className={`h-full border-l border-dashed ${
                        isApplied
                          ? 'border-emerald-300'
                          : isDark
                            ? 'border-neutral-700'
                            : 'border-slate-200'
                      }`}
                    />
                    <span
                      className={`absolute -bottom-2 -left-2 w-4 h-4 rounded-full border ${
                        isDark
                          ? 'bg-slate-950 border-neutral-800'
                          : 'bg-slate-50 border-slate-200/90'
                      }`}
                    />
                  </div>

                  {/* Corpo do cupom: código + validade + botão */}
                  <div className="px-3.5 py-2.5 flex items-center gap-3 min-w-0">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-block font-mono text-xs font-extrabold tracking-wider px-2 py-0.5 rounded-md border ${
                            isApplied
                              ? isDark
                                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                : 'bg-emerald-100/80 border-emerald-200 text-emerald-800'
                              : isDark
                                ? 'bg-neutral-800 border-neutral-700 text-white'
                                : 'bg-slate-100 border-slate-200/80 text-slate-800'
                          }`}
                        >
                          {c.cupom_codigo}
                        </span>
                      </div>
                      <div
                        className={`text-[10px] font-medium ${
                          isDark ? 'text-neutral-400' : 'text-slate-500'
                        }`}
                      >
                        {c.valid_until ? `Válido até ${c.valid_until}` : 'Válido neste pedido'}
                      </div>
                    </div>

                    <span
                      className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold shrink-0 transition ${
                        isApplied
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-white shadow-2xs group-hover:brightness-110'
                      }`}
                      style={!isApplied ? { backgroundColor: accent } : undefined}
                    >
                      {isApplied ? '✓ Aplicado' : 'Aplicar'}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Table QR Mode Banner */}
      {isMesaMode && (
        <div className="bg-violet-600 text-white px-4 py-2.5 shadow-xs">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 text-xs sm:text-sm font-bold">
            <span className="inline-flex items-center gap-2">
              <UtensilsCrossed className="w-4 h-4 shrink-0" />
              Você está na <span className="px-2 py-0.5 rounded-lg bg-white/20">Mesa {mesaParam}</span> · Pedido no Salão
            </span>
            <span className="text-[11px] text-violet-100 hidden sm:inline">
              Sem taxa de entrega · vai direto para a cozinha
            </span>
          </div>
        </div>
      )}

      {/* Attendant / Seller Attribution Banner */}
      {!isMesaMode && isVendedorMode && (
        <div className="bg-emerald-700 text-white px-4 py-2.5 shadow-xs">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 text-xs sm:text-sm font-bold">
            <span className="inline-flex items-center gap-2">
              <Store className="w-4 h-4 shrink-0" />
              Atendimento: <span className="px-2 py-0.5 rounded-lg bg-white/20">{activeAttendantName}</span> · Balcão / Retirada
            </span>
            <span className="text-[11px] text-emerald-100 hidden sm:inline">
              Venda registrada automaticamente para este atendente
            </span>
          </div>
        </div>
      )}

      {/* Modern iFood-style Sticky Search + Category Pills */}
      <div
        className={`sticky top-0 z-20 backdrop-blur-xl border-b shadow-2xs ${
          isDark
            ? 'bg-slate-900/95 border-slate-800'
            : 'bg-white/95 border-slate-200/80'
        }`}
      >
        <div className="max-w-4xl mx-auto px-4 pt-3 pb-2 space-y-2.5">
          {theme.show_search && (
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={segmentCfg.searchPlaceholder}
                className={`w-full pl-10 pr-9 py-2.5 ${btnRadiusCls} border border-transparent outline-none text-sm font-medium transition ${
                  isDark
                    ? 'bg-slate-800 focus:bg-slate-800/80 text-white placeholder:text-slate-400 focus:border-slate-600'
                    : 'bg-slate-100/90 focus:bg-white text-slate-800 placeholder:text-slate-400 focus:border-rose-400'
                }`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {(theme.category_style || 'circles') === 'circles' ? (() => {
            const resolveCatThumb = (raw?: string | null) =>
              raw && raw.trim()
                ? raw.startsWith('http') || raw.startsWith('/')
                  ? raw
                  : `/uploads/${raw}`
                : null

            const hasPromos = products.some(
              (p) => (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco,
            )
            const firstPromoImg = resolveCatThumb(
              products.find(
                (p) =>
                  (p.prd_preco_promo || 0) > 0 &&
                  (p.prd_preco_promo || 0) < p.prd_preco &&
                  p.prd_img,
              )?.prd_img,
            )
            const standaloneCombos = (data.combos || []).filter((c) => (c.categoria_id || 0) === 0)
            const firstComboImg = resolveCatThumb(
              standaloneCombos.find((c) => c.img)?.img ||
                products.find((p) => p.prd_img)?.prd_img,
            )
            const storeLogoThumb = resolveCatThumb(store.logo)

            type CircleCatItem = {
              key: string
              label: string
              active: boolean
              img: string | null
              emoji: string
              onClick: () => void
            }

            const circleItems: CircleCatItem[] = [
              {
                key: 'all',
                label: theme.category_all_label?.trim() || 'Todos',
                active: activeCat === null,
                img: resolveCatThumb(theme.category_all_img) || storeLogoThumb,
                emoji: '🍽️',
                onClick: () => setActiveCat(null),
              },
            ]

            if (hasPromos) {
              circleItems.push({
                key: 'promos',
                label: 'Promoções',
                active: activeCat === 'promos',
                img: firstPromoImg,
                emoji: '🔥',
                onClick: () => setActiveCat('promos'),
              })
            }

            if (standaloneCombos.length > 0) {
              circleItems.push({
                key: 'combos',
                label: theme.category_combos_label?.trim() || segmentCfg.combosSectionTitle,
                active: activeCat === 'combos',
                img: resolveCatThumb(theme.category_combos_img) || firstComboImg,
                emoji: '🎁',
                onClick: () => setActiveCat('combos'),
              })
            }

            for (const c of publicCategories) {
              const catImg = resolveCatThumb(
                c.cat_img ||
                  products.find((p) => p.prd_categoria === c.cat_id && p.prd_img)?.prd_img ||
                  (data.combos || []).find((cb) => cb.categoria_id === c.cat_id && cb.img)?.img,
              )
              circleItems.push({
                key: `cat-${c.cat_id}`,
                label: c.cat_descr,
                active: activeCat === c.cat_id,
                img: catImg,
                emoji: c.cat_emoji || '🍴',
                onClick: () => setActiveCat(c.cat_id),
              })
            }

            return (
              <div className="py-2 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-display text-sm font-extrabold tracking-tight ${
                      isDark ? 'text-white' : 'text-slate-800'
                    }`}
                  >
                    Categorias
                  </span>
                  <div className="flex items-center gap-2">
                    {!showAllCatsGrid && circleItems.length > 3 && (
                      <div
                        className={
                          typeof window !== 'undefined' && window.self !== window.top
                            ? 'flex items-center gap-1'
                            : 'hidden [@media(hover:hover)_and_(pointer:fine)]:flex items-center gap-1'
                        }
                      >
                        <button
                          type="button"
                          onClick={() =>
                            catCarouselRef.current?.scrollBy({ left: -220, behavior: 'smooth' })
                          }
                          aria-label="Rolar categorias para a esquerda"
                          className={`w-6 h-6 rounded-full border flex items-center justify-center transition cursor-pointer ${
                            isDark
                              ? 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            catCarouselRef.current?.scrollBy({ left: 220, behavior: 'smooth' })
                          }
                          aria-label="Rolar categorias para a direita"
                          className={`w-6 h-6 rounded-full border flex items-center justify-center transition cursor-pointer ${
                            isDark
                              ? 'border-neutral-700 bg-neutral-900 text-neutral-300 hover:bg-neutral-800'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                    {circleItems.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllCatsGrid((v) => !v)}
                        className="text-xs font-bold inline-flex items-center gap-0.5 cursor-pointer hover:underline transition"
                        style={{ color: accent }}
                      >
                        <span>{showAllCatsGrid ? 'Recolher' : 'Ver todas'}</span>
                        {!showAllCatsGrid && <ChevronRight className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                </div>

                <div
                  ref={catCarouselRef}
                  onWheel={(e) => {
                    if (!showAllCatsGrid && catCarouselRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                      catCarouselRef.current.scrollLeft += e.deltaY
                    }
                  }}
                  className={
                    showAllCatsGrid
                      ? 'flex flex-wrap gap-x-3 gap-y-3.5 pb-1 pt-0.5 px-0.5'
                      : 'flex gap-3.5 overflow-x-auto pb-1 pt-0.5 px-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                  }
                >
                  {circleItems.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        item.onClick()
                        if (showAllCatsGrid) setShowAllCatsGrid(false)
                      }}
                      className="group flex flex-col items-center gap-1.5 w-[84px] sm:w-[90px] shrink-0 cursor-pointer focus:outline-none"
                    >
                      <div
                        className={`w-16 h-16 sm:w-[70px] sm:h-[70px] rounded-full p-[2.5px] transition-all duration-200 ${
                          item.active
                            ? 'scale-[1.03] shadow-md'
                            : isDark
                              ? 'bg-neutral-800 hover:bg-neutral-700'
                              : 'bg-slate-200/80 hover:bg-slate-300/80 shadow-xs'
                        }`}
                        style={
                          item.active
                            ? {
                                background: `linear-gradient(135deg, ${accent}, #f97316)`,
                              }
                            : undefined
                        }
                      >
                        <div
                          className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center border-2 ${
                            isDark
                              ? 'border-slate-950 bg-neutral-900'
                              : 'border-white bg-slate-100'
                          }`}
                        >
                          {item.img ? (
                            <img
                              src={item.img}
                              alt={item.label}
                              className="w-full h-full object-cover group-hover:scale-108 transition duration-300"
                            />
                          ) : (
                            <span className="text-2xl select-none">{item.emoji}</span>
                          )}
                        </div>
                      </div>
                      <span
                        className={`text-[11px] leading-tight text-center line-clamp-2 w-full transition ${
                          item.active
                            ? 'font-extrabold'
                            : isDark
                              ? 'font-medium text-neutral-400 group-hover:text-white'
                              : 'font-medium text-slate-600 group-hover:text-slate-900'
                        }`}
                        style={item.active ? { color: accent } : undefined}
                      >
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })() : (
          <div className="flex gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <button
              onClick={() => setActiveCat(null)}
              style={
                activeCat === null
                  ? { color: accent, borderBottomColor: accent }
                  : undefined
              }
              className={`py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                activeCat === null
                  ? ''
                  : isDark
                    ? 'border-transparent text-slate-400 hover:text-white'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              Todos
            </button>
            {products.some(
              (p) => (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco,
            ) && (
              <button
                onClick={() => setActiveCat('promos')}
                style={
                  activeCat === 'promos'
                    ? { color: accent, borderBottomColor: accent }
                    : undefined
                }
                className={`py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                  activeCat === 'promos'
                    ? ''
                    : isDark
                      ? 'border-transparent text-emerald-400 hover:text-emerald-300'
                      : 'border-transparent text-emerald-700 hover:text-emerald-900'
                }`}
              >
                Promoções
              </button>
            )}
            {(data.combos || []).filter((c) => (c.categoria_id || 0) === 0).length > 0 && (
              <button
                onClick={() => setActiveCat('combos')}
                style={
                  activeCat === 'combos'
                    ? { color: accent, borderBottomColor: accent }
                    : undefined
                }
                className={`py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                  activeCat === 'combos'
                    ? ''
                    : isDark
                      ? 'border-transparent text-slate-400 hover:text-white'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {segmentCfg.combosSectionTitle}
              </button>
            )}
            {publicCategories.map((c) => (
              <button
                key={c.cat_id}
                onClick={() => setActiveCat(c.cat_id)}
                style={
                  activeCat === c.cat_id
                    ? { color: accent, borderBottomColor: accent }
                    : undefined
                }
                className={`py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                  activeCat === c.cat_id
                    ? ''
                    : isDark
                      ? 'border-transparent text-slate-400 hover:text-white'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {c.cat_emoji ? `${c.cat_emoji} ` : ''}
                {c.cat_descr}
              </button>
            ))}
          </div>
          )}
        </div>
      </div>

      {/* Menu List / Grid (Editorial limpo estilo iFood) */}
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-8">
        {/* Faixa Automática de Promoções / Descontos (some sozinha se nenhum produto tiver desconto) */}
        {(activeCat === null || activeCat === 'promos') &&
          (() => {
            const q = searchQuery.trim().toLowerCase()
            const promoItems = products.filter((p) => {
              const hasPromo =
                (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco
              if (!hasPromo) return false
              if (!q) return true
              return (
                p.prd_descr.toLowerCase().includes(q) ||
                (p.prd_obs || '').toLowerCase().includes(q)
              )
            })
            if (promoItems.length === 0) return null
            return (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2
                    className={`font-display text-lg font-bold tracking-tight ${
                      isDark ? 'text-white' : 'text-neutral-900'
                    }`}
                  >
                    Promoções
                  </h2>
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {promoItems.length}{' '}
                    {promoItems.length === 1 ? 'oferta' : 'ofertas'}
                  </span>
                </div>
                <div
                  className={
                    activeCat === 'promos'
                      ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'
                      : 'flex gap-3 overflow-x-auto pb-1.5 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                  }
                >
                  {promoItems.map((p) => {
                    const imgSrc =
                      p.prd_img && p.prd_img.trim()
                        ? p.prd_img.startsWith('http') || p.prd_img.startsWith('/')
                          ? p.prd_img
                          : `/uploads/${p.prd_img}`
                        : null
                    const promo = p.prd_preco_promo!
                    const pct = Math.round(((p.prd_preco - promo) / p.prd_preco) * 100)
                    const inBag = qtyInCartByProduct.get(p.prd_id) || 0
                    return (
                      <button
                        key={p.prd_id}
                        type="button"
                        onClick={() => openProductModal(p)}
                        className={`group text-left ${cardRadiusCls} border flex flex-col overflow-hidden transition-all cursor-pointer shrink-0 snap-start ${
                          activeCat === 'promos' ? 'w-full' : 'w-[215px] sm:w-[235px]'
                        } ${
                          isDark
                            ? 'bg-neutral-900 border-neutral-800 hover:border-neutral-600'
                            : 'bg-white border-neutral-200/90 hover:border-neutral-300 hover:shadow-md'
                        }`}
                      >
                        {imgSrc && (
                          <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-neutral-100 shrink-0">
                            <img
                              src={imgSrc}
                              alt={p.prd_descr}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold shadow-xs">
                              -{pct}%
                            </span>
                            {inBag > 0 && (
                              <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-neutral-900/85 text-white text-[10px] font-bold">
                                {inBag}x
                              </span>
                            )}
                          </div>
                        )}
                        <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            {!imgSrc && (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold mb-1.5">
                                -{pct}% OFF
                              </span>
                            )}
                            <h3
                              className={`font-display font-bold text-sm leading-snug line-clamp-1 ${
                                isDark ? 'text-white' : 'text-neutral-900'
                              }`}
                            >
                              {p.prd_descr}
                            </h3>
                            {p.prd_obs && (
                              <p
                                className={`text-[11px] mt-1 line-clamp-2 leading-relaxed ${
                                  isDark ? 'text-neutral-400' : 'text-neutral-500'
                                }`}
                              >
                                {p.prd_obs}
                              </p>
                            )}
                          </div>
                          <div className="pt-1 flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] text-neutral-400 line-through tabular-nums leading-none mb-0.5">
                                {formatBRL(p.prd_preco)}
                              </div>
                              <div
                                className={`text-sm font-extrabold tabular-nums leading-tight ${
                                  isDark ? 'text-emerald-400' : 'text-emerald-700'
                                }`}
                              >
                                {formatBRL(promo)}
                              </div>
                            </div>
                            <span
                              className={`w-7 h-7 ${btnRadiusCls} text-white flex items-center justify-center shrink-0 transition group-hover:brightness-110`}
                              style={{ backgroundColor: accent }}
                            >
                              <Plus className="w-4 h-4" />
                            </span>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })()}

        {/* Seção de Combos Promocionais (combos gerais sem categoria própria) */}
        {(data.combos || []).filter((c) => (c.categoria_id || 0) === 0).length > 0 &&
          (activeCat === null || activeCat === 'combos') &&
          (() => {
            const q = searchQuery.trim().toLowerCase()
            const visibleCombos = (data.combos || []).filter((c) => {
              if ((c.categoria_id || 0) !== 0) return false
              if (!q) return true
              return (
                c.nome.toLowerCase().includes(q) ||
                c.descricao.toLowerCase().includes(q) ||
                c.items.some((i) => i.prd_descr.toLowerCase().includes(q))
              )
            })
            if (visibleCombos.length === 0) return null
            return (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2
                    className={`font-display text-lg font-bold tracking-tight ${
                      isDark ? 'text-white' : 'text-neutral-900'
                    }`}
                  >
                    {segmentCfg.combosSectionTitle}
                  </h2>
                  <span className="text-xs font-medium text-neutral-400">
                    {visibleCombos.length}{' '}
                    {visibleCombos.length === 1 ? 'opção' : 'opções'}
                  </span>
                </div>
                <div
                  className={
                    activeCat === 'combos'
                      ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'
                      : 'flex gap-3 overflow-x-auto pb-1.5 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                  }
                >
                  {visibleCombos.map((c) => {
                    const resolveComboUrl = (raw: string | null | undefined) =>
                      raw && raw.trim()
                        ? raw.startsWith('http') || raw.startsWith('/')
                          ? raw
                          : `/uploads/${raw}`
                        : null
                    const ownImg = resolveComboUrl(c.img)
                    const itemImgs = c.items
                      .map((i) => resolveComboUrl(i.prd_img))
                      .filter((u): u is string => Boolean(u))
                    const displayImg = ownImg || itemImgs[0] || null
                    const secondImg = !ownImg && itemImgs.length > 1 ? itemImgs[1] : null

                    const diff = Math.max(0, c.preco_original_cents - c.preco_cents)
                    const pct =
                      c.preco_original_cents > 0 && diff > 0
                        ? Math.round((diff / c.preco_original_cents) * 100)
                        : 0
                    const inBag = cart
                      .filter((i) => i.combo_id === c.id)
                      .reduce((s, i) => s + i.qtd, 0)
                    const summary = c.items
                      .map((i) => `${i.qtd}x ${i.prd_descr}`)
                      .join(' · ')

                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => openComboModal(c)}
                        className={`group text-left ${cardRadiusCls} border flex flex-col overflow-hidden transition-all cursor-pointer shrink-0 snap-start ${
                          activeCat === 'combos'
                            ? 'w-full'
                            : 'w-[215px] sm:w-[245px]'
                        } ${
                          isDark
                            ? 'bg-neutral-900 border-neutral-800 hover:border-neutral-600'
                            : 'bg-white border-neutral-200/90 hover:border-neutral-300 hover:shadow-md'
                        }`}
                      >
                        {displayImg && (
                          <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-neutral-100 shrink-0">
                            <img
                              src={displayImg}
                              alt={c.nome}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            <div className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/45 to-transparent" />
                            <div className="absolute top-2 left-2 flex items-center gap-1">
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider text-white shadow-xs"
                                style={{ backgroundColor: accent }}
                              >
                                {pct > 0 ? `-${pct}%` : 'Combo'}
                              </span>
                              {inBag > 0 && (
                                <span className="px-1.5 py-0.5 rounded-md bg-neutral-900/85 text-white text-[10px] font-bold">
                                  {inBag}x
                                </span>
                              )}
                            </div>
                            {secondImg && (
                              <div
                                className={`absolute bottom-2 right-2 w-10 h-10 rounded-lg overflow-hidden border-2 shadow-md ${
                                  isDark ? 'border-neutral-900' : 'border-white'
                                }`}
                              >
                                <img
                                  src={secondImg}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            )}
                          </div>
                        )}

                        <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            {!displayImg && (
                              <div className="flex items-center gap-1.5 mb-1.5">
                                <span
                                  className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase text-white"
                                  style={{ backgroundColor: accent }}
                                >
                                  Combo{pct > 0 ? ` · -${pct}%` : ''}
                                </span>
                                {inBag > 0 && (
                                  <span
                                    className="px-1.5 py-0.5 rounded-md text-white text-[10px] font-bold"
                                    style={{ backgroundColor: accent }}
                                  >
                                    {inBag}x
                                  </span>
                                )}
                              </div>
                            )}
                            <h3
                              className={`font-display font-bold text-sm leading-snug line-clamp-1 ${
                                isDark ? 'text-white' : 'text-neutral-900'
                              }`}
                            >
                              {c.nome}
                            </h3>
                            <p
                              className={`text-[11px] mt-1 line-clamp-2 leading-relaxed ${
                                isDark ? 'text-neutral-400' : 'text-neutral-500'
                              }`}
                            >
                              {summary}
                            </p>
                          </div>

                          <div className="pt-1 flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              {c.preco_original_cents > c.preco_cents && (
                                <div className="text-[11px] text-neutral-400 line-through tabular-nums leading-none mb-0.5">
                                  {formatBRL(c.preco_original_cents)}
                                </div>
                              )}
                              <div
                                className={`text-sm font-extrabold tabular-nums leading-tight ${
                                  isDark ? 'text-emerald-400' : 'text-neutral-900'
                                }`}
                              >
                                {formatComboStartPrice(c)}
                              </div>
                            </div>
                            <span
                              className={`w-7 h-7 ${btnRadiusCls} text-white flex items-center justify-center shrink-0 transition group-hover:brightness-110`}
                              style={{ backgroundColor: accent }}
                            >
                              <Plus className="w-4 h-4" />
                            </span>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })()}

        {/* Carrossel Destaques da Casa (sem caixas vazias FO/AN ou badges de IA) */}
        {activeCat === null && !searchQuery.trim() && featuredProducts.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2
                className={`font-display text-lg font-bold tracking-tight ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {theme.featured_title || 'Destaques da Casa'}
              </h2>
              <span className="text-xs font-medium text-neutral-400">
                {theme.featured_mode === 'manual' ? 'Selecionados' : 'Mais pedidos'}
              </span>
            </div>

            <div className="flex gap-3 overflow-x-auto pb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {featuredProducts.map((p) => {
                const imgSrc =
                  p.prd_img && p.prd_img.trim()
                    ? p.prd_img.startsWith('http') || p.prd_img.startsWith('/')
                      ? p.prd_img
                      : `/uploads/${p.prd_img}`
                    : null
                const inBag = qtyInCartByProduct.get(p.prd_id) || 0
                return (
                  <button
                    key={p.prd_id}
                    type="button"
                    onClick={() => openProductModal(p)}
                    className={`group snap-start w-[215px] sm:w-[235px] shrink-0 ${cardRadiusCls} border overflow-hidden text-left transition hover:shadow-md flex flex-col justify-between cursor-pointer ${
                      isDark
                        ? 'bg-neutral-900 border-neutral-800 hover:border-neutral-700'
                        : 'bg-white border-neutral-200/90 hover:border-neutral-300'
                    }`}
                  >
                    {imgSrc && (
                      <div className="relative h-32 w-full overflow-hidden bg-neutral-100">
                        <img
                          src={imgSrc}
                          alt={p.prd_descr}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                        {inBag > 0 && (
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-neutral-900/85 text-white text-[10px] font-bold">
                            {inBag}x
                          </span>
                        )}
                      </div>
                    )}

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className={`font-semibold text-sm leading-snug line-clamp-2 ${
                              isDark ? 'text-white' : 'text-neutral-900'
                            }`}
                          >
                            {p.prd_descr}
                          </div>
                          {!imgSrc && inBag > 0 && (
                            <span
                              className="px-1.5 py-0.5 rounded-md text-white text-[10px] font-bold shrink-0"
                              style={{ backgroundColor: accent }}
                            >
                              {inBag}x
                            </span>
                          )}
                        </div>
                        {p.prd_obs && (
                          <p className="text-xs text-neutral-400 mt-1 line-clamp-2 leading-relaxed">
                            {p.prd_obs}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span
                          className={`text-sm font-bold tabular-nums ${
                            isDark ? 'text-emerald-400' : 'text-neutral-900'
                          }`}
                        >
                          {formatBRL(p.prd_preco)}
                        </span>
                        <span
                          className={`w-7 h-7 ${btnRadiusCls} border flex items-center justify-center transition ${
                            isDark
                              ? 'border-neutral-700 text-neutral-200 group-hover:border-white'
                              : 'border-neutral-200 text-neutral-700 group-hover:border-neutral-900'
                          }`}
                        >
                          <Plus className="w-4 h-4" />
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>
        )}
        {visibleCategories.map((cat) => {
          const q = searchQuery.trim().toLowerCase()
          const isCarouselCat = cat.display_mode === 'carousel'

          // Categoria configurada como Combos / Junção de Produtos
          if (cat.is_combo_cat === 1) {
            const catCombos = (data.combos || []).filter((c) => {
              if (c.categoria_id !== cat.cat_id) return false
              if (!q) return true
              return (
                c.nome.toLowerCase().includes(q) ||
                c.descricao.toLowerCase().includes(q) ||
                c.items.some((i) => i.prd_descr.toLowerCase().includes(q))
              )
            })
            if (catCombos.length === 0) return null
            return (
              <section key={cat.cat_id} className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2
                    className={`font-display text-lg font-extrabold tracking-tight ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {cat.cat_emoji ? `${cat.cat_emoji} ` : ''}
                    {cat.cat_descr}
                  </h2>
                  <span className="text-xs font-semibold text-slate-400">
                    {catCombos.length} {catCombos.length === 1 ? 'combo' : 'combos'}
                  </span>
                </div>
                <div
                  className={
                    isCarouselCat
                      ? 'flex gap-3 overflow-x-auto pb-1.5 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
                      : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3'
                  }
                >
                  {catCombos.map((c) => {
                    const resolveComboUrl = (raw: string | null | undefined) =>
                      raw && raw.trim()
                        ? raw.startsWith('http') || raw.startsWith('/')
                          ? raw
                          : `/uploads/${raw}`
                        : null
                    const ownImg = resolveComboUrl(c.img)
                    const itemImgs = c.items
                      .map((i) => resolveComboUrl(i.prd_img))
                      .filter((u): u is string => Boolean(u))
                    const displayImg = ownImg || itemImgs[0] || null
                    const diff = Math.max(0, c.preco_original_cents - c.preco_cents)
                    const pct =
                      c.preco_original_cents > 0 && diff > 0
                        ? Math.round((diff / c.preco_original_cents) * 100)
                        : 0
                    const summary = c.items
                      .map((i) => `${i.qtd}x ${i.prd_descr}`)
                      .join(' · ')
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => openComboModal(c)}
                        className={`group text-left ${cardRadiusCls} border flex flex-col overflow-hidden transition-all cursor-pointer shrink-0 snap-start ${
                          isCarouselCat ? 'w-[215px] sm:w-[245px]' : 'w-full'
                        } ${
                          isDark
                            ? 'bg-neutral-900 border-neutral-800 hover:border-neutral-600'
                            : 'bg-white border-neutral-200/90 hover:border-neutral-300 hover:shadow-md'
                        }`}
                      >
                        {displayImg && (
                          <div className="relative h-28 sm:h-32 w-full overflow-hidden bg-neutral-100 shrink-0">
                            <img
                              src={displayImg}
                              alt={c.nome}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            <span
                              className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase text-white shadow-xs"
                              style={{ backgroundColor: accent }}
                            >
                              {pct > 0 ? `-${pct}%` : 'Combo'}
                            </span>
                          </div>
                        )}
                        <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <h3
                              className={`font-display font-bold text-sm leading-snug line-clamp-1 ${
                                isDark ? 'text-white' : 'text-neutral-900'
                              }`}
                            >
                              {c.nome}
                            </h3>
                            <p
                              className={`text-[11px] mt-1 line-clamp-2 leading-relaxed ${
                                isDark ? 'text-neutral-400' : 'text-neutral-500'
                              }`}
                            >
                              {summary}
                            </p>
                          </div>
                          <div className="pt-1 flex items-end justify-between gap-2">
                            <div className="min-w-0">
                              {c.preco_original_cents > c.preco_cents && (
                                <div className="text-[11px] text-neutral-400 line-through tabular-nums leading-none mb-0.5">
                                  {formatBRL(c.preco_original_cents)}
                                </div>
                              )}
                              <div
                                className={`text-sm font-extrabold tabular-nums leading-tight ${
                                  isDark ? 'text-emerald-400' : 'text-neutral-900'
                                }`}
                              >
                                {formatComboStartPrice(c)}
                              </div>
                            </div>
                            <span
                              className={`w-7 h-7 ${btnRadiusCls} text-white flex items-center justify-center shrink-0`}
                              style={{ backgroundColor: accent }}
                            >
                              <Plus className="w-4 h-4" />
                            </span>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          }

          const catProducts = products.filter((p) => {
            if (p.prd_categoria !== cat.cat_id) return false
            if (isProductOnlyAddon(p)) return false
            if (!q) return true
            return (
              p.prd_descr.toLowerCase().includes(q) ||
              (p.prd_obs || '').toLowerCase().includes(q)
            )
          })
          if (catProducts.length === 0) return null
          const showCatImg = cat.show_img !== 0

          // Categoria configurada em modo Faixa / Carrossel Horizontal
          if (isCarouselCat) {
            return (
              <section key={cat.cat_id} className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <h2
                    className={`font-display text-lg font-extrabold tracking-tight ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {cat.cat_emoji ? `${cat.cat_emoji} ` : ''}
                    {cat.cat_descr}
                  </h2>
                  <span className="text-xs font-semibold text-slate-400">
                    {catProducts.length} {catProducts.length === 1 ? 'item' : 'itens'}
                  </span>
                </div>
                <div className="flex gap-3 overflow-x-auto pb-1.5 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {catProducts.map((p) => {
                    const imgSrc =
                      showCatImg && p.prd_img && p.prd_img.trim()
                        ? p.prd_img.startsWith('http') || p.prd_img.startsWith('/')
                          ? p.prd_img
                          : `/uploads/${p.prd_img}`
                        : null
                    const inBag = qtyInCartByProduct.get(p.prd_id) || 0
                    return (
                      <button
                        key={p.prd_id}
                        type="button"
                        onClick={() => openProductModal(p)}
                        className={`group snap-start w-[215px] sm:w-[235px] shrink-0 ${cardRadiusCls} border overflow-hidden text-left transition hover:shadow-md flex flex-col justify-between cursor-pointer ${
                          isDark
                            ? 'bg-neutral-900 border-neutral-800 hover:border-neutral-700'
                            : 'bg-white border-neutral-200/90 hover:border-neutral-300'
                        }`}
                      >
                        {imgSrc && (
                          <div className="relative h-32 w-full overflow-hidden bg-neutral-100">
                            <img
                              src={imgSrc}
                              alt={p.prd_descr}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            {inBag > 0 && (
                              <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-neutral-900/85 text-white text-[10px] font-bold">
                                {inBag}x
                              </span>
                            )}
                          </div>
                        )}
                        <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div
                                className={`font-semibold text-sm leading-snug line-clamp-2 ${
                                  isDark ? 'text-white' : 'text-neutral-900'
                                }`}
                              >
                                {p.prd_descr}
                              </div>
                              {!imgSrc && inBag > 0 && (
                                <span
                                  className="px-1.5 py-0.5 rounded-md text-white text-[10px] font-bold shrink-0"
                                  style={{ backgroundColor: accent }}
                                >
                                  {inBag}x
                                </span>
                              )}
                            </div>
                            {p.prd_obs && (
                              <p className="text-xs text-neutral-400 mt-1 line-clamp-2 leading-relaxed">
                                {p.prd_obs}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-between pt-1 gap-1.5">
                            {(p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco ? (
                              <div className="flex flex-col leading-tight">
                                <div className="flex items-center gap-1">
                                  <span className="text-[11px] line-through text-neutral-400 tabular-nums">
                                    {formatBRL(p.prd_preco)}
                                  </span>
                                  <span className="px-1 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-extrabold">
                                    -{Math.round(((p.prd_preco - (p.prd_preco_promo || 0)) / p.prd_preco) * 100)}%
                                  </span>
                                </div>
                                <span className="text-sm font-extrabold text-emerald-600 tabular-nums">
                                  {formatBRL(p.prd_preco_promo!)}
                                </span>
                              </div>
                            ) : (
                              <span
                                className={`text-sm font-bold tabular-nums ${
                                  isDark ? 'text-emerald-400' : 'text-neutral-900'
                                }`}
                              >
                                {formatBRL(p.prd_preco)}
                              </span>
                            )}
                            <span
                              className={`w-7 h-7 ${btnRadiusCls} text-white flex items-center justify-center transition group-hover:brightness-110`}
                              style={{ backgroundColor: accent }}
                            >
                              <Plus className="w-4 h-4" />
                            </span>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          }

          return (
            <section key={cat.cat_id}>
              <div className="flex items-center justify-between mb-3">
                <h2
                  className={`font-display text-lg font-extrabold ${
                    isDark ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {cat.cat_descr}
                </h2>
                <span className="text-xs font-semibold text-slate-400">
                  {catProducts.length} {catProducts.length === 1 ? 'item' : 'itens'}
                </span>
              </div>
              <div
                className={
                  isGrid
                    ? 'grid grid-cols-2 sm:grid-cols-3 gap-3.5'
                    : 'grid grid-cols-1 sm:grid-cols-2 gap-3.5'
                }
              >
                {catProducts.map((p) => {
                  const imgSrc =
                    showCatImg && p.prd_img && p.prd_img.trim()
                      ? p.prd_img.startsWith('http') || p.prd_img.startsWith('/')
                        ? p.prd_img
                        : `/uploads/${p.prd_img}`
                      : null
                  if (isGrid) {
                    return (
                      <button
                        key={p.prd_id}
                        onClick={() => openProductModal(p)}
                        className={`group ${cardRadiusCls} border overflow-hidden text-left hover:shadow-lg transition flex flex-col justify-between cursor-pointer ${
                          isDark
                            ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                            : 'bg-white border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div
                          className={`relative w-full h-32 sm:h-36 overflow-hidden flex items-center justify-center ${
                            isDark ? 'bg-slate-800' : 'bg-slate-100'
                          }`}
                        >
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={p.prd_descr}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                          ) : (
                            <ImageIcon className="w-7 h-7 text-slate-400/50" />
                          )}
                          <span
                            style={{ backgroundColor: accent }}
                            className={`absolute bottom-2 right-2 w-8 h-8 ${btnRadiusCls} text-white shadow-md flex items-center justify-center`}
                          >
                            <Plus className="w-4 h-4" />
                          </span>
                        </div>
                        <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                          <div>
                            <div
                              className={`font-bold text-sm leading-snug line-clamp-2 ${
                                isDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {p.prd_descr}
                            </div>
                            {p.prd_obs && (
                              <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                                {p.prd_obs}
                              </p>
                            )}
                            {(() => {
                              const smartBadges = getProductSmartBadges(p)
                              if (smartBadges.length === 0) return null
                              return (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {smartBadges.map((b, bi) => (
                                    <span
                                      key={bi}
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                        b.tone === 'amber'
                                          ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                                          : b.tone === 'sky'
                                            ? 'bg-sky-50 text-sky-800 border border-sky-200/80'
                                            : b.tone === 'purple'
                                              ? 'bg-purple-50 text-purple-800 border border-purple-200/80'
                                              : b.tone === 'rose'
                                                ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                                                : b.tone === 'emerald'
                                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                                  : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {b.emoji ? `${b.emoji} ` : ''}
                                      {b.text}
                                    </span>
                                  ))}
                                </div>
                              )
                            })()}
                          </div>
                          {(p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[15px] font-extrabold text-emerald-600 tabular-nums">
                                {formatBRL(p.prd_preco_promo!)}
                              </span>
                              <span className="text-xs line-through text-slate-400 tabular-nums">
                                {formatBRL(p.prd_preco)}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">
                                -{Math.round(((p.prd_preco - (p.prd_preco_promo || 0)) / p.prd_preco) * 100)}%
                              </span>
                            </div>
                          ) : (
                            <div className="text-[15px] font-extrabold tabular-nums" style={{ color: accent }}>
                              {formatBRL(p.prd_preco)}
                            </div>
                          )}
                        </div>
                      </button>
                    )
                  }
                  return (
                    <button
                      key={p.prd_id}
                      onClick={() => openProductModal(p)}
                      className={`group ${cardRadiusCls} border p-3.5 text-left hover:shadow-md transition flex items-stretch justify-between gap-3.5 cursor-pointer ${
                        isDark
                          ? 'bg-slate-900 border-slate-800 hover:border-slate-700'
                          : 'bg-white border-slate-200/80 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                        <div>
                          <div
                            className={`font-bold text-sm leading-snug transition line-clamp-2 ${
                              isDark ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {p.prd_descr}
                          </div>
                          {p.prd_obs && (
                            <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                              {p.prd_obs}
                            </p>
                          )}
                          {(() => {
                            const smartBadges = getProductSmartBadges(p)
                            if (smartBadges.length === 0) return null
                            return (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {smartBadges.map((b, bi) => (
                                  <span
                                    key={bi}
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                                      b.tone === 'amber'
                                        ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                                        : b.tone === 'sky'
                                          ? 'bg-sky-50 text-sky-800 border border-sky-200/80'
                                          : b.tone === 'purple'
                                            ? 'bg-purple-50 text-purple-800 border border-purple-200/80'
                                            : b.tone === 'rose'
                                              ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                                              : b.tone === 'emerald'
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                                : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {b.emoji ? `${b.emoji} ` : ''}
                                    {b.text}
                                  </span>
                                ))}
                              </div>
                            )
                          })()}
                        </div>
                        {(() => {
                          let cardVariants: Array<{ label: string; price_cents: number }> = []
                          try {
                            const cfg = p.config_json ? JSON.parse(p.config_json) : null
                            if (Array.isArray(cfg?.size_variants)) {
                              cardVariants = sortAndDedupeSizeVariants(
                                cfg.size_variants
                                  .filter((v: { label?: string }) => Boolean(v?.label))
                                  .map((v: { label: string; price_cents?: number }) => ({
                                    label: String(v.label),
                                    price_cents: Number(v.price_cents) || p.prd_preco,
                                  })),
                              )
                            }
                          } catch {
                            // ignore
                          }

                          if (cardVariants.length >= 2) {
                            const validPrices = cardVariants
                              .map((v) => v.price_cents)
                              .filter((c) => c > 0)
                            const minPrice =
                              validPrices.length > 0 ? Math.min(...validPrices) : p.prd_preco
                            const maxPrice =
                              validPrices.length > 0 ? Math.max(...validPrices) : p.prd_preco

                            if (p.tipo_produto === 'bebida' && cardVariants.length <= 4) {
                              return (
                                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                  {cardVariants.map((v) => (
                                    <span
                                      key={v.label}
                                      className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold tabular-nums border ${
                                        isDark
                                          ? 'bg-slate-800 border-slate-700 text-white'
                                          : 'bg-slate-50 border-slate-200 text-slate-800'
                                      }`}
                                    >
                                      {v.label}: <span style={{ color: accent }}>{formatBRL(v.price_cents)}</span>
                                    </span>
                                  ))}
                                </div>
                              )
                            }

                            return (
                              <div className="mt-3 flex flex-wrap items-baseline gap-1.5">
                                {minPrice !== maxPrice && (
                                  <span className="text-[10px] font-bold uppercase text-slate-400">
                                    a partir de
                                  </span>
                                )}
                                <span
                                  className={`text-[15px] font-extrabold tabular-nums ${
                                    isDark ? 'text-white' : 'text-slate-900'
                                  }`}
                                >
                                  {formatBRL(minPrice)}
                                </span>
                              </div>
                            )
                          }

                          const displayPrice =
                            cardVariants.length === 1 && cardVariants[0].price_cents > 0
                              ? cardVariants[0].price_cents
                              : p.prd_preco

                          return (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              {(p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < displayPrice ? (
                                <>
                                  <span className="text-[15px] font-extrabold text-emerald-600 tabular-nums">
                                    {formatBRL(p.prd_preco_promo!)}
                                  </span>
                                  <span className="text-xs line-through text-slate-400 tabular-nums">
                                    {formatBRL(displayPrice)}
                                  </span>
                                  <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-extrabold">
                                    -{Math.round(((displayPrice - (p.prd_preco_promo || 0)) / displayPrice) * 100)}% OFF
                                  </span>
                                </>
                              ) : (
                                <span
                                  className={`text-[15px] font-extrabold tabular-nums ${
                                    isDark ? 'text-white' : 'text-slate-900'
                                  }`}
                                >
                                  {formatBRL(displayPrice)}
                                </span>
                              )}
                              {p.prd_apartir === 1 && (
                                <span className="text-[10px] font-bold uppercase text-slate-400">
                                  a partir de
                                </span>
                              )}
                            </div>
                          )
                        })()}
                      </div>

                      {imgSrc && (
                        <div
                          className={`relative w-24 h-24 ${btnRadiusCls} overflow-hidden shrink-0`}
                        >
                          <img
                            src={imgSrc}
                            alt={p.prd_descr}
                            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                          />
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}
      </main>

      {/* Assinatura discreta FortalDelivery · BrainCargo */}
      <footer
        className={`max-w-5xl mx-auto px-4 pt-4 flex items-center justify-center ${
          totalItems > 0 ? 'pb-40' : 'pb-24'
        } ${isDark ? 'text-neutral-500' : 'text-neutral-400'}`}
      >
        <a
          href="https://braincargo.com.br"
          target="_blank"
          rel="noreferrer"
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] font-medium transition ${
            isDark
              ? 'border-neutral-800 bg-neutral-900/60 hover:border-neutral-700 text-neutral-400 hover:text-neutral-200'
              : 'border-neutral-200/80 bg-white/80 hover:border-neutral-300 text-neutral-500 hover:text-neutral-800'
          }`}
        >
          <img
            src="/assets/img/braincargo-icon.png"
            alt="BrainCargo"
            className="w-4 h-4 object-contain"
          />
          <span>
            Tecnologia <strong className="font-bold">BrainCargo</strong>
          </span>
        </a>
      </footer>

      {/* Floating WhatsApp Button */}
      {theme.show_whatsapp_btn && whatsappDigits && (
        <a
          href={`https://wa.me/55${whatsappDigits}?text=${encodeURIComponent(
            `Olá ${store.nome}! Estou vendo o cardápio digital e gostaria de tirar uma dúvida.`,
          )}`}
          target="_blank"
          rel="noreferrer"
          title="Falar no WhatsApp"
          aria-label="Falar no WhatsApp"
          className={`fixed right-4 z-30 w-12 h-12 rounded-full bg-[#25D366] hover:bg-[#1ebe5d] text-white shadow-xl shadow-emerald-600/30 flex items-center justify-center transition-all hover:scale-105 active:scale-95 ${
            totalItems > 0 ? 'bottom-[142px]' : 'bottom-[82px]'
          }`}
        >
          <MessageCircle className="w-6 h-6" />
        </a>
      )}

      {/* Floating Cart Button (acima da barra fixa inferior, estilo CardápioWeb) */}
      {totalItems > 0 && !cartOpen && !ordersSheetOpen && (
        <div className="fixed bottom-[72px] inset-x-4 z-30 flex justify-center pointer-events-none">
          <button
            onClick={() => {
              setCheckoutStep(1)
              setCheckoutError('')
              setCartOpen(true)
            }}
            style={{ backgroundColor: accent }}
            className={`pointer-events-auto w-full max-w-md py-3.5 px-5 ${cardRadiusCls} text-white font-extrabold shadow-2xl flex items-center justify-between cursor-pointer hover:brightness-110 active:scale-[0.98] transition`}
          >
            <div className="flex items-center gap-3">
              <span className="w-8 h-8 rounded-xl bg-black/20 flex items-center justify-center text-sm font-black tabular-nums">
                {totalItems}
              </span>
              <div className="text-left leading-tight">
                <span className="flex items-center gap-1.5 text-sm font-black">
                  <ShoppingBag className="w-4 h-4" />
                  Ver minha sacola
                </span>
                {freeThresholdCents > 0 && subtotalCents >= freeThresholdCents && !isMesaMode && (
                  <span className="text-[10px] font-bold text-emerald-200">
                    Frete grátis desbloqueado!
                  </span>
                )}
              </div>
            </div>
            <div className="text-right leading-tight">
              {discountCents > 0 && (
                <span className="block text-[10px] font-bold line-through opacity-75 tabular-nums">
                  {formatBRL(subtotalCents)}
                </span>
              )}
              <span className="text-base font-black tabular-nums">
                {formatBRL(Math.max(0, subtotalCents - discountCents))}
              </span>
            </div>
          </button>
        </div>
      )}

      {couponToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-extrabold shadow-xl border border-white/10 max-w-[92vw] text-center">
          {couponToast}
        </div>
      )}

      {/* Barra Fixa Inferior estilo CardápioWeb (Início · Pedidos · Sacola · Perfil) */}
      {!cartOpen && (
        <nav
          aria-label="Navegação principal"
          className={`fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-md transition ${
            isDark
              ? 'bg-neutral-950/95 border-neutral-800 text-neutral-300'
              : 'bg-white/95 border-slate-200/90 text-slate-600 shadow-[0_-6px_24px_rgba(15,23,42,0.06)]'
          }`}
          style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
        >
          <div className="max-w-lg mx-auto grid grid-cols-4 h-16 px-1">
            {/* Início */}
            <button
              type="button"
              onClick={() => {
                setOrdersSheetOpen(false)
                setCustomerModalOpen(false)
                setCartOpen(false)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
              className="flex flex-col items-center justify-center gap-0.5 cursor-pointer transition active:scale-95"
              style={
                !ordersSheetOpen && !customerModalOpen && !cartOpen
                  ? { color: accent }
                  : undefined
              }
            >
              <Home className="w-5 h-5" />
              <span className="text-[10.5px] font-extrabold leading-none">Início</span>
            </button>

            {/* Pedidos */}
            {(() => {
              const recentOrders = customerSession?.recent_orders || []
              const activeOrderCount = recentOrders.filter(
                (o) => o.status !== 4 && o.status !== 5 && o.status !== 6,
              ).length
              return (
                <button
                  type="button"
                  onClick={() => {
                    setCustomerModalOpen(false)
                    setCartOpen(false)
                    setOrdersSheetOpen(true)
                  }}
                  className="relative flex flex-col items-center justify-center gap-0.5 cursor-pointer transition active:scale-95"
                  style={ordersSheetOpen ? { color: accent } : undefined}
                >
                  <div className="relative">
                    <Receipt className="w-5 h-5" />
                    {activeOrderCount > 0 && (
                      <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-white text-[9px] font-black flex items-center justify-center shadow-xs animate-pulse">
                        {activeOrderCount}
                      </span>
                    )}
                  </div>
                  <span className="text-[10.5px] font-extrabold leading-none">Pedidos</span>
                </button>
              )
            })()}

            {/* Sacola / Carrinho */}
            <button
              type="button"
              onClick={() => {
                setOrdersSheetOpen(false)
                setCustomerModalOpen(false)
                setCheckoutStep(1)
                setCheckoutError('')
                setCartOpen(true)
              }}
              className="relative flex flex-col items-center justify-center gap-0.5 cursor-pointer transition active:scale-95"
              style={totalItems > 0 ? { color: accent } : undefined}
            >
              <div className="relative">
                <ShoppingBag className="w-5 h-5" />
                {totalItems > 0 && (
                  <span
                    className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-white text-[10px] font-black flex items-center justify-center shadow-xs"
                    style={{ backgroundColor: accent }}
                  >
                    {totalItems}
                  </span>
                )}
              </div>
              <span className="text-[10.5px] font-extrabold leading-none">
                {totalItems > 0 ? formatBRL(Math.max(0, subtotalCents - discountCents)) : 'Sacola'}
              </span>
            </button>

            {/* Perfil */}
            <button
              type="button"
              onClick={() => {
                setOrdersSheetOpen(false)
                setCartOpen(false)
                setCustomerModalOpen(true)
              }}
              className="flex flex-col items-center justify-center gap-0.5 cursor-pointer transition active:scale-95"
              style={customerModalOpen ? { color: accent } : undefined}
            >
              <User className="w-5 h-5" />
              <span className="text-[10.5px] font-extrabold leading-none max-w-[72px] truncate">
                {customerSession?.customer
                  ? customerSession.customer.nome.split(/\s+/)[0]
                  : 'Entrar'}
              </span>
            </button>
          </div>
        </nav>
      )}

      {/* Drawer / Sheet de Acompanhamento de Pedidos (Meus Pedidos) */}
      {ordersSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setOrdersSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[85vh] flex flex-col overflow-hidden ${
              isDark ? 'bg-neutral-900 text-white' : 'bg-white text-slate-900'
            }`}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
                isDark ? 'border-neutral-800' : 'border-slate-100'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className="w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0"
                  style={{ backgroundColor: accent }}
                >
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display font-extrabold text-sm leading-tight">
                    Meus Pedidos
                  </h3>
                  <p className="text-[11px] text-neutral-400">
                    {customerSession?.customer
                      ? `${customerSession.orders_count} ${customerSession.orders_count === 1 ? 'pedido realizado' : 'pedidos realizados'} em ${store.nome}`
                      : `Acompanhe seus pedidos em ${store.nome}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOrdersSheetOpen(false)}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  isDark
                    ? 'text-neutral-400 hover:bg-neutral-800'
                    : 'text-slate-400 hover:bg-slate-100'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-3">
              {!customerSession?.customer ? (
                <div className="py-6 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-orange-50 text-orange-500 mx-auto flex items-center justify-center">
                    <Receipt className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-sm font-extrabold">
                      Entre para ver seus pedidos
                    </div>
                    <p className="text-xs text-neutral-400 max-w-xs mx-auto">
                      Informe seu WhatsApp e senha para acompanhar entregas em tempo real e consultar seu histórico.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOrdersSheetOpen(false)
                      setCustomerModalOpen(true)
                    }}
                    style={{ backgroundColor: accent }}
                    className="w-full py-3 rounded-xl text-white text-sm font-extrabold cursor-pointer hover:brightness-110 transition shadow-sm"
                  >
                    Entrar na minha conta
                  </button>
                </div>
              ) : (customerSession.recent_orders || []).length === 0 ? (
                <div className="py-8 text-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                  <div className="text-sm font-extrabold">
                    Você ainda não fez pedidos aqui
                  </div>
                  <p className="text-xs text-neutral-400">
                    Escolha seus itens favoritos no cardápio e acompanhe tudo por aqui!
                  </p>
                  <button
                    type="button"
                    onClick={() => setOrdersSheetOpen(false)}
                    style={{ backgroundColor: accent }}
                    className="px-5 py-2.5 rounded-xl text-white text-xs font-extrabold cursor-pointer"
                  >
                    Ver cardápio
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {(customerSession.recent_orders || []).map((ord) => {
                    const isActive =
                      ord.status !== 4 && ord.status !== 5 && ord.status !== 6
                    return (
                      <button
                        key={ord.pedido_num}
                        type="button"
                        onClick={() => {
                          setOrdersSheetOpen(false)
                          navigate(`/pedido/${ord.rastreio}`)
                        }}
                        className={`w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition cursor-pointer ${
                          isActive
                            ? isDark
                              ? 'bg-emerald-950/30 border-emerald-700/60 hover:border-emerald-500'
                              : 'bg-emerald-50/50 border-emerald-200 hover:border-emerald-400 shadow-2xs'
                            : isDark
                              ? 'bg-neutral-800/40 border-neutral-800 hover:border-neutral-700'
                              : 'bg-white border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold">
                              Pedido #{ord.pedido_sequencial}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                ord.status === 5
                                  ? 'bg-rose-500/15 text-rose-500'
                                  : ord.status === 4 || ord.status === 6
                                    ? 'bg-emerald-500/15 text-emerald-600'
                                    : 'bg-amber-500/15 text-amber-700'
                              }`}
                            >
                              {isActive ? `● ${ord.status_descr}` : ord.status_descr}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {ord.data_pedido}
                            </span>
                            <span>•</span>
                            <span className="font-extrabold text-slate-700 dark:text-slate-200 tabular-nums">
                              {formatBRL(ord.total_cents)}
                            </span>
                          </div>
                          {isActive && (
                            <div
                              className="text-[11px] font-extrabold pt-0.5"
                              style={{ color: accent }}
                            >
                              Toque para acompanhar em tempo real →
                            </div>
                          )}
                        </div>
                        <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal Cartão Fidelidade Digital */}
      {loyaltyCardModalOpen && loyaltyCfg?.ativo && (() => {
        const isStamps = loyaltyCfg.modo === 'carimbos'
        const goal = Math.max(1, loyaltyCfg.pontos_min_resgate || (isStamps ? 10 : 100))
        const pts = customerPoints
        const pct = Math.min(100, Math.round((pts / goal) * 100))
        const missing = Math.max(0, goal - pts)
        const stampSlots = Math.min(goal, 12)
        const filledSlots = Math.min(stampSlots, pts)
        const cardBg = loyaltyCfg.cartao_cor_fundo || '#0f172a'
        const cardAccent = loyaltyCfg.cartao_cor_destaque || '#f59e0b'
        const cardIcon = loyaltyCfg.cartao_icone || '★'
        const cardTitle = loyaltyCfg.cartao_titulo || 'Cartão Fidelidade'
        const cardSub =
          loyaltyCfg.cartao_subtitulo ||
          (isStamps
            ? `Complete ${goal} carimbos e ganhe ${formatBRL(loyaltyCfg.valor_desconto_cents)} OFF`
            : `Junte ${goal} pontos e ganhe ${formatBRL(loyaltyCfg.valor_desconto_cents)} OFF`)
        const unitPlural = isStamps ? 'carimbos' : 'pontos'
        const unitShort = isStamps ? 'carimbos' : 'pts'
        const hist = customerSession?.loyalty_history || []
        const logged = Boolean(customerSession?.customer)

        return (
          <div
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setLoyaltyCardModalOpen(false)}
          >
            <div
              className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col ${
                isDark ? 'bg-neutral-900 text-white' : 'bg-white text-slate-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-3.5 border-b border-slate-200/70 dark:border-neutral-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-sm font-black shrink-0"
                    style={{ background: `${cardAccent}25`, color: cardAccent }}
                  >
                    {cardIcon}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black truncate">{cardTitle}</h3>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-400 truncate">
                      {store.nome}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLoyaltyCardModalOpen(false)}
                  className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-4">
                {/* O Cartão Fidelidade em si */}
                <div
                  className="rounded-3xl p-5 text-white shadow-xl border relative overflow-hidden space-y-4"
                  style={{
                    background: `linear-gradient(135deg, ${cardBg} 0%, ${cardBg}dd 65%, ${cardAccent}55 100%)`,
                    borderColor: `${cardAccent}66`,
                  }}
                >
                  <div
                    className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full blur-2xl opacity-35"
                    style={{ background: cardAccent }}
                  />
                  <div className="relative z-10 flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {store.logo && (
                        <img
                          src={store.logo}
                          alt={store.nome}
                          className="w-10 h-10 rounded-xl object-cover bg-white/95 p-0.5 shadow-sm shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div
                          className="text-[10px] font-black uppercase tracking-[0.16em] flex items-center gap-1"
                          style={{ color: cardAccent }}
                        >
                          <span>{cardIcon}</span>
                          <span className="truncate">{cardTitle}</span>
                        </div>
                        <div className="text-sm font-black truncate text-white">
                          {logged ? customerSession?.customer?.nome : store.nome}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className="text-2xl font-black leading-none tabular-nums"
                        style={{ color: cardAccent }}
                      >
                        {logged ? pts : 0}
                      </div>
                      <div className="text-[10px] font-bold uppercase text-white/70">
                        {unitPlural}
                      </div>
                    </div>
                  </div>

                  <p className="relative z-10 text-xs font-semibold text-white/90">
                    {cardSub}
                  </p>

                  {/* Grade de Carimbos ou Barra de Progresso */}
                  <div className="relative z-10 space-y-2">
                    {isStamps ? (
                      <div className="grid grid-cols-5 gap-2">
                        {Array.from({ length: stampSlots }).map((_, idx) => {
                          const filled = logged && idx < filledSlots
                          return (
                            <div
                              key={idx}
                              className={`h-10 rounded-full flex items-center justify-center text-sm font-black border transition ${
                                filled
                                  ? 'text-slate-950 shadow-md'
                                  : 'border-dashed border-white/30 bg-white/8 text-white/40'
                              }`}
                              style={filled ? { background: cardAccent, borderColor: cardAccent } : undefined}
                            >
                              {filled ? cardIcon : idx + 1}
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="h-3 w-full rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${Math.max(4, logged ? pct : 4)}%`, background: cardAccent }}
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      {logged ? (
                        canRedeemLoyalty ? (
                          <span className="font-extrabold text-emerald-300">
                            🎉 Prêmio liberado: {formatBRL(loyaltyCfg.valor_desconto_cents)} OFF!
                          </span>
                        ) : (
                          <span className="text-white/85">
                            Faltam <b style={{ color: cardAccent }}>{missing} {unitShort}</b> para resgatar{' '}
                            <b>{formatBRL(loyaltyCfg.valor_desconto_cents)} OFF</b>
                          </span>
                        )
                      ) : (
                        <span className="text-white/85">
                          Entre com seu WhatsApp para começar a acumular!
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-white/65 shrink-0">
                        {logged ? pts : 0}/{goal}
                      </span>
                    </div>
                  </div>

                  {/* Rodapé de regras do cartão */}
                  <div className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-white/75 font-semibold pt-2 border-t border-white/15">
                    {(loyaltyCfg.pedido_minimo_cents || 0) > 0 && (
                      <span>Pedido mín.: {formatBRL(loyaltyCfg.pedido_minimo_cents || 0)}</span>
                    )}
                    {(loyaltyCfg.bonus_cadastro || 0) > 0 && (
                      <span>
                        🎁 +{loyaltyCfg.bonus_cadastro} {isStamps ? 'carimbo(s)' : 'pts'} no 1º cadastro
                      </span>
                    )}
                    {loyaltyCfg.resgate_automatico !== false && <span>⚡ Desconto automático na sacola</span>}
                    {loyaltyCfg.validade_dias > 0 && <span>Validade: {loyaltyCfg.validade_dias} dias</span>}
                  </div>
                </div>

                {/* Histórico recente quando logado */}
                {logged && hist.length > 0 && (
                  <div className="rounded-2xl border border-slate-200/80 dark:border-neutral-800 p-3.5 space-y-2">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Últimas movimentações
                    </div>
                    <div className="space-y-1.5">
                      {hist.slice(0, 5).map((h) => (
                        <div key={h.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-700 dark:text-neutral-300 truncate">{h.descricao}</span>
                          <span
                            className={`font-extrabold tabular-nums shrink-0 ${
                              h.pontos >= 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}
                          >
                            {h.pontos >= 0 ? `+${h.pontos}` : h.pontos}{' '}
                            {isStamps ? (Math.abs(h.pontos) === 1 ? 'carimbo' : 'carimbos') : 'pts'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Botão de ação principal */}
                {!logged ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLoyaltyCardModalOpen(false)
                      setCustomerModalOpen(true)
                    }}
                    className="w-full py-3.5 rounded-2xl text-sm font-black text-slate-950 shadow-md cursor-pointer transition hover:brightness-105 active:scale-[0.99]"
                    style={{ background: cardAccent }}
                  >
                    Entrar para acessar meu cartão
                  </button>
                ) : canRedeemLoyalty ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUseLoyaltyPoints(true)
                      setLoyaltyCardModalOpen(false)
                      if (cart.length > 0) setCartOpen(true)
                    }}
                    className="w-full py-3.5 rounded-2xl text-sm font-black text-white bg-emerald-600 hover:bg-emerald-700 shadow-md cursor-pointer transition active:scale-[0.99]"
                  >
                    🎉 Usar {formatBRL(loyaltyCfg.valor_desconto_cents)} OFF na sacola
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLoyaltyCardModalOpen(false)}
                    className="w-full py-3 rounded-2xl text-sm font-extrabold bg-slate-900 text-white hover:bg-slate-800 cursor-pointer transition"
                  >
                    Fazer pedido e acumular {unitPlural}
                  </button>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {/* Modal Login por Telefone / Meus Pedidos */}
      {customerModalOpen && (
        <CustomerPhoneModal
          sigla={sigla}
          storeName={store.nome}
          storeCity={store.cidade || 'Fortaleza'}
          storeState={store.estado || 'CE'}
          storeLat={store.lat || ''}
          storeLng={store.lng || ''}
          accent={accent}
          isDark={isDark}
          neighborhoods={data.neighborhoods}
          requirePassword={true}
          initialAddAddress={customerModalAddAddr}
          loyaltyConfig={loyaltyCfg}
          session={customerSession}
          onAuthenticated={handleCustomerAuthenticated}
          onLogout={handleCustomerLogout}
          onClose={() => {
            setCustomerModalOpen(false)
            setCustomerModalAddAddr(false)
          }}
        />
      )}

      {/* Combo Modal */}
      {modalCombo && (() => {
        const resolveUrl = (raw: string | null | undefined) =>
          raw && raw.trim()
            ? raw.startsWith('http') || raw.startsWith('/')
              ? raw
              : `/uploads/${raw}`
            : null
        const cImg =
          resolveUrl(modalCombo.img) ||
          modalCombo.items.map((i) => resolveUrl(i.prd_img)).find(Boolean) ||
          null
        const diff = Math.max(0, modalCombo.preco_original_cents - modalCombo.preco_cents)
        return (
          <div
            className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setModalCombo(null)}
          >
            <div
              className={`relative w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl ${
                isDark ? 'bg-neutral-900 text-white' : 'bg-white text-slate-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Botão fechar flutuante sempre visível */}
              <button
                onClick={() => setModalCombo(null)}
                aria-label="Fechar"
                className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-slate-800 shadow-md border border-black/5 flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Área única com scroll suave (foto + título + etapas) */}
              <div className="flex-1 overflow-y-auto">
                {cImg && (
                  <div className="relative h-40 sm:h-48 w-full bg-neutral-100 overflow-hidden">
                    <img
                      src={cImg}
                      alt={modalCombo.nome}
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/35 to-transparent" />
                  </div>
                )}

                <div
                  className={`px-4 sm:px-5 pt-4 pb-3.5 border-b ${
                    !cImg ? 'pr-12' : ''
                  } ${isDark ? 'border-neutral-800' : 'border-slate-100'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-extrabold leading-snug">
                        {modalCombo.nome}
                      </h3>
                      {modalCombo.descricao && (
                        <p
                          className={`text-xs mt-1 leading-relaxed ${
                            isDark ? 'text-neutral-400' : 'text-slate-500'
                          }`}
                        >
                          {modalCombo.descricao}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className="text-base font-extrabold tabular-nums whitespace-nowrap"
                        style={{ color: accent }}
                      >
                        {formatComboStartPrice(modalCombo)}
                      </span>
                      {modalCombo.preco_original_cents > modalCombo.preco_cents && (
                        <div className="text-[11px] text-neutral-400 line-through tabular-nums whitespace-nowrap">
                          {formatBRL(modalCombo.preco_original_cents)}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                {modalCombo.items.length > 0 && (
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Itens inclusos no combo
                    </div>
                    <div
                      className={`rounded-xl border divide-y ${
                        isDark
                          ? 'border-neutral-800 divide-neutral-800 bg-neutral-800/40'
                          : 'border-slate-200 divide-slate-100 bg-slate-50/70'
                      }`}
                    >
                      {modalCombo.items.map((it) => (
                        <div
                          key={it.prd_id}
                          className="px-3.5 py-2.5 flex items-center justify-between text-sm"
                        >
                          <span className="font-semibold">
                            <span
                              className="font-extrabold mr-1.5"
                              style={{ color: accent }}
                            >
                              {it.qtd}x
                            </span>
                            {it.prd_descr}
                          </span>
                          <span className="text-xs text-neutral-400 tabular-nums">
                            {formatBRL(it.prd_preco * it.qtd)}
                          </span>
                        </div>
                      ))}
                    </div>
                    {diff > 0 && (
                      <div className="mt-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        Você economiza {formatBRL(diff)} neste combo!
                      </div>
                    )}
                  </div>
                )}

                {/* Etapas de Escolha do Combo */}
                {(modalCombo.groups || []).map((grp) => {
                  const pickedMap = modalComboChoices[grp.id] || {}
                  const unit = (grp.unit_label || '').trim()
                  const isPieces = unit.toLowerCase() === 'peças' || unit.toLowerCase() === 'pecas'
                  const step = Math.max(1, grp.step_qtd || 1)
                  const selectedTotal = Object.values(pickedMap).reduce((s, v) => s + v, 0)
                  const selectedCountOptions = Object.values(pickedMap).filter((v) => v > 0).length
                  const isSatisfied = selectedTotal >= (grp.min_qtd || 0)
                  const missingQty = Math.max(0, (grp.min_qtd || 0) - selectedTotal)
                  const unitLabelForQty = (n: number) =>
                    isPieces ? (n === 1 ? 'peça' : 'peças') : unit
                  const isSingleRadio = grp.max_qtd === 1 && !grp.allow_repeat && step === 1
                  const useStepCounter = grp.allow_repeat || step > 1
                  return (
                    <div key={grp.id} className="space-y-2.5">
                      <div
                        className={`rounded-xl px-3.5 py-2.5 space-y-2 ${
                          isDark ? 'bg-neutral-800/80' : 'bg-slate-100/90'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-extrabold tracking-tight leading-snug ${
                                isDark ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {grp.titulo}
                            </div>
                            <div
                              className={`text-[11px] mt-0.5 ${
                                isDark ? 'text-neutral-400' : 'text-slate-500'
                              }`}
                            >
                              {grp.fraction_mode
                                ? grp.max_qtd <= 1
                                  ? 'Pizza inteira (1 sabor)'
                                  : `Escolha de 1 até ${grp.max_qtd} sabores (meio a meio)`
                                : step > 1
                                  ? grp.max_qtd % step === 0
                                    ? `Monte ${grp.max_qtd} ${unitLabelForQty(grp.max_qtd)} (de ${step} em ${step})`
                                    : `Monte ${grp.max_qtd} ${unitLabelForQty(grp.max_qtd)} (de ${step} em ${step} · resto completa no final)`
                                  : isPieces
                                    ? `Escolha de 1 em 1 peça até completar ${grp.max_qtd} ${unitLabelForQty(grp.max_qtd)}`
                                    : grp.allow_repeat && unit && grp.max_qtd >= 4
                                      ? `Escolha livremente até completar ${grp.max_qtd} ${unit}`
                                      : grp.min_qtd > 0
                                        ? grp.min_qtd === grp.max_qtd
                                          ? `Escolha ${grp.min_qtd}`
                                          : `Escolha de ${grp.min_qtd} a ${grp.max_qtd}`
                                        : `Opcional (até ${grp.max_qtd})`}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 whitespace-nowrap ${
                              isSatisfied
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {grp.min_qtd > 0
                              ? isSatisfied
                                ? `✓ ${selectedTotal}/${grp.max_qtd}${unit ? ` ${unitLabelForQty(grp.max_qtd)}` : ''}`
                                : `Falta ${missingQty}${unit ? ` ${unitLabelForQty(missingQty)}` : ''}`
                              : `${selectedTotal}/${grp.max_qtd}${unit ? ` ${unitLabelForQty(grp.max_qtd)}` : ''}`}
                          </span>
                        </div>

                        {grp.allow_repeat && grp.max_qtd >= 4 && (
                          <div className="w-full h-1.5 rounded-full bg-white/80 dark:bg-neutral-700 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-200 ${
                                isSatisfied ? 'bg-emerald-500' : ''
                              }`}
                              style={{
                                width: `${Math.min(100, Math.round((selectedTotal / Math.max(1, grp.max_qtd)) * 100))}%`,
                                backgroundColor: isSatisfied ? undefined : accent,
                              }}
                            />
                          </div>
                        )}
                      </div>

                      {(() => {
                        const isDrinkStage =
                          grp.kind === 'bebida' ||
                          (!grp.kind && /(bebida|refri|suco|drink)/i.test(grp.titulo))
                        if (!isDrinkStage || useStepCounter || grp.options.length === 0) return null

                        // Agrupa as opções da etapa por bebida cadastrada (Coca-Cola -> Normal / Sem Açúcar · 350ml / 600ml)
                        type DrinkPill = { opt: (typeof grp.options)[number]; version: string; size: string }
                        const drinkGroups: Array<{ key: string; name: string; img: string; pills: DrinkPill[] }> = []
                        for (const opt of grp.options) {
                          const prod = opt.prd_id ? products.find((x) => x.prd_id === opt.prd_id) : undefined
                          const baseName = prod?.prd_descr || opt.nome
                          let rest = opt.nome.trim()
                          let size = ''
                          const sizeMatch = rest.match(/\(([^()]+)\)\s*$/)
                          if (sizeMatch) {
                            size = sizeMatch[1].trim()
                            rest = rest.slice(0, sizeMatch.index).trim()
                          }
                          let version = rest
                          for (const sep of [baseName, baseName.split(/\s+/)[0]]) {
                            if (sep && sep.length >= 3 && version.toLowerCase().startsWith(sep.toLowerCase())) {
                              version = version.slice(sep.length).replace(/^[\s·\-–:]+/, '').trim()
                              break
                            }
                          }
                          const key = opt.prd_id ? `p${opt.prd_id}` : `n${opt.nome}`
                          let g = drinkGroups.find((d) => d.key === key)
                          if (!g) {
                            g = { key, name: baseName, img: prod?.prd_img || '', pills: [] }
                            drinkGroups.push(g)
                          }
                          g.pills.push({ opt, version, size })
                        }

                        // Mantém só as versões/tamanhos que ainda existem no cadastro da bebida (remove opções antigas/duplicadas)
                        const norm = (s: string) => stripAccentsLower(s)
                        for (const dg of drinkGroups) {
                          const prd = products.find((x) => `p${x.prd_id}` === dg.key)
                          if (!prd) continue
                          let flavors: string[] = []
                          let sizesCfg: string[] = []
                          try {
                            const cfg = prd.config_json ? JSON.parse(prd.config_json) : {}
                            if (Array.isArray(cfg.single_options)) {
                              flavors = normalizeSingleOptions(cfg.single_options, prd.prd_descr, true)
                            }
                            if (Array.isArray(cfg.size_variants)) {
                              sizesCfg = sortAndDedupeSizeVariants(
                                cfg.size_variants
                                  .filter((v: { label?: string }) => v?.label)
                                  .map((v: { label: string }) => ({ label: String(v.label) })),
                              ).map((v) => v.label)
                            }
                          } catch {
                            // ignore
                          }
                          if (sizesCfg.length === 0 && prd.unidade_label) {
                            sizesCfg = prd.unidade_label.split(',').map((s) => s.trim()).filter(Boolean)
                          }
                          const flavorSet = new Set(flavors.map(norm))
                          const sizeSet = new Set(sizesCfg.map(norm))
                          const seenPill = new Set<string>()
                          const filtered = dg.pills.filter((p) => {
                            if (sizesCfg.length === 1 && !p.size) p.size = sizesCfg[0]
                            const pVerNorm = norm(p.version)
                            if (flavorSet.size > 0 && !flavorSet.has(pVerNorm)) return false
                            if (sizeSet.size > 0 && !sizeSet.has(norm(p.size))) return false
                            const k = `${pVerNorm}|${norm(p.size)}`
                            if (seenPill.has(k)) return false
                            seenPill.add(k)
                            return true
                          })
                          if (filtered.length > 0) dg.pills = filtered

                          // Se já existe pelo menos uma opção com tamanho (ex: 500ml), remove opções duplicadas sem tamanho que viravam um botão "Escolher" confuso
                          const hasSizedPill = dg.pills.some((p) => Boolean(p.size))
                          if (hasSizedPill) {
                            const onlySized = dg.pills.filter((p) => Boolean(p.size) || Boolean(p.version))
                            if (onlySized.length > 0) dg.pills = onlySized
                          }
                        }

                        const pickDrink = (optName: string) => {
                          setModalComboChoices((prev) => {
                            const cur = prev[grp.id] || {}
                            const qty = cur[optName] || 0
                            if (isSingleRadio) {
                              return {
                                ...prev,
                                [grp.id]: qty > 0 && grp.min_qtd === 0 ? {} : { [optName]: 1 },
                              }
                            }
                            if (qty > 0) {
                              const copy = { ...cur }
                              delete copy[optName]
                              return { ...prev, [grp.id]: copy }
                            }
                            const total = Object.values(cur).reduce((s, v) => s + v, 0)
                            if (total >= grp.max_qtd) return prev
                            return { ...prev, [grp.id]: { ...cur, [optName]: 1 } }
                          })
                        }

                        return (
                          <div className="space-y-2">
                            {drinkGroups.map((dg) => {
                              const sizes = Array.from(new Set(dg.pills.map((p) => p.size))).sort(
                                (a, b) => parseVolumeMl(a) - parseVolumeMl(b),
                              )
                              const hasVersions = dg.pills.some((p) => Boolean(p.version))
                              const anyPicked = dg.pills.some((p) => (pickedMap[p.opt.nome] || 0) > 0)
                              return (
                                <div
                                  key={dg.key}
                                  className={`p-3 rounded-xl border transition ${
                                    anyPicked
                                      ? isDark
                                        ? 'bg-neutral-800/80'
                                        : 'bg-rose-50/40'
                                      : isDark
                                        ? 'border-neutral-800'
                                        : 'border-slate-200'
                                  }`}
                                  style={anyPicked ? { borderColor: accent } : undefined}
                                >
                                  <div className="flex items-center gap-2.5 mb-2.5">
                                    {dg.img ? (
                                      <img
                                        src={dg.img}
                                        alt=""
                                        className="w-9 h-9 rounded-lg object-cover shrink-0"
                                      />
                                    ) : (
                                      <span className="w-9 h-9 rounded-lg bg-sky-50 flex items-center justify-center text-lg shrink-0">
                                        🥤
                                      </span>
                                    )}
                                    <div className="min-w-0">
                                      <div className="text-sm font-extrabold truncate">{dg.name}</div>
                                    </div>
                                    {anyPicked && (
                                      <span
                                        className="ml-auto w-5 h-5 rounded-full flex items-center justify-center text-white shrink-0"
                                        style={{ backgroundColor: accent }}
                                      >
                                        <Check className="w-3 h-3" />
                                      </span>
                                    )}
                                  </div>
                                  {!hasVersions ? (
                                    dg.pills.length === 1 && !dg.pills[0].size ? (
                                      <button
                                        type="button"
                                        onClick={() => pickDrink(dg.pills[0].opt.nome)}
                                        className={`w-full py-2 px-3 rounded-xl text-xs font-extrabold border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                                          (pickedMap[dg.pills[0].opt.nome] || 0) > 0
                                            ? 'text-white shadow-xs'
                                            : isDark
                                              ? 'border-neutral-700 text-neutral-200 hover:border-neutral-500'
                                              : 'border-slate-200 text-slate-700 hover:border-slate-400 bg-white'
                                        }`}
                                        style={
                                          (pickedMap[dg.pills[0].opt.nome] || 0) > 0
                                            ? { backgroundColor: accent, borderColor: accent }
                                            : undefined
                                        }
                                      >
                                        <span>
                                          {(pickedMap[dg.pills[0].opt.nome] || 0) > 0
                                            ? '✓ Selecionado'
                                            : 'Selecionar'}
                                        </span>
                                        {dg.pills[0].opt.extra_cents > 0 && (
                                          <span
                                            className={
                                              (pickedMap[dg.pills[0].opt.nome] || 0) > 0
                                                ? 'text-white/90'
                                                : 'text-emerald-600'
                                            }
                                          >
                                            +{formatBRL(dg.pills[0].opt.extra_cents)}
                                          </span>
                                        )}
                                      </button>
                                    ) : (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        {sizes.flatMap((sz) =>
                                          dg.pills
                                            .filter((p) => p.size === sz)
                                            .map((p) => {
                                              const active = (pickedMap[p.opt.nome] || 0) > 0
                                              const label = sz || 'Padrão'
                                              return (
                                                <button
                                                  key={p.opt.nome}
                                                  type="button"
                                                  onClick={() => pickDrink(p.opt.nome)}
                                                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                                                    active
                                                      ? 'text-white shadow-xs'
                                                      : isDark
                                                        ? 'border-neutral-700 text-neutral-200 hover:border-neutral-500'
                                                        : 'border-slate-200 text-slate-700 hover:border-slate-400 bg-white'
                                                  }`}
                                                  style={
                                                    active
                                                      ? { backgroundColor: accent, borderColor: accent }
                                                      : undefined
                                                  }
                                                >
                                                  <span>{label}</span>
                                                  {p.opt.extra_cents > 0 && (
                                                    <span className={active ? 'text-white/90' : 'text-emerald-600'}>
                                                      +{formatBRL(p.opt.extra_cents)}
                                                    </span>
                                                  )}
                                                </button>
                                              )
                                            }),
                                        )}
                                      </div>
                                    )
                                  ) : (
                                    <div className="space-y-2">
                                      {sizes.map((sz) => {
                                        const pills = dg.pills.filter((p) => p.size === sz)
                                        return (
                                          <div key={sz || 'unico'} className="flex items-center gap-2">
                                            {sz && (
                                              <span
                                                className={`text-[11px] font-extrabold px-2 py-1 rounded-md w-16 text-center shrink-0 ${
                                                  isDark
                                                    ? 'bg-neutral-800 text-neutral-300'
                                                    : 'bg-slate-100 text-slate-600'
                                                }`}
                                              >
                                                {sz}
                                              </span>
                                            )}
                                            <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                                              {pills.map((p) => {
                                                const active = (pickedMap[p.opt.nome] || 0) > 0
                                                const label = p.version || 'Normal'
                                                return (
                                                  <button
                                                    key={p.opt.nome}
                                                    type="button"
                                                    onClick={() => pickDrink(p.opt.nome)}
                                                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                                                      active
                                                    ? 'text-white border-transparent'
                                                    : isDark
                                                      ? 'border-neutral-700 text-neutral-300'
                                                      : 'border-slate-200 text-slate-700 bg-white hover:bg-slate-50'
                                                }`}
                                                style={active ? { backgroundColor: accent } : undefined}
                                              >
                                                {active && <Check className="w-3 h-3" />}
                                                <span>{label}</span>
                                                {p.opt.extra_cents > 0 && (
                                                  <span className={`tabular-nums ${active ? 'opacity-90' : ''}`} style={active ? undefined : { color: accent }}>
                                                    +{formatBRL(p.opt.extra_cents)}
                                                  </span>
                                                )}
                                              </button>
                                            )
                                          })}
                                          </div>
                                        </div>
                                      )
                                    })}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        )
                      })()}

                      <div
                        className={`space-y-1.5 ${
                          (grp.kind === 'bebida' ||
                            (!grp.kind && /(bebida|refri|suco|drink)/i.test(grp.titulo))) &&
                          !useStepCounter &&
                          grp.options.length > 0
                            ? 'hidden'
                            : ''
                        }`}
                      >
                        {grp.options
                          .filter((opt) => !opt.prd_id || products.some((p) => p.prd_id === opt.prd_id))
                          .map((opt) => {
                          const qty = pickedMap[opt.nome] || 0
                          const optLimit = opt.max_qtd && opt.max_qtd > 0 ? opt.max_qtd : 0
                          const remainingGroup = Math.max(0, (grp.max_qtd || 0) - selectedTotal)
                          const remainingOpt =
                            optLimit > 0 ? Math.max(0, optLimit - qty) : remainingGroup
                          const maxAllowedAdd = Math.min(remainingGroup, remainingOpt)
                          const preferredStep =
                            optLimit > 0 && (optLimit < step || optLimit % step !== 0) ? 1 : step
                          // Se o saldo restante for menor que o passo (ex: 20 peças de 8 em 8 -> faltam 4),
                          // completa exatamente o restante no último clique para a conta sempre fechar!
                          const optStep =
                            maxAllowedAdd <= 0
                              ? 0
                              : maxAllowedAdd < preferredStep
                                ? maxAllowedAdd
                                : preferredStep
                          const removeStep =
                            qty <= 0
                              ? 0
                              : qty % preferredStep !== 0
                                ? qty % preferredStep
                                : Math.min(qty, preferredStep)
                          const optReachedMax = optLimit > 0 && qty >= optLimit
                          const canAddMore = maxAllowedAdd > 0
                          const canIncrement = optStep > 0 && canAddMore && !optReachedMax

                          if (useStepCounter) {
                            return (
                              <div
                                key={opt.nome}
                                className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border transition ${
                                  qty > 0
                                    ? isDark
                                      ? 'bg-neutral-800/80'
                                      : 'bg-rose-50/40'
                                    : isDark
                                      ? 'border-neutral-800'
                                      : 'border-slate-200'
                                }`}
                                style={qty > 0 ? { borderColor: accent } : undefined}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-bold truncate">{opt.nome}</span>
                                    {optLimit > 0 && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                                          qty >= optLimit
                                            ? 'bg-amber-100 text-amber-800'
                                            : 'bg-slate-100 text-slate-600'
                                        }`}
                                      >
                                        {qty >= optLimit
                                          ? `Limite (${optLimit}${unit ? ` ${unit}` : 'x'})`
                                          : `Máx. ${optLimit}${unit ? ` ${unit}` : 'x'}`}
                                      </span>
                                    )}
                                  </div>
                                  {opt.extra_cents > 0 && (
                                    <div
                                      className="text-[11px] font-extrabold tabular-nums"
                                      style={{ color: accent }}
                                    >
                                      +{formatBRL(opt.extra_cents)}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={qty <= 0}
                                    onClick={() =>
                                      setModalComboChoices((prev) => ({
                                        ...prev,
                                        [grp.id]: {
                                          ...(prev[grp.id] || {}),
                                          [opt.nome]: Math.max(0, qty - removeStep),
                                        },
                                      }))
                                    }
                                    className="w-7 h-7 rounded-lg border border-slate-200 dark:border-neutral-700 flex items-center justify-center disabled:opacity-35 cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="min-w-[2.4rem] text-center text-xs font-extrabold tabular-nums">
                                    {qty}
                                    {unit ? ` ${unitLabelForQty(qty)}` : ''}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!canIncrement}
                                    onClick={() => {
                                      if (!canIncrement) return
                                      setModalComboChoices((prev) => ({
                                        ...prev,
                                        [grp.id]: {
                                          ...(prev[grp.id] || {}),
                                          [opt.nome]: qty + optStep,
                                        },
                                      }))
                                    }}
                                    title={
                                      canIncrement && optStep < preferredStep
                                        ? `Completar últimas ${optStep} ${unitLabelForQty(optStep)}`
                                        : undefined
                                    }
                                    style={canIncrement ? { backgroundColor: accent } : undefined}
                                    className="w-7 h-7 rounded-lg text-white bg-slate-300 flex items-center justify-center disabled:opacity-40 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )
                          }

                          return (
                            <button
                              key={opt.nome}
                              type="button"
                              disabled={!isSingleRadio && qty === 0 && !canAddMore}
                              onClick={() => {
                                setModalComboChoices((prev) => {
                                  const cur = prev[grp.id] || {}
                                  if (isSingleRadio) {
                                    return {
                                      ...prev,
                                      [grp.id]: qty > 0 && grp.min_qtd === 0 ? {} : { [opt.nome]: 1 },
                                    }
                                  }
                                  if (qty > 0) {
                                    const copy = { ...cur }
                                    delete copy[opt.nome]
                                    return { ...prev, [grp.id]: copy }
                                  }
                                  if (selectedTotal >= grp.max_qtd) return prev
                                  return { ...prev, [grp.id]: { ...cur, [opt.nome]: 1 } }
                                })
                              }}
                              className={`w-full flex items-center justify-between gap-2 p-3 rounded-xl border text-left transition ${
                                qty > 0
                                  ? isDark
                                    ? 'bg-neutral-800/80'
                                    : 'bg-rose-50/40'
                                  : isDark
                                    ? 'border-neutral-800'
                                    : 'border-slate-200 hover:bg-slate-50'
                              } ${!isSingleRadio && qty === 0 && !canAddMore ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                              style={qty > 0 ? { borderColor: accent } : undefined}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-4 h-4 ${isSingleRadio ? 'rounded-full' : 'rounded-md'} border flex items-center justify-center shrink-0 ${
                                    qty > 0
                                      ? 'text-white border-transparent'
                                      : 'border-slate-300'
                                  }`}
                                  style={qty > 0 ? { backgroundColor: accent } : undefined}
                                >
                                  {qty > 0 && <Check className="w-3 h-3" />}
                                </span>
                                {grp.fraction_mode && qty > 0 && selectedCountOptions > 1 && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">
                                    1/{selectedCountOptions}
                                  </span>
                                )}
                                <span className="text-xs font-bold truncate">{opt.nome}</span>
                              </div>
                              {opt.extra_cents > 0 && (
                                <span
                                  className="text-xs font-extrabold tabular-nums shrink-0"
                                  style={{ color: accent }}
                                >
                                  +{formatBRL(opt.extra_cents)}
                                </span>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Observações
                  </label>
                  <textarea
                    rows={2}
                    value={modalObs}
                    onChange={(e) => setModalObs(e.target.value)}
                    placeholder="Ex: tirar cebola, gelo e limão..."
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${
                      isDark
                        ? 'bg-neutral-800 border-neutral-700 text-white placeholder:text-neutral-500'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
                </div>
              </div>

              <div
                className={`px-3.5 py-3 border-t flex items-center gap-2.5 shrink-0 ${
                  isDark ? 'border-neutral-800 bg-neutral-900' : 'border-slate-100 bg-white'
                }`}
              >
                {(() => {
                  const { extraCents, allRequiredMet } = getComboChoiceStats(modalCombo)
                  return (
                    <>
                      <div
                        className={`flex items-center border rounded-xl shrink-0 ${
                          isDark ? 'border-neutral-700' : 'border-slate-200'
                        }`}
                      >
                        <button
                          onClick={() => setModalQtd((q) => Math.max(1, q - 1))}
                          className={`p-2 cursor-pointer ${
                            isDark ? 'text-neutral-300' : 'text-slate-600'
                          }`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 font-extrabold text-xs sm:text-sm tabular-nums">
                          {modalQtd}
                        </span>
                        <button
                          onClick={() => setModalQtd((q) => q + 1)}
                          className={`p-2 cursor-pointer ${
                            isDark ? 'text-neutral-300' : 'text-slate-600'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        disabled={!allRequiredMet}
                        onClick={addComboToCart}
                        style={{ backgroundColor: accent }}
                        className={`min-w-0 flex-1 py-2.5 px-3.5 ${btnRadiusCls} hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed text-white font-extrabold text-xs sm:text-sm flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer transition`}
                      >
                        <span className="truncate">
                          {allRequiredMet ? 'Adicionar' : 'Faltam itens'}
                        </span>
                        <span className="tabular-nums shrink-0">
                          {formatBRL((modalCombo.preco_cents + extraCents) * modalQtd)}
                        </span>
                      </button>
                    </>
                  )
                })()}
              </div>
            </div>
          </div>
        )
      })()}

      {/* Product Modal */}
      {modalProduct && (() => {
        const modalImg =
          modalProduct.prd_img && modalProduct.prd_img.trim()
            ? modalProduct.prd_img.startsWith('http') ||
              modalProduct.prd_img.startsWith('/')
              ? modalProduct.prd_img
              : `/uploads/${modalProduct.prd_img}`
            : null
        return (
          <div
            className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setModalProduct(null)}
          >
            <div
              className={`relative w-full max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl ${
                isDark ? 'bg-neutral-900 text-white' : 'bg-white text-slate-900'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Botão fechar flutuante sempre visível */}
              <button
                onClick={() => setModalProduct(null)}
                aria-label="Fechar"
                className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-white/95 hover:bg-white text-slate-800 shadow-md border border-black/5 flex items-center justify-center cursor-pointer transition"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Área única com scroll suave (foto + título + opções) */}
              <div className="flex-1 overflow-y-auto">
                {modalImg && (
                  <div className="relative h-40 sm:h-48 w-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                    <img
                      src={modalImg}
                      alt={modalProduct.prd_descr}
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/35 to-transparent" />
                  </div>
                )}

                <div
                  className={`px-4 sm:px-5 pt-4 pb-3.5 border-b ${
                    !modalImg ? 'pr-12' : ''
                  } ${isDark ? 'border-neutral-800' : 'border-slate-100'}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3
                        className={`text-base sm:text-lg font-extrabold leading-snug ${
                          isDark ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {modalProduct.prd_descr}
                      </h3>
                      {modalProduct.prd_obs && (
                        <p
                          className={`text-xs mt-1 leading-relaxed ${
                            isDark ? 'text-neutral-400' : 'text-slate-500'
                          }`}
                        >
                          {modalProduct.prd_obs}
                        </p>
                      )}
                    </div>
                    {(modalProduct.prd_preco_promo || 0) > 0 &&
                    (modalProduct.prd_preco_promo || 0) < modalProduct.prd_preco ? (
                      <div className="text-right shrink-0">
                        <div className="flex items-center justify-end gap-1">
                          <span className="text-[11px] line-through text-slate-400 tabular-nums whitespace-nowrap">
                            {formatBRL(modalProduct.prd_preco)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-extrabold whitespace-nowrap">
                            -{Math.round(((modalProduct.prd_preco - (modalProduct.prd_preco_promo || 0)) / modalProduct.prd_preco) * 100)}%
                          </span>
                        </div>
                        <div className="text-base font-extrabold text-emerald-600 tabular-nums whitespace-nowrap">
                          {formatBRL(modalProduct.prd_preco_promo!)}
                        </div>
                      </div>
                    ) : (
                      <span
                        className="text-base font-extrabold tabular-nums shrink-0 whitespace-nowrap"
                        style={{ color: accent }}
                      >
                        {formatBRL(modalProduct.prd_preco)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                {/* Pizza: Escolha de múltiplos sabores (Meio a Meio) */}
                {modalProduct.tipo_produto === 'pizza' && (modalProduct.max_sabores || 1) > 1 && (() => {
                  const maxExtra = (modalProduct.max_sabores || 2) - 1
                  const sameCatFlavors = products.filter(
                    (x) =>
                      x.prd_categoria === modalProduct.prd_categoria &&
                      x.prd_id !== modalProduct.prd_id,
                  )
                  return (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-amber-600">
                          🍕 Adicionar outro sabor (até {modalProduct.max_sabores} sabores)
                        </div>
                        <span className="text-[10px] font-bold text-slate-400">
                          {modalProduct.regra_preco_sabores === 'media'
                            ? 'Preço pela média'
                            : 'Preço pelo maior sabor'}
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {sameCatFlavors.map((fl) => {
                          const picked = modalFlavorIds.includes(fl.prd_id)
                          const disabled = !picked && modalFlavorIds.length >= maxExtra
                          return (
                            <label
                              key={fl.prd_id}
                              className={`flex items-center justify-between p-2.5 rounded-xl border transition ${
                                picked
                                  ? 'border-amber-500 bg-amber-50/70 text-slate-900'
                                  : isDark
                                    ? 'border-neutral-800 text-neutral-200'
                                    : 'border-slate-200 text-slate-800'
                              } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={picked}
                                  disabled={disabled}
                                  style={{ accentColor: accent }}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      if (modalFlavorIds.length < maxExtra) {
                                        setModalFlavorIds((prev) => [...prev, fl.prd_id])
                                      }
                                    } else {
                                      setModalFlavorIds((prev) =>
                                        prev.filter((id) => id !== fl.prd_id),
                                      )
                                    }
                                  }}
                                />
                                <span className="text-xs font-bold truncate">{fl.prd_descr}</span>
                              </div>
                              <span className="text-xs font-extrabold tabular-nums shrink-0">
                                {formatBRL(getProductEffectivePrice(fl))}
                              </span>
                            </label>
                          )
                        })}
                        {sameCatFlavors.length === 0 && (
                          <p className="text-xs text-slate-400">
                            Cadastre mais sabores na mesma categoria para montar meio a meio.
                          </p>
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* Hambúrguer / Carnes: Ponto da Carne */}
                {modalProduct.exige_ponto_carne === 1 && (
                  <div className="space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-rose-600">
                      🥩 Ponto da Carne *
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {['Mal passado', 'Ao ponto', 'Bem passado'].map((pt) => (
                        <button
                          key={pt}
                          type="button"
                          onClick={() => setModalMeatPoint(pt)}
                          className={`py-2.5 px-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                            modalMeatPoint === pt
                              ? 'bg-slate-900 text-white border-slate-900'
                              : isDark
                                ? 'border-neutral-700 text-neutral-300'
                                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {pt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Opções exclusivas por tipo de comida (Massa/Pão/Temperatura + Bordas/Acompanhamentos com limite) */}
                {(() => {
                  let singleOpts: string[] = []
                  let quickOpts: string[] = []
                  let maxQuick = 0
                  try {
                    const parsed = modalProduct.config_json
                      ? JSON.parse(modalProduct.config_json)
                      : {}
                    if (Array.isArray(parsed.single_options)) {
                      singleOpts = normalizeSingleOptions(
                        parsed.single_options,
                        modalProduct.prd_descr,
                        modalProduct.tipo_produto === 'bebida',
                      )
                    }
                    if (Array.isArray(parsed.quick_options)) quickOpts = parsed.quick_options
                    maxQuick = Number(parsed.max_quick_options) || 0
                  } catch {
                    singleOpts = []
                    quickOpts = []
                    maxQuick = 0
                  }

                  const modalVariants = getProductSizeVariants(modalProduct)
                  const drinkSizeList =
                    modalVariants.length > 0
                      ? modalVariants.map((v) => v.label)
                      : (modalProduct.tipo_produto === 'bebida' ||
                            modalProduct.tipo_produto === 'acai' ||
                            modalProduct.tipo_produto === 'sorvete' ||
                            modalProduct.tipo_produto === 'prato' ||
                            (modalProduct.tipo_produto === 'sushi' && (modalProduct.qtd_step || 1) <= 1)) &&
                          modalProduct.unidade_label
                        ? modalProduct.unidade_label
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                        : []

                  const isDrinkVersionList =
                    modalProduct.tipo_produto === 'bebida' &&
                    singleOpts.length > 0 &&
                    singleOpts.every(isDrinkVersionLabel)

                  const singleTitle =
                    modalProduct.tipo_produto === 'pizza'
                      ? '🍕 Tipo de Massa'
                      : modalProduct.tipo_produto === 'burger'
                        ? '🍞 Tipo de Pão'
                        : modalProduct.tipo_produto === 'bebida'
                          ? `🥤 ${drinkSizeList.length > 1 ? '2º ' : ''}${isDrinkVersionList ? 'Escolha a Versão' : 'Escolha o Sabor'}`
                          : modalProduct.tipo_produto === 'acai'
                            ? (modalProduct.max_sabores || 1) > 1
                              ? `🍧 ${drinkSizeList.length > 1 ? '2º ' : ''}Escolha até ${modalProduct.max_sabores} Bases / Cremes`
                              : `🍧 ${drinkSizeList.length > 1 ? '2º ' : ''}Escolha a Base / Creme`
                            : modalProduct.tipo_produto === 'sorvete'
                              ? `🍨 ${drinkSizeList.length > 1 ? '2º ' : ''}Escolha até ${modalProduct.max_sabores || 2} Sabor(es)`
                              : modalProduct.tipo_produto === 'prato'
                                ? `🥩 ${drinkSizeList.length > 1 ? '2º ' : ''}Escolha a Proteína / Carne`
                                : 'Escolha 1 opção'

                  const quickTitle =
                    modalProduct.tipo_produto === 'pizza'
                      ? '🧀 Borda'
                      : modalProduct.tipo_produto === 'sushi'
                        ? '🥢 Molhos, Hashi & Preferências'
                        : modalProduct.tipo_produto === 'burger'
                          ? '🍔 Personalizações'
                          : modalProduct.tipo_produto === 'acai'
                            ? '🍓 3º Acompanhamentos & Frutas'
                            : modalProduct.tipo_produto === 'sorvete'
                              ? '🍫 3º Caldas & Coberturas'
                              : modalProduct.tipo_produto === 'prato'
                                ? `🥗 ${drinkSizeList.length > 1 || singleOpts.length > 0 ? 'Guarnições / Acompanhamentos' : 'Guarnições'}`
                                : modalProduct.tipo_produto === 'bebida'
                                  ? '🧊 Como servir'
                                  : 'Opções Rápidas'

                  return (
                    <>
                      {/* 1º Escolha o Tamanho (com preço de cada tamanho quando configurado!) */}
                      {drinkSizeList.length > 1 && (() => {
                        const variants = getProductSizeVariants(modalProduct)
                        return (
                          <div className="space-y-2">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                              📏 1º Escolha o Tamanho
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {drinkSizeList.map((sz) => {
                                const active = modalSizeOpt === sz
                                const vPrice = variants.find((v) => v.label === sz)?.price_cents
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => setModalSizeOpt(sz)}
                                    className={`px-3 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                                      active
                                        ? 'text-white border-transparent'
                                        : isDark
                                          ? 'border-neutral-700 text-neutral-300'
                                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                    }`}
                                    style={active ? { backgroundColor: accent } : undefined}
                                  >
                                    <span>{sz}</span>
                                    {vPrice && vPrice > 0 && (
                                      <span className={`tabular-nums ${active ? 'opacity-90' : 'text-slate-400'}`}>
                                        · {formatBRL(vPrice)}
                                      </span>
                                    )}
                                  </button>
                                )
                              })}
                            </div>
                          </div>
                        )
                      })()}

                      {/* Badge informativo do segmento (Tamanho único / Passo Sushi) */}
                      {((modalProduct.unidade_label && drinkSizeList.length <= 1) ||
                        (modalProduct.qtd_step || 1) > 1) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {modalProduct.unidade_label && (
                            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-extrabold">
                              {modalProduct.tipo_produto === 'pizza'
                                ? `🍕 ${modalProduct.unidade_label}`
                                : modalProduct.tipo_produto === 'acai'
                                  ? `🍧 ${modalProduct.unidade_label}`
                                  : modalProduct.tipo_produto === 'bebida'
                                    ? `🥤 ${modalProduct.unidade_label}`
                                    : modalProduct.unidade_label}
                            </span>
                          )}
                          {(modalProduct.qtd_step || 1) > 1 && (
                            <span className="px-2.5 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[11px] font-extrabold">
                              🍣 Pedido de {modalProduct.qtd_step} em {modalProduct.qtd_step}{' '}
                              {modalProduct.unidade_label || 'peças'}
                            </span>
                          )}
                        </div>
                      )}

                      {singleOpts.length > 0 &&
                      (modalProduct.tipo_produto === 'sorvete' ||
                        (modalProduct.tipo_produto === 'acai' &&
                          (modalProduct.max_sabores || 1) > 1)) ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                              {singleTitle}
                            </div>
                            <span
                              className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                                modalProduct.tipo_produto === 'acai'
                                  ? 'bg-purple-50 text-purple-700'
                                  : 'bg-pink-50 text-pink-700'
                              }`}
                            >
                              {modalIceCreamFlavors.length}/{modalProduct.max_sabores || 2}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {singleOpts.map((opt) => {
                              const maxFl = Math.max(1, modalProduct.max_sabores || 2)
                              const active = modalIceCreamFlavors.includes(opt)
                              const limitHit = !active && modalIceCreamFlavors.length >= maxFl
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={limitHit}
                                  onClick={() =>
                                    setModalIceCreamFlavors((prev) =>
                                      prev.includes(opt)
                                        ? prev.filter((x) => x !== opt)
                                        : prev.length >= maxFl
                                          ? prev
                                          : [...prev, opt],
                                    )
                                  }
                                  className={`px-3 py-2 rounded-xl text-xs font-extrabold border transition ${
                                    active
                                      ? 'text-white border-transparent cursor-pointer'
                                      : limitHit
                                        ? 'border-slate-200 text-slate-400 opacity-45 cursor-not-allowed'
                                        : isDark
                                          ? 'border-neutral-700 text-neutral-300 cursor-pointer'
                                          : 'border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer'
                                  }`}
                                  style={active ? { backgroundColor: accent } : undefined}
                                >
                                  {active ? '✓ ' : ''}
                                  {opt}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ) : singleOpts.length > 0 ? (
                        <div className="space-y-2">
                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                            {singleTitle}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {singleOpts.map((opt) => {
                              const active = modalSingleOpt === opt
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => setModalSingleOpt(opt)}
                                  className={`px-3 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                                    active
                                      ? 'text-white border-transparent'
                                      : isDark
                                        ? 'border-neutral-700 text-neutral-300'
                                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                  }`}
                                  style={active ? { backgroundColor: accent } : undefined}
                                >
                                  {opt}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ) : null}

                      {quickOpts.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                              {quickTitle}
                            </div>
                            {maxQuick > 0 && (
                              <span
                                className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                                  modalQuickOpts.length >= maxQuick
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {modalQuickOpts.length}/{maxQuick} grátis
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {quickOpts.map((opt) => {
                              const active = modalQuickOpts.includes(opt)
                              const limitReached =
                                maxQuick > 0 && !active && modalQuickOpts.length >= maxQuick
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  disabled={limitReached}
                                  onClick={() =>
                                    setModalQuickOpts((prev) =>
                                      prev.includes(opt)
                                        ? prev.filter((x) => x !== opt)
                                        : maxQuick > 0 && prev.length >= maxQuick
                                          ? prev
                                          : [...prev, opt],
                                    )
                                  }
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                                    active
                                      ? 'text-white border-transparent cursor-pointer'
                                      : limitReached
                                        ? 'border-slate-200 text-slate-400 opacity-45 cursor-not-allowed'
                                        : isDark
                                          ? 'border-neutral-700 text-neutral-300 cursor-pointer'
                                          : 'border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer'
                                  }`}
                                  style={active ? { backgroundColor: accent } : undefined}
                                >
                                  {active ? '✓ ' : ''}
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
                  <div key={grp.grp_id}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {grp.grp_titulo}
                      </span>
                      {grp.min_qtd > 0 && (
                        <span
                          className="text-[10px] font-extrabold px-2 py-0.5 rounded-full text-white"
                          style={{ backgroundColor: accent }}
                        >
                          Mín. {grp.min_qtd}
                        </span>
                      )}
                    </div>
                    <div className="space-y-2">
                      {grp.addons.map((a) => {
                        const checked = modalAddons.includes(a.adc_id)
                        return (
                          <label
                            key={`${grp.grp_id}-${a.adc_id}`}
                            className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                              checked
                                ? isDark
                                  ? 'bg-neutral-800/80'
                                  : 'bg-rose-50/40'
                                : isDark
                                  ? 'border-neutral-800'
                                  : 'border-slate-200'
                            }`}
                            style={checked ? { borderColor: accent } : undefined}
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                style={{ accentColor: accent }}
                                onChange={(e) =>
                                  setModalAddons((prev) =>
                                    e.target.checked
                                      ? prev.includes(a.adc_id)
                                        ? prev
                                        : [...prev, a.adc_id]
                                      : prev.filter((id) => id !== a.adc_id),
                                  )
                                }
                              />
                              <span
                                className={`text-sm font-medium ${
                                  isDark ? 'text-neutral-100' : 'text-slate-800'
                                }`}
                              >
                                {a.adc_descr}
                              </span>
                            </div>
                            <span
                              className="text-xs font-bold tabular-nums"
                              style={{ color: accent }}
                            >
                              {a.adc_valor > 0 ? `+${formatBRL(a.adc_valor)}` : 'Grátis'}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                ))}

                {modalProduct.addons.length > 0 && (
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Adicionais (opcional)
                    </div>
                    <div className="space-y-2">
                      {modalProduct.addons.map((a) => {
                        const checked = modalAddons.includes(a.adc_id)
                        return (
                          <label
                            key={a.adc_id}
                            className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition ${
                              checked
                                ? isDark
                                  ? 'bg-neutral-800/80'
                                  : 'bg-rose-50/40'
                                : isDark
                                  ? 'border-neutral-800'
                                  : 'border-slate-200'
                            }`}
                            style={checked ? { borderColor: accent } : undefined}
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                style={{ accentColor: accent }}
                                onChange={(e) =>
                                  setModalAddons((prev) =>
                                    e.target.checked
                                      ? [...prev, a.adc_id]
                                      : prev.filter((id) => id !== a.adc_id),
                                  )
                                }
                              />
                              <span
                                className={`text-sm font-medium ${
                                  isDark ? 'text-neutral-100' : 'text-slate-800'
                                }`}
                              >
                                {a.adc_descr}
                              </span>
                            </div>
                            <span
                              className="text-xs font-bold tabular-nums"
                              style={{ color: accent }}
                            >
                              +{formatBRL(a.adc_valor)}
                            </span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Observações
                  </label>
                  <textarea
                    rows={2}
                    value={modalObs}
                    onChange={(e) => setModalObs(e.target.value)}
                    placeholder={
                      modalProduct.tipo_produto === 'sorvete'
                        ? 'Ex: mandar colherinha, calda à parte...'
                        : modalProduct.tipo_produto === 'acai'
                          ? 'Ex: leite condensado por cima, sem banana...'
                          : modalProduct.tipo_produto === 'pizza'
                            ? 'Ex: bem assada, sem cebola, cortar em 8 fatias...'
                            : modalProduct.tipo_produto === 'sushi'
                              ? 'Ex: mandar hashi, shoyu e gengibre...'
                              : modalProduct.tipo_produto === 'bebida'
                                ? 'Ex: bem gelada, com gelo e limão...'
                                : modalProduct.tipo_produto === 'prato'
                                  ? 'Ex: sem feijão, mandar talher descartável...'
                                  : 'Ex: sem cebola, molho à parte...'
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm outline-none ${
                      isDark
                        ? 'bg-neutral-800 border-neutral-700 text-white placeholder:text-neutral-500'
                        : 'bg-white border-slate-200 text-slate-900'
                    }`}
                  />
                </div>
                </div>
              </div>

              <div
                className={`px-3.5 py-3 border-t flex items-center gap-2.5 shrink-0 ${
                  isDark ? 'border-neutral-800 bg-neutral-900' : 'border-slate-100 bg-white'
                }`}
              >
                {(() => {
                  const step = Math.max(1, modalProduct.qtd_step || 1)
                  const minQ = Math.max(step, modalProduct.qtd_min || step)
                  const unitCents = computeModalUnitCents(modalProduct)
                  const allModalAddons = [
                    ...modalProduct.addons,
                    ...(modalProduct.groups || []).flatMap((g) => g.addons),
                  ]
                  const seenAdd = new Set<number>()
                  const addonsSum = allModalAddons
                    .filter((a) => {
                      if (!modalAddons.includes(a.adc_id) || seenAdd.has(a.adc_id)) return false
                      seenAdd.add(a.adc_id)
                      return true
                    })
                    .reduce((s, a) => s + a.adc_valor, 0)
                  return (
                    <>
                      <div
                        className={`flex items-center border rounded-xl shrink-0 ${
                          isDark ? 'border-neutral-700' : 'border-slate-200'
                        }`}
                      >
                        <button
                          onClick={() => setModalQtd((q) => Math.max(minQ, q - step))}
                          className={`p-2 cursor-pointer ${
                            isDark ? 'text-neutral-300' : 'text-slate-600'
                          }`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 font-extrabold text-xs sm:text-sm tabular-nums whitespace-nowrap">
                          {modalQtd}
                          {step > 1 && modalProduct.unidade_label
                            ? ` ${modalProduct.unidade_label}`
                            : ''}
                        </span>
                        <button
                          onClick={() => setModalQtd((q) => q + step)}
                          className={`p-2 cursor-pointer ${
                            isDark ? 'text-neutral-300' : 'text-slate-600'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <button
                        onClick={addToCart}
                        style={{ backgroundColor: accent }}
                        className={`min-w-0 flex-1 py-2.5 px-3.5 ${btnRadiusCls} hover:opacity-95 text-white font-extrabold text-xs sm:text-sm flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer transition`}
                      >
                        <span className="truncate">{getProductActionLabel(modalProduct)}</span>
                        <span className="tabular-nums shrink-0">
                          {formatBRL((unitCents + addonsSum) * modalQtd)}
                        </span>
                      </button>
                    </>
                  )
                })()}
              </div>
            </div>
          </div>
        )
      })()}

      {/* Cart & Checkout Drawer — Fluxo Guiado em Etapas */}
      {cartOpen && (() => {
        const wizardSteps = isMesaMode
          ? [
              { id: 1 as const, label: 'Sacola', icon: ShoppingBag },
              { id: 2 as const, label: 'Dados', icon: User },
              { id: 4 as const, label: 'Revisar', icon: ShieldCheck },
            ]
          : [
              { id: 1 as const, label: 'Sacola', icon: ShoppingBag },
              { id: 2 as const, label: deliveryType === 'balcao' ? 'Retirada' : 'Entrega', icon: MapPin },
              { id: 3 as const, label: 'Pagar', icon: CreditCard },
              { id: 4 as const, label: 'Revisar', icon: ShieldCheck },
            ]

        const activeStepIdx = Math.max(
          0,
          wizardSteps.findIndex((s) => s.id === checkoutStep),
        )
        const progressPct =
          wizardSteps.length <= 1 ? 100 : Math.round((activeStepIdx / (wizardSteps.length - 1)) * 100)

        const minOrderValueCents = !isMesaMode ? store.pedido_minimo_valor_cents || 0 : 0
        const minOrderQty = !isMesaMode ? store.pedido_minimo_qtd || 0 : 0
        const missingMinValueCents = Math.max(0, minOrderValueCents - subtotalCents)
        const missingMinQty = Math.max(0, minOrderQty - totalItems)

        const validateAndNext = async () => {
          setCheckoutError('')
          if (checkoutStep === 1) {
            if (cart.length === 0) {
              setCheckoutError('Adicione pelo menos 1 item na sacola para continuar.')
              return
            }
            if (missingMinValueCents > 0) {
              setCheckoutError(
                `Pedido mínimo de ${formatBRL(minOrderValueCents)}. Adicione mais ${formatBRL(missingMinValueCents)} para continuar.`,
              )
              return
            }
            if (missingMinQty > 0) {
              setCheckoutError(
                `Quantidade mínima de ${minOrderQty} ${minOrderQty === 1 ? 'item' : 'itens'}. Adicione mais ${missingMinQty} para continuar.`,
              )
              return
            }
            setCheckoutStep(2)
            return
          }
          if (checkoutStep === 2) {
            if (!customerName.trim()) {
              setCheckoutError('Digite seu nome completo para continuar.')
              return
            }
            if (!isMesaMode && !isVendedorMode && customerPhone.replace(/\D/g, '').length < 10) {
              setCheckoutError('Informe um número de WhatsApp válido com DDD.')
              return
            }
            if (!isMesaMode && deliveryType === 'entrega') {
              if (activeFreightMode === 'bairro' && neighborhoods.length > 0 && !bairroId) {
                setCheckoutError('Selecione o seu bairro para calcular a taxa de entrega.')
                return
              }
              if (!endereco.trim() || !numero.trim()) {
                setCheckoutError('Informe a Rua/Avenida e o Número do endereço de entrega.')
                return
              }
              if (!pontoReferencia.trim()) {
                setCheckoutError('Informe um Ponto de Referência obrigatório (ex: em frente à padaria, portão preto).')
                return
              }
              const needsGeoFreight =
                activeFreightMode === 'areas' ||
                activeFreightMode === 'faixas_km' ||
                activeFreightMode === 'distancia'
              if (needsGeoFreight) {
                if (resolvedDistKm === null) {
                  // Calcula o frete automaticamente ao clicar em "Ir para Pagamento"!
                  const calc = await locateCustomerAddress()
                  if (!calc.ok) {
                    setCheckoutError(
                      calc.outOfRange
                        ? 'Seu endereço está fora da área de entrega atendida pela loja.'
                        : 'Não encontramos esse endereço no mapa. Informe o CEP ou clique em "Usar minha localização (GPS)".',
                    )
                    return
                  }
                } else if (outOfRange) {
                  setCheckoutError('Este endereço está fora da área de entrega atendida pela loja.')
                  return
                }
              }
            }
            if (!isMesaMode && deliveryType === 'balcao') {
              if (!pickupPersonName.trim() || pickupPersonPhone.replace(/\D/g, '').length < 10) {
                setCheckoutError('Informe o nome e o telefone de quem vai retirar o pedido no balcão.')
                return
              }
            }
            if (!isMesaMode && store.enable_agendamento && scheduleMode === 'agendar') {
              if (!scheduleDate || !scheduleTime) {
                setCheckoutError('Escolha a data e o horário desejados para o agendamento.')
                return
              }
            }
            setCheckoutStep(isMesaMode ? 4 : 3)
            return
          }
          if (checkoutStep === 3) {
            setCheckoutStep(4)
          }
        }

        const goPrevStep = () => {
          setCheckoutError('')
          if (checkoutStep === 4) {
            setCheckoutStep(isMesaMode ? 2 : 3)
          } else if (checkoutStep === 3) {
            setCheckoutStep(2)
          } else if (checkoutStep === 2) {
            setCheckoutStep(1)
          }
        }

        const paymentLabelMap: Record<string, string> = {
          pix_online: '⚡ PIX Online (aprovação automática)',
          cartao_online: '💳 Cartão Online',
          pix: '⚡ PIX',
          picpay: '💚 PicPay',
          credito: '💳 Cartão de Crédito',
          debito: '💳 Cartão de Débito',
          dinheiro: '💵 Dinheiro',
          vale_refeicao: '🍽️ Vale Refeição',
          vale_alimentacao: '🛒 Vale Alimentação',
        }

        return (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end">
          <div className="bg-slate-50 w-full max-w-md h-full flex flex-col overflow-hidden shadow-2xl">
            {/* Cabeçalho fixo com Stepper visual limpo */}
            <div className="bg-white border-b border-slate-200/80 px-5 pt-4 pb-3.5 space-y-3 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {checkoutStep > 1 && (
                    <button
                      type="button"
                      onClick={goPrevStep}
                      className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer transition shrink-0"
                      title="Voltar etapa"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  )}
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-orange-600">
                      Etapa {activeStepIdx + 1} de {wizardSteps.length}
                    </div>
                    <h2 className="text-base font-black text-slate-900 leading-tight truncate">
                      {checkoutStep === 1
                        ? 'Sua Sacola'
                        : checkoutStep === 2
                          ? isMesaMode
                            ? 'Identificação na Mesa'
                            : 'Dados e Recebimento'
                          : checkoutStep === 3
                            ? 'Como deseja pagar?'
                            : 'Revise e Confirme'}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="w-8 h-8 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 flex items-center justify-center cursor-pointer transition shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Barra de Etapas Clicáveis */}
              <div className="space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-orange-500 to-rose-500 transition-all duration-300"
                    style={{ width: `${Math.max(12, progressPct)}%` }}
                  />
                </div>
                <div className={`grid gap-1 ${wizardSteps.length === 3 ? 'grid-cols-3' : 'grid-cols-4'}`}>
                  {wizardSteps.map((st, idx) => {
                    const StIcon = st.icon
                    const isDone = idx < activeStepIdx
                    const isCurr = idx === activeStepIdx
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={idx > activeStepIdx}
                        onClick={() => {
                          if (idx < activeStepIdx) {
                            setCheckoutError('')
                            setCheckoutStep(st.id)
                          }
                        }}
                        className={`py-1.5 px-1 rounded-xl flex items-center justify-center gap-1 text-[10.5px] font-extrabold transition ${
                          isCurr
                            ? 'bg-orange-50 text-orange-700 border border-orange-200'
                            : isDone
                              ? 'bg-emerald-50/70 text-emerald-700 cursor-pointer hover:bg-emerald-100/70'
                              : 'text-slate-400 cursor-default'
                        }`}
                      >
                        {isDone ? (
                          <Check className="w-3 h-3 stroke-[3]" />
                        ) : (
                          <StIcon className="w-3 h-3" />
                        )}
                        <span className="truncate">{st.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Botão grande no topo para voltar ao cardápio e adicionar mais itens a qualquer momento */}
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="w-full py-3 px-4 rounded-2xl border-2 border-orange-500 bg-gradient-to-r from-orange-50 via-amber-50 to-rose-50 hover:from-orange-100 hover:to-rose-100 text-orange-700 font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs cursor-pointer transition active:scale-[0.99]"
                >
                  <span className="w-6 h-6 rounded-full bg-gradient-to-r from-orange-500 to-rose-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
                    <Plus className="w-4 h-4 stroke-[3]" />
                  </span>
                  <span>Adicionar mais itens ao pedido</span>
                </button>
              )}
            </div>

            <form
              id="fortal-checkout-form"
              onSubmit={(e) => {
                if (checkoutStep !== 4) {
                  e.preventDefault()
                  validateAndNext()
                  return
                }
                handleCheckout(e)
              }}
              className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4"
            >
              {/* ================= ETAPA 1: SACOLA + CUPOM + FIDELIDADE ================= */}
              {checkoutStep === 1 && (
                <div className="space-y-4">
                  {cart.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                        <ShoppingBag className="w-6 h-6" />
                      </div>
                      <div className="text-sm font-extrabold text-slate-800">Sua sacola está vazia</div>
                      <button
                        type="button"
                        onClick={() => setCartOpen(false)}
                        className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold cursor-pointer"
                      >
                        Voltar ao cardápio
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2.5 shadow-2xs">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                            Itens na sacola ({cart.reduce((s, i) => s + i.qtd, 0)})
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {cart.map((item) => {
                            const addonsSum = item.addons.reduce((s, a) => s + a.adc_valor, 0)
                            const itemStep = Math.max(1, item.qtdStep || 1)
                            return (
                              <div
                                key={item.key}
                                className="py-2.5 first:pt-1 last:pb-0 flex items-start justify-between gap-3"
                              >
                                <div className="text-sm min-w-0 flex-1 space-y-1">
                                  <div className="font-extrabold text-slate-900 leading-snug">
                                    {item.unidadeLabel
                                      ? `${item.qtd} ${item.unidadeLabel} · ${item.name}`
                                      : `${item.qtd}x ${item.name}`}
                                  </div>
                                  {item.addons.length > 0 && (
                                    <div className="flex flex-wrap gap-1">
                                      {item.addons.map((a) => (
                                        <span
                                          key={a.adc_id}
                                          className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold"
                                        >
                                          + {a.adc_descr}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {item.obs && (
                                    <div className="space-y-1 pt-0.5">
                                      {item.obs
                                        .split(/\s*\|\s*/)
                                        .map((seg) => seg.trim())
                                        .filter(Boolean)
                                        .map((seg, sIdx) => {
                                          const colonIdx = seg.indexOf(':')
                                          if (colonIdx > 0 && colonIdx < 48) {
                                            const lbl = seg.slice(0, colonIdx).trim()
                                            const val = seg.slice(colonIdx + 1).trim()
                                            return (
                                              <div
                                                key={sIdx}
                                                className="text-[11px] leading-snug bg-orange-50/70 border border-orange-100 rounded-lg px-2 py-1 text-slate-700"
                                              >
                                                <span className="font-extrabold text-orange-800">{lbl}:</span>{' '}
                                                <span className="font-semibold">{val}</span>
                                              </div>
                                            )
                                          }
                                          return (
                                            <div key={sIdx} className="text-[11px] text-amber-800 italic">
                                              Obs: {seg}
                                            </div>
                                          )
                                        })}
                                    </div>
                                  )}
                                </div>
                                <div className="text-right shrink-0 space-y-1">
                                  <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                                    {formatBRL((item.unitCents + addonsSum) * item.qtd)}
                                  </div>
                                  <div className="inline-flex items-center gap-1.5 bg-slate-100 rounded-lg px-1.5 py-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCart((prev) =>
                                          prev
                                            .map((x) =>
                                              x.key === item.key
                                                ? { ...x, qtd: x.qtd - itemStep }
                                                : x,
                                            )
                                            .filter((x) => x.qtd > 0),
                                        )
                                      }
                                      className="w-5 h-5 rounded bg-white text-slate-700 hover:text-rose-600 flex items-center justify-center cursor-pointer shadow-2xs"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="text-xs font-extrabold tabular-nums min-w-[16px] text-center">
                                      {item.qtd}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCart((prev) =>
                                          prev.map((x) =>
                                            x.key === item.key
                                              ? { ...x, qtd: x.qtd + itemStep }
                                              : x,
                                          ),
                                        )
                                      }
                                      className="w-5 h-5 rounded bg-white text-slate-700 hover:text-emerald-600 flex items-center justify-center cursor-pointer shadow-2xs"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>

                      {/* Barra de Progresso de Brinde Promocional */}
                      {(() => {
                        const activeGifts = (data?.gifts || []).filter((g) => g.ativo)
                        if (activeGifts.length === 0) return null
                        const unlocked = activeGifts
                          .filter((g) => subtotalCents >= g.valor_minimo_cents)
                          .sort((a, b) => b.valor_minimo_cents - a.valor_minimo_cents)[0]
                        const nextGift = activeGifts
                          .filter((g) => subtotalCents < g.valor_minimo_cents)
                          .sort((a, b) => a.valor_minimo_cents - b.valor_minimo_cents)[0]
                        const targetGift = nextGift || unlocked
                        if (!targetGift) return null
                        const pct =
                          targetGift.valor_minimo_cents <= 0
                            ? 100
                            : Math.min(100, Math.round((subtotalCents / targetGift.valor_minimo_cents) * 100))
                        const missing = Math.max(0, targetGift.valor_minimo_cents - subtotalCents)

                        return (
                          <div
                            className={`p-3.5 rounded-2xl border space-y-2 ${
                              unlocked && !nextGift
                                ? 'bg-gradient-to-r from-emerald-50 to-teal-50/70 border-emerald-200'
                                : 'bg-gradient-to-r from-pink-50 to-rose-50/60 border-pink-200'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 text-white shadow-2xs ${
                                  unlocked && !nextGift ? 'bg-emerald-600' : 'bg-rose-500'
                                }`}
                              >
                                <Gift className="w-4 h-4" />
                              </div>
                              <div className="text-xs leading-snug">
                                {unlocked ? (
                                  <div className="font-extrabold text-emerald-900">
                                    🎉 Brinde liberado: <b>🎁 {unlocked.nome} GRÁTIS</b>!
                                  </div>
                                ) : null}
                                {nextGift && (
                                  <div className="font-bold text-rose-900">
                                    Faltam <b>{formatBRL(missing)}</b> para ganhar{' '}
                                    <b>🎁 {nextGift.nome} GRÁTIS</b>!
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="h-2 w-full rounded-full bg-white/80 overflow-hidden border border-black/5">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${
                                  unlocked && !nextGift
                                    ? 'bg-emerald-500'
                                    : 'bg-gradient-to-r from-pink-500 to-rose-500'
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        )
                      })()}

                      {/* Cupom de desconto */}
                      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 space-y-2 shadow-2xs">
                        <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <Ticket className="w-3.5 h-3.5 text-orange-500" />
                          Cupom de Desconto
                        </div>
                        <div className="flex gap-2">
                          <input
                            value={couponInput}
                            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                            placeholder="Ex: BEMVINDO10"
                            className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm uppercase font-mono outline-none focus:border-orange-400"
                          />
                          <button
                            type="button"
                            disabled={!couponInput.trim() || validateCouponMut.isPending}
                            onClick={() => validateCouponMut.mutate()}
                            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Aplicar
                          </button>
                        </div>
                        {!appliedCoupon && (data.coupons || []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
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
                                    setCouponError('')
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-[11px] font-extrabold text-orange-800 cursor-pointer transition"
                                >
                                  🎟️ {c.cupom_codigo} ({pct}% OFF)
                                </button>
                              )
                            })}
                          </div>
                        )}
                        {appliedCoupon && (
                          <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-2 rounded-xl font-semibold">
                            <span>
                              Cupom {appliedCoupon.cupom} ({(appliedCoupon.percent_bps / 100).toFixed(2)}% OFF) aplicado!
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setAppliedCoupon(null)
                                setCouponInput('')
                              }}
                              className="text-rose-600 hover:underline cursor-pointer"
                            >
                              remover
                            </button>
                          </div>
                        )}
                        {couponError && (
                          <div className="text-xs text-rose-600 font-semibold">{couponError}</div>
                        )}
                      </div>

                      {/* Requisitos Mínimos de Pedido (Valor mínimo / Qtd mínima) */}
                      {(missingMinValueCents > 0 || missingMinQty > 0) && (
                        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
                          <div className="font-extrabold">⚠️ Requisito mínimo de pedido</div>
                          {missingMinValueCents > 0 && (
                            <div>
                              Valor mínimo: <b>{formatBRL(minOrderValueCents)}</b> — faltam{' '}
                              <b className="text-rose-700">{formatBRL(missingMinValueCents)}</b> para liberar.
                            </div>
                          )}
                          {missingMinQty > 0 && (
                            <div>
                              Quantidade mínima: <b>{minOrderQty} itens</b> — adicione mais{' '}
                              <b className="text-rose-700">{missingMinQty}</b>.
                            </div>
                          )}
                        </div>
                      )}

                      {/* Cartão Fidelidade (Carimbos ou Pontos & Resgate Automático) */}
                      {loyaltyCfg?.ativo && (() => {
                        const isStamps = loyaltyCfg.modo === 'carimbos'
                        const goal = Math.max(1, loyaltyCfg.pontos_min_resgate || (isStamps ? 10 : 100))
                        const pct = Math.min(100, Math.round((customerPoints / goal) * 100))
                        const minOrderCents = loyaltyCfg.pedido_minimo_cents || 0
                        const eligibleOrderCents = Math.max(0, subtotalCents - discountCents)
                        const meetsMinOrder = minOrderCents <= 0 || eligibleOrderCents >= minOrderCents
                        const willEarn = meetsMinOrder
                          ? isStamps
                            ? 1
                            : Math.floor((eligibleOrderCents / 100) * (loyaltyCfg.pontos_por_real || 0))
                          : 0
                        const missingMinOrder = Math.max(0, minOrderCents - eligibleOrderCents)
                        const unitLabel = isStamps ? 'carimbos' : 'pts'
                        const stampSlots = Math.min(goal, 12)
                        const filledSlots = Math.min(stampSlots, customerPoints)
                        return (
                          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/60 border border-amber-200 space-y-2.5 shadow-2xs">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                                <Star className="w-4 h-4 text-amber-500 fill-amber-400" />
                                Cartão Fidelidade
                              </div>
                              {customerSession?.customer ? (
                                <span className="px-2.5 py-0.5 rounded-full bg-amber-200/90 text-amber-950 text-[11px] font-extrabold tabular-nums">
                                  {customerPoints}/{goal} {unitLabel}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setCustomerModalOpen(true)}
                                  className="text-[11px] font-extrabold text-amber-800 underline cursor-pointer"
                                >
                                  {isStamps ? 'Entrar para carimbar' : 'Entrar para pontuar'}
                                </button>
                              )}
                            </div>

                            {customerSession?.customer && (
                              isStamps ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {Array.from({ length: stampSlots }).map((_, idx) => {
                                    const filled = idx < filledSlots
                                    return (
                                      <div
                                        key={idx}
                                        className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black border transition ${
                                          filled
                                            ? canRedeemLoyalty
                                              ? 'bg-emerald-500 border-emerald-600 text-white shadow-xs'
                                              : 'bg-amber-400 border-amber-500 text-amber-950 shadow-xs'
                                            : 'bg-white/80 border-amber-300/70 text-amber-700/60'
                                        }`}
                                      >
                                        {filled ? (loyaltyCfg.cartao_icone || '★') : idx + 1}
                                      </div>
                                    )
                                  })}
                                  {goal > 12 && (
                                    <span className="text-[10px] font-bold text-amber-800">
                                      +{goal - 12}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <div className="h-2 w-full rounded-full bg-amber-200/60 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-300 ${
                                      canRedeemLoyalty ? 'bg-emerald-500' : 'bg-amber-500'
                                    }`}
                                    style={{ width: `${Math.max(4, pct)}%` }}
                                  />
                                </div>
                              )
                            )}

                            {canRedeemLoyalty ? (
                              <label className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border-2 border-emerald-300 cursor-pointer shadow-2xs">
                                <span className="text-xs font-bold text-slate-800 flex flex-wrap items-center gap-1.5">
                                  <span>
                                    Trocar <b>{goal} {unitLabel}</b> por{' '}
                                    <b className="text-emerald-700">
                                      {formatBRL(loyaltyCfg.valor_desconto_cents)} OFF
                                    </b>
                                  </span>
                                  {loyaltyCfg.resgate_automatico !== false && useLoyaltyPoints && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                      Automático
                                    </span>
                                  )}
                                </span>
                                <input
                                  type="checkbox"
                                  checked={useLoyaltyPoints}
                                  onChange={(e) => setUseLoyaltyPoints(e.target.checked)}
                                  className="w-4 h-4 accent-emerald-600 shrink-0"
                                />
                              </label>
                            ) : (
                              <div className="text-[11px] text-amber-900 space-y-0.5">
                                {!meetsMinOrder && missingMinOrder > 0 ? (
                                  <div className="font-bold text-amber-800">
                                    Adicione mais <b>{formatBRL(missingMinOrder)}</b> para ganhar{' '}
                                    {isStamps ? '+1 carimbo' : 'pontos'} neste pedido!
                                  </div>
                                ) : willEarn > 0 ? (
                                  <div className="font-extrabold text-emerald-700">
                                    {isStamps
                                      ? '✨ Você vai ganhar +1 carimbo automático com este pedido!'
                                      : `✨ Você vai ganhar +${willEarn} pts com este pedido!`}
                                  </div>
                                ) : null}
                                <p>
                                  {isStamps ? (
                                    <>
                                      Ganhe <b>1 carimbo</b> a cada pedido
                                      {minOrderCents > 0 ? ` acima de ${formatBRL(minOrderCents)}` : ''}. Junte{' '}
                                      <b>{goal} carimbos</b> e ganhe{' '}
                                      <b>{formatBRL(loyaltyCfg.valor_desconto_cents)} OFF</b>!
                                    </>
                                  ) : (
                                    <>
                                      Ganhe <b>{loyaltyCfg.pontos_por_real} pt</b> a cada R$ 1,00. Junte{' '}
                                      <b>{goal} pts</b> para ganhar{' '}
                                      <b>{formatBRL(loyaltyCfg.valor_desconto_cents)} de desconto</b>!
                                    </>
                                  )}
                                </p>
                              </div>
                            )}
                          </div>
                        )
                      })()}
                    </>
                  )}
                </div>
              )}

              {/* ================= ETAPA 2: DADOS + ENTREGA / RETIRADA + AGENDAMENTO ================= */}
              {checkoutStep === 2 && (
                <div className="space-y-4">
              {/* Customer info — só exibe quando o cliente ainda não está logado */}
              {(!customerSession?.customer ||
                customerName.trim().length < 2 ||
                (!isMesaMode && customerPhone.replace(/\D/g, '').length < 10)) && (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-2xs">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-orange-500" />
                    Quem está pedindo?
                  </div>
                  <input
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder={isMesaMode ? 'Seu nome (para levar na mesa)' : 'Seu nome completo *'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-orange-400 outline-none text-sm"
                  />
                  <input
                    required={!isMesaMode && !isVendedorMode}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(formatPhoneBR(e.target.value))}
                    placeholder={
                      isMesaMode
                        ? 'WhatsApp (opcional)'
                        : 'WhatsApp / Telefone com DDD *'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-orange-400 outline-none text-sm"
                  />
                </div>
              )}

              {/* Delivery mode OR Table confirmation */}
              {isMesaMode ? (
                <div className="p-4 rounded-2xl bg-violet-50 border border-violet-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-violet-600 text-white flex items-center justify-center shrink-0">
                      <UtensilsCrossed className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-violet-950">
                        Mesa {mesaParam}
                      </div>
                      <div className="text-xs text-violet-700">
                        Consumo no salão · Sem taxa de entrega
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                    Grátis
                  </span>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3.5 shadow-2xs">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Como deseja receber?
                  </div>
                  {(() => {
                    const allowDelivery = store.enable_entrega !== false
                    const allowBalcao = store.enable_balcao !== false
                    const allowUber = Boolean(store.enable_uber)
                    const optsCount =
                      (allowDelivery ? 1 : 0) + (allowBalcao ? 1 : 0) + (allowUber ? 1 : 0)
                    return (
                      <div
                        className={`grid gap-2.5 ${
                          optsCount >= 3
                            ? 'grid-cols-3'
                            : optsCount === 1
                              ? 'grid-cols-1'
                              : 'grid-cols-2'
                        }`}
                      >
                        {allowDelivery && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryType('entrega')
                              setUberPickupMode(false)
                            }}
                            className={`p-3.5 rounded-2xl border-2 text-sm font-extrabold flex flex-col items-center justify-center gap-1 cursor-pointer transition ${
                              deliveryType === 'entrega'
                                ? 'border-orange-500 bg-orange-50/80 text-orange-700 shadow-2xs'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Bike className="w-5 h-5" />
                            <span>Entrega</span>
                            <span className="text-[10px] font-semibold opacity-75">
                              {store.tempo_entrega || '35-50 min'}
                            </span>
                          </button>
                        )}
                        {allowBalcao && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryType('balcao')
                              setUberPickupMode(false)
                            }}
                            className={`p-3.5 rounded-2xl border-2 text-sm font-extrabold flex flex-col items-center justify-center gap-1 cursor-pointer transition ${
                              deliveryType === 'balcao' && !uberPickupMode
                                ? 'border-orange-500 bg-orange-50/80 text-orange-700 shadow-2xs'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Store className="w-5 h-5" />
                            <span>Retirada</span>
                            <span className="text-[10px] font-semibold opacity-75">
                              Grátis · {store.tempo_balcao || '20-30 min'}
                            </span>
                          </button>
                        )}
                        {allowUber && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliveryType('balcao')
                              setUberPickupMode(true)
                              if (!pickupPersonName.trim() && customerName.trim()) {
                                setPickupPersonName(`${customerName.trim()} (Uber)`)
                              }
                              if (!pickupPersonPhone.trim() && customerPhone.trim()) {
                                setPickupPersonPhone(customerPhone)
                              }
                            }}
                            className={`p-3.5 rounded-2xl border-2 text-sm font-extrabold flex flex-col items-center justify-center gap-1 cursor-pointer transition ${
                              deliveryType === 'balcao' && uberPickupMode
                                ? 'border-slate-900 bg-slate-900 text-white shadow-2xs'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <Navigation className="w-5 h-5" />
                            <span>Uber</span>
                            <span className="text-[10px] font-semibold opacity-80">
                              Você chama
                            </span>
                          </button>
                        )}
                      </div>
                    )
                  })()}

                  {deliveryType === 'balcao' && uberPickupMode && (
                    <div className="p-3 rounded-xl bg-slate-900 text-white text-xs space-y-1">
                      <div className="font-extrabold">🚗 Retirada via Uber Flash / Uber Moto</div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        Assim que o pedido ficar pronto, você solicita o Uber para retirar direto no endereço da loja (sem taxa de entrega da loja).
                      </p>
                    </div>
                  )}

                  {deliveryType === 'entrega' && (
                    <div className="space-y-3">
                      {/* Seletor rápido de endereços salvos + botão para cadastrar novo endereço */}
                      {customerSession?.customer && (
                        <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-orange-500" />
                              Seus endereços salvos
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setCustomerModalAddAddr(true)
                                setCustomerModalOpen(true)
                              }}
                              className="px-2.5 py-1 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shadow-2xs transition"
                            >
                              <Plus className="w-3 h-3 stroke-[3]" />
                              Novo endereço
                            </button>
                          </div>

                          {(customerSession.addresses || []).length > 0 ? (
                            <div className="grid grid-cols-1 gap-1.5">
                              {(customerSession.addresses || []).map((addr) => {
                                const isActive = addr.is_principal
                                return (
                                  <button
                                    key={addr.id}
                                    type="button"
                                    disabled={switchingAddrId === addr.id}
                                    onClick={() => void handleQuickSelectSavedAddress(addr)}
                                    className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer flex items-start justify-between gap-2 ${
                                      isActive
                                        ? 'bg-white border-emerald-400 ring-2 ring-emerald-500/15'
                                        : 'bg-white/70 border-slate-200 hover:border-orange-300'
                                    }`}
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-extrabold text-slate-900 truncate">
                                          {addr.apelido || 'Endereço'}
                                        </span>
                                        {isActive && (
                                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-extrabold shrink-0">
                                            ✓ Selecionado
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-500 truncate">
                                        {[addr.endereco, addr.numero, addr.bairro]
                                          .filter(Boolean)
                                          .join(', ')}
                                      </div>
                                      {addr.ponto_referencia && (
                                        <div className="text-[10.5px] font-semibold text-amber-700 truncate">
                                          Ref: {addr.ponto_referencia}
                                        </div>
                                      )}
                                    </div>
                                    <span
                                      className={`w-4 h-4 rounded-full border-2 mt-0.5 shrink-0 flex items-center justify-center ${
                                        isActive
                                          ? 'border-emerald-500 bg-emerald-500 text-white'
                                          : 'border-slate-300'
                                      }`}
                                    >
                                      {isActive && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                    </span>
                                  </button>
                                )
                              })}
                            </div>
                          ) : (
                            <p className="text-[11px] text-slate-500">
                              Salve seus endereços (Casa, Trabalho, Casa de amigos) clicando em <b>+ Novo endereço</b>.
                            </p>
                          )}
                        </div>
                      )}

                      {freeThresholdCents > 0 && (
                        <div
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-between ${
                            freeUnlocked
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {freeUnlocked ? (
                            <span>🎉 Frete Grátis desbloqueado neste pedido!</span>
                          ) : (
                            <span>
                              Faltam <b>{formatBRL(freeThresholdCents - subtotalCents)}</b> para Frete Grátis!
                            </span>
                          )}
                        </div>
                      )}

                      {activeFreightMode === 'combinar' && (
                        <div className="px-3.5 py-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs font-semibold text-sky-800">
                          Frete <b>a combinar</b> no atendimento após confirmação do endereço.
                        </div>
                      )}

                      {activeFreightMode === 'bairro' && neighborhoods.length > 0 && (
                        <select
                          required
                          value={bairroId}
                          onChange={(e) =>
                            setBairroId(e.target.value ? Number(e.target.value) : '')
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                        >
                          <option value="">Selecione o bairro...</option>
                          {neighborhoods.map((b) => (
                            <option key={b.bairro_id} value={b.bairro_id}>
                              {b.bairro} — {formatBRL(b.valor_cents)}
                            </option>
                          ))}
                        </select>
                      )}

                      {/* CEP (preenche Rua e Bairro automaticamente em qualquer modalidade) */}
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={cepInput}
                          onChange={(e) => handleCepLookup(e.target.value)}
                          placeholder="CEP (preenche só)"
                          className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-mono outline-none focus:border-orange-400"
                        />
                        <input
                          value={bairroText}
                          onChange={(e) => {
                            setBairroText(e.target.value)
                            setResolvedDistKm(null)
                          }}
                          placeholder="Bairro"
                          className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm outline-none focus:border-orange-400"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <input
                          required
                          value={endereco}
                          onChange={(e) => {
                            setEndereco(e.target.value)
                            setResolvedDistKm(null)
                          }}
                          placeholder="Rua / Avenida *"
                          className="col-span-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm outline-none focus:border-orange-400"
                        />
                        <input
                          required
                          value={numero}
                          onChange={(e) => {
                            setNumero(e.target.value)
                            setResolvedDistKm(null)
                          }}
                          placeholder="Nº *"
                          className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm outline-none focus:border-orange-400"
                        />
                      </div>
                      <input
                        value={complemento}
                        onChange={(e) => setComplemento(e.target.value)}
                        placeholder="Complemento (casa, apto, bloco — opcional)"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm outline-none focus:border-orange-400"
                      />
                      <div className="space-y-1">
                        <label className="block text-[11px] font-extrabold text-rose-600">
                          Ponto de referência * (obrigatório)
                        </label>
                        <input
                          required
                          value={pontoReferencia}
                          onChange={(e) => setPontoReferencia(e.target.value)}
                          placeholder="Ex: Em frente à padaria, portão preto, perto da praça"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50/30 focus:bg-white text-sm font-medium outline-none focus:border-rose-500"
                        />
                      </div>

                      {/* Card Unificado: Localização GPS & Cálculo de Taxa de Entrega */}
                      <div
                        className={`p-3.5 rounded-2xl border space-y-2.5 transition ${
                          outOfRange
                            ? 'bg-rose-50/80 border-rose-200'
                            : sharedCoords || resolvedDistKm !== null
                              ? 'bg-emerald-50/80 border-emerald-200'
                              : 'bg-sky-50/60 border-sky-200/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                outOfRange
                                  ? 'bg-rose-600 text-white'
                                  : sharedCoords || resolvedDistKm !== null
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-sky-600 text-white'
                              }`}
                            >
                              <Navigation className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900">
                                {outOfRange
                                  ? 'Fora da área de entrega'
                                  : resolvedDistKm !== null && matchedAreaName
                                    ? `${matchedAreaName} · ${resolvedDistKm} km`
                                    : sharedCoords
                                      ? 'Localização GPS confirmada'
                                      : 'Localização e Taxa de Entrega'}
                              </div>
                              <p className="text-[11px] text-slate-600 leading-snug truncate">
                                {resolvedLabel
                                  ? `📍 ${resolvedLabel}`
                                  : 'Use seu GPS (preenche tudo) ou calcule pelo endereço'}
                              </p>
                            </div>
                          </div>
                          {!outOfRange && (resolvedDistKm !== null || activeFreightMode === 'fixa' || activeFreightMode === 'taxa_fixa' || activeFreightMode === 'bairro') && (
                            <span className="px-2.5 py-1 rounded-full bg-white border border-emerald-200 text-emerald-700 text-xs font-black shrink-0 tabular-nums">
                              {feeCents === 0 ? 'Grátis' : formatBRL(feeCents)}
                            </span>
                          )}
                        </div>

                        {outOfRange && resolvedDistKm !== null && (
                          <div className="p-2.5 rounded-xl bg-white/90 border border-rose-200 text-xs font-bold text-rose-700">
                            ⚠️ Este endereço está a {resolvedDistKm} km da loja — fora da área atendida.
                          </div>
                        )}

                        {geoError && (
                          <div className="text-xs font-bold text-rose-600">{geoError}</div>
                        )}

                        {/* Mapa Interativo de Confirmação de Localização */}
                        <LocationConfirmMap
                          coords={sharedCoords}
                          fallbackLat={
                            store.lat && !Number.isNaN(Number(store.lat))
                              ? Number(store.lat)
                              : -3.7319
                          }
                          fallbackLng={
                            store.lng && !Number.isNaN(Number(store.lng))
                              ? Number(store.lng)
                              : -38.5267
                          }
                          accent={accent}
                          confirmed={locationConfirmed}
                          onSelectCoords={(pt) => {
                            setSharedCoords(pt)
                            setLocationConfirmed(true)
                            setGeoError('')
                            if (
                              store.lat &&
                              store.lng &&
                              !Number.isNaN(Number(store.lat)) &&
                              !Number.isNaN(Number(store.lng))
                            ) {
                              const dKm = haversineKm(
                                Number(store.lat),
                                Number(store.lng),
                                pt.lat,
                                pt.lng,
                              )
                              setResolvedDistKm(Number(dKm.toFixed(2)))
                            }
                          }}
                          onConfirm={() => {
                            setLocationConfirmed(true)
                            setCheckoutError('')
                          }}
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={geoLoading}
                            onClick={locateCustomerGps}
                            className="py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer disabled:opacity-50"
                          >
                            <Navigation className="w-3.5 h-3.5" />
                            {geoLoading ? 'Localizando...' : 'Usar meu GPS'}
                          </button>
                          {(activeFreightMode === 'areas' ||
                            activeFreightMode === 'faixas_km' ||
                            activeFreightMode === 'distancia') && (
                            <button
                              type="button"
                              disabled={geoLoading || !endereco.trim()}
                              onClick={() => locateCustomerAddress()}
                              className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                            >
                              <Crosshair className="w-3.5 h-3.5" />
                              Calcular Frete
                            </button>
                          )}
                        </div>

                        {sharedCoords && (
                          <div className="flex items-center justify-between pt-1 border-t border-emerald-200/70">
                            <a
                              href={`https://www.google.com/maps?q=${sharedCoords.lat},${sharedCoords.lng}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 hover:underline"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              Ver pino no Google Maps
                            </a>
                            <button
                              type="button"
                              onClick={() => {
                                setSharedCoords(null)
                                setResolvedDistKm(null)
                                setMatchedAreaName('')
                                setOutOfRange(false)
                              }}
                              className="text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                            >
                              Limpar GPS
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {deliveryType === 'balcao' && (
                    <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                            <span>🛡️</span>
                            <span>Quem vai retirar o pedido? *</span>
                          </div>
                          <p className="text-[11px] text-amber-900/80 leading-relaxed">
                            Obrigatório para evitar retiradas indevidas no balcão.
                          </p>
                        </div>
                        {(customerName.trim() || customerPhone.trim()) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (customerName.trim()) setPickupPersonName(customerName.trim())
                              if (customerPhone.trim()) setPickupPersonPhone(formatPhoneBR(customerPhone))
                              setPickupOtherPerson(false)
                            }}
                            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-extrabold text-amber-900 cursor-pointer"
                          >
                            Usar meus dados
                          </button>
                        )}
                      </div>

                      <div className="space-y-2">
                        <input
                          required
                          value={pickupPersonName}
                          onChange={(e) => setPickupPersonName(e.target.value)}
                          placeholder="Nome completo de quem vai retirar *"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-amber-300 bg-white text-sm"
                        />
                        <input
                          required
                          value={pickupPersonPhone}
                          onChange={(e) => setPickupPersonPhone(formatPhoneBR(e.target.value))}
                          placeholder="Telefone / WhatsApp de quem vai retirar *"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-amber-300 bg-white text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {store.enable_agendamento && (
                    <div className="space-y-2.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Quando você quer {deliveryType === 'balcao' ? 'retirar' : 'receber'}?
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleMode('agora')
                            setScheduleDate('')
                            setScheduleTime('')
                          }}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                            scheduleMode === 'agora'
                              ? 'border-orange-500 bg-orange-50 text-orange-800'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-extrabold">⚡ Para agora</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            {deliveryType === 'balcao'
                              ? store.tempo_balcao || '20-30 min'
                              : store.tempo_entrega || '35-50 min'}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setScheduleMode('agendar')
                            if (!scheduleDate) {
                              const now = new Date()
                              const yyyy = now.getFullYear()
                              const mm = String(now.getMonth() + 1).padStart(2, '0')
                              const dd = String(now.getDate()).padStart(2, '0')
                              setScheduleDate(`${yyyy}-${mm}-${dd}`)
                            }
                            if (!scheduleTime) {
                              const d = new Date(Date.now() + 60 * 60 * 1000)
                              const mins = d.getMinutes() < 30 ? '30' : '00'
                              const hr = d.getMinutes() < 30 ? d.getHours() : (d.getHours() + 1) % 24
                              setScheduleTime(`${String(hr).padStart(2, '0')}:${mins}`)
                            }
                          }}
                          className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                            scheduleMode === 'agendar'
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <div className="text-xs font-extrabold">📅 Agendar pedido</div>
                          <div className="text-[11px] opacity-80 mt-0.5">
                            Escolher data e hora
                          </div>
                        </button>
                      </div>

                      {scheduleMode === 'agendar' && (
                        <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-indigo-950">
                                Data *
                              </label>
                              <input
                                type="date"
                                required
                                min={(() => {
                                  const n = new Date()
                                  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
                                })()}
                                max={(() => {
                                  const n = new Date(Date.now() + 30 * 86400000)
                                  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
                                })()}
                                value={scheduleDate}
                                onChange={(e) => setScheduleDate(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-indigo-300 bg-white text-sm font-semibold text-slate-800"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-indigo-950">
                                Horário *
                              </label>
                              <input
                                type="time"
                                required
                                value={scheduleTime}
                                onChange={(e) => setScheduleTime(e.target.value)}
                                className="w-full px-3 py-2 rounded-xl border border-indigo-300 bg-white text-sm font-semibold text-slate-800"
                              />
                            </div>
                          </div>
                          {scheduleDate && scheduleTime && (
                            <div className="px-3 py-2 rounded-xl bg-white/85 border border-indigo-200 text-[11px] font-bold text-indigo-900">
                              📅 Agendado para{' '}
                              {scheduleDate.split('-').reverse().join('/')} às {scheduleTime}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
                </div>
              )}

              {/* ================= ETAPA 3: FORMA DE PAGAMENTO ================= */}
              {checkoutStep === 3 && (
                <div className="space-y-3">
                  {/* Resumo rápido de Subtotal + Frete = Total antes de escolher pagamento */}
                  <div className="bg-slate-900 text-white rounded-2xl px-4 py-3 flex items-center justify-between gap-2 text-xs shadow-xs">
                    <div className="space-y-0.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Total com entrega
                      </div>
                      <div className="text-slate-200 font-semibold">
                        Itens {formatBRL(Math.max(0, subtotalCents - discountCents - loyaltyDiscountCents))}
                        {' · '}
                        Entrega{' '}
                        <b className="text-emerald-400">
                          {deliveryType !== 'entrega'
                            ? 'Retirada (Grátis)'
                            : activeFreightMode === 'combinar'
                              ? 'A combinar'
                              : feeCents === 0
                                ? 'Grátis'
                                : formatBRL(feeCents)}
                        </b>
                      </div>
                    </div>
                    <div className="text-lg font-black tabular-nums shrink-0">
                      {formatBRL(totalCents)}
                    </div>
                  </div>
                <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs">
              {/* Payment (escondido no modo Mesa, pois o cliente paga ao fechar a conta) */}
              {isMesaMode ? (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600">
                  <strong className="text-slate-800">Pagamento ao fechar a conta:</strong>{' '}
                  estes itens serão somados à comanda aberta da <b>Mesa {mesaParam}</b>. Você pode continuar pedindo novas rodadas sempre que quiser.
                </div>
              ) : (() => {
                const payCfg = data?.payments
                const gw = payCfg?.gateway
                const gwPolicy = gw?.policy || 'optional'
                const hasActiveGateway =
                  gw?.active_provider === 'mercadopago' || gw?.active_provider === 'pagseguro'
                const gwLabel =
                  gw?.active_provider === 'mercadopago'
                    ? 'Mercado Pago'
                    : gw?.active_provider === 'pagseguro'
                      ? 'PagSeguro'
                      : ''
                const matrix = payCfg?.formas_pagamento || {}
                const isPickup = deliveryType !== 'entrega'
                const checkAllowed = (
                  key: string,
                  fallbackFlag: boolean,
                ): boolean => {
                  const row = matrix[key]
                  if (!row) return fallbackFlag
                  if (row.habilitado === false) return false
                  return isPickup ? row.retirada !== false : row.delivery !== false
                }

                const getMomento = (key: string, defaultMomento: 'online' | 'presencial'): 'online' | 'presencial' => {
                  const m = matrix[key]?.momento
                  return m === 'online' || m === 'presencial' ? m : defaultMomento
                }

                const allOptions: Array<{
                  id: string
                  label: string
                  emoji: string
                  momento: 'online' | 'presencial'
                }> = []

                // Opções Online do Gateway (Mercado Pago / PagSeguro)
                if (gwPolicy !== 'presencial_only' && hasActiveGateway) {
                  if (gw?.accept_online_pix !== false) {
                    allOptions.push({ id: 'pix_online', label: 'PIX Online', emoji: '⚡', momento: 'online' })
                  }
                  if (gw?.accept_online_card !== false) {
                    allOptions.push({ id: 'cartao_online', label: 'Cartão Online', emoji: '💳', momento: 'online' })
                  }
                } else if (gwPolicy !== 'presencial_only') {
                  if ((payCfg?.aceita_pix ?? true) && checkAllowed('pix', true)) {
                    const m = getMomento('pix', 'online')
                    if (m === 'online') {
                      allOptions.push({ id: 'pix', label: 'PIX', emoji: '⚡', momento: 'online' })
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
                    allOptions.push({ id: 'picpay', label: 'PicPay', emoji: '💚', momento: m })
                  }
                }

                // Opções presenciais (ocultadas se a loja exigir pagamento obrigatório no ato do pedido)
                if (gwPolicy !== 'mandatory') {
                  if (
                    (payCfg?.aceita_pix ?? true) &&
                    checkAllowed('pix', true) &&
                    getMomento('pix', 'online') === 'presencial'
                  ) {
                    allOptions.push({ id: 'pix', label: 'PIX', emoji: '⚡', momento: 'presencial' })
                  }
                  if ((payCfg?.aceita_cartao ?? true) && checkAllowed('credito', true)) {
                    allOptions.push({ id: 'credito', label: 'Crédito', emoji: '💳', momento: getMomento('credito', 'presencial') })
                  }
                  if ((payCfg?.aceita_cartao ?? true) && checkAllowed('debito', true)) {
                    allOptions.push({ id: 'debito', label: 'Débito', emoji: '💳', momento: getMomento('debito', 'presencial') })
                  }
                  if ((payCfg?.aceita_dinheiro ?? true) && checkAllowed('dinheiro', true)) {
                    allOptions.push({ id: 'dinheiro', label: 'Dinheiro', emoji: '💵', momento: getMomento('dinheiro', 'presencial') })
                  }
                  if (checkAllowed('vale_refeicao', false)) {
                    allOptions.push({ id: 'vale_refeicao', label: 'Vale Refeição', emoji: '🍽️', momento: getMomento('vale_refeicao', 'presencial') })
                  }
                  if (checkAllowed('vale_alimentacao', false)) {
                    allOptions.push({ id: 'vale_alimentacao', label: 'Vale Aliment.', emoji: '🛒', momento: getMomento('vale_alimentacao', 'presencial') })
                  }
                }

                if (allOptions.length === 0) {
                  allOptions.push(
                    { id: 'pix', label: 'PIX', emoji: '⚡', momento: 'online' },
                    ...(gwPolicy !== 'mandatory'
                      ? [
                          { id: 'credito', label: 'Cartão', emoji: '💳', momento: 'presencial' as const },
                          { id: 'dinheiro', label: 'Dinheiro', emoji: '💵', momento: 'presencial' as const },
                        ]
                      : []),
                  )
                }

                const onlineOptions = allOptions.filter((o) => o.momento === 'online')
                const presencialOptions = allOptions.filter((o) => o.momento === 'presencial')

                const effectivePayment = allOptions.some((o) => o.id === payment)
                  ? payment
                  : allOptions[0].id
                if (effectivePayment !== payment) {
                  setTimeout(() => setPayment(effectivePayment), 0)
                }
                const selectedOpt = allOptions.find((o) => o.id === effectivePayment)

                const renderOptionBtn = (pm: (typeof allOptions)[number]) => {
                  const active = effectivePayment === pm.id
                  return (
                    <button
                      type="button"
                      key={pm.id}
                      onClick={() => setPayment(pm.id)}
                      className={`py-2.5 px-2.5 rounded-xl border text-xs font-bold cursor-pointer transition flex items-center justify-center gap-1.5 ${
                        active
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800 shadow-2xs'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <span>{pm.emoji}</span>
                      <span className="truncate">{pm.label}</span>
                    </button>
                  )
                }

                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Forma de Pagamento
                      </div>
                      {gwPolicy === 'mandatory' && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                          🔒 Obrigatório no ato do pedido
                        </span>
                      )}
                    </div>

                    {onlineOptions.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-extrabold text-emerald-700 flex items-center gap-1">
                          <span>
                            🌐 Pagar agora (Online{gwLabel ? ` via ${gwLabel}` : ''})
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {onlineOptions.map(renderOptionBtn)}
                        </div>
                      </div>
                    )}

                    {presencialOptions.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-extrabold text-slate-600 flex items-center gap-1">
                          <span>
                            {isPickup
                              ? '🏪 Pagar no balcão (na retirada)'
                              : '🛵 Pagar na entrega (quando o entregador chegar)'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {presencialOptions.map(renderOptionBtn)}
                        </div>
                      </div>
                    )}

                    {effectivePayment === 'pix_online' && (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-900 space-y-1">
                        <div className="font-extrabold">⚡ PIX Online via {gwLabel}</div>
                        <p className="text-[11px] text-emerald-800 leading-relaxed">
                          Ao finalizar, geraremos o <b>QR Code PIX oficial</b> com confirmação automática assim que você pagar!
                        </p>
                      </div>
                    )}

                    {effectivePayment === 'cartao_online' && (
                      <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80 text-xs text-sky-900 space-y-1">
                        <div className="font-extrabold">💳 Cartão Online via {gwLabel}</div>
                        <p className="text-[11px] text-sky-800 leading-relaxed">
                          Ao finalizar, você será direcionado ao checkout seguro do <b>{gwLabel}</b> para pagar com Cartão de Crédito ou Débito.
                        </p>
                      </div>
                    )}

                    {effectivePayment === 'pix' && (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-900 space-y-1">
                        <div className="font-extrabold">
                          ⚡ Pagamento via PIX{' '}
                          {selectedOpt?.momento === 'presencial'
                            ? isPickup
                              ? '(no balcão)'
                              : '(na entrega)'
                            : '(Online)'}
                        </div>
                        {selectedOpt?.momento === 'presencial' ? (
                          <p className="text-[11px] text-emerald-800 leading-relaxed">
                            Você fará o PIX {isPickup ? 'direto no balcão ao retirar' : 'na entrega quando o entregador chegar'}.
                          </p>
                        ) : payCfg?.chave_pix ? (
                          <p className="text-[11px] text-emerald-800 leading-relaxed">
                            Ao finalizar o pedido, geraremos o <b>QR Code e PIX Copia e Cola</b> no valor exato para{' '}
                            <b>{payCfg.nome_beneficiario || data?.store.nome}</b>.
                          </p>
                        ) : (
                          <p className="text-[11px] text-emerald-800">
                            Combine o pagamento via PIX com a loja no fechamento.
                          </p>
                        )}
                      </div>
                    )}

                    {effectivePayment === 'picpay' && payCfg?.picpay && (
                      <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-900">
                        <div className="font-extrabold">💚 Pagamento via PicPay</div>
                        <p className="text-[11px] text-emerald-800 mt-0.5">
                          Ao finalizar, exibiremos o botão direto para pagar na conta PicPay da loja.
                        </p>
                      </div>
                    )}

                    {effectivePayment === 'dinheiro' && (() => {
                      const cleaned = trocoInput.replace(/[^\d.,]/g, '').replace(',', '.')
                      const parsedVal = cleaned ? parseFloat(cleaned) : Number.NaN
                      const paidCents = !Number.isNaN(parsedVal) && parsedVal > 0 ? Math.round(parsedVal * 100) : null
                      const diffCents = paidCents !== null ? paidCents - totalCents : null
                      const isExact = paidCents !== null && diffCents === 0

                      return (
                        <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <label className="block text-[11px] font-extrabold text-amber-900">
                              💵 Vai pagar com quanto em dinheiro?
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setTrocoInput(
                                  (totalCents / 100).toFixed(2).replace('.', ','),
                                )
                              }
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border transition cursor-pointer shrink-0 ${
                                isExact
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-100'
                              }`}
                            >
                              {isExact ? '✓ Valor exato' : `Valor exato (${formatBRL(totalCents)})`}
                            </button>
                          </div>

                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-400 pointer-events-none">
                              R$
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={trocoInput}
                              onChange={(e) => setTrocoInput(e.target.value)}
                              placeholder={`Ex: 50,00 (Total: ${formatBRL(totalCents)})`}
                              className="w-full pl-9 pr-3 py-2 rounded-lg border border-amber-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-amber-400 tabular-nums"
                            />
                          </div>

                          {paidCents !== null && diffCents !== null && (
                            diffCents === 0 ? (
                              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-extrabold flex items-center gap-1.5">
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                Valor exato! Não precisa de troco.
                              </div>
                            ) : diffCents > 0 ? (
                              <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-extrabold flex items-center justify-between gap-2">
                                <span>💵 Seu troco será de:</span>
                                <span className="text-sm font-black text-emerald-700 tabular-nums">
                                  {formatBRL(diffCents)}
                                </span>
                              </div>
                            ) : (
                              <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-extrabold">
                                ⚠️ Valor menor que o total ({formatBRL(totalCents)}) — faltam{' '}
                                <span className="tabular-nums">{formatBRL(Math.abs(diffCents))}</span>.
                              </div>
                            )
                          )}
                        </div>
                      )
                    })()}

                    {(effectivePayment === 'credito' ||
                      effectivePayment === 'debito' ||
                      effectivePayment === 'vale_refeicao' ||
                      effectivePayment === 'vale_alimentacao') && (
                      <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 font-semibold">
                        💳 Pagamento na {isPickup ? 'retirada no balcão' : 'entrega — o entregador leva a maquininha'}.
                      </div>
                    )}
                  </div>
                )
              })()}
                </div>
                </div>
              )}

              {/* ================= ETAPA 4: REVISÃO FINAL & CONFIRMAÇÃO ================= */}
              {checkoutStep === 4 && (
                <div className="space-y-3.5">
                  {/* Resumo: Itens */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-2 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        🛒 Itens do Pedido ({cart.reduce((s, i) => s + i.qtd, 0)})
                      </span>
                      <button
                        type="button"
                        onClick={() => setCheckoutStep(1)}
                        className="text-xs font-extrabold text-orange-600 hover:underline cursor-pointer"
                      >
                        Alterar
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      {cart.map((item) => {
                        const addonsSum = item.addons.reduce((s, a) => s + a.adc_valor, 0)
                        return (
                          <div key={item.key} className="flex items-start justify-between gap-2 pb-2 last:pb-0 border-b last:border-b-0 border-slate-100">
                            <div className="text-slate-700 font-semibold min-w-0 flex-1 space-y-1">
                              <div className="text-slate-900 font-extrabold">
                                {item.unidadeLabel
                                  ? `${item.qtd} ${item.unidadeLabel} · ${item.name}`
                                  : `${item.qtd}x ${item.name}`}
                              </div>
                              {item.addons.length > 0 && (
                                <div className="text-[11px] text-slate-500">
                                  + {item.addons.map((a) => a.adc_descr).join(', ')}
                                </div>
                              )}
                              {item.obs && (
                                <div className="space-y-0.5">
                                  {item.obs
                                    .split(/\s*\|\s*/)
                                    .map((seg) => seg.trim())
                                    .filter(Boolean)
                                    .map((seg, sIdx) => (
                                      <div key={sIdx} className="text-[11px] text-slate-600 leading-snug">
                                        • {seg}
                                      </div>
                                    ))}
                                </div>
                              )}
                            </div>
                            <span className="font-extrabold text-slate-900 tabular-nums shrink-0">
                              {formatBRL((item.unitCents + addonsSum) * item.qtd)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Resumo: Cliente e Recebimento */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-1.5 shadow-2xs text-xs">
                    <div className="flex items-center justify-between pb-1">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        📍 Dados e Recebimento
                      </span>
                      <button
                        type="button"
                        onClick={() => setCheckoutStep(2)}
                        className="text-xs font-extrabold text-orange-600 hover:underline cursor-pointer"
                      >
                        Alterar
                      </button>
                    </div>
                    <div className="font-extrabold text-slate-900 text-sm">{customerName}</div>
                    {customerPhone && <div className="text-slate-500 font-medium">{customerPhone}</div>}
                    {isMesaMode ? (
                      <div className="text-violet-700 font-bold pt-1">🍽️ Consumo na Mesa {mesaParam}</div>
                    ) : deliveryType === 'balcao' ? (
                      <div className="text-amber-800 font-semibold pt-1">
                        🏪 Retirada no Balcão · {pickupPersonName} ({pickupPersonPhone})
                      </div>
                    ) : (
                      <div className="space-y-0.5 pt-1">
                        <div className="text-slate-700 font-semibold">
                          🛵 {endereco}, {numero}
                          {complemento ? ` · ${complemento}` : ''}
                          {bairroText ? ` · ${bairroText}` : ''}
                        </div>
                        {pontoReferencia.trim() && (
                          <div className="text-amber-800 font-bold">
                            📌 Ref: {pontoReferencia.trim()}
                          </div>
                        )}
                      </div>
                    )}
                    {!isMesaMode && store.enable_agendamento && scheduleMode === 'agendar' && scheduleDate && scheduleTime && (
                      <div className="text-indigo-700 font-bold pt-0.5">
                        📅 Agendado para {scheduleDate.split('-').reverse().join('/')} às {scheduleTime}
                      </div>
                    )}
                  </div>

                  {/* Resumo: Pagamento */}
                  {!isMesaMode && (
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-1 shadow-2xs text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                          💳 Forma de Pagamento
                        </span>
                        <button
                          type="button"
                          onClick={() => setCheckoutStep(3)}
                          className="text-xs font-extrabold text-orange-600 hover:underline cursor-pointer"
                        >
                          Alterar
                        </button>
                      </div>
                      <div className="text-sm font-extrabold text-slate-900 pt-0.5">
                        {paymentLabelMap[payment] || payment}
                      </div>
                      {payment === 'dinheiro' && trocoInput.trim() && (
                        <div className="text-amber-800 font-semibold">
                          💵 Dinheiro informado: R$ {trocoInput}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Resumo Financeiro */}
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-1.5 text-sm shadow-2xs">
                    <div className="flex justify-between text-slate-500 text-xs font-semibold">
                      <span>Subtotal</span>
                      <span className="tabular-nums">{formatBRL(subtotalCents)}</span>
                    </div>
                    {discountCents > 0 && (
                      <div className="flex justify-between text-emerald-600 text-xs font-bold">
                        <span>Desconto ({appliedCoupon?.cupom})</span>
                        <span className="tabular-nums">- {formatBRL(discountCents)}</span>
                      </div>
                    )}
                    {loyaltyDiscountCents > 0 && (
                      <div className="flex justify-between text-amber-700 text-xs font-bold">
                        <span>
                          Desconto Fidelidade ({loyaltyCfg?.pontos_min_resgate}{' '}
                          {loyaltyCfg?.modo === 'carimbos' ? 'carimbos' : 'pts'})
                        </span>
                        <span className="tabular-nums">- {formatBRL(loyaltyDiscountCents)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-slate-500 text-xs font-semibold">
                      <span>Taxa de entrega</span>
                      <span className={feeCents === 0 ? 'font-bold text-emerald-600' : 'tabular-nums'}>
                        {!isMesaMode && deliveryType === 'entrega' && activeFreightMode === 'combinar'
                          ? 'A combinar'
                          : feeCents === 0
                            ? 'Grátis'
                            : formatBRL(feeCents)}
                      </span>
                    </div>
                    <div className="flex justify-between text-base font-black text-slate-900 pt-2 border-t border-slate-100">
                      <span>Total a pagar</span>
                      <span className="tabular-nums text-lg">{formatBRL(totalCents)}</span>
                    </div>
                  </div>
                </div>
              )}

              {checkoutError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  ⚠️ {checkoutError}
                </div>
              )}
            </form>

            {/* Rodapé Fixo com Total + Botão Principal da Etapa */}
            <div className="bg-white border-t border-slate-200/80 p-4 space-y-2.5 shrink-0">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-500">
                  {checkoutStep === 1 ? 'Subtotal da sacola' : 'Total do pedido'}
                </span>
                <span className="text-base font-black text-slate-900 tabular-nums">
                  {formatBRL(checkoutStep === 1 ? Math.max(0, subtotalCents - discountCents - loyaltyDiscountCents) : totalCents)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {checkoutStep > 1 && (
                  <button
                    type="button"
                    onClick={goPrevStep}
                    className="px-4 py-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-extrabold text-xs cursor-pointer transition shrink-0"
                  >
                    Voltar
                  </button>
                )}

                {checkoutStep < 4 ? (
                  <button
                    type="button"
                    disabled={cart.length === 0 || geoLoading}
                    onClick={() => void validateAndNext()}
                    className="flex-1 py-3.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-rose-600 hover:brightness-105 text-white font-extrabold text-sm shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition"
                  >
                    <span>
                      {geoLoading
                        ? 'Calculando taxa de entrega...'
                        : checkoutStep === 1
                          ? isMesaMode
                            ? 'Continuar para Dados'
                            : 'Continuar para Entrega'
                          : checkoutStep === 2
                            ? isMesaMode
                              ? 'Revisar Pedido'
                              : 'Ir para Pagamento'
                            : 'Revisar Pedido'}
                    </span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    form="fortal-checkout-form"
                    disabled={placeOrderMut.isPending || cart.length === 0}
                    className="flex-1 py-3.5 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:brightness-105 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    {placeOrderMut.isPending
                      ? 'Enviando pedido...'
                      : isMesaMode
                        ? mesaComanda?.open
                          ? `Adicionar à Comanda · Mesa ${mesaParam}`
                          : `Enviar para a Cozinha · Mesa ${mesaParam}`
                        : 'Confirmar Pedido'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
        )
      })()}

      {/* Modal: Minha Comanda Aberta da Mesa */}
      {isMesaMode && mesaComandaOpen && mesaComanda?.open && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMesaComandaOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-violet-600 text-white flex items-center justify-center font-extrabold text-sm">
                  {mesaParam}
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Comanda · Mesa {mesaParam}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {mesaComanda.rodadas} rodada(s) · Aberta às {mesaComanda.opened_at || '--:--'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMesaComandaOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {mesaComanda.items.map((it, idx) => {
                const addonsUnit = (it.adicionais || []).reduce(
                  (s, a) => s + a.adc_valor * (a.adc_qtd || 1),
                  0,
                )
                const lineTotal = (it.prd_valor + addonsUnit) * it.prd_qtd
                return (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold text-slate-900">
                          {it.prd_qtd}x {it.prd_descr}
                        </span>
                        {it.rodada && (
                          <span className="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 text-[9px] font-extrabold">
                            Rodada {it.rodada}
                            {it.adicionado_em ? ` · ${it.adicionado_em}` : ''}
                          </span>
                        )}
                      </div>
                      {it.prd_obs && (
                        <div className="text-[11px] text-slate-500 mt-0.5">Obs: {it.prd_obs}</div>
                      )}
                    </div>
                    <span className="text-xs font-extrabold text-slate-900 tabular-nums shrink-0">
                      {formatBRL(lineTotal)}
                    </span>
                  </div>
                )
              })}
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Total acumulado
                </span>
                <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                  {formatBRL(mesaComanda.total_cents)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMesaComandaOpen(false)}
                className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                Continuar Pedindo no Cardápio
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
