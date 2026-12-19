import { FormEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import L from 'leaflet'
import {
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  Crosshair,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Navigation,
  Pencil,
  Phone,
  Plus,
  ShoppingBag,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { apiFetch } from '../lib/api'
import { formatBRL } from '../lib/format'

export interface CustomerAddress {
  id: number
  apelido: string
  endereco: string
  numero: string
  bairro: string
  complemento: string
  ponto_referencia: string
  lat: string
  lng: string
  is_principal: boolean
}

export interface CustomerProfile {
  id: number
  nome: string
  celular: string
  endereco: string
  numero: string
  bairro: string
  complemento: string
  ponto_referencia?: string
  lat: string
  lng: string
}

export interface CustomerRecentOrder {
  pedido_num: number
  pedido_sequencial: number
  rastreio: string
  status: number
  status_descr: string
  total_cents: number
  tipo_entrega: string
  data_pedido: string
}

export interface CustomerLoyaltyHistoryItem {
  id: number
  tipo: string
  pontos: number
  descricao: string
  created_at: string
}

export interface CustomerSessionData {
  found: boolean
  requires_password?: boolean
  needs_password_setup?: boolean
  session_token?: string | null
  customer_first_name?: string | null
  customer: CustomerProfile | null
  addresses?: CustomerAddress[]
  orders_count: number
  recent_orders: CustomerRecentOrder[]
  loyalty_points?: number
  loyalty_history?: CustomerLoyaltyHistoryItem[]
}

export function formatPhoneBR(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 2) return d
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

interface CustomerPhoneModalProps {
  sigla: string
  storeName: string
  storeCity?: string
  storeState?: string
  storeLat?: string
  storeLng?: string
  accent: string
  isDark: boolean
  neighborhoods?: Array<{ bairro_id: number; bairro: string; valor_cents: number }>
  requirePassword?: boolean
  initialAddAddress?: boolean
  loyaltyConfig?: {
    ativo: boolean
    modo?: 'carimbos' | 'pontos'
    pontos_por_real: number
    pontos_min_resgate: number
    valor_desconto_cents: number
    max_desconto_percent: number
    validade_dias: number
    pedido_minimo_cents?: number
    bonus_cadastro?: number
    resgate_automatico?: boolean
    cartao_titulo?: string
    cartao_subtitulo?: string
    cartao_cor_fundo?: string
    cartao_cor_destaque?: string
    cartao_icone?: string
  }
  session: CustomerSessionData | null
  onAuthenticated: (data: CustomerSessionData) => void
  onLogout: () => void
  onClose: () => void
}

function createPinIcon(accentColor: string) {
  return L.divIcon({
    className: 'fortal-customer-pin',
    html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);">
      <div style="width:32px;height:32px;border-radius:9999px;background:${accentColor};border:3px solid #ffffff;box-shadow:0 6px 14px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
      </div>
      <div style="width:8px;height:8px;border-radius:9999px;background:rgba(15,23,42,0.35);margin-top:2px;"></div>
    </div>`,
    iconSize: [32, 42],
    iconAnchor: [0, 0],
  })
}

export function CustomerPhoneModal({
  sigla,
  storeName,
  storeCity = 'Fortaleza',
  storeState = 'CE',
  storeLat = '',
  storeLng = '',
  accent,
  isDark,
  neighborhoods = [],
  requirePassword = true,
  initialAddAddress = false,
  loyaltyConfig,
  session,
  onAuthenticated,
  onLogout,
  onClose,
}: CustomerPhoneModalProps) {
  const [step, setStep] = useState<
    'phone' | 'password' | 'setup_password' | 'reset_code' | 'reset_password' | 'name'
  >('phone')
  const [phoneInput, setPhoneInput] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [passwordConfirm, setPasswordConfirm] = useState('')
  const [resetCode, setResetCode] = useState('')
  const [resetInfoMsg, setResetInfoMsg] = useState('')
  const [resetSending, setResetSending] = useState(false)
  const [resetCodeVerifiedAnim, setResetCodeVerifiedAnim] = useState(false)
  const otpInputsRef = useRef<Array<HTMLInputElement | null>>([])
  const [showPwd, setShowPwd] = useState(false)
  const [foundFirstName, setFoundFirstName] = useState('')
  const [needsPwd, setNeedsPwd] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Edição / cadastro de múltiplos endereços + mapa GPS
  const [editingAddr, setEditingAddr] = useState(false)
  const [editingAddrId, setEditingAddrId] = useState<number | null>(null)
  const [editApelido, setEditApelido] = useState('Casa')
  const [editNome, setEditNome] = useState('')
  const [editEndereco, setEditEndereco] = useState('')
  const [editNumero, setEditNumero] = useState('')
  const [editBairro, setEditBairro] = useState('')
  const [editComplemento, setEditComplemento] = useState('')
  const [editReferencia, setEditReferencia] = useState('')
  const [editCoords, setEditCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [gpsStatusMsg, setGpsStatusMsg] = useState('')
  const [gpsLoading, setGpsLoading] = useState(false)
  const [savingAddr, setSavingAddr] = useState(false)
  const [busyAddrId, setBusyAddrId] = useState<number | null>(null)
  const [addrSavedMsg, setAddrSavedMsg] = useState(false)

  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const mapMarkerRef = useRef<L.Marker | null>(null)
  const recentOrdersRef = useRef<HTMLDivElement | null>(null)
  const [highlightOrders, setHighlightOrders] = useState(false)

  const matchNeighborhoodName = (rawBairro: string): string => {
    if (!rawBairro || neighborhoods.length === 0) return rawBairro
    const norm = rawBairro
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
    const found = neighborhoods.find((n) => {
      const nb = n.bairro
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()
      return nb === norm || nb.includes(norm) || norm.includes(nb)
    })
    return found ? found.bairro : rawBairro
  }

  const geocodeTypedAddress = async (
    ruaVal = editEndereco,
    numVal = editNumero,
    bairroVal = editBairro,
    silent = false,
  ): Promise<{ lat: number; lng: number } | null> => {
    const rClean = ruaVal.trim()
    if (!rClean) {
      if (!silent) setError('Informe a Rua / Avenida para localizar no mapa.')
      return null
    }
    setGpsLoading(true)
    if (!silent) setError('')
    setGpsStatusMsg('Buscando endereço no mapa...')
    const queries = [
      [rClean, numVal.trim(), bairroVal.trim(), storeCity, storeState, 'Brasil']
        .filter(Boolean)
        .join(', '),
      [rClean, bairroVal.trim(), storeCity, storeState, 'Brasil']
        .filter(Boolean)
        .join(', '),
      [rClean, storeCity, storeState, 'Brasil'].filter(Boolean).join(', '),
    ]
    try {
      for (const q of queries) {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&q=${encodeURIComponent(q)}&limit=1`,
          { headers: { 'Accept-Language': 'pt-BR' } },
        )
        const arr = await res.json()
        if (Array.isArray(arr) && arr.length > 0) {
          const latN = parseFloat(arr[0].lat)
          const lngN = parseFloat(arr[0].lon)
          if (Number.isFinite(latN) && Number.isFinite(lngN)) {
            const pt = { lat: Number(latN.toFixed(6)), lng: Number(lngN.toFixed(6)) }
            setEditCoords(pt)
            setGpsStatusMsg('Endereço localizado no mapa! Confira ou arraste o pino se precisar.')
            return pt
          }
        }
      }
      setGpsStatusMsg('Não achamos automático — clique no mapa ou use o GPS do celular.')
      return null
    } catch {
      setGpsStatusMsg('Falha ao consultar mapa. Tente usar o GPS.')
      return null
    } finally {
      setGpsLoading(false)
    }
  }

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setError('Seu navegador não suporta localização GPS. Preencha o endereço manualmente.')
      return
    }
    setGpsLoading(true)
    setError('')
    setGpsStatusMsg('Solicitando permissão de GPS ao navegador...')
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6))
        const lng = Number(pos.coords.longitude.toFixed(6))
        setEditCoords({ lat, lng })
        setGpsStatusMsg('GPS capturado! Carregando nome da rua e bairro...')
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1`,
            { headers: { 'Accept-Language': 'pt-BR' } },
          )
          const rev = await res.json()
          const a = rev?.address || {}
          const road = a.road || a.pedestrian || a.residential || a.footway || ''
          const houseNum = a.house_number || ''
          const hood = a.suburb || a.neighbourhood || a.quarter || a.city_district || ''
          if (road) setEditEndereco(road)
          if (houseNum) setEditNumero(houseNum)
          if (hood) setEditBairro(matchNeighborhoodName(hood))
          setGpsStatusMsg(
            'Endereço preenchido pelo seu GPS! Confira os campos, informe o ponto de referência e salve.',
          )
        } catch {
          setGpsStatusMsg('Coordenadas GPS capturadas! Complete os campos abaixo e salve.')
        } finally {
          setGpsLoading(false)
        }
      },
      (err) => {
        setGpsLoading(false)
        if (err.code === 1) {
          setError(
            'Permissão de GPS negada no navegador. Libere a localização ou digite seu endereço e clique em "Localizar no mapa".',
          )
        } else {
          setError('Não foi possível obter seu GPS agora. Digite o endereço e clique em "Localizar no mapa".')
        }
        setGpsStatusMsg('')
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    )
  }

  const openNewAddress = (c: CustomerProfile) => {
    const existingCount = (session?.addresses || []).length
    setEditingAddrId(null)
    setEditApelido(existingCount === 0 ? 'Casa' : 'Casa de amigo')
    setEditNome(c.nome || '')
    setEditEndereco('')
    setEditNumero('')
    setEditBairro('')
    setEditComplemento('')
    setEditReferencia('')
    setEditCoords(null)
    setGpsStatusMsg('Use o GPS para preencher automaticamente onde você está agora!')
    setEditingAddr(true)
    setError('')
  }

  const openEditAddress = (c: CustomerProfile, addr?: CustomerAddress) => {
    setEditingAddrId(addr ? addr.id : null)
    setEditApelido(addr?.apelido || 'Casa')
    setEditNome(c.nome || '')
    const rua = addr ? addr.endereco : c.endereco || ''
    const num = addr ? addr.numero : c.numero || ''
    const bairro = addr ? addr.bairro : c.bairro || ''
    const comp = addr ? addr.complemento : c.complemento || ''
    const ref = addr ? addr.ponto_referencia : c.ponto_referencia || ''
    const latStr = addr ? addr.lat : c.lat
    const lngStr = addr ? addr.lng : c.lng
    setEditEndereco(rua)
    setEditNumero(num)
    setEditBairro(bairro)
    setEditComplemento(comp)
    setEditReferencia(ref)
    const latN = latStr ? parseFloat(latStr) : Number.NaN
    const lngN = lngStr ? parseFloat(lngStr) : Number.NaN
    if (Number.isFinite(latN) && Number.isFinite(lngN)) {
      setEditCoords({ lat: latN, lng: lngN })
      setGpsStatusMsg('Confira se o pino no mapa está no local correto.')
    } else {
      setEditCoords(null)
      setGpsStatusMsg('')
      if (rua.trim()) {
        void geocodeTypedAddress(rua, num, bairro)
      }
    }
    setEditingAddr(true)
    setError('')
  }

  // Abre direto no formulário de novo endereço quando acionado pelo checkout
  useEffect(() => {
    if (initialAddAddress && session?.customer && !editingAddr) {
      openNewAddress(session.customer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAddAddress])

  // Inicializa / atualiza mapa Leaflet interativo quando está editando ou visualizando com coords
  useEffect(() => {
    const logged = session?.customer
    const savedLat = logged?.lat ? parseFloat(logged.lat) : Number.NaN
    const savedLng = logged?.lng ? parseFloat(logged.lng) : Number.NaN
    const savedCoords =
      Number.isFinite(savedLat) && Number.isFinite(savedLng)
        ? { lat: savedLat, lng: savedLng }
        : null

    const shouldShowMap = editingAddr || Boolean(savedCoords)
    if (!shouldShowMap || !mapContainerRef.current) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
        mapMarkerRef.current = null
      }
      return
    }

    const fallbackLat = storeLat && !Number.isNaN(parseFloat(storeLat)) ? parseFloat(storeLat) : -3.7319
    const fallbackLng = storeLng && !Number.isNaN(parseFloat(storeLng)) ? parseFloat(storeLng) : -38.5267
    const activePt = editingAddr
      ? editCoords || { lat: fallbackLat, lng: fallbackLng }
      : savedCoords || { lat: fallbackLat, lng: fallbackLng }
    const hasExactPin = editingAddr ? Boolean(editCoords) : Boolean(savedCoords)

    // Se o elemento DOM do mapa mudou (ex: saiu do modo edição para visualização), recria a instância Leaflet
    if (
      mapInstanceRef.current &&
      mapInstanceRef.current.getContainer() !== mapContainerRef.current
    ) {
      mapInstanceRef.current.remove()
      mapInstanceRef.current = null
      mapMarkerRef.current = null
    }

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [activePt.lat, activePt.lng],
        zoom: hasExactPin ? 16 : 13,
        zoomControl: true,
        attributionControl: false,
      })
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map)
      mapInstanceRef.current = map
      setTimeout(() => map.invalidateSize(), 120)
    } else {
      mapInstanceRef.current.setView([activePt.lat, activePt.lng], hasExactPin ? 16 : 13)
      setTimeout(() => mapInstanceRef.current?.invalidateSize(), 80)
    }

    const map = mapInstanceRef.current
    if (mapMarkerRef.current) {
      mapMarkerRef.current.remove()
      mapMarkerRef.current = null
    }

    if (hasExactPin) {
      const marker = L.marker([activePt.lat, activePt.lng], {
        icon: createPinIcon(accent),
        draggable: editingAddr,
      }).addTo(map)

      if (editingAddr) {
        marker.on('dragend', () => {
          const p = marker.getLatLng()
          setEditCoords({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) })
          setGpsStatusMsg('Posição ajustada manualmente no mapa!')
        })
      }
      mapMarkerRef.current = marker
    }

    map.off('click')
    if (editingAddr) {
      map.on('click', (ev: L.LeafletMouseEvent) => {
        setEditCoords({
          lat: Number(ev.latlng.lat.toFixed(6)),
          lng: Number(ev.latlng.lng.toFixed(6)),
        })
        setGpsStatusMsg('Pino marcado no local clicado do mapa!')
      })
    }
  }, [editingAddr, editCoords, session?.customer, accent, storeLat, storeLng])

  // Limpa instância do mapa ao desmontar modal
  useEffect(() => {
    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove()
        mapInstanceRef.current = null
        mapMarkerRef.current = null
      }
    }
  }, [])

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault()
    if (!session?.customer) return
    if (editNome.trim().length < 2) {
      setError('Informe seu nome completo.')
      return
    }
    if (!editEndereco.trim() || !editNumero.trim()) {
      setError('Informe a Rua/Avenida e o Número do seu endereço.')
      return
    }
    if (!editReferencia.trim()) {
      setError('Informe um Ponto de Referência (obrigatório para facilitar a entrega).')
      return
    }
    setSavingAddr(true)
    setError('')
    try {
      // Se o cliente digitou o endereço sem clicar em GPS/Confirmar no mapa, localiza automaticamente antes de salvar
      let finalCoords = editCoords
      if (!finalCoords && editEndereco.trim()) {
        finalCoords = await geocodeTypedAddress(
          editEndereco.trim(),
          editNumero.trim(),
          editBairro.trim(),
          true,
        )
      }

      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer/addresses`,
        {
          method: 'POST',
          body: JSON.stringify({
            phone: session.customer.celular.replace(/\D/g, ''),
            id: editingAddrId ?? undefined,
            apelido: editApelido.trim() || 'Outro endereço',
            nome: editNome.trim(),
            endereco: editEndereco.trim(),
            numero: editNumero.trim(),
            bairro: editBairro.trim(),
            complemento: editComplemento.trim(),
            ponto_referencia: editReferencia.trim(),
            lat: finalCoords ? String(finalCoords.lat) : undefined,
            lng: finalCoords ? String(finalCoords.lng) : undefined,
            set_principal: true,
          }),
        },
      )
      if (res.customer) {
        onAuthenticated(res)
        setEditingAddr(false)
        setEditingAddrId(null)
        setAddrSavedMsg(true)
        setTimeout(() => setAddrSavedMsg(false), 3000)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar endereço')
    } finally {
      setSavingAddr(false)
    }
  }

  const handleSelectAddress = async (addrId: number) => {
    if (!session?.customer) return
    setBusyAddrId(addrId)
    setError('')
    try {
      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer/addresses/${addrId}/select`,
        {
          method: 'PUT',
          body: JSON.stringify({
            phone: session.customer.celular.replace(/\D/g, ''),
          }),
        },
      )
      if (res.customer) {
        onAuthenticated(res)
        setAddrSavedMsg(true)
        setTimeout(() => setAddrSavedMsg(false), 2500)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao trocar endereço')
    } finally {
      setBusyAddrId(null)
    }
  }

  const handleDeleteAddress = async (addrId: number) => {
    if (!session?.customer) return
    setBusyAddrId(addrId)
    setError('')
    try {
      const phone = session.customer.celular.replace(/\D/g, '')
      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer/addresses/${addrId}?phone=${encodeURIComponent(phone)}`,
        { method: 'DELETE' },
      )
      if (res.customer) {
        onAuthenticated(res)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover endereço')
    } finally {
      setBusyAddrId(null)
    }
  }

  const handleLookupPhone = async (e: FormEvent) => {
    e.preventDefault()
    const digits = phoneInput.replace(/\D/g, '')
    if (digits.length < 10 || digits.length > 11) {
      setError('Digite seu WhatsApp com DDD (ex: 85 99999-9999)')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer?phone=${encodeURIComponent(digits)}`,
      )
      setPasswordInput('')
      setPasswordConfirm('')
      if (res.found && res.customer) {
        onAuthenticated(res)
      } else if (res.found && res.requires_password) {
        setFoundFirstName(res.customer_first_name || '')
        setStep(res.needs_password_setup ? 'setup_password' : 'password')
      } else {
        setNeedsPwd(Boolean(res.requires_password ?? requirePassword ?? true))
        setStep('name')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao verificar telefone')
    } finally {
      setLoading(false)
    }
  }

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (passwordInput.trim().length < 4) {
      setError('A senha deve ter pelo menos 4 caracteres.')
      return
    }
    if (step === 'setup_password' && passwordInput.trim() !== passwordConfirm.trim()) {
      setError('As senhas digitadas não conferem.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer`,
        {
          method: 'POST',
          body: JSON.stringify({
            phone: phoneInput.replace(/\D/g, ''),
            password: passwordInput.trim(),
          }),
        },
      )
      if (res.customer) {
        onAuthenticated(res)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Senha incorreta')
    } finally {
      setLoading(false)
    }
  }

  const handleSendResetCode = async () => {
    const digits = phoneInput.replace(/\D/g, '')
    if (digits.length < 10) {
      setError('Informe um telefone válido com DDD.')
      return
    }
    setResetSending(true)
    setError('')
    setResetInfoMsg('')
    try {
      const res = await apiFetch<{ sent?: boolean; message?: string }>(
        `/api/public/stores/${sigla}/customer/forgot-password`,
        {
          method: 'POST',
          body: JSON.stringify({ phone: digits }),
        },
      )
      setResetCode('')
      setResetCodeVerifiedAnim(false)
      setPasswordInput('')
      setPasswordConfirm('')
      setResetInfoMsg(
        res.message || 'Enviamos um código de 6 dígitos para o seu WhatsApp!',
      )
      setStep('reset_code')
      setTimeout(() => otpInputsRef.current[0]?.focus(), 120)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível enviar o código agora.',
      )
    } finally {
      setResetSending(false)
    }
  }

  const handleVerifyResetCode = async (e?: FormEvent, explicitCode?: string) => {
    if (e) e.preventDefault()
    const cleanCode = (explicitCode ?? resetCode).replace(/\D/g, '')
    if (cleanCode.length !== 6) {
      setError('Digite os 6 dígitos do código enviado no seu WhatsApp.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await apiFetch<{ valid: boolean }>(
        `/api/public/stores/${sigla}/customer/verify-reset-code`,
        {
          method: 'POST',
          body: JSON.stringify({
            phone: phoneInput.replace(/\D/g, ''),
            code: cleanCode,
          }),
        },
      )
      // Toca a animação exclusiva FortalDelivery antes de liberar os campos de nova senha
      setResetCodeVerifiedAnim(true)
      setTimeout(() => {
        setStep('reset_password')
        setResetCodeVerifiedAnim(false)
      }, 1150)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código inválido ou expirado.')
    } finally {
      setLoading(false)
    }
  }

  const handleOtpDigitChange = (idx: number, raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '')
    setError('')
    if (digitsOnly.length > 1) {
      // Suporte a colar o código inteiro (6 dígitos) de uma vez
      const pasted = digitsOnly.slice(0, 6)
      setResetCode(pasted)
      const nextIdx = Math.min(5, pasted.length)
      otpInputsRef.current[nextIdx]?.focus()
      if (pasted.length === 6) {
        void handleVerifyResetCode(undefined, pasted)
      }
      return
    }
    const arr = Array.from({ length: 6 }, (_, i) => (i === idx ? digitsOnly : resetCode[i] || ''))
    const nextCode = arr.join('')
    setResetCode(nextCode)
    if (digitsOnly && idx < 5) {
      otpInputsRef.current[idx + 1]?.focus()
    }
    if (nextCode.length === 6 && !nextCode.includes(' ')) {
      void handleVerifyResetCode(undefined, nextCode)
    }
  }

  const handleResetPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const cleanCode = resetCode.replace(/\D/g, '')
    if (cleanCode.length !== 6) {
      setError('Digite o código de 6 dígitos que enviamos no seu WhatsApp.')
      return
    }
    if (passwordInput.trim().length < 4) {
      setError('A nova senha deve ter pelo menos 4 caracteres.')
      return
    }
    if (passwordInput.trim() !== passwordConfirm.trim()) {
      setError('As senhas digitadas não conferem.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({
            phone: phoneInput.replace(/\D/g, ''),
            code: cleanCode,
            new_password: passwordInput.trim(),
          }),
        },
      )
      if (res.customer) {
        onAuthenticated(res)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código inválido ou expirado.')
    } finally {
      setLoading(false)
    }
  }

  const handleRegisterName = async (e: FormEvent) => {
    e.preventDefault()
    if (nameInput.trim().length < 2) {
      setError('Informe seu nome para continuar')
      return
    }
    if (needsPwd) {
      if (passwordInput.trim().length < 4) {
        setError('Crie uma senha de pelo menos 4 caracteres para proteger sua conta.')
        return
      }
      if (passwordInput.trim() !== passwordConfirm.trim()) {
        setError('As senhas digitadas não conferem.')
        return
      }
    }
    setLoading(true)
    setError('')
    try {
      const res = await apiFetch<CustomerSessionData>(
        `/api/public/stores/${sigla}/customer`,
        {
          method: 'POST',
          body: JSON.stringify({
            phone: phoneInput.replace(/\D/g, ''),
            nome: nameInput.trim(),
            password: passwordInput.trim() || undefined,
          }),
        },
      )
      if (res.customer) {
        onAuthenticated(res)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao entrar')
    } finally {
      setLoading(false)
    }
  }

  const loggedCustomer = session?.customer || null

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[88vh] flex flex-col overflow-hidden ${
          isDark ? 'bg-neutral-900 text-white' : 'bg-white text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b flex items-center justify-between gap-3 ${
            isDark ? 'border-neutral-800' : 'border-slate-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0"
              style={{ backgroundColor: accent }}
            >
              {loggedCustomer ? (
                <User className="w-4 h-4" />
              ) : (
                <Phone className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-sm leading-tight truncate">
                {loggedCustomer
                  ? `Olá, ${loggedCustomer.nome.split(/\s+/)[0]}!`
                  : 'Entrar com seu telefone'}
              </h3>
              <p className="text-[11px] text-neutral-400 truncate">
                {loggedCustomer
                  ? formatPhoneBR(loggedCustomer.celular)
                  : storeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-lg cursor-pointer ${
              isDark
                ? 'text-neutral-400 hover:bg-neutral-800'
                : 'text-slate-400 hover:bg-slate-100'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {loggedCustomer ? (
            <>
              {/* Cartão Fidelidade Digital (quando ativo na loja e fora do modo edição de endereço) */}
              {loyaltyConfig?.ativo && !editingAddr && (() => {
                const isStamps = loyaltyConfig.modo === 'carimbos'
                const pts = session?.loyalty_points ?? 0
                const goal = Math.max(1, loyaltyConfig.pontos_min_resgate || (isStamps ? 10 : 100))
                const pct = Math.min(100, Math.round((pts / goal) * 100))
                const missing = Math.max(0, goal - pts)
                const ready = pts >= goal
                const hist = session?.loyalty_history || []
                const stampSlots = Math.min(goal, 12)
                const filledSlots = Math.min(stampSlots, pts)
                const unitPlural = isStamps ? 'carimbos' : 'pontos'
                const unitShort = isStamps ? 'carimbos' : 'pts'
                const cardBg = loyaltyConfig.cartao_cor_fundo || '#0f172a'
                const cardAccent = loyaltyConfig.cartao_cor_destaque || '#f59e0b'
                const cardIcon = loyaltyConfig.cartao_icone || '★'
                const cardTitle = loyaltyConfig.cartao_titulo || 'Cartão Fidelidade'
                return (
                  <div
                    className="rounded-2xl overflow-hidden shadow-lg border text-white p-4 space-y-3 relative"
                    style={{
                      background: `linear-gradient(135deg, ${cardBg} 0%, ${cardBg}dd 65%, ${cardAccent}55 100%)`,
                      borderColor: `${cardAccent}55`,
                    }}
                  >
                    <div
                      className="pointer-events-none absolute -top-8 -right-8 w-28 h-28 rounded-full blur-2xl opacity-35"
                      style={{ background: cardAccent }}
                    />
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div>
                        <div
                          className="text-[10px] font-black uppercase tracking-[0.18em] flex items-center gap-1"
                          style={{ color: cardAccent }}
                        >
                          <span>{cardIcon}</span>
                          <span>{cardTitle}</span>
                        </div>
                        <div className="text-xs font-extrabold text-white/90 truncate max-w-[200px]">
                          {loyaltyConfig.cartao_subtitulo || storeName}
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className="text-2xl font-black leading-none tabular-nums"
                          style={{ color: cardAccent }}
                        >
                          {pts}
                        </div>
                        <div className="text-[10px] font-bold text-white/70 uppercase">
                          {unitPlural}
                        </div>
                      </div>
                    </div>

                    {/* Carimbos visuais ou Barra de progresso para o prêmio */}
                    <div className="relative z-10 space-y-2">
                      {isStamps ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {Array.from({ length: stampSlots }).map((_, idx) => {
                            const filled = idx < filledSlots
                            return (
                              <div
                                key={idx}
                                className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black border transition ${
                                  filled
                                    ? 'text-slate-950 shadow-sm'
                                    : 'bg-white/10 border-white/20 text-white/40'
                                }`}
                                style={
                                  filled
                                    ? {
                                        background: ready ? '#34d399' : cardAccent,
                                        borderColor: ready ? '#34d399' : cardAccent,
                                      }
                                    : undefined
                                }
                              >
                                {filled ? cardIcon : idx + 1}
                              </div>
                            )
                          })}
                          {goal > 12 && (
                            <span className="text-[11px] font-bold text-white/75">
                              +{goal - 12}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(4, pct)}%`,
                              background: ready ? '#34d399' : cardAccent,
                            }}
                          />
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        {ready ? (
                          <span className="font-extrabold text-emerald-300">
                            🎉 Resgate liberado: {formatBRL(loyaltyConfig.valor_desconto_cents)} OFF na sacola!
                          </span>
                        ) : (
                          <span className="font-semibold text-white/85">
                            Faltam <b className="text-amber-300">{missing} {unitShort}</b> para ganhar{' '}
                            <b className="text-emerald-300">
                              {formatBRL(loyaltyConfig.valor_desconto_cents)} OFF
                            </b>
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-white/60 shrink-0">
                          {pts}/{goal}
                        </span>
                      </div>
                    </div>

                    {/* Extrato recente de pontos/carimbos */}
                    {hist.length > 0 && (
                      <div className="relative z-10 pt-2 border-t border-white/10 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">
                          Últimas movimentações
                        </div>
                        {hist.slice(0, 4).map((h) => (
                          <div
                            key={h.id}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-white/80 truncate">{h.descricao}</span>
                            <span
                              className={`font-extrabold tabular-nums shrink-0 ${
                                h.pontos >= 0 ? 'text-emerald-300' : 'text-rose-300'
                              }`}
                            >
                              {h.pontos >= 0 ? `+${h.pontos}` : h.pontos}{' '}
                              {isStamps ? (Math.abs(h.pontos) === 1 ? 'carimbo' : 'carimbos') : 'pts'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Resumo do cliente + Endereço Salvo Editável */}
              <div
                className={`p-4 rounded-2xl border space-y-2.5 ${
                  isDark
                    ? 'bg-neutral-800/50 border-neutral-800'
                    : 'bg-slate-50 border-slate-200/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">
                    Seus dados e endereços salvos
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      recentOrdersRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      setHighlightOrders(true)
                      setTimeout(() => setHighlightOrders(false), 1400)
                    }}
                    className="px-2.5 py-1 rounded-full text-[11px] font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110 active:scale-95 transition shadow-2xs"
                    style={{ backgroundColor: accent }}
                    title="Ver meus pedidos recentes"
                  >
                    {session?.orders_count ?? 0}{' '}
                    {(session?.orders_count ?? 0) === 1 ? 'pedido' : 'pedidos'}
                  </button>
                </div>

                {addrSavedMsg && (
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-600 text-xs font-bold inline-flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5" />
                    Endereço atualizado para suas entregas!
                  </div>
                )}

                {editingAddr ? (
                  <form onSubmit={handleSaveAddress} className="space-y-3 pt-1">
                    {/* Botão principal de GPS logo no topo ao cadastrar/editar endereço */}
                    <button
                      type="button"
                      disabled={gpsLoading}
                      onClick={handleUseBrowserGps}
                      className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:brightness-110 disabled:opacity-60 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm cursor-pointer transition active:scale-[0.99]"
                    >
                      {gpsLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Navigation className="w-4 h-4" />
                      )}
                      {gpsLoading
                        ? 'Obtendo localização pelo GPS...'
                        : 'Usar meu GPS agora (preenche o endereço automático)'}
                    </button>

                    {/* Identificação / Apelido do endereço */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-neutral-400">
                        {editingAddrId ? 'Nome deste endereço' : 'Onde é este novo endereço?'}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {['Casa', 'Trabalho', 'Casa de amigo', 'Outro'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setEditApelido(preset)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold border cursor-pointer transition ${
                              editApelido.toLowerCase() === preset.toLowerCase()
                                ? 'text-white border-transparent'
                                : isDark
                                  ? 'bg-neutral-900 border-neutral-700 text-neutral-300'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                            style={
                              editApelido.toLowerCase() === preset.toLowerCase()
                                ? { backgroundColor: accent }
                                : undefined
                            }
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <input
                        value={editApelido}
                        onChange={(e) => setEditApelido(e.target.value)}
                        placeholder="Ex: Casa, Trabalho, Casa da Mãe, Casa do João..."
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold outline-none ${
                          isDark
                            ? 'bg-neutral-900 border-neutral-700 text-white'
                            : 'bg-white border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>

                    {/* Botão secundário para localizar no mapa pelo texto digitado */}
                    <button
                      type="button"
                      disabled={gpsLoading || !editEndereco.trim()}
                      onClick={() => void geocodeTypedAddress()}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-50 ${
                        isDark
                          ? 'bg-neutral-900 border-neutral-700 text-slate-200 hover:bg-neutral-800'
                          : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <Crosshair className="w-3.5 h-3.5 text-rose-500" />
                      Localizar endereço digitado no mapa
                    </button>

                    {/* Mapa Interativo de Confirmação */}
                    <div className="space-y-1.5">
                      <div className="relative h-44 w-full rounded-2xl overflow-hidden border border-slate-200 shadow-xs bg-slate-200">
                        <div ref={mapContainerRef} className="w-full h-full z-0" />
                      </div>
                      <div
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center justify-between gap-2 ${
                          editCoords
                            ? isDark
                              ? 'bg-emerald-950/50 border border-emerald-800 text-emerald-300'
                              : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                            : isDark
                              ? 'bg-neutral-900 border border-neutral-700 text-neutral-300'
                              : 'bg-amber-50 border border-amber-200 text-amber-800'
                        }`}
                      >
                        <span className="truncate">
                          {gpsStatusMsg ||
                            (editCoords
                              ? 'Local marcado! Arraste o pino ou clique no mapa se precisar ajustar.'
                              : 'Clique em "Usar meu GPS" ou toque no mapa para marcar sua casa.')}
                        </span>
                        {editCoords && (
                          <span className="text-[10px] font-mono opacity-80 shrink-0">
                            {editCoords.lat.toFixed(4)}, {editCoords.lng.toFixed(4)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                        Seu nome *
                      </label>
                      <input
                        required
                        value={editNome}
                        onChange={(e) => setEditNome(e.target.value)}
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold outline-none ${
                          isDark
                            ? 'bg-neutral-900 border-neutral-700 text-white'
                            : 'bg-white border-slate-200 text-slate-900'
                        }`}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                          Rua / Avenida *
                        </label>
                        <input
                          required
                          value={editEndereco}
                          onChange={(e) => setEditEndereco(e.target.value)}
                          placeholder="Ex: Rua Bom Jesus"
                          className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                            isDark
                              ? 'bg-neutral-900 border-neutral-700 text-white'
                              : 'bg-white border-slate-200 text-slate-900'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                          Número *
                        </label>
                        <input
                          required
                          value={editNumero}
                          onChange={(e) => setEditNumero(e.target.value)}
                          onBlur={() => {
                            if (!editCoords && editEndereco.trim() && editNumero.trim()) {
                              void geocodeTypedAddress(editEndereco, editNumero, editBairro, true)
                            }
                          }}
                          placeholder="Ex: 120"
                          className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                            isDark
                              ? 'bg-neutral-900 border-neutral-700 text-white'
                              : 'bg-white border-slate-200 text-slate-900'
                          }`}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                          Bairro
                        </label>
                        <input
                          list={neighborhoods.length > 0 ? 'fortal-customer-bairros' : undefined}
                          value={editBairro}
                          onChange={(e) => setEditBairro(e.target.value)}
                          placeholder="Digite ou escolha o bairro"
                          className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                            isDark
                              ? 'bg-neutral-900 border-neutral-700 text-white'
                              : 'bg-white border-slate-200 text-slate-900'
                          }`}
                        />
                        {neighborhoods.length > 0 && (
                          <datalist id="fortal-customer-bairros">
                            {neighborhoods.map((n) => (
                              <option key={n.bairro_id} value={n.bairro} />
                            ))}
                          </datalist>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-neutral-400 mb-1">
                          Complemento
                        </label>
                        <input
                          value={editComplemento}
                          onChange={(e) => setEditComplemento(e.target.value)}
                          placeholder="Casa, apto, bloco..."
                          className={`w-full px-3 py-2 rounded-xl border text-xs outline-none ${
                            isDark
                              ? 'bg-neutral-900 border-neutral-700 text-white'
                              : 'bg-white border-slate-200 text-slate-900'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Ponto de Referência Obrigatório */}
                    <div>
                      <label className="block text-[11px] font-extrabold text-rose-600 mb-1">
                        Ponto de referência * (obrigatório)
                      </label>
                      <input
                        required
                        value={editReferencia}
                        onChange={(e) => setEditReferencia(e.target.value)}
                        placeholder="Ex: Em frente à padaria, portão preto, próximo ao mercadinho"
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold outline-none ${
                          isDark
                            ? 'bg-neutral-900 border-neutral-700 text-white focus:border-rose-500'
                            : 'bg-white border-rose-200 text-slate-900 focus:border-rose-500'
                        }`}
                      />
                    </div>

                    {error && (
                      <div className="text-xs font-bold text-rose-500">{error}</div>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingAddr(false)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-neutral-400 hover:bg-neutral-200/30 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={savingAddr}
                        style={{ backgroundColor: accent }}
                        className="px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 shadow-xs"
                      >
                        {savingAddr ? 'Salvando...' : 'Confirmar e Salvar Endereço'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="text-sm font-extrabold">{loggedCustomer.nome}</div>

                    {/* Lista de múltiplos endereços salvos */}
                    {(session?.addresses && session.addresses.length > 0) ? (
                      <div className="space-y-2">
                        {session.addresses.map((addr) => (
                          <div
                            key={addr.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (addr.is_principal) {
                                openEditAddress(loggedCustomer, addr)
                              } else {
                                void handleSelectAddress(addr.id)
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                if (addr.is_principal) openEditAddress(loggedCustomer, addr)
                                else void handleSelectAddress(addr.id)
                              }
                            }}
                            className={`p-3 rounded-xl border transition space-y-1.5 cursor-pointer active:scale-[0.99] ${
                              addr.is_principal
                                ? isDark
                                  ? 'bg-emerald-950/30 border-emerald-700/60 hover:border-emerald-500'
                                  : 'bg-white border-emerald-300 shadow-2xs hover:border-emerald-400'
                                : isDark
                                  ? 'bg-neutral-900/60 border-neutral-800 hover:border-neutral-600'
                                  : 'bg-white/80 border-slate-200/80 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <MapPin
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: addr.is_principal ? '#10b981' : accent }}
                                />
                                <span className="text-xs font-extrabold truncate">
                                  {addr.apelido || 'Endereço'}
                                </span>
                                {addr.is_principal && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[10px] font-extrabold shrink-0">
                                    ✓ Em uso
                                  </span>
                                )}
                              </div>
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => openEditAddress(loggedCustomer, addr)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  title="Editar endereço"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyAddrId === addr.id}
                                  onClick={() => void handleDeleteAddress(addr.id)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                                  title="Excluir endereço"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="text-xs text-neutral-500 dark:text-neutral-300 pl-5 leading-snug">
                              {[addr.endereco, addr.numero, addr.bairro, addr.complemento]
                                .filter(Boolean)
                                .join(', ')}
                            </div>

                            {addr.ponto_referencia && (
                              <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 pl-5">
                                📌 Referência: {addr.ponto_referencia}
                              </div>
                            )}

                            {addr.lat &&
                            addr.lng &&
                            Number.isFinite(parseFloat(addr.lat)) &&
                            Number.isFinite(parseFloat(addr.lng)) ? (
                              <div className="text-[10.5px] font-bold text-emerald-600 pl-5 flex items-center gap-1">
                                <Check className="w-3 h-3" />
                                GPS confirmado no mapa
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEditAddress(loggedCustomer, addr)}
                                className="text-[10.5px] font-bold text-amber-600 hover:underline pl-5 cursor-pointer"
                              >
                                📍 Sem pino no mapa — toque aqui para confirmar localização
                              </button>
                            )}

                            {!addr.is_principal && (
                              <div className="pl-5 pt-1">
                                <button
                                  type="button"
                                  disabled={busyAddrId === addr.id}
                                  onClick={() => void handleSelectAddress(addr.id)}
                                  style={{ color: accent }}
                                  className="text-[11px] font-extrabold hover:underline cursor-pointer disabled:opacity-50 inline-flex items-center gap-1"
                                >
                                  {busyAddrId === addr.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Check className="w-3 h-3" />
                                  )}
                                  Usar este endereço para entrega
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : loggedCustomer.endereco ? (
                      <div className="space-y-1.5">
                        <div className="flex items-start gap-1.5 text-xs text-neutral-500 dark:text-neutral-300">
                          <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-rose-500" />
                          <span>
                            {[
                              loggedCustomer.endereco,
                              loggedCustomer.numero,
                              loggedCustomer.bairro,
                              loggedCustomer.complemento,
                            ]
                              .filter(Boolean)
                              .join(', ')}
                          </span>
                        </div>
                        {loggedCustomer.ponto_referencia && (
                          <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300 pl-5">
                            📌 Referência: {loggedCustomer.ponto_referencia}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-neutral-400">
                        Nenhum endereço salvo ainda.
                      </p>
                    )}

                    {/* Mini-mapa de confirmação do endereço em uso */}
                    {loggedCustomer.lat &&
                      loggedCustomer.lng &&
                      Number.isFinite(parseFloat(loggedCustomer.lat)) &&
                      Number.isFinite(parseFloat(loggedCustomer.lng)) && (
                        <div className="space-y-1 pt-1">
                          <div className="relative h-32 w-full rounded-2xl overflow-hidden border border-slate-200 shadow-2xs">
                            <div ref={mapContainerRef} className="w-full h-full z-0" />
                          </div>
                          <div className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            Localização confirmada no mapa para a entrega
                          </div>
                        </div>
                      )}

                    {error && (
                      <div className="text-xs font-bold text-rose-500">{error}</div>
                    )}

                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          openNewAddress(loggedCustomer)
                          setTimeout(() => handleUseBrowserGps(), 120)
                        }}
                        className="w-full py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs"
                      >
                        <Navigation className="w-4 h-4" />
                        Novo endereço usando meu GPS agora
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewAddress(loggedCustomer)}
                        className={`w-full py-2.5 px-3 rounded-xl border-2 border-dashed text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                          isDark
                            ? 'border-neutral-700 hover:bg-neutral-800 text-white'
                            : 'border-slate-300 hover:bg-white text-slate-800'
                        }`}
                        style={{ color: accent, borderColor: `${accent}66` }}
                      >
                        <Plus className="w-4 h-4" />
                        Cadastrar novo endereço manualmente
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Meus pedidos recentes */}
              <div
                ref={recentOrdersRef}
                className={`space-y-2 rounded-2xl transition-all duration-300 ${
                  highlightOrders ? 'ring-2 ring-orange-400/70 p-2 -m-2 bg-orange-50/40' : ''
                }`}
              >
                <div className="text-xs font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5" />
                  Meus pedidos recentes
                </div>
                {(session?.recent_orders || []).length === 0 ? (
                  <div
                    className={`p-5 rounded-2xl border text-center text-xs text-neutral-400 ${
                      isDark ? 'border-neutral-800' : 'border-slate-200/80'
                    }`}
                  >
                    Você ainda não fez pedidos nesta loja.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(session?.recent_orders || []).map((ord) => (
                      <Link
                        key={ord.pedido_num}
                        to={`/pedido/${ord.rastreio}`}
                        onClick={onClose}
                        className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition ${
                          isDark
                            ? 'bg-neutral-800/40 border-neutral-800 hover:border-neutral-700'
                            : 'bg-white border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold">
                              Pedido #{ord.pedido_sequencial}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                ord.status === 5
                                  ? 'bg-rose-500/15 text-rose-500'
                                  : ord.status === 4 || ord.status === 6
                                    ? 'bg-emerald-500/15 text-emerald-600'
                                    : 'bg-amber-500/15 text-amber-600'
                              }`}
                            >
                              {ord.status_descr}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-neutral-400 mt-1">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {ord.data_pedido}
                            </span>
                            <span>•</span>
                            <span className="font-bold tabular-nums">
                              {formatBRL(ord.total_cents)}
                            </span>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-neutral-400 shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onLogout}
                className={`w-full py-2.5 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  isDark
                    ? 'border-neutral-800 text-neutral-400 hover:bg-neutral-800 hover:text-white'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <LogOut className="w-3.5 h-3.5" />
                Sair ou trocar telefone
              </button>
            </>
          ) : step === 'phone' ? (
            <form onSubmit={handleLookupPhone} className="space-y-4">
              <p className="text-xs text-neutral-400 leading-relaxed">
                Informe seu número de WhatsApp para preencher seus dados automaticamente e acompanhar seus pedidos.
              </p>

              <div>
                <label className="block text-xs font-bold mb-1.5">
                  Seu WhatsApp / Telefone
                </label>
                <input
                  autoFocus
                  type="tel"
                  inputMode="tel"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(formatPhoneBR(e.target.value))
                    setError('')
                  }}
                  placeholder="(85) 99999-9999"
                  className={`w-full px-4 py-3 rounded-xl border text-base font-bold tracking-wide outline-none ${
                    isDark
                      ? 'bg-neutral-800 border-neutral-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                  }`}
                />
              </div>

              {error && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-bold text-rose-500">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: accent }}
                className="w-full py-3 rounded-xl text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 transition disabled:opacity-50"
              >
                <span>{loading ? 'Verificando...' : 'Continuar'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : step === 'password' || step === 'setup_password' ? (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
                  isDark
                    ? 'bg-neutral-800/50 border-neutral-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <span className="font-bold">{phoneInput}</span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('phone')
                    setPasswordInput('')
                    setPasswordConfirm('')
                    setError('')
                  }}
                  className="text-[11px] font-bold underline cursor-pointer"
                  style={{ color: accent }}
                >
                  Alterar
                </button>
              </div>

              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-950 text-xs">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <div>
                  <div className="font-extrabold">
                    {step === 'setup_password'
                      ? `Olá${foundFirstName ? `, ${foundFirstName}` : ''}! Proteja sua conta`
                      : `Olá${foundFirstName ? `, ${foundFirstName}` : ''}! Digite sua senha`}
                  </div>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    {step === 'setup_password'
                      ? 'Crie uma senha para proteger seus endereços, pontos de fidelidade e histórico de pedidos.'
                      : 'Informe sua senha para acessar seus endereços, pontos de fidelidade e pedidos.'}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">
                  {step === 'setup_password' ? 'Crie sua senha (mín. 4 caracteres)' : 'Sua senha'}
                </label>
                <div className="relative">
                  <input
                    autoFocus
                    type={showPwd ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value)
                      setError('')
                    }}
                    placeholder="••••••"
                    className={`w-full pl-4 pr-10 py-3 rounded-xl border text-sm font-semibold outline-none ${
                      isDark
                        ? 'bg-neutral-800 border-neutral-700 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {step === 'setup_password' && (
                <div>
                  <label className="block text-xs font-bold mb-1.5">Confirme sua senha</label>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    value={passwordConfirm}
                    onChange={(e) => {
                      setPasswordConfirm(e.target.value)
                      setError('')
                    }}
                    placeholder="••••••"
                    className={`w-full px-4 py-3 rounded-xl border text-sm font-semibold outline-none ${
                      isDark
                        ? 'bg-neutral-800 border-neutral-700 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                    }`}
                  />
                </div>
              )}

              {error && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-bold text-rose-500">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: accent }}
                className="w-full py-3 rounded-xl text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 transition disabled:opacity-50"
              >
                <span>
                  {loading
                    ? 'Verificando...'
                    : step === 'setup_password'
                      ? 'Salvar senha e entrar'
                      : 'Entrar na minha conta'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {step === 'password' && (
                <button
                  type="button"
                  disabled={resetSending}
                  onClick={() => void handleSendResetCode()}
                  className="w-full py-2.5 rounded-xl border border-dashed text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-50 hover:bg-slate-50"
                  style={{ color: accent, borderColor: `${accent}66` }}
                >
                  {resetSending ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Enviando código no WhatsApp...</span>
                    </>
                  ) : (
                    <span>Esqueci minha senha · Enviar código no WhatsApp</span>
                  )}
                </button>
              )}
            </form>
          ) : step === 'reset_code' ? (
            <form onSubmit={(e) => void handleVerifyResetCode(e)} className="space-y-4">
              {/* Cena animada exclusiva FortalDelivery — pôr do sol de Fortaleza + motoboy ilustrado */}
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#FF6B00] via-[#E11D48] to-[#881337] p-4 text-white shadow-xl border border-white/15">
                {/* Brilho de sol quente no horizonte */}
                <div className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full bg-amber-300/25 blur-2xl" />
                <div className="pointer-events-none absolute -bottom-12 -left-10 w-36 h-36 rounded-full bg-orange-400/25 blur-2xl" />

                {/* Skyline de Fortaleza em paralaxe suave */}
                {!resetCodeVerifiedAnim && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-7 h-16 overflow-hidden opacity-20">
                    <div className="fortal-city-scroll flex w-[200%] h-full">
                      {[0, 1].map((dup) => (
                        <svg
                          key={dup}
                          viewBox="0 0 360 70"
                          preserveAspectRatio="none"
                          className="w-1/2 h-full shrink-0"
                          fill="#FFFFFF"
                        >
                          <rect x="8" y="34" width="18" height="36" rx="2" />
                          <rect x="30" y="20" width="22" height="50" rx="2" />
                          <rect x="56" y="40" width="16" height="30" rx="2" />
                          {/* Coqueiro estilizado */}
                          <path d="M88 70 Q90 50 93 36 Q84 38 78 44 Q86 33 93 33 Q88 26 82 25 Q92 25 96 32 Q103 26 110 29 Q101 32 97 36 Q104 39 108 46 Q99 40 95 39 Q93 52 92 70 Z" />
                          <rect x="122" y="26" width="26" height="44" rx="2" />
                          <rect x="152" y="14" width="20" height="56" rx="2" />
                          <rect x="176" y="36" width="18" height="34" rx="2" />
                          <rect x="200" y="22" width="24" height="48" rx="2" />
                          <rect x="230" y="38" width="16" height="32" rx="2" />
                          <path d="M262 70 Q264 52 267 38 Q258 40 253 45 Q261 35 267 35 Q262 29 257 28 Q266 28 270 34 Q276 29 283 32 Q275 35 271 38 Q277 41 281 47 Q273 42 269 41 Q267 54 266 70 Z" />
                          <rect x="294" y="18" width="24" height="52" rx="2" />
                          <rect x="322" y="32" width="28" height="38" rx="2" />
                        </svg>
                      ))}
                    </div>
                  </div>
                )}

                {/* Linhas de velocidade dinâmicas */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-45">
                  <div className="fortal-speed-streak absolute top-10 right-0 h-[2px] w-16 rounded-full bg-gradient-to-l from-amber-200 to-transparent" />
                  <div
                    className="fortal-speed-streak absolute top-16 right-6 h-[2px] w-24 rounded-full bg-gradient-to-l from-white to-transparent"
                    style={{ animationDelay: '0.32s' }}
                  />
                  <div
                    className="fortal-speed-streak absolute top-22 right-2 h-[2px] w-14 rounded-full bg-gradient-to-l from-orange-200 to-transparent"
                    style={{ animationDelay: '0.68s' }}
                  />
                </div>

                {/* Topo: Logo + badge glass */}
                <div className="relative z-10 flex items-center justify-between gap-2 mb-2">
                  <img
                    src="/assets/img/fortaldelivery/logo_white.png"
                    alt="FortalDelivery"
                    className="h-6 w-auto object-contain drop-shadow-sm"
                  />
                  <span className="px-2.5 py-1 rounded-full bg-white/18 border border-white/25 backdrop-blur-sm text-[10px] font-extrabold tracking-wide uppercase shadow-2xs">
                    {resetCodeVerifiedAnim ? '✓ Acesso liberado' : 'Código via WhatsApp'}
                  </span>
                </div>

                {/* Cena principal */}
                {resetCodeVerifiedAnim ? (
                  <div className="relative z-10 py-4 flex flex-col items-center justify-center gap-2.5 fortal-unlock-pop">
                    {/* Estrelinhas brilhando */}
                    <span className="fortal-sparkle absolute top-2 left-10 text-amber-200 text-xs">✦</span>
                    <span
                      className="fortal-sparkle absolute top-3 right-12 text-white text-sm"
                      style={{ animationDelay: '0.4s' }}
                    >
                      ✦
                    </span>
                    <span
                      className="fortal-sparkle absolute bottom-4 left-16 text-emerald-200 text-xs"
                      style={{ animationDelay: '0.8s' }}
                    >
                      ✦
                    </span>
                    <div className="relative flex items-center justify-center">
                      <span className="fortal-ring-wave absolute w-16 h-16 rounded-full border-2 border-emerald-300/80" />
                      <span
                        className="fortal-ring-wave absolute w-16 h-16 rounded-full border-2 border-amber-200/70"
                        style={{ animationDelay: '0.45s' }}
                      />
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-300 to-emerald-500 text-emerald-950 flex items-center justify-center shadow-lg border-2 border-white/70">
                        <Check className="w-8 h-8 stroke-[3.2]" />
                      </div>
                    </div>
                    <div className="text-center">
                      <div className="text-base font-black tracking-tight">Código confirmado!</div>
                      <div className="text-[11px] text-white/90 font-semibold">
                        Tudo certo — liberando sua nova senha...
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative z-10 pt-1">
                    <div className="relative h-20 flex items-end justify-center overflow-hidden">
                      {/* Motinha ilustrada FortalDelivery com farol, fumaça e rodas girando */}
                      <div className={`relative ${loading ? 'fortal-scooter-zoom' : 'fortal-scooter-cruise'}`}>
                        {/* Nuvens de turbo atrás do escapamento */}
                        <div className="pointer-events-none absolute -left-3 bottom-3 flex items-center">
                          <span className="fortal-puff w-3 h-3 rounded-full bg-white/70" />
                          <span
                            className="fortal-puff w-2.5 h-2.5 rounded-full bg-amber-200/80 -ml-1"
                            style={{ animationDelay: '0.35s' }}
                          />
                        </div>

                        <svg
                          viewBox="0 0 150 74"
                          className="w-32 h-16 drop-shadow-[0_6px_10px_rgba(0,0,0,0.28)]"
                          fill="none"
                          xmlns="http://www.w3.org/2000/svg"
                        >
                          <defs>
                            <linearGradient id="fdHeadlight" x1="112" y1="32" x2="148" y2="38" gradientUnits="userSpaceOnUse">
                              <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.85" />
                              <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
                            </linearGradient>
                            <linearGradient id="fdBody" x1="34" y1="28" x2="108" y2="52" gradientUnits="userSpaceOnUse">
                              <stop offset="0%" stopColor="#FFFFFF" />
                              <stop offset="100%" stopColor="#FFE4E6" />
                            </linearGradient>
                            <linearGradient id="fdBag" x1="14" y1="14" x2="44" y2="42" gradientUnits="userSpaceOnUse">
                              <stop offset="0%" stopColor="#FFEDD5" />
                              <stop offset="100%" stopColor="#FDBA74" />
                            </linearGradient>
                          </defs>

                          {/* Feixe de luz do farol */}
                          <path d="M111 31 L149 20 L149 46 L111 38 Z" fill="url(#fdHeadlight)" />

                          {/* Bag térmica FortalDelivery */}
                          <rect x="14" y="16" width="29" height="24" rx="5" fill="url(#fdBag)" stroke="#7C2D12" strokeWidth="2" />
                          <rect x="14" y="16" width="29" height="6" rx="3" fill="#EA580C" />
                          <circle cx="28.5" cy="30" r="6" fill="#E11D48" />
                          <path d="M25.8 30L27.7 31.9L31.4 28.2" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />

                          {/* Entregador / jaqueta + capacete */}
                          <path d="M52 38 C53 26 60 22 68 23 L78 29 C81 31 82 34 79 36 L68 33 L65 44 Z" fill="#FFF1F2" />
                          <path d="M67 27 L83 31" stroke="#FDBA74" strokeWidth="4.5" strokeLinecap="round" />
                          <circle cx="64" cy="14" r="7.5" fill="#FFFFFF" stroke="#9F1239" strokeWidth="1.5" />
                          <path d="M65 11.5 H71.5 C72.2 14 71 16.5 68.5 17 H65 V11.5 Z" fill="#0F172A" />
                          <path d="M58 10 Q64 5 71 10" stroke="#F97316" strokeWidth="2.2" strokeLinecap="round" />

                          {/* Carenagem da scooter */}
                          <path d="M25 46 H74 L86 24 H99 L93 48 H110 C110 38 103 33 95 33" fill="url(#fdBody)" stroke="#9F1239" strokeWidth="2" strokeLinejoin="round" />
                          <path d="M46 44 C50 38 62 37 72 39 L70 46 H46 Z" fill="#FB923C" />
                          {/* Guidão e farol */}
                          <path d="M84 24 L94 22" stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" />
                          <ellipse cx="109" cy="34" rx="4" ry="3.2" fill="#FEF08A" stroke="#F59E0B" strokeWidth="1.2" />

                          {/* Roda traseira girando no eixo exato */}
                          <g className="fortal-wheel-rear">
                            <circle cx="38" cy="54" r="11.5" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.6" />
                            <circle cx="38" cy="54" r="4.2" fill="#F97316" />
                            <line x1="38" y1="45" x2="38" y2="63" stroke="#94A3B8" strokeWidth="1.5" />
                            <line x1="29" y1="54" x2="47" y2="54" stroke="#94A3B8" strokeWidth="1.5" />
                          </g>

                          {/* Roda dianteira girando no eixo exato */}
                          <g className="fortal-wheel-front">
                            <circle cx="102" cy="54" r="11.5" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.6" />
                            <circle cx="102" cy="54" r="4.2" fill="#F97316" />
                            <line x1="102" y1="45" x2="102" y2="63" stroke="#94A3B8" strokeWidth="1.5" />
                            <line x1="93" y1="54" x2="111" y2="54" stroke="#94A3B8" strokeWidth="1.5" />
                          </g>
                        </svg>

                        {/* Sombra no asfalto pulsando com o movimento */}
                        <div className="fortal-shadow-pulse mx-auto -mt-1.5 h-1.5 w-24 rounded-full bg-black/40 blur-[2px]" />
                      </div>

                      {/* Pino de destino com radar */}
                      <div className="absolute right-3 bottom-4 flex items-center justify-center">
                        <span className="fortal-ring-wave absolute w-8 h-8 rounded-full bg-amber-300/50" />
                        <div className="relative z-10 w-8 h-8 rounded-xl bg-white/18 border border-white/30 backdrop-blur-xs flex items-center justify-center shadow-sm">
                          <MapPin className="w-4 h-4 text-amber-200" />
                        </div>
                      </div>
                    </div>

                    {/* Pista estilizada */}
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-black/25 border border-white/10 mt-1">
                      <div className="fortal-road-scroll flex items-center gap-4 w-[200%] h-full">
                        {Array.from({ length: 16 }).map((_, i) => (
                          <span
                            key={i}
                            className="h-1 w-6 rounded-full bg-gradient-to-r from-amber-200 to-white/90 shrink-0"
                          />
                        ))}
                      </div>
                    </div>

                    <p className="text-[11px] text-white/95 font-bold mt-2.5 text-center drop-shadow-2xs">
                      {resetInfoMsg || `Enviamos seu código de 6 dígitos para ${phoneInput}`}
                    </p>
                  </div>
                )}
              </div>

              {!resetCodeVerifiedAnim && (
                <>
                  <div className="space-y-2">
                    <label className="block text-xs font-extrabold text-center">
                      Digite o código de 6 dígitos recebido no WhatsApp
                    </label>
                    <div className="grid grid-cols-6 gap-2">
                      {Array.from({ length: 6 }).map((_, idx) => (
                        <input
                          key={idx}
                          ref={(el) => {
                            otpInputsRef.current[idx] = el
                          }}
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={resetCode[idx] || ''}
                          onChange={(e) => handleOtpDigitChange(idx, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Backspace' && !resetCode[idx] && idx > 0) {
                              otpInputsRef.current[idx - 1]?.focus()
                            }
                          }}
                          className={`h-12 rounded-xl border-2 text-center text-lg font-black outline-none transition ${
                            resetCode[idx]
                              ? 'border-orange-500 bg-orange-50/70 text-slate-900'
                              : isDark
                                ? 'bg-neutral-800 border-neutral-700 text-white focus:border-orange-500'
                                : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:border-orange-500'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {error && (
                    <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-bold text-rose-500">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading || resetCode.replace(/\D/g, '').length !== 6}
                    style={{ backgroundColor: accent }}
                    className="w-full py-3 rounded-xl text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 transition disabled:opacity-50 shadow-sm"
                  >
                    <span>{loading ? 'Validando código...' : 'Confirmar código'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStep('password')
                        setError('')
                      }}
                      className="text-xs font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      ← Voltar
                    </button>
                    <button
                      type="button"
                      disabled={resetSending}
                      onClick={() => void handleSendResetCode()}
                      className="text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      style={{ color: accent }}
                    >
                      {resetSending ? 'Reenviando...' : 'Reenviar código'}
                    </button>
                  </div>
                </>
              )}
            </form>
          ) : step === 'reset_password' ? (
            <form onSubmit={handleResetPasswordSubmit} className="space-y-4 fortal-unlock-pop">
              {/* Banner compacto de código confirmado */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white flex items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                    <Check className="w-5 h-5 stroke-[3]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black leading-tight">
                      Código confirmado com sucesso!
                    </div>
                    <div className="text-[11px] text-white/90 truncate">
                      Agora crie sua nova senha para {phoneInput}
                    </div>
                  </div>
                </div>
                <img
                  src="/assets/img/fortaldelivery/logo_white.png"
                  alt="FortalDelivery"
                  className="h-5 w-auto object-contain opacity-90 shrink-0 hidden sm:block"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">
                  Nova senha (mín. 4 caracteres) *
                </label>
                <div className="relative">
                  <input
                    autoFocus
                    type={showPwd ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value)
                      setError('')
                    }}
                    placeholder="••••••"
                    className={`w-full pl-4 pr-10 py-3 rounded-xl border text-sm font-semibold outline-none ${
                      isDark
                        ? 'bg-neutral-800 border-neutral-700 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5">
                  Confirme a nova senha *
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={passwordConfirm}
                  onChange={(e) => {
                    setPasswordConfirm(e.target.value)
                    setError('')
                  }}
                  placeholder="••••••"
                  className={`w-full px-4 py-3 rounded-xl border text-sm font-semibold outline-none ${
                    isDark
                      ? 'bg-neutral-800 border-neutral-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                  }`}
                />
              </div>

              {error && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-bold text-rose-500">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: accent }}
                className="w-full py-3 rounded-xl text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 transition disabled:opacity-50"
              >
                <span>{loading ? 'Salvando nova senha...' : 'Salvar nova senha e entrar'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterName} className="space-y-4">
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
                  isDark
                    ? 'bg-neutral-800/50 border-neutral-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <span className="font-bold">{phoneInput}</span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('phone')
                    setError('')
                  }}
                  className="text-[11px] font-bold underline cursor-pointer"
                  style={{ color: accent }}
                >
                  Alterar
                </button>
              </div>

              <p className="text-xs text-neutral-400">
                Primeiro acesso com este número! Como podemos te chamar?
              </p>

              <div>
                <label className="block text-xs font-bold mb-1.5">Seu nome</label>
                <input
                  autoFocus
                  value={nameInput}
                  onChange={(e) => {
                    setNameInput(e.target.value)
                    setError('')
                  }}
                  placeholder="Ex: Maria Silva"
                  className={`w-full px-4 py-3 rounded-xl border text-sm font-semibold outline-none ${
                    isDark
                      ? 'bg-neutral-800 border-neutral-700 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                  }`}
                />
              </div>

              {needsPwd && (
                <>
                  <div>
                    <label className="block text-xs font-bold mb-1.5">
                      🔐 Crie uma senha (mín. 4 caracteres)
                    </label>
                    <div className="relative">
                      <input
                        type={showPwd ? 'text' : 'password'}
                        value={passwordInput}
                        onChange={(e) => {
                          setPasswordInput(e.target.value)
                          setError('')
                        }}
                        placeholder="Para proteger seus pontos e dados"
                        className={`w-full pl-4 pr-10 py-3 rounded-xl border text-sm font-semibold outline-none ${
                          isDark
                            ? 'bg-neutral-800 border-neutral-700 text-white'
                            : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1.5">Confirme sua senha</label>
                    <input
                      type={showPwd ? 'text' : 'password'}
                      value={passwordConfirm}
                      onChange={(e) => {
                        setPasswordConfirm(e.target.value)
                        setError('')
                      }}
                      placeholder="Repita a senha"
                      className={`w-full px-4 py-3 rounded-xl border text-sm font-semibold outline-none ${
                        isDark
                          ? 'bg-neutral-800 border-neutral-700 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white'
                      }`}
                    />
                  </div>
                </>
              )}

              {error && (
                <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-bold text-rose-500">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                style={{ backgroundColor: accent }}
                className="w-full py-3 rounded-xl text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer hover:brightness-110 transition disabled:opacity-50"
              >
                <span>{loading ? 'Entrando...' : 'Entrar no cardápio'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
