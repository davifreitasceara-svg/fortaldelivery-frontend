import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import L from 'leaflet'
import {
  AlertTriangle,
  Banknote,
  Bike,
  Bot,
  Calculator,
  CalendarClock,
  Car,
  Check,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  Gift,
  Handshake,
  HelpCircle,
  Map as MapIcon,
  MapPin,
  Plug,
  Plus,
  Printer,
  QrCode,
  Route,
  Save,
  Search,
  Settings,
  ShieldCheck,
  Lock,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
  Truck,
  Utensils,
} from 'lucide-react'
import { apiFetch, Category, LoyaltyConfig, SectorPrinter } from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'
import { SaveButton } from '../components/SaveButton'
import { SecurityConfigDto, SecurityOperatorDto } from '../components/SecurityPinModal'
import {
  buildThermalReceiptHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'
import {
  buildEscPosProductionTicket,
  connectQz,
  DEFAULT_RECEIPT_LAYOUT,
  getDefaultQzPrinter,
  isQzConnected,
  listQzPrinters,
  printEscPosSilent,
  printQzTableBillTest,
  printQzTestTicket,
  ReceiptLayoutConfig,
  splitProductionTickets,
} from '../lib/qzTray'
import { IfoodIntegrationPanel } from '../components/IfoodIntegrationPanel'
import { PaymentGatewayCard } from '../components/PaymentGatewayCard'
import { ChatbotPanel } from '../components/ChatbotPanel'

interface KmRange {
  id?: number
  km_min: number
  km_max: number
  valor_cents: number
  gratis_acima_cents: number
  status: number
}

interface DeliveryArea {
  id: number
  nome: string
  tipo: string
  coordenadas?: string | null
  raio?: number
  valor_entrega: number
  status: number
}

interface PaymentMatrixRow {
  habilitado: boolean
  delivery: boolean
  retirada: boolean
  uber: boolean
  momento: 'online' | 'presencial'
}

type PaymentMethodKey =
  | 'dinheiro'
  | 'pix'
  | 'picpay'
  | 'debito'
  | 'credito'
  | 'vale_alimentacao'
  | 'vale_refeicao'

type PaymentMatrix = Record<PaymentMethodKey, PaymentMatrixRow>

interface SettingsData {
  hours: { func_dias: string; func_hora: string }
  delivery: {
    tempo_balcao: string
    tempo_entrega: string
    enable_balcao: number
    enable_entrega: number
    enable_uber: number
    enable_agendamento: number
    pedido_minimo_valor_cents: number
    pedido_minimo_qtd: number
    layout_moderno: number
    exibir_codigo_produto: number
    enable_picpay: number
    picpay: string
    formas_pagamento: Partial<PaymentMatrix>
    tipo_frete: string
    taxa_fixa_cents: number
    distancia: number
    valor_distancia: number
    frete_gratis_acima_cents: number
  }
  neighborhoods: Array<{ bairro_id: number; bairro: string; valor_cents: number }>
  km_ranges: KmRange[]
  areas: DeliveryArea[]
  payments: {
    aceita_pix: number
    aceita_cartao: number
    aceita_dinheiro: number
    chave_pix: string | null
    nome_beneficiario: string | null
  }
  printer: string
  ifood: {
    ifood_merchant_id: string | null
    ifood_connected: number
  }
}

type SectionId =
  | 'hours_logistics'
  | 'freight'
  | 'payments'
  | 'printer'
  | 'loyalty'
  | 'theme'
  | 'ifood'
  | 'chatbot'
  | 'security'

const DAY_LABELS = [
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
  'Domingo',
]

const PAYMENT_METHODS: Array<{
  key: PaymentMethodKey
  label: string
  icon: typeof Banknote
}> = [
  { key: 'dinheiro', label: 'Dinheiro', icon: Banknote },
  { key: 'pix', label: 'Pix / Transferência', icon: QrCode },
  { key: 'picpay', label: 'PicPay', icon: Smartphone },
  { key: 'debito', label: 'Cartão de Débito', icon: CreditCard },
  { key: 'credito', label: 'Cartão de Crédito', icon: CreditCard },
  { key: 'vale_alimentacao', label: 'Vale Alimentação', icon: ShoppingBag },
  { key: 'vale_refeicao', label: 'Vale Refeição', icon: Utensils },
]

function defaultMatrix(): PaymentMatrix {
  const row = (momento: 'online' | 'presencial'): PaymentMatrixRow => ({
    habilitado: true,
    delivery: true,
    retirada: true,
    uber: true,
    momento,
  })
  return {
    dinheiro: row('presencial'),
    pix: row('online'),
    picpay: row('online'),
    debito: row('presencial'),
    credito: row('presencial'),
    vale_alimentacao: row('presencial'),
    vale_refeicao: row('presencial'),
  }
}

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

function maskMoney(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  return (Number(digits) / 100).toFixed(2).replace('.', ',')
}

export function SettingsPage() {
  const qc = useQueryClient()
  const [section, setSection] = useState<SectionId>('hours_logistics')
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)
  const notify = (msg: string, type: 'ok' | 'err' = 'ok') => setToast({ msg, type })

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  const { data } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiFetch<SettingsData>('/api/admin/settings'),
  })

  const { data: company } = useQuery({
    queryKey: ['admin-company'],
    queryFn: () =>
      apiFetch<{
        nome: string
        logo?: string | null
        doc?: string | null
        whatsapp?: string | null
        endereco: string | null
        numero: string | null
        bairro: string | null
        cidade: string | null
        estado: string | null
        lat: string | null
        lng: string | null
      }>('/api/admin/company'),
  })

  const { data: dataSecurity, refetch: refetchSecurity } = useQuery({
    queryKey: ['admin-security'],
    queryFn: () => apiFetch<SecurityConfigDto>('/api/admin/security'),
  })

  // Segurança & Antifraude (Cofre independente + Recuperação + Operadores com PIN individual)
  const [vaultUnlocked, setVaultUnlocked] = useState(false)
  const [vaultPinSession, setVaultPinSession] = useState('')
  const [vaultUnlockInput, setVaultUnlockInput] = useState('')
  const [vaultUnlockError, setVaultUnlockError] = useState('')
  const [setupVaultPin, setSetupVaultPin] = useState('')
  const [setupVaultConfirm, setSetupVaultConfirm] = useState('')
  const [showRecoverMode, setShowRecoverMode] = useState(false)
  const [recoverCodeInput, setRecoverCodeInput] = useState('')
  const [recoverNewPin, setRecoverNewPin] = useState('')
  const [freshRecoveryCode, setFreshRecoveryCode] = useState('')
  const [newVaultPinInput, setNewVaultPinInput] = useState('')
  const [operators, setOperators] = useState<SecurityOperatorDto[]>([])
  const [showSecPins, setShowSecPins] = useState(true)

  // Novo operador
  const [opNome, setOpNome] = useState('')
  const [opCargo, setOpCargo] = useState('Gerente')
  const [opPin, setOpPin] = useState('')
  const [opCanAdd, setOpCanAdd] = useState(true)
  const [opCanEdit, setOpCanEdit] = useState(true)
  const [opCanCancel, setOpCanCancel] = useState(true)
  const [opCanClose, setOpCanClose] = useState(true)

  const [secReqCancel, setSecReqCancel] = useState(true)
  const [secReqEditTable, setSecReqEditTable] = useState(true)
  const [secReqAddTable, setSecReqAddTable] = useState(true)
  const [secReqCloseTable, setSecReqCloseTable] = useState(false)

  const lockVault = () => {
    setVaultUnlocked(false)
    setVaultPinSession('')
    setVaultUnlockInput('')
    setVaultUnlockError('')
    setShowRecoverMode(false)
    setRecoverCodeInput('')
    setRecoverNewPin('')
    setFreshRecoveryCode('')
    setNewVaultPinInput('')
    setOperators([])
  }

  // Bloqueia o cofre automaticamente ao sair da aba Segurança
  useEffect(() => {
    if (section !== 'security' && vaultUnlocked) {
      lockVault()
    }
  }, [section, vaultUnlocked])

  useEffect(() => {
    if (!dataSecurity) return
    setSecReqCancel(dataSecurity.require_pin_cancel_order)
    setSecReqEditTable(dataSecurity.require_pin_edit_table_item)
    setSecReqAddTable(dataSecurity.require_pin_add_table_item)
    setSecReqCloseTable(dataSecurity.require_pin_close_table)
  }, [dataSecurity])

  const generatePin4 = () => String(Math.floor(1000 + Math.random() * 9000))

  const applyRolePreset = (role: string) => {
    setOpCargo(role)
    if (role === 'Gerente') {
      setOpCanAdd(true)
      setOpCanEdit(true)
      setOpCanCancel(true)
      setOpCanClose(true)
    } else if (role === 'Caixa') {
      setOpCanAdd(true)
      setOpCanEdit(false)
      setOpCanCancel(false)
      setOpCanClose(true)
    } else {
      setOpCanAdd(true)
      setOpCanEdit(false)
      setOpCanCancel(false)
      setOpCanClose(false)
    }
  }

  const setupVaultMut = useMutation({
    mutationFn: (pin: string) =>
      apiFetch<{ unlocked: boolean; recovery_code: string; operators: SecurityOperatorDto[] }>(
        '/api/admin/security/setup-vault',
        {
          method: 'POST',
          body: JSON.stringify({ vault_pin: pin }),
        },
      ),
    onSuccess: (res, pin) => {
      setVaultPinSession(pin)
      setSetupVaultPin('')
      setSetupVaultConfirm('')
      setFreshRecoveryCode(res.recovery_code)
      setOperators(res.operators || [])
      setVaultUnlocked(true)
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      refetchSecurity()
      notify('Cofre criado! Guarde o Código de Recuperação em lugar seguro.')
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Erro ao criar Cofre', 'err')
    },
  })

  const unlockVaultMut = useMutation({
    mutationFn: (pin: string) =>
      apiFetch<{ unlocked: boolean; operators: SecurityOperatorDto[] }>(
        '/api/admin/security/unlock',
        {
          method: 'POST',
          body: JSON.stringify({ vault_pin: pin }),
        },
      ),
    onSuccess: (res, pin) => {
      setVaultPinSession(pin)
      setVaultUnlockInput('')
      setVaultUnlockError('')
      setOperators(res.operators || [])
      setShowSecPins(true)
      setVaultUnlocked(true)
      refetchSecurity()
    },
    onError: (err) => {
      setVaultUnlockError(err instanceof Error ? err.message : 'Senha do Cofre incorreta')
    },
  })

  const recoverVaultMut = useMutation({
    mutationFn: () =>
      apiFetch<{ unlocked: boolean; new_recovery_code: string; operators: SecurityOperatorDto[] }>(
        '/api/admin/security/recover',
        {
          method: 'POST',
          body: JSON.stringify({
            recovery_code: recoverCodeInput.trim(),
            new_vault_pin: recoverNewPin.trim(),
          }),
        },
      ),
    onSuccess: (res) => {
      setVaultPinSession(recoverNewPin.trim())
      setRecoverCodeInput('')
      setRecoverNewPin('')
      setShowRecoverMode(false)
      setFreshRecoveryCode(res.new_recovery_code)
      setOperators(res.operators || [])
      setVaultUnlocked(true)
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      refetchSecurity()
      notify('Senha do Cofre redefinida! Um novo Código de Recuperação foi gerado.')
    },
    onError: (err) => {
      setVaultUnlockError(err instanceof Error ? err.message : 'Código de Recuperação inválido')
    },
  })

  const saveSecurityMut = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; new_recovery_code?: string | null }>('/api/admin/security', {
        method: 'PUT',
        body: JSON.stringify({
          vault_pin: vaultPinSession,
          new_vault_pin: newVaultPinInput.trim() || undefined,
          require_pin_cancel_order: secReqCancel,
          require_pin_edit_table_item: secReqEditTable,
          require_pin_add_table_item: secReqAddTable,
          require_pin_close_table: secReqCloseTable,
        }),
      }),
    onSuccess: (res) => {
      if (newVaultPinInput.trim()) {
        setVaultPinSession(newVaultPinInput.trim())
        setNewVaultPinInput('')
      }
      if (res.new_recovery_code) {
        setFreshRecoveryCode(res.new_recovery_code)
      }
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      refetchSecurity()
      notify('Regras do Cofre salvas com sucesso!')
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Erro ao salvar regras', 'err')
    },
  })

  const createOperatorMut = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; operators: SecurityOperatorDto[] }>('/api/admin/security/operators', {
        method: 'POST',
        body: JSON.stringify({
          vault_pin: vaultPinSession,
          nome: opNome.trim(),
          cargo: opCargo.trim(),
          pin: opPin.trim(),
          can_add_table: opCanAdd,
          can_edit_table: opCanEdit,
          can_cancel_order: opCanCancel,
          can_close_table: opCanClose,
        }),
      }),
    onSuccess: (res) => {
      setOperators(res.operators || [])
      setOpNome('')
      setOpPin('')
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      refetchSecurity()
      notify('Operador cadastrado com PIN individual!')
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Erro ao cadastrar operador', 'err')
    },
  })

  const deleteOperatorMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch<{ ok: boolean; operators: SecurityOperatorDto[] }>(
        `/api/admin/security/operators/${id}`,
        {
          method: 'DELETE',
          body: JSON.stringify({ vault_pin: vaultPinSession }),
        },
      ),
    onSuccess: (res) => {
      setOperators(res.operators || [])
      qc.invalidateQueries({ queryKey: ['admin-security'] })
      refetchSecurity()
      notify('Operador removido.')
    },
    onError: (err) => {
      notify(err instanceof Error ? err.message : 'Erro ao remover operador', 'err')
    },
  })

  // Impressora + QZ Tray
  const [printer, setPrinter] = useState('')
  const [exibirCodigo, setExibirCodigo] = useState(true)
  const [showPrinterHelp, setShowPrinterHelp] = useState(false)
  const [qzStatus, setQzStatus] = useState<'idle' | 'connecting' | 'connected' | 'offline'>(
    () => (isQzConnected() ? 'connected' : 'idle'),
  )
  const [qzPrinters, setQzPrinters] = useState<string[]>([])
  const [qzDefaultPrinter, setQzDefaultPrinter] = useState<string>('')
  const [qzMessage, setQzMessage] = useState<string>('')
  const [qzTestingPrinter, setQzTestingPrinter] = useState<string | null>(null)

  // Personalização da Via do Pedido (Cupom Térmico)
  const { data: serverReceiptLayout } = useQuery({
    queryKey: ['admin-receipt-layout'],
    queryFn: () => apiFetch<ReceiptLayoutConfig>('/api/admin/settings/receipt-layout'),
  })
  const [receiptLayout, setReceiptLayout] = useState<ReceiptLayoutConfig>(DEFAULT_RECEIPT_LAYOUT)
  const receiptLayoutHydratedRef = useRef(false)
  const [receiptPreviewTab, setReceiptPreviewTab] = useState<'pedido' | 'mesa' | 'producao'>('pedido')
  useEffect(() => {
    if (serverReceiptLayout && !receiptLayoutHydratedRef.current) {
      receiptLayoutHydratedRef.current = true
      setReceiptLayout({ ...DEFAULT_RECEIPT_LAYOUT, ...serverReceiptLayout })
    }
  }, [serverReceiptLayout])

  const saveReceiptLayoutMut = useMutation({
    mutationFn: () =>
      apiFetch<ReceiptLayoutConfig>('/api/admin/settings/receipt-layout', {
        method: 'PUT',
        body: JSON.stringify(receiptLayout),
      }),
    onSuccess: (saved) => {
      setReceiptLayout(saved)
      qc.setQueryData(['admin-receipt-layout'], saved)
      qc.invalidateQueries({ queryKey: ['admin-receipt-layout'] })
      notify('Personalização da via do pedido salva!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const detectQzPrinters = async (silent = false) => {
    setQzStatus('connecting')
    if (!silent) {
      setQzMessage('Conectando ao QZ Tray... Buscando impressoras instaladas neste PC.')
    }
    try {
      const [found, defPrinter] = await Promise.all([
        listQzPrinters(),
        getDefaultQzPrinter().catch(() => ''),
      ])
      const VIRTUAL_PRINTER_RE = /(microsoft print to pdf|microsoft xps|onenote|fax|adobe pdf|foxit|cutepdf)/i
      const physicalPrinters = found.filter((p) => !VIRTUAL_PRINTER_RE.test(p))
      const displayPrinters = physicalPrinters.length > 0 ? physicalPrinters : found
      setQzPrinters(displayPrinters)
      setQzDefaultPrinter(defPrinter || '')
      setQzStatus('connected')
      const okMsg =
        displayPrinters.length > 0
          ? `Conectado! ${displayPrinters.length} impressora(s) encontrada(s) neste computador.`
          : 'Conectado ao QZ Tray, mas nenhuma impressora foi listada no Windows.'
      setQzMessage(okMsg)
      if (!silent) notify(okMsg)
    } catch (err) {
      setQzStatus('offline')
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'QZ Tray não detectado neste PC. Instale e abra o QZ Tray para impressão silenciosa.'
      if (!silent) {
        setQzMessage(msg)
        notify(msg, 'err')
      }
    }
  }

  useEffect(() => {
    if (section === 'printer') {
      detectQzPrinters(true)
    }
  }, [section])

  // Horários
  const [daysOpen, setDaysOpen] = useState<boolean[]>(Array(7).fill(true))
  const [dayHours, setDayHours] = useState<Array<[string, string]>>(
    Array.from({ length: 7 }, () => ['00:00', '23:59']),
  )

  // Logística
  const [enableEntrega, setEnableEntrega] = useState(true)
  const [tempoEntrega, setTempoEntrega] = useState('30-45 min')
  const [enableBalcao, setEnableBalcao] = useState(true)
  const [tempoBalcao, setTempoBalcao] = useState('15-25 min')
  const [enableUber, setEnableUber] = useState(false)
  const [enableAgendamento, setEnableAgendamento] = useState(false)
  const [pedidoMinValor, setPedidoMinValor] = useState('')
  const [pedidoMinQtd, setPedidoMinQtd] = useState('0')

  // Pagamentos
  const [aceitaPix, setAceitaPix] = useState(true)
  const [chavePix, setChavePix] = useState('')
  const [nomeBeneficiario, setNomeBeneficiario] = useState('')
  const [enablePicpay, setEnablePicpay] = useState(false)
  const [picpayLink, setPicpayLink] = useState('')
  const [matrix, setMatrix] = useState<PaymentMatrix>(defaultMatrix)

  // Taxas / Frete
  const [tipoFrete, setTipoFrete] = useState<string>('bairro')
  const [taxaFixa, setTaxaFixa] = useState('0,00')
  const [raioMetros, setRaioMetros] = useState('12')
  const [valorDistancia, setValorDistancia] = useState('7,00')
  const [freteGratisAcima, setFreteGratisAcima] = useState('0,00')
  const [fees, setFees] = useState<Record<number, string>>({})
  const [bairroSearch, setBairroSearch] = useState('')
  const [bulkBairroFee, setBulkBairroFee] = useState('')
  const [newBairroName, setNewBairroName] = useState('')
  const [newBairroFee, setNewBairroFee] = useState('7,00')
  const [kmRanges, setKmRanges] = useState<KmRange[]>([])
  const [simOrderValue, setSimOrderValue] = useState('45,00')
  const [simKm, setSimKm] = useState(3)
  const [simBairroId, setSimBairroId] = useState<number | ''>('')
  const [simAreaId, setSimAreaId] = useState<number | ''>('')

  // Áreas Georreferenciadas (Leaflet Map + CRUD: Círculo OU Polígono desenhado)
  const [areaDrawMode, setAreaDrawMode] = useState<'CIRCLE' | 'POLYGON'>('CIRCLE')
  const [newAreaName, setNewAreaName] = useState('')
  const [newAreaRadiusKm, setNewAreaRadiusKm] = useState('3')
  const [newAreaFee, setNewAreaFee] = useState('7,00')
  const [areaCenter, setAreaCenter] = useState<{ lat: number; lng: number }>({
    lat: -3.7319,
    lng: -38.5267,
  })
  const [storeCoords, setStoreCoords] = useState<{ lat: number; lng: number } | null>(null)
  const [polygonPoints, setPolygonPoints] = useState<Array<{ lat: number; lng: number }>>([])
  const areaDrawModeRef = useRef<'CIRCLE' | 'POLYGON'>('CIRCLE')
  const areasMapContainerRef = useRef<HTMLDivElement>(null)
  const areasMapRef = useRef<L.Map | null>(null)
  const areasLayerRef = useRef<L.LayerGroup | null>(null)
  const hydratedRef = useRef(false)

  useEffect(() => {
    areaDrawModeRef.current = areaDrawMode
  }, [areaDrawMode])

  // Sync Delivery Areas map center with the store's real address/coordinates from Minha Empresa
  useEffect(() => {
    if (!company) return
    const latNum = company.lat ? parseFloat(company.lat) : NaN
    const lngNum = company.lng ? parseFloat(company.lng) : NaN
    if (!Number.isNaN(latNum) && !Number.isNaN(lngNum)) {
      const pt = { lat: latNum, lng: lngNum }
      setStoreCoords(pt)
      setAreaCenter(pt)
      areasMapRef.current?.setView([pt.lat, pt.lng], 14)
      return
    }
    const addrQuery = [
      company.endereco,
      company.numero,
      company.bairro,
      company.cidade,
      company.estado,
      'Brasil',
    ]
      .filter(Boolean)
      .join(', ')
    if (!addrQuery) return
    let cancelled = false
    fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(addrQuery)}&limit=1`,
      { headers: { 'Accept-Language': 'pt-BR' } },
    )
      .then((r) => r.json())
      .then((items) => {
        if (cancelled || !Array.isArray(items) || items.length === 0) return
        const pt = { lat: parseFloat(items[0].lat), lng: parseFloat(items[0].lon) }
        setStoreCoords(pt)
        setAreaCenter(pt)
        areasMapRef.current?.setView([pt.lat, pt.lng], 14)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [company])

  // iFood
  const [merchantId, setMerchantId] = useState('')
  const [ifoodConnected, setIfoodConnected] = useState(false)
  const [showManualIfood, setShowManualIfood] = useState(false)
  const [manualCode, setManualCode] = useState('')

  // Fidelidade (Pontos)
  const { data: loyaltyData } = useQuery({
    queryKey: ['admin-loyalty'],
    queryFn: () =>
      apiFetch<{
        config: LoyaltyConfig
        customers: Array<{
          user_id: number
          nome: string
          celular: string
          pontos: number
          total_ganho: number
          total_resgatado: number
        }>
      }>('/api/admin/loyalty'),
  })
  const [loyaltyAtivo, setLoyaltyAtivo] = useState(false)
  const [loyaltyModo, setLoyaltyModo] = useState<'carimbos' | 'pontos'>('carimbos')
  const [loyaltyPtsPorReal, setLoyaltyPtsPorReal] = useState('1')
  const [loyaltyMinResgate, setLoyaltyMinResgate] = useState('10')
  const [loyaltyValorDesc, setLoyaltyValorDesc] = useState('20,00')
  const [loyaltyMaxPct, setLoyaltyMaxPct] = useState('100')
  const [loyaltyValidade, setLoyaltyValidade] = useState('180')
  const [loyaltyPedidoMin, setLoyaltyPedidoMin] = useState('20,00')
  const [loyaltyBonusCadastro, setLoyaltyBonusCadastro] = useState('1')
  const [loyaltyAutoRedeem, setLoyaltyAutoRedeem] = useState(true)
  const [loyaltyCardTitle, setLoyaltyCardTitle] = useState('Cartão Fidelidade')
  const [loyaltyCardSubtitle, setLoyaltyCardSubtitle] = useState('')
  const [loyaltyCardBg, setLoyaltyCardBg] = useState('#0f172a')
  const [loyaltyCardAccent, setLoyaltyCardAccent] = useState('#f59e0b')
  const [loyaltyCardIcon, setLoyaltyCardIcon] = useState('★')
  const loyaltyHydratedRef = useRef(false)

  useEffect(() => {
    if (!loyaltyData?.config || loyaltyHydratedRef.current) return
    loyaltyHydratedRef.current = true
    const c = loyaltyData.config
    setLoyaltyAtivo(c.ativo)
    setLoyaltyModo(c.modo === 'carimbos' ? 'carimbos' : 'pontos')
    setLoyaltyPtsPorReal(String(c.pontos_por_real))
    setLoyaltyMinResgate(String(c.pontos_min_resgate))
    setLoyaltyValorDesc(centsToInput(c.valor_desconto_cents))
    setLoyaltyMaxPct(String(c.max_desconto_percent))
    setLoyaltyValidade(String(c.validade_dias))
    setLoyaltyPedidoMin(centsToInput(c.pedido_minimo_cents ?? 0))
    setLoyaltyBonusCadastro(String(c.bonus_cadastro ?? 0))
    setLoyaltyAutoRedeem(c.resgate_automatico !== false)
    setLoyaltyCardTitle(c.cartao_titulo || 'Cartão Fidelidade')
    setLoyaltyCardSubtitle(c.cartao_subtitulo || '')
    setLoyaltyCardBg(c.cartao_cor_fundo || '#0f172a')
    setLoyaltyCardAccent(c.cartao_cor_destaque || '#f59e0b')
    setLoyaltyCardIcon(c.cartao_icone || '★')
  }, [loyaltyData])

  const saveLoyaltyMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/loyalty', {
        method: 'PUT',
        body: JSON.stringify({
          ativo: loyaltyAtivo,
          modo: loyaltyModo,
          pontos_por_real: Math.max(0, parseFloat(loyaltyPtsPorReal.replace(',', '.')) || 1),
          pontos_min_resgate: Math.max(1, parseInt(loyaltyMinResgate, 10) || 10),
          valor_desconto_cents: parseReaisToCents(loyaltyValorDesc),
          max_desconto_percent: Math.min(100, Math.max(1, parseInt(loyaltyMaxPct, 10) || 50)),
          validade_dias: Math.max(0, parseInt(loyaltyValidade, 10) || 0),
          pedido_minimo_cents: parseReaisToCents(loyaltyPedidoMin),
          bonus_cadastro: Math.max(0, parseInt(loyaltyBonusCadastro, 10) || 0),
          resgate_automatico: loyaltyAutoRedeem,
          cartao_titulo: loyaltyCardTitle.trim() || 'Cartão Fidelidade',
          cartao_subtitulo: loyaltyCardSubtitle.trim(),
          cartao_cor_fundo: loyaltyCardBg,
          cartao_cor_destaque: loyaltyCardAccent,
          cartao_icone: loyaltyCardIcon || '★',
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-loyalty'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      notify('Programa de fidelidade salvo e aplicado ao cardápio!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const adjustLoyaltyMut = useMutation({
    mutationFn: (payload: { user_id: number; delta: number; motivo?: string }) =>
      apiFetch('/api/admin/loyalty/adjust', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-loyalty'] })
      notify('Saldo de pontos atualizado!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  // Impressoras por Setor / Categoria
  const { data: sectorPrinters = [] } = useQuery({
    queryKey: ['admin-sector-printers'],
    queryFn: () => apiFetch<SectorPrinter[]>('/api/admin/printers'),
  })
  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiFetch<Category[]>('/api/admin/categories'),
  })
  const [editingPrinterId, setEditingPrinterId] = useState<number | null>(null)
  const [spNome, setSpNome] = useState('')
  const [spDevice, setSpDevice] = useState('')
  const [spModo, setSpModo] = useState<'completa' | 'categoria' | 'ambas'>('completa')
  const [spCatIds, setSpCatIds] = useState<number[]>([])
  const [spLargura, setSpLargura] = useState<number>(80)
  const [spVias, setSpVias] = useState<number>(1)
  const [spAutoPrint, setSpAutoPrint] = useState(true)
  const [connDescDrafts, setConnDescDrafts] = useState<Record<string, string>>({})
  const [showAdvancedPrinters, setShowAdvancedPrinters] = useState(false)

  const resetSectorPrinterForm = () => {
    setEditingPrinterId(null)
    setSpNome('')
    setSpDevice('')
    setSpModo('completa')
    setSpCatIds([])
    setSpLargura(80)
    setSpVias(1)
    setSpAutoPrint(true)
  }

  const saveSectorPrinterMut = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({
        nome: spNome.trim(),
        printer_name: spDevice.trim(),
        modo: spModo,
        categoria_ids: spModo === 'categoria' ? spCatIds : [],
        largura_mm: spLargura,
        vias: spVias,
        auto_print: spAutoPrint,
        ativo: true,
      })
      return editingPrinterId
        ? apiFetch(`/api/admin/printers/${editingPrinterId}`, { method: 'PUT', body })
        : apiFetch('/api/admin/printers', { method: 'POST', body })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-sector-printers'] })
      resetSectorPrinterForm()
      notify('Impressora de setor salva!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const deleteSectorPrinterMut = useMutation({
    mutationFn: (id: number) => apiFetch(`/api/admin/printers/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-sector-printers'] })
      notify('Impressora removida!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const toggleSectorPrinterMut = useMutation({
    mutationFn: (sp: SectorPrinter) =>
      apiFetch(`/api/admin/printers/${sp.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...sp, ativo: !sp.ativo }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-sector-printers'] }),
  })

  const toggleSectorPrinterAutoMut = useMutation({
    mutationFn: (sp: SectorPrinter) =>
      apiFetch(`/api/admin/printers/${sp.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...sp, auto_print: !sp.auto_print }),
      }),
    onSuccess: (_, sp) => {
      qc.invalidateQueries({ queryKey: ['admin-sector-printers'] })
      notify(
        !sp.auto_print
          ? `"${sp.nome}" agora imprime automaticamente ao receber pedido!`
          : `"${sp.nome}" agora imprime apenas no modo manual (ao clicar na impressora).`,
      )
    },
  })

  const upsertConnectedPrinterMut = useMutation({
    mutationFn: async (opts: {
      printer_name: string
      nome?: string
      modo?: 'completa' | 'categoria' | 'ambas'
      auto_print?: boolean
    }) => {
      const existing = sectorPrinters.find(
        (sp) => sp.printer_name.trim().toLowerCase() === opts.printer_name.trim().toLowerCase(),
      )
      const body = JSON.stringify({
        nome: (opts.nome ?? existing?.nome ?? opts.printer_name).trim() || opts.printer_name,
        printer_name: opts.printer_name,
        modo: opts.modo ?? existing?.modo ?? 'completa',
        categoria_ids:
          (opts.modo ?? existing?.modo ?? 'completa') === 'categoria'
            ? existing?.categoria_ids ?? []
            : [],
        largura_mm: existing?.largura_mm ?? receiptLayout.paper_width_mm ?? 80,
        vias: existing?.vias ?? 1,
        auto_print: opts.auto_print ?? existing?.auto_print ?? false,
        ativo: existing?.ativo ?? true,
      })
      return existing
        ? apiFetch(`/api/admin/printers/${existing.id}`, { method: 'PUT', body })
        : apiFetch('/api/admin/printers', { method: 'POST', body })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-sector-printers'] })
      notify('Configuração da impressora salva!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  useEffect(() => {
    if (!data || hydratedRef.current) return
    hydratedRef.current = true
    setPrinter(data.printer || '')
    setExibirCodigo(data.delivery.exibir_codigo_produto === 1)

    const dArr = data.hours.func_dias.split('-')
    const hArr = data.hours.func_hora.split('.')
    setDaysOpen(DAY_LABELS.map((_, i) => dArr[i] === '1'))
    setDayHours(
      DAY_LABELS.map((_, i) => {
        const parts = (hArr[i] || '00:00-23:59').split('-')
        return [parts[0] || '00:00', parts[1] || '23:59']
      }),
    )

    setEnableEntrega(data.delivery.enable_entrega === 1)
    setTempoEntrega(data.delivery.tempo_entrega || '30-45 min')
    setEnableBalcao(data.delivery.enable_balcao === 1)
    setTempoBalcao(data.delivery.tempo_balcao || '15-25 min')
    setEnableUber(data.delivery.enable_uber === 1)
    setEnableAgendamento(data.delivery.enable_agendamento === 1)
    setPedidoMinValor(
      data.delivery.pedido_minimo_valor_cents > 0
        ? centsToInput(data.delivery.pedido_minimo_valor_cents)
        : '',
    )
    setPedidoMinQtd(String(data.delivery.pedido_minimo_qtd || 0))

    setAceitaPix(data.payments.aceita_pix === 1)
    setChavePix(data.payments.chave_pix || '')
    setNomeBeneficiario(data.payments.nome_beneficiario || '')
    setEnablePicpay(data.delivery.enable_picpay === 1)
    setPicpayLink(data.delivery.picpay || '')

    const def = defaultMatrix()
    const incoming = data.delivery.formas_pagamento || {}
    const merged: PaymentMatrix = { ...def }
    for (const m of PAYMENT_METHODS) {
      if (incoming[m.key]) {
        merged[m.key] = { ...def[m.key], ...incoming[m.key] }
      }
    }
    setMatrix(merged)

    const rawTipoFrete = data.delivery.tipo_frete || 'bairro'
    setTipoFrete(rawTipoFrete === 'taxa_fixa' ? 'fixa' : rawTipoFrete)
    setTaxaFixa(centsToInput(data.delivery.taxa_fixa_cents || 0))
    setRaioMetros(String(data.delivery.distancia || 12))
    setValorDistancia(centsToInput(data.delivery.valor_distancia || 600))
    setFreteGratisAcima(centsToInput(data.delivery.frete_gratis_acima_cents || 0))

    const feeMap: Record<number, string> = {}
    data.neighborhoods.forEach((n) => {
      feeMap[n.bairro_id] = centsToInput(n.valor_cents)
    })
    setFees(feeMap)
    setKmRanges(data.km_ranges || [])

    setMerchantId(data.ifood.ifood_merchant_id || '')
    setIfoodConnected(data.ifood.ifood_connected === 1)
  }, [data])

  // Mutations
  const savePrinterMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/settings/printer', {
        method: 'PUT',
        body: JSON.stringify({
          imp_descr: printer.trim(),
          exibir_codigo_produto: exibirCodigo ? 1 : 0,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      notify('Configurações de impressão salvas!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const saveHoursMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/settings/hours', {
        method: 'PUT',
        body: JSON.stringify({
          func_dias: daysOpen.map((b) => (b ? '1' : '0')).join('-'),
          func_hora: dayHours.map(([a, b]) => `${a}-${b}`).join('.'),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      try {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      } catch {
        // ignore
      }
      notify('Períodos de funcionamento salvos e aplicados ao cardápio!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const saveDeliveryMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/settings/delivery', {
        method: 'PUT',
        body: JSON.stringify({
          tempo_balcao: tempoBalcao,
          tempo_entrega: tempoEntrega,
          enable_balcao: enableBalcao ? 1 : 0,
          enable_entrega: enableEntrega ? 1 : 0,
          enable_uber: enableUber ? 1 : 0,
          enable_agendamento: enableAgendamento ? 1 : 0,
          pedido_minimo_valor_cents: parseReaisToCents(pedidoMinValor),
          pedido_minimo_qtd: Number(pedidoMinQtd) || 0,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      notify('Logística de entrega salva!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const savePaymentsMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/settings/payments', {
        method: 'PUT',
        body: JSON.stringify({
          aceita_pix: aceitaPix ? 1 : 0,
          aceita_cartao:
            matrix.credito.habilitado || matrix.debito.habilitado ? 1 : 0,
          aceita_dinheiro: matrix.dinheiro.habilitado ? 1 : 0,
          chave_pix: chavePix.trim(),
          nome_beneficiario: nomeBeneficiario.trim(),
          enable_picpay: enablePicpay ? 1 : 0,
          picpay: picpayLink.trim(),
          formas_pagamento: matrix,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      notify('Configurações de pagamento salvas!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const saveFreightMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/settings/freight', {
        method: 'PUT',
        body: JSON.stringify({
          tipo_frete: tipoFrete,
          taxa_fixa_cents: parseReaisToCents(taxaFixa),
          distancia: Number(raioMetros) || 10,
          valor_distancia_cents: parseReaisToCents(valorDistancia),
          frete_gratis_acima_cents: parseReaisToCents(freteGratisAcima),
          neighborhoods: (data?.neighborhoods ?? []).map((n) => ({
            bairro_id: n.bairro_id,
            valor_cents: parseReaisToCents(fees[n.bairro_id] || '0'),
          })),
          km_ranges: kmRanges,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      notify('Regras de frete salvas e aplicadas ao cardápio!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const createNeighborhoodMut = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; bairro_id: number; bairro: string; valor_cents: number }>(
        '/api/admin/settings/neighborhoods',
        {
          method: 'POST',
          body: JSON.stringify({
            bairro: newBairroName.trim(),
            valor_cents: parseReaisToCents(newBairroFee),
          }),
        },
      ),
    onSuccess: (res) => {
      setNewBairroName('')
      setFees((prev) => ({
        ...prev,
        [res.bairro_id]: (res.valor_cents / 100).toFixed(2).replace('.', ','),
      }))
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      notify(`Bairro "${res.bairro}" adicionado com taxa R$ ${(res.valor_cents / 100).toFixed(2).replace('.', ',')}!`)
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const deleteNeighborhoodMut = useMutation({
    mutationFn: (bairroId: number) =>
      apiFetch(`/api/admin/settings/neighborhoods/${bairroId}`, {
        method: 'DELETE',
      }),
    onSuccess: (_res, bairroId) => {
      setFees((prev) => {
        const copy = { ...prev }
        delete copy[bairroId]
        return copy
      })
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      notify('Bairro removido da lista de entrega!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const createAreaMut = useMutation({
    mutationFn: (payload: {
      nome: string
      tipo?: 'CIRCLE' | 'POLYGON'
      raio: number
      valor_entrega_cents: number
      coordenadas: string
    }) =>
      apiFetch('/api/admin/settings/areas', {
        method: 'POST',
        body: JSON.stringify({
          nome: payload.nome,
          tipo: payload.tipo || 'CIRCLE',
          raio: payload.raio,
          valor_entrega_cents: payload.valor_entrega_cents,
          coordenadas: payload.coordenadas,
        }),
      }),
    onSuccess: () => {
      setNewAreaName('')
      setPolygonPoints([])
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      notify('Área de entrega salva no mapa!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const deleteAreaMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/settings/areas/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      notify('Área de entrega removida.')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  // Initialize & cleanly teardown Leaflet map whenever Freight -> Areas is shown
  useEffect(() => {
    if (section !== 'freight' || tipoFrete !== 'areas' || !areasMapContainerRef.current) {
      return
    }
    const container = areasMapContainerRef.current
    const initialPt = storeCoords || areaCenter
    const map = L.map(container, { zoomControl: true }).setView(
      [initialPt.lat, initialPt.lng],
      14,
    )
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    const group = L.layerGroup().addTo(map)

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (areaDrawModeRef.current === 'POLYGON') {
        setPolygonPoints((prev) => [...prev, { lat: ev.latlng.lat, lng: ev.latlng.lng }])
      } else {
        setAreaCenter({ lat: ev.latlng.lat, lng: ev.latlng.lng })
      }
    })

    areasMapRef.current = map
    areasLayerRef.current = group

    // Fix Leaflet tile sizing when mounted inside a dynamically revealed tab
    const resizeTimer = setTimeout(() => {
      map.invalidateSize()
    }, 120)

    return () => {
      clearTimeout(resizeTimer)
      map.remove()
      areasMapRef.current = null
      areasLayerRef.current = null
    }
  }, [section, tipoFrete])

  // Render saved delivery zones (circles & polygons) + live drawing preview
  useEffect(() => {
    const group = areasLayerRef.current
    const map = areasMapRef.current
    if (!group || !map || section !== 'freight' || tipoFrete !== 'areas') return
    group.clearLayers()

    const ZONE_COLORS = ['#10b981', '#0ea5e9', '#6366f1', '#f59e0b', '#e11d48', '#8b5cf6']
    const areasList = data?.areas ?? []

    // Permanent Store Location Pin so the owner always sees their exact restaurant on the map
    if (storeCoords) {
      const storePin = L.divIcon({
        className: '',
        html: `<div style="width:26px;height:26px;border-radius:50%;background:#0f172a;color:#fff;border:3px solid #fff;box-shadow:0 4px 12px rgba(15,23,42,0.45);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;">🏪</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      })
      L.marker([storeCoords.lat, storeCoords.lng], { icon: storePin })
        .bindTooltip(`Sua Loja: ${company?.nome || 'Restaurante'}`)
        .addTo(group)
    }

    areasList.forEach((a, idx) => {
      const color = ZONE_COLORS[idx % ZONE_COLORS.length]
      let parsed: unknown = null
      if (a.coordenadas) {
        try {
          parsed = JSON.parse(a.coordenadas)
        } catch {
          parsed = null
        }
      }

      if (
        a.tipo === 'POLYGON' &&
        Array.isArray(parsed) &&
        parsed.length >= 3
      ) {
        const latlngs = (parsed as Array<{ lat: number; lng: number }>).map(
          (p) => [p.lat, p.lng] as [number, number],
        )
        L.polygon(latlngs, {
          color,
          fillColor: color,
          fillOpacity: 0.22,
          weight: 2.5,
        })
          .bindTooltip(`${a.nome} · ${formatBRL(a.valor_entrega)}`)
          .addTo(group)
      } else {
        let lat = areaCenter.lat
        let lng = areaCenter.lng
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const pt = parsed as { lat?: number; lng?: number }
          if (typeof pt.lat === 'number' && typeof pt.lng === 'number') {
            lat = pt.lat
            lng = pt.lng
          }
        }
        const radiusM = a.raio && a.raio > 0 ? a.raio : 2000
        L.circle([lat, lng], {
          color,
          fillColor: color,
          fillOpacity: 0.16,
          weight: 2,
          radius: radiusM,
        })
          .bindTooltip(`${a.nome} · ${formatBRL(a.valor_entrega)}`)
          .addTo(group)
      }
    })

    // Live preview for the active drawing mode
    if (areaDrawMode === 'POLYGON') {
      if (polygonPoints.length >= 3) {
        L.polygon(
          polygonPoints.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: '#e11d48',
            fillColor: '#e11d48',
            fillOpacity: 0.18,
            weight: 2.5,
            dashArray: '6 5',
          },
        ).addTo(group)
      } else if (polygonPoints.length >= 2) {
        L.polyline(
          polygonPoints.map((p) => [p.lat, p.lng] as [number, number]),
          {
            color: '#e11d48',
            weight: 2.5,
            dashArray: '6 5',
          },
        ).addTo(group)
      }
      polygonPoints.forEach((pt, idx) => {
        L.circleMarker([pt.lat, pt.lng], {
          radius: 6,
          color: '#ffffff',
          fillColor: '#e11d48',
          fillOpacity: 1,
          weight: 2,
        })
          .bindTooltip(`Ponto ${idx + 1}`)
          .addTo(group)
      })
    } else {
      const previewRadiusM = Math.max(200, (Number(newAreaRadiusKm) || 2) * 1000)
      L.circle([areaCenter.lat, areaCenter.lng], {
        color: '#0f172a',
        fillColor: '#0f172a',
        fillOpacity: 0.08,
        weight: 2,
        dashArray: '6 6',
        radius: previewRadiusM,
      }).addTo(group)

      L.circleMarker([areaCenter.lat, areaCenter.lng], {
        radius: 6,
        color: '#e11d48',
        fillColor: '#e11d48',
        fillOpacity: 1,
      }).addTo(group)
    }

    map.invalidateSize()
  }, [section, tipoFrete, data?.areas, areaCenter, storeCoords, company?.nome, newAreaRadiusKm, areaDrawMode, polygonPoints])

  const saveIfoodMut = useMutation({
    mutationFn: (connectedOverride?: boolean) =>
      apiFetch('/api/admin/settings/ifood', {
        method: 'PUT',
        body: JSON.stringify({
          ifood_merchant_id: merchantId.trim(),
          ifood_connected: (connectedOverride ?? ifoodConnected) ? 1 : 0,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] })
      notify('Configuração iFood salva!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const filteredNeighborhoods = useMemo(() => {
    const q = bairroSearch.trim().toLowerCase()
    const list = data?.neighborhoods ?? []
    if (!q) return list
    return list.filter((n) => n.bairro.toLowerCase().includes(q))
  }, [data, bairroSearch])

  const testPrint = async () => {
    const brand = await getPrintStoreBrand()
    try {
      const fullAddr = [brand.endereco, brand.numero, brand.bairro].filter(Boolean).join(', ')
      const used = await printQzTestTicket(
        printer,
        brand.nome,
        receiptLayout.paper_width_mm || 80,
        receiptLayout,
        fullAddr || undefined,
        brand.logo,
        {
          storePhone: brand.whatsapp || undefined,
          storeDoc: brand.doc || undefined,
        },
      )
      setQzStatus('connected')
      notify(`Teste impresso silenciosamente via QZ Tray (${used})!`)
      return
    } catch {
      // Fallback para impressão via navegador quando QZ Tray não está rodando
    }
    const html = buildThermalReceiptHtml({
      brand,
      title: `Pedido #104 — ${receiptLayout.header_title || brand.nome}`,
      orderNumber: 104,
      badgeText: 'DELIVERY',
      dateText: new Date().toLocaleString('pt-BR'),
      customerBlockHtml: `
        <div><b>Cliente:</b> Maria Silva</div>
        ${receiptLayout.show_customer_phone ? '<div><b>Fone:</b> (85) 99999-0000</div>' : ''}
        ${receiptLayout.show_customer_address ? '<div><b>Local:</b> Av. Beira Mar, 1200 - Meireles</div>' : ''}
      `,
      itemsHtml: `
        <div class="item-row">
          <div class="item-left"><span class="item-qty">1x</span>Combinado 20 pecas</div>
          <div class="item-price">R$ 54,90</div>
        </div>
        ${receiptLayout.show_item_obs ? '<div class="item-obs">Obs: Mandar hashi, shoyu e tare</div>' : ''}
        <div class="item-row">
          <div class="item-left"><span class="item-qty">2x</span>Refri Lata 350ml</div>
          <div class="item-price">R$ 14,00</div>
        </div>
      `,
      totalsHtml: `
        <div class="total-row"><span>Subtotal:</span><span>R$ 68,90</span></div>
        <div class="total-row"><span>Entrega:</span><span>R$ 5,00</span></div>
        <div class="grand-total"><span>TOTAL:</span><span>R$ 73,90</span></div>
      `,
      paymentHtml: 'PAGAMENTO: PIX',
      footerNote: receiptLayout.footer_message || 'Obrigado pela preferência!',
      layout: receiptLayout,
    })
    openBrandedPrintWindow(html, 400, 620)
  }

  const navItems: Array<{
    id: SectionId
    label: string
    sub: string
    icon: typeof Clock
  }> = [
    {
      id: 'hours_logistics',
      label: 'Horários & Logística',
      sub: 'Expediente, delivery, balcão e mínimos',
      icon: Clock,
    },
    {
      id: 'freight',
      label: 'Taxas de Entrega',
      sub: 'Fixa, distância, bairros, KM e áreas',
      icon: Calculator,
    },
    {
      id: 'payments',
      label: 'Pagamentos',
      sub: 'PIX, PicPay e matriz por modalidade',
      icon: CreditCard,
    },
    {
      id: 'printer',
      label: 'Impressão',
      sub: 'Impressoras por categoria, térmica e QZ-Tray',
      icon: Printer,
    },
    {
      id: 'loyalty',
      label: 'Fidelidade (Pontos)',
      sub: 'Acúmulo e troca de pontos por desconto',
      icon: Gift,
    },
    {
      id: 'ifood',
      label: 'Integração iFood',
      sub: 'Merchant ID e conexão da loja',
      icon: Store,
    },
    {
      id: 'chatbot',
      label: 'Chatbot WhatsApp',
      sub: 'Atendimento automático e avisos de pedido',
      icon: Bot,
    },
  ]

  const activeDaysCount = daysOpen.filter(Boolean).length

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1440px] mx-auto space-y-6">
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

      {/* Modern Full-Width Header + Live System Status Pills (No redundant double sidebar!) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Configurações da Operação
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Horários, regras de frete, meios de pagamento, impressão térmica e integrações
            </p>
          </div>
        </div>

        {/* Live Config Summary Pills */}
        <div className="flex items-center gap-2 flex-wrap text-[11px] font-bold">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 shadow-2xs">
            <Clock className="w-3.5 h-3.5 text-emerald-600" />
            {activeDaysCount}/7 dias ativos
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200 text-slate-700 shadow-2xs capitalize">
            <Truck className="w-3.5 h-3.5 text-sky-600" />
            Frete: {tipoFrete}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border shadow-2xs ${
              aceitaPix
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-slate-100 border-slate-200 text-slate-500'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            PIX {aceitaPix ? 'Ativo' : 'Off'}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border shadow-2xs ${
              ifoodConnected
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            iFood {ifoodConnected ? 'Conectado' : 'Off'}
          </span>
        </div>
      </div>

      {/* Sleek Horizontal Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {navItems.map((item) => {
          const Icon = item.icon
          const active = section === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200/80 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          )
        })}
      </div>

      {/* ==================== CONTEÚDO ==================== */}
      <main className="w-full space-y-6">
        {/* ================= 1. HORÁRIOS & LOGÍSTICA ================= */}
        {section === 'hours_logistics' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Períodos de Funcionamento */}
            <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="font-extrabold text-slate-900 text-sm">
                          Períodos de Funcionamento
                        </h2>
                        {(() => {
                          const now = new Date()
                          const jsDay = now.getDay() // 0=Sun..6=Sat
                          const idx = jsDay === 0 ? 6 : jsDay - 1 // 0=Mon..6=Sun
                          const prevIdx = (idx + 6) % 7
                          const curMin = now.getHours() * 60 + now.getMinutes()
                          const toMin = (hhmm: string) => {
                            const [h, m] = (hhmm || '').split(':').map(Number)
                            return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null
                          }
                          let openNow = false
                          if (daysOpen[idx]) {
                            const o = toMin(dayHours[idx]?.[0])
                            const c = toMin(dayHours[idx]?.[1])
                            if (o !== null && c !== null) {
                              openNow = o <= c ? curMin >= o && curMin <= c : curMin >= o
                            }
                          }
                          if (!openNow && daysOpen[prevIdx]) {
                            const po = toMin(dayHours[prevIdx]?.[0])
                            const pc = toMin(dayHours[prevIdx]?.[1])
                            if (po !== null && pc !== null && po > pc && curMin <= pc) {
                              openNow = true
                            }
                          }
                          return (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                openNow
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  openNow ? 'bg-emerald-500' : 'bg-rose-500'
                                }`}
                              />
                              {openNow ? 'Aberta agora' : 'Fechada agora'}
                            </span>
                          )
                        })()}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Defina os dias e horários que a loja aceita pedidos
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setDaysOpen(Array(7).fill(true))
                        setDayHours(DAY_LABELS.map(() => ['18:00', '23:30']))
                        notify('Horário noturno (18h às 23:30) aplicado!')
                      }}
                      className="text-[11px] font-bold text-slate-600 hover:bg-slate-100 px-2.5 py-1 rounded-lg cursor-pointer transition"
                    >
                      Noite 18h–23:30
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDaysOpen(Array(7).fill(true))
                        setDayHours(DAY_LABELS.map(() => ['00:00', '23:59']))
                        notify('Horário 24h aplicado!')
                      }}
                      className="text-[11px] font-bold text-slate-600 hover:bg-slate-100 px-2.5 py-1 rounded-lg cursor-pointer transition"
                    >
                      24h
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const [s, e] = dayHours[0]
                        setDayHours(DAY_LABELS.map(() => [s, e]))
                        notify('Horário de Segunda aplicado para todos os dias!')
                      }}
                      title="Copiar o horário de Segunda para todos os dias"
                      className="text-[11px] font-bold text-rose-600 hover:bg-rose-50 px-2.5 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Copy className="w-3 h-3" /> Replicar Seg.
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {DAY_LABELS.map((label, idx) => (
                    <div
                      key={label}
                      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border transition ${
                        daysOpen[idx]
                          ? 'bg-slate-50/70 border-slate-200/70'
                          : 'bg-slate-100/50 border-slate-100 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-[115px]">
                        <Switch
                          checked={daysOpen[idx]}
                          onChange={(checked) =>
                            setDaysOpen((prev) =>
                              prev.map((v, i) => (i === idx ? checked : v)),
                            )
                          }
                        />
                        <span className="text-xs font-bold text-slate-800">
                          {label}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          type="time"
                          disabled={!daysOpen[idx]}
                          value={dayHours[idx][0]}
                          onChange={(e) =>
                            setDayHours((prev) =>
                              prev.map((v, i) =>
                                i === idx ? [e.target.value, v[1]] : v,
                              ),
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                        />
                        <span className="text-[11px] text-slate-400 font-semibold">
                          às
                        </span>
                        <input
                          type="time"
                          disabled={!daysOpen[idx]}
                          value={dayHours[idx][1]}
                          onChange={(e) =>
                            setDayHours((prev) =>
                              prev.map((v, i) =>
                                i === idx ? [v[0], e.target.value] : v,
                              ),
                            )
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <SaveButton
                onClick={() => saveHoursMut.mutate()}
                loading={saveHoursMut.isPending}
                label="Aplicar horários"
                hint="Atualiza a abertura e fechamento do cardápio em tempo real"
              />
            </section>

            {/* Logística de Entrega */}
            <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="group flex items-center gap-2.5 border-b border-slate-100 pb-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-50 text-[#bd1826] flex items-center justify-center">
                    <Bike className="w-4 h-4 anim-truck" />
                  </div>
                  <div>
                    <h2 className="font-extrabold text-slate-900 text-sm">
                      Logística de Entrega
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      Modalidades de recebimento, tempos médios e pedido mínimo
                    </p>
                  </div>
                </div>

                {/* Delivery */}
                <div className="p-3.5 rounded-2xl border border-slate-200/80 border-l-4 border-l-[#bd1826] bg-slate-50/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 uppercase">
                      Habilitar Delivery
                    </span>
                    <Switch checked={enableEntrega} onChange={setEnableEntrega} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Tempo médio para entrega
                    </label>
                    <input
                      value={tempoEntrega}
                      onChange={(e) => setTempoEntrega(e.target.value)}
                      placeholder="Ex: 30-45 min"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-[#bd1826]"
                    />
                  </div>
                </div>

                {/* Retirada */}
                <div className="p-3.5 rounded-2xl border border-slate-200/80 border-l-4 border-l-slate-500 bg-slate-50/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 uppercase">
                      Habilitar Retirada (Balcão)
                    </span>
                    <Switch checked={enableBalcao} onChange={setEnableBalcao} />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                      Tempo médio para retirada
                    </label>
                    <input
                      value={tempoBalcao}
                      onChange={(e) => setTempoBalcao(e.target.value)}
                      placeholder="Ex: 15-25 min"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-[#bd1826]"
                    />
                  </div>
                </div>

                {/* Uber + Agendamento */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                        <Car className="w-3.5 h-3.5 text-slate-600" />
                        Solicitar Uber
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Cliente chama Uber p/ entrega
                      </div>
                    </div>
                    <Switch checked={enableUber} onChange={setEnableUber} />
                  </div>

                  <div className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                        <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
                        Agendamento
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        Agendar data e hora
                      </div>
                    </div>
                    <Switch
                      checked={enableAgendamento}
                      onChange={setEnableAgendamento}
                      color="emerald"
                    />
                  </div>
                </div>

                {/* Requisitos Mínimos */}
                <div className="p-4 rounded-2xl border border-amber-200/80 border-l-4 border-l-amber-500 bg-amber-50/30 space-y-3">
                  <div className="text-xs font-extrabold text-amber-800 uppercase flex items-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Requisitos Mínimos de Pedido
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Valor Mínimo (R$)
                      </label>
                      <input
                        value={pedidoMinValor}
                        onChange={(e) => setPedidoMinValor(maskMoney(e.target.value))}
                        placeholder="Ex: 30,00"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Qtd. Mínima de Itens
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={pedidoMinQtd}
                        onChange={(e) => setPedidoMinQtd(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-bold outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Deixe em branco ou 0 para não exigir mínimo.
                  </p>
                </div>
              </div>

              <SaveButton
                onClick={() => saveDeliveryMut.mutate()}
                loading={saveDeliveryMut.isPending}
                label="Aplicar logística"
                hint="Sincroniza tempo estimado e modalidades com o cardápio"
              />
            </section>
          </div>
        )}

        {/* ================= 2. TAXAS DE ENTREGA (ESTÚDIO DE FRETE + SIMULADOR) ================= */}
        {section === 'freight' && (() => {
          const simSubtotalCents = parseReaisToCents(simOrderValue)
          const freeThreshold = parseReaisToCents(freteGratisAcima)
          const simFreeByThreshold = freeThreshold > 0 && simSubtotalCents >= freeThreshold
          const simBairroFee =
            simBairroId !== ''
              ? parseReaisToCents(fees[Number(simBairroId)] || '0')
              : data?.neighborhoods?.[0]
                ? parseReaisToCents(fees[data.neighborhoods[0].bairro_id] || '0')
                : parseReaisToCents(valorDistancia)

          const simResult = (() => {
            if (tipoFrete === 'gratis') {
              return { label: 'Grátis', cents: 0, note: 'Frete grátis ativo para toda a loja' }
            }
            if (tipoFrete === 'combinar') {
              return { label: 'A combinar', cents: 0, note: 'Definido manualmente após o pedido' }
            }
            if (simFreeByThreshold) {
              return {
                label: 'Grátis!',
                cents: 0,
                note: `Desbloqueado por pedido ≥ ${formatBRL(freeThreshold)}`,
              }
            }
            if (tipoFrete === 'fixa') {
              const c = parseReaisToCents(taxaFixa)
              return { label: formatBRL(c), cents: c, note: 'Taxa comercial fixa' }
            }
            if (tipoFrete === 'distancia') {
              const c = parseReaisToCents(valorDistancia)
              return {
                label: formatBRL(c),
                cents: c,
                note: `Raio até ${raioMetros || 0} km`,
              }
            }
            if (tipoFrete === 'faixas_km') {
              const tier = kmRanges.find((r) => simKm >= r.km_min && simKm <= r.km_max)
              if (!tier) {
                const fallback = parseReaisToCents(valorDistancia)
                return {
                  label: formatBRL(fallback),
                  cents: fallback,
                  note: `${simKm} km fora das faixas (usa valor padrão)`,
                }
              }
              if (tier.gratis_acima_cents > 0 && simSubtotalCents >= tier.gratis_acima_cents) {
                return {
                  label: 'Grátis!',
                  cents: 0,
                  note: `Faixa ${tier.km_min}–${tier.km_max}km grátis acima de ${formatBRL(tier.gratis_acima_cents)}`,
                }
              }
              return {
                label: formatBRL(tier.valor_cents),
                cents: tier.valor_cents,
                note: `Faixa ${tier.km_min} km a ${tier.km_max} km`,
              }
            }
            if (tipoFrete === 'areas') {
              const pickedArea =
                (simAreaId !== ''
                  ? data?.areas?.find((a) => a.id === Number(simAreaId))
                  : data?.areas?.[0]) || null
              const c = pickedArea ? pickedArea.valor_entrega : parseReaisToCents(valorDistancia)
              return {
                label: formatBRL(c),
                cents: c,
                note: pickedArea
                  ? `Área: ${pickedArea.nome} (${((pickedArea.raio || 0) / 1000).toFixed(1)} km)`
                  : 'Crie uma área ao lado para simular',
              }
            }
            return {
              label: formatBRL(simBairroFee),
              cents: simBairroFee,
              note: 'Tabela por bairro selecionado',
            }
          })()

          return (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
              {/* LEFT: Freight Engine Configuration (8 cols) */}
              <section className="xl:col-span-8 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center">
                      <Calculator className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="font-extrabold text-slate-900 text-base">
                        Motor de Taxa de Entrega
                      </h2>
                      <p className="text-xs text-slate-500">
                        A regra salva aqui controla automaticamente todo o cardápio e o checkout do cliente
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Ativo no site: {(data?.delivery.tipo_frete || 'bairro').toUpperCase()}
                  </span>
                </div>

                {data && tipoFrete !== (data.delivery.tipo_frete || 'bairro') && (
                  <div className="px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 font-semibold">
                    <span>
                      Você trocou para <b className="uppercase">{tipoFrete}</b> — clique em{' '}
                      <b>Salvar Regras de Frete</b> para aplicar em todo o cardápio.
                    </span>
                    <button
                      type="button"
                      disabled={saveFreightMut.isPending}
                      onClick={() => saveFreightMut.mutate()}
                      className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold cursor-pointer"
                    >
                      Aplicar agora
                    </button>
                  </div>
                )}

                {/* Compact Modern Mode Selector Pills */}
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'fixa', label: 'Taxa Fixa', icon: Truck },
                    { id: 'bairro', label: 'Por Bairro', icon: MapPin },
                    { id: 'faixas_km', label: 'Faixas por KM', icon: Route },
                    { id: 'distancia', label: 'Por Distância', icon: MapIcon },
                    { id: 'gratis', label: 'Frete Grátis', icon: Gift },
                    { id: 'combinar', label: 'A Combinar', icon: Handshake },
                    { id: 'areas', label: 'Áreas', icon: MapIcon },
                  ].map((opt) => {
                    const Icon = opt.icon
                    const active = tipoFrete === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTipoFrete(opt.id)}
                        className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {opt.label}
                      </button>
                    )
                  })}
                </div>

                {/* Contextual Mode Configuration */}
                <div className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-5 space-y-4">
                  {tipoFrete === 'fixa' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                          Valor da Taxa Fixa (R$)
                        </label>
                        <input
                          value={taxaFixa}
                          onChange={(e) => setTaxaFixa(maskMoney(e.target.value))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-extrabold text-emerald-700 outline-none focus:border-slate-400"
                        />
                      </div>
                      <div className="flex items-end">
                        <div className="flex gap-1.5 flex-wrap">
                          {['5,00', '7,00', '10,00', '12,00'].map((presetVal) => (
                            <button
                              key={presetVal}
                              type="button"
                              onClick={() => setTaxaFixa(presetVal)}
                              className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-slate-900 text-xs font-bold text-slate-700 cursor-pointer"
                            >
                              R$ {presetVal}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {tipoFrete === 'distancia' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                          Raio Máximo de Entrega (KM)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={raioMetros}
                          onChange={(e) => setRaioMetros(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold outline-none focus:border-slate-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                          Valor da Taxa (R$)
                        </label>
                        <input
                          value={valorDistancia}
                          onChange={(e) => setValorDistancia(maskMoney(e.target.value))}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-extrabold text-emerald-700 outline-none focus:border-slate-400"
                        />
                      </div>
                    </div>
                  )}

                  {tipoFrete === 'gratis' && (
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <Gift className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <div className="font-extrabold text-emerald-800 text-sm">
                          Frete Grátis ativado para todos os pedidos Delivery
                        </div>
                        <p className="text-xs text-emerald-700/80 mt-0.5">
                          Os clientes verão &ldquo;Grátis&rdquo; no checkout sem cobrança de entrega.
                        </p>
                      </div>
                    </div>
                  )}

                  {tipoFrete === 'combinar' && (
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-sky-50 border border-sky-200">
                      <Handshake className="w-5 h-5 text-sky-600 shrink-0" />
                      <div className="text-xs text-sky-900">
                        O cliente verá <strong>&ldquo;Frete a combinar&rdquo;</strong> no checkout e o pedido entrará com taxa R$ 0,00 para você ajustar manualmente no painel de pedidos.
                      </div>
                    </div>
                  )}

                  {tipoFrete === 'bairro' && (
                    <div className="space-y-3">
                      {/* Adicionar Novo Bairro */}
                      <div className="flex flex-wrap items-center gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                        <input
                          value={newBairroName}
                          onChange={(e) => setNewBairroName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newBairroName.trim()) {
                              e.preventDefault()
                              createNeighborhoodMut.mutate()
                            }
                          }}
                          placeholder="Novo bairro (ex: Granja Lisboa, Messejana...)"
                          className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-slate-400"
                        />
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-slate-400">R$</span>
                          <input
                            value={newBairroFee}
                            onChange={(e) => setNewBairroFee(maskMoney(e.target.value))}
                            placeholder="7,00"
                            className="w-20 px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold text-right text-emerald-700 outline-none focus:border-slate-400"
                          />
                          <button
                            type="button"
                            disabled={!newBairroName.trim() || createNeighborhoodMut.isPending}
                            onClick={() => createNeighborhoodMut.mutate()}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Adicionar Bairro
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="relative flex-1 min-w-[180px]">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            value={bairroSearch}
                            onChange={(e) => setBairroSearch(e.target.value)}
                            placeholder={`Filtrar ${data?.neighborhoods.length ?? 0} bairros...`}
                            className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs outline-none focus:border-slate-400"
                          />
                        </div>

                        {/* Batch Apply to All Neighborhoods */}
                        <div className="flex items-center gap-1.5">
                          <input
                            value={bulkBairroFee}
                            onChange={(e) => setBulkBairroFee(maskMoney(e.target.value))}
                            placeholder="Taxa lote (ex: 7,00)"
                            className="w-36 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!bulkBairroFee) return
                              const next: Record<number, string> = { ...fees }
                              for (const n of filteredNeighborhoods) {
                                next[n.bairro_id] = bulkBairroFee
                              }
                              setFees(next)
                              notify(
                                `Taxa R$ ${bulkBairroFee} aplicada em ${filteredNeighborhoods.length} bairro(s)!`,
                              )
                            }}
                            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                          >
                            Aplicar em lote
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
                        {filteredNeighborhoods.map((n) => (
                          <div
                            key={n.bairro_id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/80"
                          >
                            <span className="text-xs font-bold text-slate-700 truncate">
                              {n.bairro}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[10px] font-bold text-slate-400">R$</span>
                              <input
                                value={fees[n.bairro_id] || ''}
                                onChange={(e) =>
                                  setFees((prev) => ({
                                    ...prev,
                                    [n.bairro_id]: maskMoney(e.target.value),
                                  }))
                                }
                                placeholder="0,00"
                                className="w-16 px-2 py-1 rounded-lg border border-slate-200 text-xs font-extrabold text-right text-emerald-700 outline-none focus:border-slate-400"
                              />
                              <button
                                type="button"
                                onClick={() => deleteNeighborhoodMut.mutate(n.bairro_id)}
                                title={`Remover ${n.bairro}`}
                                className="p-1 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {tipoFrete === 'faixas_km' && (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-extrabold text-slate-800">
                          Faixas Progressivas por KM
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setKmRanges([
                                { km_min: 0, km_max: 2, valor_cents: 500, gratis_acima_cents: 0, status: 1 },
                                { km_min: 2, km_max: 5, valor_cents: 800, gratis_acima_cents: 0, status: 1 },
                                { km_min: 5, km_max: 10, valor_cents: 1200, gratis_acima_cents: 0, status: 1 },
                              ])
                            }
                            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                          >
                            Gerar padrão (0–10km)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setKmRanges((prev) => [
                                ...prev,
                                {
                                  km_min: prev.length > 0 ? prev[prev.length - 1].km_max : 0,
                                  km_max: prev.length > 0 ? prev[prev.length - 1].km_max + 3 : 3,
                                  valor_cents: 600,
                                  gratis_acima_cents: 0,
                                  status: 1,
                                },
                              ])
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" /> Faixa
                          </button>
                        </div>
                      </div>

                      {kmRanges.length === 0 ? (
                        <p className="text-xs text-slate-400 py-5 text-center">
                          Nenhuma faixa de KM cadastrada. Clique em &ldquo;Gerar padrão&rdquo; ou &ldquo;+ Faixa&rdquo;.
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {kmRanges.map((r, idx) => (
                            <div
                              key={idx}
                              className="grid grid-cols-12 gap-2 items-center bg-white p-3 rounded-xl border border-slate-200/80"
                            >
                              <div className="col-span-3 sm:col-span-2">
                                <label className="block text-[10px] font-bold text-slate-400">
                                  KM Mín
                                </label>
                                <input
                                  type="number"
                                  step="0.5"
                                  value={r.km_min}
                                  onChange={(e) =>
                                    setKmRanges((prev) =>
                                      prev.map((x, i) =>
                                        i === idx ? { ...x, km_min: Number(e.target.value) } : x,
                                      ),
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold"
                                />
                              </div>
                              <div className="col-span-3 sm:col-span-2">
                                <label className="block text-[10px] font-bold text-slate-400">
                                  KM Máx
                                </label>
                                <input
                                  type="number"
                                  step="0.5"
                                  value={r.km_max}
                                  onChange={(e) =>
                                    setKmRanges((prev) =>
                                      prev.map((x, i) =>
                                        i === idx ? { ...x, km_max: Number(e.target.value) } : x,
                                      ),
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold"
                                />
                              </div>
                              <div className="col-span-4 sm:col-span-3">
                                <label className="block text-[10px] font-bold text-slate-400">
                                  Taxa (R$)
                                </label>
                                <input
                                  value={centsToInput(r.valor_cents)}
                                  onChange={(e) =>
                                    setKmRanges((prev) =>
                                      prev.map((x, i) =>
                                        i === idx
                                          ? {
                                              ...x,
                                              valor_cents: parseReaisToCents(
                                                maskMoney(e.target.value),
                                              ),
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-extrabold text-emerald-700"
                                />
                              </div>
                              <div className="col-span-10 sm:col-span-4">
                                <label className="block text-[10px] font-bold text-slate-400">
                                  Grátis acima de (R$)
                                </label>
                                <input
                                  value={centsToInput(r.gratis_acima_cents || 0)}
                                  onChange={(e) =>
                                    setKmRanges((prev) =>
                                      prev.map((x, i) =>
                                        i === idx
                                          ? {
                                              ...x,
                                              gratis_acima_cents: parseReaisToCents(
                                                maskMoney(e.target.value),
                                              ),
                                            }
                                          : x,
                                      ),
                                    )
                                  }
                                  className="w-full px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold text-slate-700"
                                />
                              </div>
                              <div className="col-span-2 sm:col-span-1 flex justify-end pt-3">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setKmRanges((prev) => prev.filter((_, i) => i !== idx))
                                  }
                                  className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {tipoFrete === 'areas' && (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-slate-800">
                            Áreas Georreferenciadas no Mapa ({data?.areas.length ?? 0})
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Clique no mapa para posicionar o centro do raio, defina a taxa e adicione a zona
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={createAreaMut.isPending}
                          onClick={async () => {
                            const existing = new Set(
                              (data?.areas ?? []).map((a) => a.nome.trim().toLowerCase()),
                            )
                            const presets = [
                              { nome: 'Zona 1 — Próximo (até 2km)', raio: 2000, valor: 500 },
                              { nome: 'Zona 2 — Médio (até 5km)', raio: 5000, valor: 800 },
                              { nome: 'Zona 3 — Amplo (até 8km)', raio: 8000, valor: 1200 },
                            ].filter((pr) => !existing.has(pr.nome.toLowerCase()))
                            if (presets.length === 0) {
                              notify('As 3 zonas padrão já estão cadastradas!')
                              return
                            }
                            for (const pr of presets) {
                              await createAreaMut.mutateAsync({
                                nome: pr.nome,
                                raio: pr.raio,
                                valor_entrega_cents: pr.valor,
                                coordenadas: JSON.stringify(areaCenter),
                              })
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          Gerar 3 Zonas (2 / 5 / 8km)
                        </button>
                      </div>

                      {/* Draw Mode Switcher: Circle (Raio) vs Polygon (Linhas no Mapa) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-2xl border border-slate-200/80">
                        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 text-xs font-bold">
                          <button
                            type="button"
                            onClick={() => setAreaDrawMode('CIRCLE')}
                            className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                              areaDrawMode === 'CIRCLE'
                                ? 'bg-slate-900 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Círculo (Raio KM)
                          </button>
                          <button
                            type="button"
                            onClick={() => setAreaDrawMode('POLYGON')}
                            className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                              areaDrawMode === 'POLYGON'
                                ? 'bg-rose-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Desenhar Linhas (Polígono)
                          </button>
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          {storeCoords && (
                            <button
                              type="button"
                              onClick={() => {
                                setAreaCenter(storeCoords)
                                areasMapRef.current?.flyTo(
                                  [storeCoords.lat, storeCoords.lng],
                                  14,
                                  { duration: 0.5 },
                                )
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5 text-rose-600" />
                              Ir para Minha Loja
                            </button>
                          )}
                          {areaDrawMode === 'POLYGON' && (
                            <>
                              <span className="font-bold text-slate-600">
                                {polygonPoints.length} ponto(s)
                              </span>
                              {polygonPoints.length > 0 && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPolygonPoints((prev) => prev.slice(0, -1))
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                                  >
                                    Desfazer
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPolygonPoints([])}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                                  >
                                    Limpar
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* Interactive Leaflet Zones Map */}
                      <div
                        className="rounded-2xl overflow-hidden border border-slate-200 bg-white relative"
                        style={{
                          cursor: areaDrawMode === 'POLYGON' ? 'crosshair' : undefined,
                        }}
                      >
                        <div ref={areasMapContainerRef} className="h-[270px] w-full z-0" />
                        {areaDrawMode === 'POLYGON' && (
                          <div className="px-3.5 py-2 bg-rose-50 border-t border-rose-200/70 text-[11px] font-bold text-rose-800">
                            Clique no mapa para marcar os vértices da região (mínimo 3 pontos para fechar o polígono).
                          </div>
                        )}
                      </div>

                      {/* Quick Zone Creator */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-white p-3.5 rounded-2xl border border-slate-200/80">
                        <div className={areaDrawMode === 'CIRCLE' ? 'sm:col-span-5' : 'sm:col-span-6'}>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Nome da Área
                          </label>
                          <input
                            value={newAreaName}
                            onChange={(e) => setNewAreaName(e.target.value)}
                            placeholder={
                              areaDrawMode === 'POLYGON'
                                ? 'Ex: Polígono Aldeota / Meireles'
                                : 'Ex: Zona 1 — Centro / Aldeota'
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none focus:border-slate-400"
                          />
                        </div>
                        {areaDrawMode === 'CIRCLE' && (
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                              Raio (km)
                            </label>
                            <input
                              type="number"
                              min={0.5}
                              max={30}
                              step={0.5}
                              value={newAreaRadiusKm}
                              onChange={(e) => setNewAreaRadiusKm(e.target.value)}
                              className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
                            />
                          </div>
                        )}
                        <div className={areaDrawMode === 'CIRCLE' ? 'sm:col-span-2' : 'sm:col-span-3'}>
                          <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">
                            Taxa (R$)
                          </label>
                          <input
                            value={newAreaFee}
                            onChange={(e) => setNewAreaFee(maskMoney(e.target.value))}
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-extrabold text-emerald-700 outline-none"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <button
                            type="button"
                            disabled={
                              createAreaMut.isPending ||
                              !newAreaName.trim() ||
                              (areaDrawMode === 'POLYGON' && polygonPoints.length < 3)
                            }
                            onClick={() => {
                              if (areaDrawMode === 'POLYGON') {
                                createAreaMut.mutate({
                                  nome: newAreaName.trim(),
                                  tipo: 'POLYGON',
                                  raio: 0,
                                  valor_entrega_cents: parseReaisToCents(newAreaFee),
                                  coordenadas: JSON.stringify(polygonPoints),
                                })
                              } else {
                                createAreaMut.mutate({
                                  nome: newAreaName.trim(),
                                  tipo: 'CIRCLE',
                                  raio: Math.max(100, (Number(newAreaRadiusKm) || 2) * 1000),
                                  valor_entrega_cents: parseReaisToCents(newAreaFee),
                                  coordenadas: JSON.stringify(areaCenter),
                                })
                              }
                            }}
                            className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {areaDrawMode === 'POLYGON' ? 'Salvar Polígono' : 'Adicionar'}
                          </button>
                        </div>
                      </div>

                      {/* Saved Areas List */}
                      {(data?.areas.length ?? 0) === 0 ? (
                        <p className="text-xs text-slate-400 text-center py-2">
                          Nenhuma área criada ainda. Use o formulário acima ou clique em &ldquo;Gerar 3 Zonas&rdquo;.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {data!.areas.map((a, idx) => {
                            const dotColors = [
                              'bg-emerald-500',
                              'bg-sky-500',
                              'bg-indigo-500',
                              'bg-amber-500',
                              'bg-rose-500',
                              'bg-violet-500',
                            ]
                            return (
                              <div
                                key={a.id}
                                className="p-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                                      dotColors[idx % dotColors.length]
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-800 truncate">
                                      {a.nome}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      {a.tipo === 'POLYGON'
                                        ? 'Polígono desenhado no mapa'
                                        : `Raio ${((a.raio || 0) / 1000).toFixed(1)} km`}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-extrabold text-emerald-600">
                                    {formatBRL(a.valor_entrega)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => deleteAreaMut.mutate(a.id)}
                                    title="Remover área"
                                    className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Global Free Shipping Threshold for any paid mode */}
                  {tipoFrete !== 'gratis' && tipoFrete !== 'combinar' && (
                    <div className="pt-4 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                          <Gift className="w-3.5 h-3.5 text-emerald-600" />
                          Frete Grátis Acima de (opcional)
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Incentiva ticket maior mostrando &ldquo;Faltam R$ X para Frete Grátis!&rdquo; no checkout
                        </p>
                      </div>
                      <div className="relative w-full sm:w-40 shrink-0">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                          R$
                        </span>
                        <input
                          value={freteGratisAcima}
                          onChange={(e) => setFreteGratisAcima(maskMoney(e.target.value))}
                          placeholder="0,00"
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-extrabold text-emerald-700 outline-none focus:border-slate-400"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <SaveButton
                  onClick={() => saveFreightMut.mutate()}
                  loading={saveFreightMut.isPending}
                  label="Aplicar regras de frete"
                  hint="Aplica a cobrança imediatamente em todo o cardápio"
                />
              </section>

              {/* RIGHT: Live Freight Simulator (4 cols) */}
              <aside className="xl:col-span-4 xl:sticky xl:top-20 bg-slate-900 text-white rounded-3xl p-6 shadow-lg space-y-5">
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                    <Sparkles className="w-4 h-4" />
                    Simulador ao Vivo
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-300 capitalize">
                    {tipoFrete}
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-400 mb-1">
                      Simular valor do pedido (R$)
                    </label>
                    <input
                      value={simOrderValue}
                      onChange={(e) => setSimOrderValue(maskMoney(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white text-sm font-extrabold outline-none focus:border-emerald-400"
                    />
                  </div>

                  {tipoFrete === 'bairro' && (data?.neighborhoods?.length ?? 0) > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Simular bairro do cliente
                      </label>
                      <select
                        value={simBairroId}
                        onChange={(e) =>
                          setSimBairroId(e.target.value ? Number(e.target.value) : '')
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-bold outline-none [&>option]:text-slate-900"
                      >
                        {data!.neighborhoods.map((n) => (
                          <option key={n.bairro_id} value={n.bairro_id}>
                            {n.bairro} (R$ {fees[n.bairro_id] || '0,00'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {tipoFrete === 'areas' && (data?.areas?.length ?? 0) > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Simular área de entrega
                      </label>
                      <select
                        value={simAreaId}
                        onChange={(e) =>
                          setSimAreaId(e.target.value ? Number(e.target.value) : '')
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-white text-xs font-bold outline-none [&>option]:text-slate-900"
                      >
                        {data!.areas.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nome} ({formatBRL(a.valor_entrega)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {(tipoFrete === 'faixas_km' || tipoFrete === 'distancia') && (
                    <div>
                      <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1">
                        <span>Distância simulada</span>
                        <span className="text-white">{simKm} km</span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={15}
                        step={0.5}
                        value={simKm}
                        onChange={(e) => setSimKm(Number(e.target.value))}
                        className="w-full accent-emerald-400 cursor-pointer"
                      />
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white/10 border border-white/10 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Subtotal</span>
                    <span className="font-bold tabular-nums">
                      {formatBRL(simSubtotalCents)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Taxa de entrega</span>
                    <span className="font-extrabold text-emerald-400 tabular-nums">
                      {simResult.label}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-white/10 flex items-center justify-between text-base font-extrabold">
                    <span>Total p/ cliente</span>
                    <span className="tabular-nums">
                      {formatBRL(simSubtotalCents + simResult.cents)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 pt-1">{simResult.note}</div>
                </div>
              </aside>
            </div>
          )
        })()}

        {/* ================= 3. PAGAMENTOS ================= */}
        {section === 'payments' && (
          <div className="space-y-6">
            {/* Gateway Online (Mercado Pago & PagSeguro) + Regra de Obrigatoriedade */}
            <PaymentGatewayCard onNotify={notify} />

            {/* Pagamentos Digitais */}
            <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
              <div className="group flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-[#bd1826] flex items-center justify-center">
                  <QrCode className="w-4 h-4 anim-pop" />
                </div>
                <div>
                  <h2 className="font-extrabold text-slate-900 text-base">
                    Pagamentos Digitais
                  </h2>
                  <p className="text-xs text-slate-500">
                    Configure sua Chave PIX e conta PicPay exibidas no fechamento do pedido
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* PIX */}
                <div className="rounded-2xl border border-slate-200/80 p-5 space-y-4 bg-slate-50/40">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-slate-800 flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-teal-600" />
                      Pagamento via PIX
                    </span>
                    <Switch
                      checked={aceitaPix}
                      onChange={setAceitaPix}
                      color="emerald"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Chave PIX
                    </label>
                    <input
                      value={chavePix}
                      onChange={(e) => setChavePix(e.target.value)}
                      placeholder="E-mail, CPF, CNPJ, celular ou aleatória"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-[#bd1826]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Nome do Beneficiário
                    </label>
                    <input
                      value={nomeBeneficiario}
                      onChange={(e) => setNomeBeneficiario(e.target.value)}
                      placeholder="Titular da conta"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-[#bd1826]"
                    />
                  </div>
                </div>

                {/* PicPay */}
                <div className="rounded-2xl border border-slate-200/80 p-5 space-y-4 bg-slate-50/40">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase text-slate-800 flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-emerald-600" />
                      Pagamento via PicPay
                    </span>
                    <Switch
                      checked={enablePicpay}
                      onChange={setEnablePicpay}
                      color="emerald"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Link da Conta PicPay
                    </label>
                    <input
                      value={picpayLink}
                      onChange={(e) => setPicpayLink(e.target.value)}
                      placeholder="https://picpay.me/usuario"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm outline-none focus:border-[#bd1826]"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Matriz de Disponibilidade */}
            <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
              <div className="group flex items-center gap-2.5 border-b border-slate-100 pb-3">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-[#bd1826] flex items-center justify-center">
                  <CreditCard className="w-4 h-4 anim-pop" />
                </div>
                <div>
                  <h2 className="font-extrabold text-slate-900 text-base">
                    Disponibilidade de Meios de Pagamento
                  </h2>
                  <p className="text-xs text-slate-500">
                    Defina quais meios ficam ativos, para quais modalidades e se o cliente paga online ou na entrega/balcão
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-4">Meio de Pagamento</th>
                      <th className="py-3.5 px-3 text-center">Habilitado</th>
                      <th className="py-3.5 px-3 text-center">Delivery</th>
                      <th className="py-3.5 px-3 text-center">Retirada</th>
                      <th className="py-3.5 px-4 text-right">Onde o cliente paga</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {PAYMENT_METHODS.map((m) => {
                      const Icon = m.icon
                      const row = matrix[m.key]
                      const momento = row.momento || (m.key === 'pix' || m.key === 'picpay' ? 'online' : 'presencial')
                      return (
                        <tr
                          key={m.key}
                          className={`hover:bg-slate-50/70 transition ${
                            !row.habilitado ? 'opacity-55' : ''
                          }`}
                        >
                          <td className="py-3 px-4 font-bold text-slate-800 text-xs flex items-center gap-2.5">
                            <Icon className="w-4 h-4 text-slate-400" />
                            {m.label}
                          </td>
                          {(
                            ['habilitado', 'delivery', 'retirada'] as const
                          ).map((col) => (
                            <td key={col} className="py-3 px-3 text-center">
                              <Switch
                                checked={row[col]}
                                onChange={(val) =>
                                  setMatrix((prev) => ({
                                    ...prev,
                                    [m.key]: { ...prev[m.key], [col]: val },
                                  }))
                                }
                              />
                            </td>
                          ))}
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                              <button
                                type="button"
                                onClick={() =>
                                  setMatrix((prev) => ({
                                    ...prev,
                                    [m.key]: { ...prev[m.key], momento: 'online' },
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                                  momento === 'online'
                                    ? 'bg-emerald-600 text-white shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Online
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setMatrix((prev) => ({
                                    ...prev,
                                    [m.key]: { ...prev[m.key], momento: 'presencial' },
                                  }))
                                }
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                                  momento === 'presencial'
                                    ? 'bg-slate-900 text-white shadow-2xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                Na entrega / Balcão
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <SaveButton
                onClick={() => savePaymentsMut.mutate()}
                loading={savePaymentsMut.isPending}
                label="Aplicar pagamentos"
                hint="Atualiza PIX e meios aceitos no checkout do cliente"
              />
            </section>
          </div>
        )}

        {/* ================= 4. IMPRESSÃO ================= */}
        {section === 'printer' && (
          <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
            <div className="group flex items-center gap-2.5 border-b border-slate-100 pb-3">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-[#bd1826] flex items-center justify-center">
                <Printer className="w-4 h-4 anim-print" />
              </div>
              <div>
                <h2 className="font-extrabold text-slate-900 text-base">
                  Configurações de Impressão
                </h2>
                <p className="text-xs text-slate-500">
                  Configure sua impressora térmica para impressão automática dos pedidos
                </p>
              </div>
            </div>

            {/* Barra de Conexão QZ Tray (Impressão Silenciosa ESC/POS) */}
            <div className="p-4 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      qzStatus === 'connected'
                        ? 'bg-emerald-400 animate-pulse'
                        : qzStatus === 'connecting'
                          ? 'bg-amber-400 animate-pulse'
                          : 'bg-slate-500'
                    }`}
                  />
                  <span className="text-xs font-extrabold">
                    QZ Tray — Impressão Direta Térmica (ESC/POS)
                  </span>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                      qzStatus === 'connected'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : qzStatus === 'offline'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {qzStatus === 'connected'
                      ? 'Conectado'
                      : qzStatus === 'connecting'
                        ? 'Conectando...'
                        : qzStatus === 'offline'
                          ? 'Desconectado'
                          : 'Pronto p/ conectar'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  Imprime direto nas impressoras térmicas (58mm/80mm) com corte automático, sem abrir janela do navegador. Se estiver offline, usa a impressão do navegador automaticamente.
                </p>
                {qzMessage && (
                  <p
                    className={`text-[11px] font-bold pt-1 ${
                      qzStatus === 'connected'
                        ? 'text-emerald-300'
                        : qzStatus === 'connecting'
                          ? 'text-amber-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {qzMessage}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={qzStatus === 'connecting'}
                onClick={() => detectQzPrinters(false)}
                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold cursor-pointer transition shrink-0"
              >
                {qzStatus === 'connecting'
                  ? 'Detectando...'
                  : qzPrinters.length > 0
                    ? 'Atualizar Impressoras'
                    : 'Detectar Impressoras'}
              </button>
            </div>

            {/* Lista visual das impressoras conectadas neste PC */}
            {qzStatus === 'connected' && (
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-emerald-950 flex items-center gap-2">
                    <Printer className="w-4 h-4 text-emerald-600" />
                    Impressoras Conectadas neste PC ({qzPrinters.length})
                  </div>
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Clique para definir como principal ou imprimir teste
                  </span>
                </div>
                {qzPrinters.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Nenhuma impressora instalada foi encontrada no Windows.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {qzPrinters.map((name) => {
                      const isMain = printer === name
                      const isWinDefault = qzDefaultPrinter === name
                      const linkedSp = sectorPrinters.find(
                        (sp) => sp.printer_name.trim().toLowerCase() === name.trim().toLowerCase(),
                      )
                      const descValue =
                        connDescDrafts[name] !== undefined
                          ? connDescDrafts[name]
                          : linkedSp?.nome || ''
                      const isAuto = linkedSp ? linkedSp.auto_print : false
                      const linkedModo: 'completa' | 'categoria' | 'ambas' = linkedSp
                        ? linkedSp.modo
                        : 'completa'

                      return (
                        <div
                          key={`conn-${name}`}
                          className={`p-3.5 rounded-xl border space-y-2.5 transition ${
                            isMain || linkedSp
                              ? 'bg-white border-emerald-500 ring-1 ring-emerald-500/15'
                              : 'bg-white border-slate-200'
                          }`}
                        >
                          {/* Cabeçalho: nome da impressora no Windows + Usar / Testar */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                <span className="truncate">{name}</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {isWinDefault && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                    Padrão do Windows
                                  </span>
                                )}
                                {isMain && (
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                                    ✓ Principal da Loja
                                  </span>
                                )}
                                {linkedSp?.nome && (
                                  <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                                    📍 {linkedSp.nome}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {linkedSp && (
                                <button
                                  type="button"
                                  onClick={() => deleteSectorPrinterMut.mutate(linkedSp.id)}
                                  title="Remover esta impressora do roteamento automático"
                                  className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {!isMain && (
                                <button
                                  type="button"
                                  onClick={() => setPrinter(name)}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Usar
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={qzTestingPrinter === name}
                                onClick={async () => {
                                  setQzTestingPrinter(name)
                                  try {
                                    const brand = await getPrintStoreBrand()
                                    const fullAddr = [brand.endereco, brand.numero, brand.bairro]
                                      .filter(Boolean)
                                      .join(', ')
                                    await printQzTestTicket(
                                      name,
                                      brand.nome,
                                      receiptLayout.paper_width_mm || 80,
                                      receiptLayout,
                                      fullAddr || undefined,
                                      brand.logo,
                                      {
                                        storePhone: brand.whatsapp || undefined,
                                        storeDoc: brand.doc || undefined,
                                      },
                                    )
                                    notify(`Teste enviado para ${name}!`)
                                  } catch (e) {
                                    notify(
                                      e instanceof Error ? e.message : 'Erro ao imprimir teste',
                                      'err',
                                    )
                                  } finally {
                                    setQzTestingPrinter(null)
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {qzTestingPrinter === name ? '...' : 'Testar'}
                              </button>
                            </div>
                          </div>

                          {/* Mini descrição / onde fica esta impressora */}
                          <div className="space-y-1.5 pt-1 border-t border-slate-100">
                            <div className="flex items-center gap-1.5">
                              <input
                                value={descValue}
                                onChange={(e) =>
                                  setConnDescDrafts((prev) => ({ ...prev, [name]: e.target.value }))
                                }
                                onBlur={() => {
                                  const trimmed = descValue.trim()
                                  if (trimmed && trimmed !== (linkedSp?.nome || '')) {
                                    upsertConnectedPrinterMut.mutate({
                                      printer_name: name,
                                      nome: trimmed,
                                    })
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault()
                                    const trimmed = descValue.trim()
                                    if (trimmed) {
                                      upsertConnectedPrinterMut.mutate({
                                        printer_name: name,
                                        nome: trimmed,
                                      })
                                    }
                                  }
                                }}
                                placeholder="📍 Mini descrição / local (Ex: Cozinha, Atendimento, Bar)"
                                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-[11px] font-semibold text-slate-800"
                              />
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {[
                                { label: '📑 As 2 Vias (Caixa + Cozinha)', nome: 'Caixa + Cozinha', modo: 'ambas' as const },
                                { label: '👨‍🍳 Só Cozinha', nome: 'Cozinha (Produção)', modo: 'categoria' as const },
                                { label: '🧾 Só Atendimento', nome: 'Atendimento / Caixa', modo: 'completa' as const },
                                { label: '🍹 Bar / Bebidas', nome: 'Bar / Bebidas', modo: 'categoria' as const },
                              ].map((preset) => (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => {
                                    setConnDescDrafts((prev) => ({ ...prev, [name]: preset.nome }))
                                    upsertConnectedPrinterMut.mutate({
                                      printer_name: name,
                                      nome: preset.nome,
                                      modo: preset.modo,
                                    })
                                  }}
                                  className="px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-bold text-slate-600 cursor-pointer"
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Controles por impressora: Automática vs Manual + Tipo de Via */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                              <button
                                type="button"
                                disabled={upsertConnectedPrinterMut.isPending}
                                onClick={() =>
                                  upsertConnectedPrinterMut.mutate({
                                    printer_name: name,
                                    nome: descValue.trim() || linkedSp?.nome || name,
                                    auto_print: true,
                                  })
                                }
                                className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                                  isAuto
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                                title="Imprime automaticamente assim que chegar um pedido novo"
                              >
                                ⚡ Automática
                              </button>
                              <button
                                type="button"
                                disabled={upsertConnectedPrinterMut.isPending}
                                onClick={() =>
                                  upsertConnectedPrinterMut.mutate({
                                    printer_name: name,
                                    nome: descValue.trim() || linkedSp?.nome || name,
                                    auto_print: false,
                                  })
                                }
                                className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                                  !isAuto
                                    ? 'bg-slate-900 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                                title="Imprime somente ao clicar no botão da impressora"
                              >
                                🖨️ Manual
                              </button>
                            </div>

                            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                              <button
                                type="button"
                                disabled={upsertConnectedPrinterMut.isPending}
                                onClick={() =>
                                  upsertConnectedPrinterMut.mutate({
                                    printer_name: name,
                                    nome: descValue.trim() || linkedSp?.nome || 'Atendimento / Caixa',
                                    modo: 'completa',
                                  })
                                }
                                className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                                  linkedModo === 'completa'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                                title="Imprime somente a via completa do pedido"
                              >
                                🧾 Completa
                              </button>
                              <button
                                type="button"
                                disabled={upsertConnectedPrinterMut.isPending}
                                onClick={() =>
                                  upsertConnectedPrinterMut.mutate({
                                    printer_name: name,
                                    nome: descValue.trim() || linkedSp?.nome || 'Cozinha (Produção)',
                                    modo: 'categoria',
                                  })
                                }
                                className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                                  linkedModo === 'categoria'
                                    ? 'bg-amber-500 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                                title="Imprime somente a comanda de produção (cozinha)"
                              >
                                👨‍🍳 Produção
                              </button>
                              <button
                                type="button"
                                disabled={upsertConnectedPrinterMut.isPending}
                                onClick={() =>
                                  upsertConnectedPrinterMut.mutate({
                                    printer_name: name,
                                    nome: descValue.trim() || linkedSp?.nome || 'Caixa + Cozinha',
                                    modo: 'ambas',
                                  })
                                }
                                className={`px-2 py-1 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                                  linkedModo === 'ambas'
                                    ? 'bg-[#bd1826] text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                                title="Imprime a via completa do pedido + a comanda de produção (cozinha)"
                              >
                                📑 As 2 Vias
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8 space-y-1.5">
                  <label className="block text-xs font-extrabold uppercase text-slate-600">
                    Nome da Impressora Principal
                  </label>
                  <input
                    value={printer}
                    onChange={(e) => setPrinter(e.target.value)}
                    placeholder="Ex: Impressora_Cozinha ou EPSON TM-T20"
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm font-semibold"
                  />
                </div>
                <div className="md:col-span-4 space-y-1.5">
                  <label className="block text-xs font-extrabold uppercase text-slate-600">
                    Largura do Papel (Principal)
                  </label>
                  <select
                    value={receiptLayout.paper_width_mm}
                    onChange={(e) => {
                      const nextWidth = Number(e.target.value)
                      setReceiptLayout((r) => ({ ...r, paper_width_mm: nextWidth }))
                    }}
                    className="w-full px-3.5 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#bd1826] outline-none text-sm font-bold"
                  >
                    <option value={80}>80mm (48 col · Máximo)</option>
                    <option value={58}>58mm (32 col · Máximo)</option>
                  </select>
                </div>
              </div>
              {qzPrinters.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400 self-center mr-1">
                    Encontradas no Windows:
                  </span>
                  {qzPrinters.map((name) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => setPrinter(name)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        printer === name
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      🖨️ {name}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-rose-600 font-medium">
                Deixe em branco para usar a impressora padrão do Windows.
              </p>

              <button
                type="button"
                onClick={() => setShowPrinterHelp((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer pt-1"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                Onde encontro o nome da impressora?
              </button>

              {showPrinterHelp && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                  <p>
                    1. No Windows, abra <strong>Configurações → Bluetooth e dispositivos → Impressoras e scanners</strong>.
                  </p>
                  <p>
                    2. Copie exatamente o nome exibido na sua impressora térmica (ex: <code>ELGIN i9</code> ou <code>EPSON TM-T20X</code>) e cole acima.
                  </p>
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-start gap-2.5 cursor-pointer select-none flex-1 min-w-[220px]">
                <input
                  type="checkbox"
                  checked={receiptLayout.print_kitchen_ticket !== false}
                  onChange={(e) =>
                    setReceiptLayout((r) => ({ ...r, print_kitchen_ticket: e.target.checked }))
                  }
                  className="w-4 h-4 mt-0.5 rounded accent-[#bd1826] cursor-pointer"
                />
                <div>
                  <div className="text-xs font-extrabold text-slate-800">
                    👨‍🍳 Emitir Comanda de Produção (Cozinha) na Impressora Principal
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Quando não houver impressora separada cadastrada, emite também a via limpa de preparo (sem preços, fonte grande).
                  </p>
                </div>
              </label>

              {receiptLayout.print_kitchen_ticket !== false && (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600">Vias cozinha:</span>
                  <select
                    value={receiptLayout.kitchen_ticket_copies || 1}
                    onChange={(e) =>
                      setReceiptLayout((r) => ({
                        ...r,
                        kitchen_ticket_copies: Number(e.target.value),
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-800"
                  >
                    <option value={1}>1 via</option>
                    <option value={2}>2 vias</option>
                    <option value={3}>3 vias</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div>
                <div className="text-xs font-extrabold uppercase text-slate-800">
                  Exibir Código/Número do Produto
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Quando habilitado, exibe o código (#código) do produto no carrinho e na impressão dos pedidos.
                </p>
              </div>
              <Switch checked={exibirCodigo} onChange={setExibirCodigo} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <SaveButton
                onClick={() => {
                  savePrinterMut.mutate()
                  saveReceiptLayoutMut.mutate()
                }}
                loading={savePrinterMut.isPending || saveReceiptLayoutMut.isPending}
                label="Aplicar impressão"
              />

              <button
                type="button"
                onClick={testPrint}
                className="group py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4 anim-print" />
                Testar Impressão
              </button>

              <a
                href="https://qz.io/download/"
                target="_blank"
                rel="noreferrer"
                className="group py-3 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 anim-download" />
                Baixar QZ-Tray (Atualizado)
              </a>
            </div>

            {/* PERSONALIZAÇÃO DA VIA DO PEDIDO (CUPOM TÉRMICO COM PRÉVIA AO VIVO) */}
            <div className="pt-6 border-t border-slate-200 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#bd1826]" />
                    Personalização da Via do Pedido (Cupom Térmico)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Deixe o cupom com a cara da sua loja — título, slogan, tamanho da letra, separadores e rodapé com prévia ao vivo da bobina.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setReceiptPreviewTab('pedido')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                        receiptPreviewTab === 'pedido'
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      🛵 Via de Pedido
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiptPreviewTab('mesa')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                        receiptPreviewTab === 'mesa'
                          ? 'bg-[#bd1826] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      🍽️ Via da Mesa (Conta)
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiptPreviewTab('producao')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                        receiptPreviewTab === 'producao'
                          ? 'bg-amber-500 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      👨‍🍳 Via de Produção
                    </button>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    Bobina {receiptLayout.paper_width_mm}mm
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Controles de Personalização */}
                <div className="lg:col-span-7 space-y-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  {receiptPreviewTab === 'pedido' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                            Título no Topo (vazio = nome da loja)
                          </label>
                          <input
                            value={receiptLayout.header_title}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({ ...r, header_title: e.target.value }))
                            }
                            placeholder={company?.nome || 'Nome do Restaurante'}
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold outline-none focus:border-[#bd1826]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                            Subtítulo / CNPJ / Slogan
                          </label>
                          <input
                            value={receiptLayout.header_subtitle}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({ ...r, header_subtitle: e.target.value }))
                            }
                            placeholder="Ex: CNPJ 00.000.000/0001-00 • Delivery"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                            Mensagem de Rodapé
                          </label>
                          <input
                            value={receiptLayout.footer_message}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({ ...r, footer_message: e.target.value }))
                            }
                            placeholder="Obrigado pela preferência! Volte sempre!"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                            Instagram / WhatsApp no Rodapé
                          </label>
                          <input
                            value={receiptLayout.footer_social}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({ ...r, footer_social: e.target.value }))
                            }
                            placeholder="Ex: @sualoja • Zap (85) 99999-9999"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {/* Papel, Fonte, Separador, Avanço */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                        Bobina (Papel)
                      </label>
                      <select
                        value={receiptLayout.paper_width_mm}
                        onChange={(e) =>
                          setReceiptLayout((r) => ({
                            ...r,
                            paper_width_mm: Number(e.target.value),
                          }))
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                      >
                        <option value={80}>80mm (Epson / Padrão)</option>
                        <option value={58}>58mm (Mini bobina)</option>
                      </select>
                    </div>
                    {receiptPreviewTab !== 'producao' && (
                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                          Letra dos Itens
                        </label>
                        <select
                          value={receiptLayout.font_size}
                          onChange={(e) =>
                            setReceiptLayout((r) => ({
                              ...r,
                              font_size: e.target.value === 'grande' ? 'grande' : 'normal',
                            }))
                          }
                          className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                        >
                          <option value="normal">Normal</option>
                          <option value="grande">Grande (Destaque)</option>
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                        Separador
                      </label>
                      <select
                        value={receiptLayout.separator_style}
                        onChange={(e) =>
                          setReceiptLayout((r) => ({
                            ...r,
                            separator_style: e.target.value as ReceiptLayoutConfig['separator_style'],
                          }))
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold font-mono"
                      >
                        <option value="tracos">---- Traços</option>
                        <option value="iguais">==== Duplo</option>
                        <option value="estrelas">**** Estrelas</option>
                        <option value="pontos">.... Pontos</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                        Avanço Final
                      </label>
                      <select
                        value={receiptLayout.extra_feed_lines}
                        onChange={(e) =>
                          setReceiptLayout((r) => ({
                            ...r,
                            extra_feed_lines: Number(e.target.value),
                          }))
                        }
                        className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                      >
                        {[2, 3, 4, 5, 6, 8].map((n) => (
                          <option key={n} value={n}>
                            {n} linhas
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Opções rápidas (Via de Pedido) */}
                  {receiptPreviewTab === 'pedido' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {(
                        [
                          { key: 'show_store_logo', label: 'Logo da loja no topo da via' },
                          { key: 'show_store_address', label: 'Endereço da loja no topo' },
                          { key: 'show_order_number_big', label: 'Nº do pedido em tamanho grande' },
                          { key: 'show_customer_phone', label: 'Mostrar telefone do cliente' },
                          { key: 'show_customer_address', label: 'Mostrar endereço de entrega' },
                          { key: 'show_item_obs', label: 'Mostrar observações dos itens' },
                          { key: 'auto_cut', label: 'Corte automático (guilhotina)' },
                          { key: 'open_drawer', label: 'Pulso p/ gaveta / bip sonoro' },
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.key}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200/80 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          <span>{opt.label}</span>
                          <input
                            type="checkbox"
                            checked={receiptLayout[opt.key]}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({ ...r, [opt.key]: e.target.checked }))
                            }
                            className="w-4 h-4 accent-[#bd1826]"
                          />
                        </label>
                      ))}
                    </div>
                  )}

                  {/* Controles específicos quando está na aba Via da Mesa (Pedir a Conta) */}
                  {receiptPreviewTab === 'mesa' && (
                    <div className="p-3.5 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-3">
                      <div className="text-[11px] font-extrabold uppercase text-[#bd1826]">
                        🍽️ Configurações da Via da Mesa (Conferência / Pedir a Conta)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                            Título da Via da Mesa
                          </label>
                          <input
                            value={receiptLayout.table_title}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({ ...r, table_title: e.target.value }))
                            }
                            placeholder="CONFERÊNCIA DE MESA"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold outline-none focus:border-[#bd1826]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                            Taxa Serviço (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={receiptLayout.table_service_fee_pct}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({
                                ...r,
                                table_service_fee_pct: Math.max(0, Math.min(30, Number(e.target.value) || 0)),
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-extrabold outline-none focus:border-[#bd1826]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                          Rodapé da Conferência da Mesa
                        </label>
                        <input
                          value={receiptLayout.table_footer_message}
                          onChange={(e) =>
                            setReceiptLayout((r) => ({
                              ...r,
                              table_footer_message: e.target.value,
                            }))
                          }
                          placeholder="Conferência de consumo — não vale como documento fiscal."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {(
                          [
                            { key: 'table_show_open_time', label: 'Tempo na mesa' },
                            { key: 'table_show_service_fee_suggestion', label: 'Sugestão de serviço' },
                            { key: 'table_show_split', label: 'Divisão p/ pessoas' },
                          ] as const
                        ).map((opt) => (
                          <label
                            key={opt.key}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white border border-rose-200/70 text-[11px] font-bold text-slate-700 cursor-pointer"
                          >
                            <span>{opt.label}</span>
                            <input
                              type="checkbox"
                              checked={receiptLayout[opt.key]}
                              onChange={(e) =>
                                setReceiptLayout((r) => ({ ...r, [opt.key]: e.target.checked }))
                              }
                              className="w-4 h-4 accent-[#bd1826]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Controles específicos quando está na aba Via de Produção (Cozinha) */}
                  {receiptPreviewTab === 'producao' && (
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/90 space-y-3">
                      <div className="text-[11px] font-extrabold uppercase text-amber-900">
                        👨‍🍳 Configurações da Via de Produção (Cozinha)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                            Título da Comanda de Produção
                          </label>
                          <input
                            value={receiptLayout.kitchen_title ?? 'COMANDA DE PRODUCAO'}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({ ...r, kitchen_title: e.target.value }))
                            }
                            placeholder="COMANDA DE PRODUCAO"
                            className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-bold outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                            Letra dos Itens
                          </label>
                          <select
                            value={receiptLayout.kitchen_font_size || 'grande'}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({
                                ...r,
                                kitchen_font_size: e.target.value as 'grande' | 'normal',
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-extrabold outline-none focus:border-amber-500"
                          >
                            <option value="grande">Grande (Cozinha)</option>
                            <option value="normal">Normal</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                            Rodapé da Comanda de Produção
                          </label>
                          <input
                            value={
                              receiptLayout.kitchen_footer_message ??
                              'Comanda de Producao — Conferir observacoes!'
                            }
                            onChange={(e) =>
                              setReceiptLayout((r) => ({
                                ...r,
                                kitchen_footer_message: e.target.value,
                              }))
                            }
                            placeholder="Comanda de Producao — Conferir observacoes!"
                            className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-semibold outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">
                            Vias Cozinha
                          </label>
                          <select
                            value={receiptLayout.kitchen_ticket_copies || 1}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({
                                ...r,
                                kitchen_ticket_copies: Number(e.target.value),
                              }))
                            }
                            className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-extrabold outline-none focus:border-amber-500"
                          >
                            <option value={1}>1 via</option>
                            <option value={2}>2 vias</option>
                            <option value={3}>3 vias</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-amber-200/80 text-xs font-bold text-slate-700 cursor-pointer">
                          <span>Nome do cliente</span>
                          <input
                            type="checkbox"
                            checked={receiptLayout.kitchen_show_customer !== false}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({
                                ...r,
                                kitchen_show_customer: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-amber-600"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-amber-200/80 text-xs font-bold text-slate-700 cursor-pointer">
                          <span>Observações</span>
                          <input
                            type="checkbox"
                            checked={receiptLayout.show_item_obs}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({
                                ...r,
                                show_item_obs: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-amber-600"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-amber-200/80 text-xs font-bold text-slate-700 cursor-pointer">
                          <span>Mostrar preços</span>
                          <input
                            type="checkbox"
                            checked={Boolean(receiptLayout.kitchen_show_prices)}
                            onChange={(e) =>
                              setReceiptLayout((r) => ({
                                ...r,
                                kitchen_show_prices: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-amber-600"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-2">
                    <SaveButton
                      onClick={() => saveReceiptLayoutMut.mutate()}
                      loading={saveReceiptLayoutMut.isPending}
                      label="Salvar Personalização"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await saveReceiptLayoutMut.mutateAsync().catch(() => {})
                        if (receiptPreviewTab === 'mesa') {
                          const brand = await getPrintStoreBrand()
                          try {
                            const fullAddr = [brand.endereco, brand.numero, brand.bairro]
                              .filter(Boolean)
                              .join(', ')
                            const used = await printQzTableBillTest(
                              printer,
                              brand.nome,
                              receiptLayout,
                              fullAddr || undefined,
                              brand.logo,
                              {
                                storePhone: brand.whatsapp || undefined,
                                storeDoc: brand.doc || undefined,
                              },
                            )
                            setQzStatus('connected')
                            notify(`Teste da Via de Mesa impresso via QZ Tray (${used})!`)
                          } catch {
                            const sugSvc =
                              receiptLayout.table_show_service_fee_suggestion &&
                              receiptLayout.table_service_fee_pct > 0
                                ? Math.round((6890 * receiptLayout.table_service_fee_pct) / 100)
                                : 0
                            const html = buildThermalReceiptHtml({
                              brand,
                              title: `${receiptLayout.table_title || 'Conferência de Mesa'} — MESA 05`,
                              orderNumber: 'MESA 05',
                              badgeText: receiptLayout.table_title || 'CONFERÊNCIA DE MESA',
                              dateText: new Date().toLocaleString('pt-BR'),
                              subHeaderHtml: receiptLayout.table_show_open_time
                                ? '<div class="order-date">Permanência: 48 min</div>'
                                : '',
                              customerBlockHtml: '',
                              itemsHtml: `
                                <div class="item-row">
                                  <div class="item-left"><span class="item-qty">1x</span>Combinado 20 pecas</div>
                                  <div class="item-price">R$ 54,90</div>
                                </div>
                                ${receiptLayout.show_item_obs ? '<div class="item-obs">Obs: Mandar hashi, shoyu e tare</div>' : ''}
                                <div class="item-row">
                                  <div class="item-left"><span class="item-qty">2x</span>Refri Lata 350ml</div>
                                  <div class="item-price">R$ 14,00</div>
                                </div>
                              `,
                              totalsHtml: `
                                <div class="total-row"><span>Subtotal:</span><span>R$ 68,90</span></div>
                                ${
                                  sugSvc > 0
                                    ? `<div class="total-row"><span>Serviço ${receiptLayout.table_service_fee_pct}% (opc):</span><span>${formatBRL(sugSvc)}</span></div>`
                                    : ''
                                }
                                <div class="grand-total"><span>TOTAL:</span><span>R$ 68,90</span></div>
                                ${
                                  sugSvc > 0
                                    ? `<div class="total-row" style="font-weight:700;"><span>Total c/ ${receiptLayout.table_service_fee_pct}%:</span><span>${formatBRL(6890 + sugSvc)}</span></div>`
                                    : ''
                                }
                                ${
                                  receiptLayout.table_show_split
                                    ? '<div class="total-row" style="font-weight:700;margin-top:4px;"><span>Dividido (3x):</span><span>R$ 22,97/pess</span></div>'
                                    : ''
                                }
                              `,
                              paymentHtml: 'PAGAMENTO: A DEFINIR',
                              footerNote:
                                receiptLayout.table_footer_message ||
                                'Conferência de consumo — não vale como documento fiscal.',
                              isTableBill: true,
                              layout: receiptLayout,
                            })
                            openBrandedPrintWindow(html, 400, 640)
                          }
                          return
                        }
                        if (receiptPreviewTab === 'producao') {
                          const brand = await getPrintStoreBrand()
                          const w = receiptLayout.paper_width_mm || 80
                          const sampleItems = [
                            {
                              prd_qtd: 1,
                              prd_descr: 'Combo: Teste',
                              prd_valor: 3600,
                              prd_obs:
                                'Escolha os Sabores da Pizza (ate 2 metades): 1/2 pizza de calabresa + 1/2 pizza de frango | Escolha sua Bebida: COCA COLA NORMAL (400ML)',
                            },
                          ]
                          const splits = splitProductionTickets(sampleItems, 'PIZZA / COZINHA')
                          try {
                            await connectQz()
                            for (const part of splits) {
                              const kLines = buildEscPosProductionTicket({
                                orderNumber: 104,
                                stationLabel: part.stationLabel,
                                items: part.items,
                                widthMm: w,
                                layout: { ...receiptLayout, paper_width_mm: w },
                              })
                              await printEscPosSilent(printer, kLines, 1, {
                                showLogo: false,
                                widthMm: w,
                              })
                            }
                            setQzStatus('connected')
                            notify(
                              `Teste de Produção impresso em ${splits.length} comandas separadas (Pizza + Bebida) via QZ Tray!`,
                            )
                            return
                          } catch {
                            // Fallback para navegador se QZ Tray estiver offline
                          }
                          const html = buildThermalReceiptHtml({
                            brand,
                            title: `${receiptLayout.kitchen_title || 'COMANDA DE PRODUCAO'} — #104`,
                            orderNumber: 104,
                            badgeText: `${(receiptLayout.kitchen_title || 'COMANDA DE PRODUCAO').toUpperCase()} • DELIVERY`,
                            dateText: new Date().toLocaleString('pt-BR'),
                            customerBlockHtml:
                              receiptLayout.kitchen_show_customer !== false
                                ? '<div><b>Cliente:</b> Maria Silva</div>'
                                : '',
                            itemsHtml: `
                              <div class="item-row" style="font-size:${(receiptLayout.kitchen_font_size || 'grande') === 'grande' ? '18px' : '14px'};line-height:1.25;">
                                <div class="item-left"><span class="item-qty">1x</span><b>COMBINADO 20 PECAS</b></div>
                                ${receiptLayout.kitchen_show_prices ? '<div class="item-price">R$ 54,90</div>' : ''}
                              </div>
                              ${receiptLayout.show_item_obs ? '<div class="item-obs" style="font-size:15px;font-weight:800;">- 10 pecas salmao • - 10 pecas hot roll<br/>OBS: Mandar hashi, shoyu e tare</div>' : ''}
                              <div class="item-row" style="font-size:${(receiptLayout.kitchen_font_size || 'grande') === 'grande' ? '18px' : '14px'};line-height:1.25;">
                                <div class="item-left"><span class="item-qty">2x</span><b>REFRI LATA 350ML</b></div>
                                ${receiptLayout.kitchen_show_prices ? '<div class="item-price">R$ 14,00</div>' : ''}
                              </div>
                            `,
                            totalsHtml: '<div class="total-row"><span>Qtd. Total de Itens:</span><span>3</span></div>',
                            paymentHtml: '',
                            footerNote:
                              receiptLayout.kitchen_footer_message ||
                              'Comanda de Producao — Conferir observacoes!',
                            layout: {
                              ...receiptLayout,
                              show_store_logo: false,
                              font_size: receiptLayout.kitchen_font_size || 'grande',
                            },
                          })
                          openBrandedPrintWindow(html, 400, 620)
                          return
                        }
                        testPrint()
                      }}
                      className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                      {receiptPreviewTab === 'mesa'
                        ? 'Imprimir Teste da Mesa'
                        : receiptPreviewTab === 'producao'
                          ? 'Imprimir Teste de Produção'
                          : 'Imprimir Teste com este Layout'}
                    </button>
                  </div>
                </div>

                {/* Prévia ao Vivo da Bobina Térmica */}
                <div className="lg:col-span-5 flex flex-col items-center">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                    Prévia ao vivo da bobina ({receiptLayout.paper_width_mm}mm)
                  </div>
                  {(() => {
                    const sepChar =
                      receiptLayout.separator_style === 'iguais'
                        ? '='
                        : receiptLayout.separator_style === 'estrelas'
                          ? '*'
                          : receiptLayout.separator_style === 'pontos'
                            ? '.'
                            : '-'
                    const sepLine = sepChar.repeat(60)
                    const big =
                      receiptPreviewTab === 'producao'
                        ? (receiptLayout.kitchen_font_size || 'grande') === 'grande'
                        : receiptLayout.font_size === 'grande'
                    const title = (
                      receiptLayout.header_title ||
                      company?.nome ||
                      'SEU RESTAURANTE'
                    ).toUpperCase()
                    if (receiptPreviewTab === 'producao') {
                      const slipW = receiptLayout.paper_width_mm <= 58 ? 'w-[252px]' : 'w-[322px]'
                      return (
                        <div className="space-y-3">
                          {/* Comanda 1: Pizza / Cozinha */}
                          <div
                            className={`${slipW} bg-[#fffdf7] text-slate-900 font-mono rounded-xl border border-amber-200/90 shadow-md px-3 py-3 leading-snug`}
                          >
                            <div className="text-center">
                              <div className="text-xl font-black tracking-tight">PEDIDO #104</div>
                              <div className="text-xs font-extrabold tracking-widest text-slate-700">
                                COZINHA
                              </div>
                            </div>
                            <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap text-[11px]">
                              {sepLine}
                            </div>
                            <div className={big ? 'text-[16px] font-black leading-tight uppercase' : 'text-[13px] font-extrabold uppercase'}>
                              1X COMBO: TESTE
                            </div>
                            {receiptLayout.show_item_obs && (
                              <div className="mt-1.5 space-y-0.5 text-[12px] font-extrabold text-slate-900">
                                <div className="text-center text-[10px] text-slate-600">
                                  -- SABORES DA PIZZA --
                                </div>
                                <div>- 1/2 pizza de calabresa + 1/2 pizza de frango</div>
                              </div>
                            )}
                            <div className="mt-3 pt-1.5 border-t border-dashed border-amber-300 text-center text-[9px] text-slate-400">
                              ✂️ Corte automático — destacar p/ Cozinha
                            </div>
                          </div>

                          {/* Comanda 2: Bebidas */}
                          <div
                            className={`${slipW} bg-[#fffdf7] text-slate-900 font-mono rounded-xl border border-amber-200/90 shadow-md px-3 py-3 leading-snug`}
                          >
                            <div className="text-center">
                              <div className="text-xl font-black tracking-tight">PEDIDO #104</div>
                              <div className="text-xs font-extrabold tracking-widest text-slate-700">
                                BEBIDAS
                              </div>
                            </div>
                            <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap text-[11px]">
                              {sepLine}
                            </div>
                            <div className={big ? 'text-[16px] font-black leading-tight uppercase' : 'text-[13px] font-extrabold uppercase'}>
                              1X COCA COLA NORMAL (400ML)
                            </div>
                            {receiptLayout.show_item_obs && (
                              <div className="mt-1 text-[11px] font-bold text-slate-600">
                                OBS: Ref: Combo: Teste
                              </div>
                            )}
                            <div className="mt-3 pt-1.5 border-t border-dashed border-amber-300 text-center text-[9px] text-slate-400">
                              ✂️ Corte automático — destacar p/ Bebidas
                            </div>
                          </div>
                        </div>
                      )
                    }
                    return (
                      <div
                        className={`${
                          receiptLayout.paper_width_mm <= 58 ? 'w-[252px]' : 'w-[322px]'
                        } bg-[#fffdf7] text-slate-900 font-mono rounded-t-xl border border-amber-200/90 shadow-md px-2.5 py-3 text-[11px] leading-snug transition-all relative`}
                      >
                        <div className="text-center space-y-0.5">
                          {receiptLayout.show_store_logo !== false && company?.logo && (
                            <img
                              src={company.logo}
                              alt={title}
                              className="mx-auto mb-1.5 max-h-14 max-w-[140px] object-contain grayscale contrast-150"
                            />
                          )}
                          <div className="text-sm font-black tracking-tight">{title}</div>
                          {receiptLayout.header_subtitle && (
                            <div className="text-[10px] text-slate-600">
                              {receiptLayout.header_subtitle}
                            </div>
                          )}
                          {receiptLayout.show_store_address && (
                            <>
                              {company?.endereco && (
                                <div className="text-[10px] text-slate-500">
                                  {[company.endereco, company.numero, company.bairro]
                                    .filter(Boolean)
                                    .join(', ')}
                                </div>
                              )}
                              {company?.whatsapp && (
                                <div className="text-[10px] text-slate-500">
                                  Fone: {company.whatsapp}
                                </div>
                              )}
                              {company?.doc && (
                                <div className="text-[10px] text-slate-500">
                                  CNPJ/CPF: {company.doc}
                                </div>
                              )}
                            </>
                          )}
                          <div className="text-[10px] font-extrabold tracking-wide pt-0.5">
                            {receiptPreviewTab === 'mesa'
                              ? (receiptLayout.table_title || 'CONFERÊNCIA DE MESA').toUpperCase()
                              : 'DELIVERY'}
                          </div>
                        </div>

                        <div className="text-center text-slate-400 my-1.5 overflow-hidden whitespace-nowrap">
                          {'='.repeat(60)}
                        </div>

                        <div className="text-[9.5px] text-slate-500">
                          IMPRESSO EM 09/12/2026 16:36
                        </div>
                        <div className="text-center text-[9.5px] font-bold text-slate-600 my-0.5">
                          *** NAO E DOCUMENTO FISCAL ***
                        </div>

                        <div className="text-center">
                          <div
                            className={`font-black ${
                              receiptLayout.show_order_number_big ? 'text-lg' : 'text-xs'
                            }`}
                          >
                            {receiptPreviewTab === 'mesa' ? 'MESA 05' : 'PEDIDO #104'}
                          </div>
                          {receiptPreviewTab === 'mesa' ? (
                            <div className="flex justify-between text-[9.5px] text-slate-500 pt-0.5">
                              <span>Aberto: 09/12 16:20</span>
                              {receiptLayout.table_show_open_time && <span>Tempo: 48 min</span>}
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-500">ABERTO EM 09/12/2026 16:20</div>
                          )}
                        </div>

                        <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap">
                          {sepLine}
                        </div>

                        {receiptPreviewTab === 'pedido' && (
                          <>
                            <div className="space-y-0.5 text-[10.5px]">
                              <div>
                                <strong>Cliente:</strong> Maria Silva
                              </div>
                              {receiptLayout.show_customer_phone && (
                                <div>
                                  <strong>Fone:</strong> (85) 99999-0000
                                </div>
                              )}
                              {receiptLayout.show_customer_address && (
                                <div>
                                  <strong>Local:</strong> Av. Beira Mar, 1200 - Meireles
                                </div>
                              )}
                            </div>

                            <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap">
                              {sepLine}
                            </div>
                          </>
                        )}

                        <div className="flex justify-between font-extrabold text-[10px] mb-1">
                          <span>QTD ITEM (V.Unit)</span>
                          <span>TOTAL</span>
                        </div>
                        <div className={`space-y-2 ${big ? 'text-[13px]' : 'text-[11px]'}`}>
                          <div>
                            <div className="flex justify-between gap-2 font-extrabold">
                              <span>1x Combinado 20 pecas (54,90)</span>
                              <span className="shrink-0">R$ 54,90</span>
                            </div>
                            {receiptLayout.show_item_obs && (
                              <div className="mt-1 py-0.5 space-y-0.5 text-[11.5px] leading-snug text-slate-900 font-extrabold">
                                <div className="text-center text-[10px] tracking-tight text-slate-700 overflow-hidden whitespace-nowrap">
                                  ------ MONTE SEU COMBINADO ------
                                </div>
                                <div className="flex justify-between gap-2">
                                  <span>- 10 pecas salmao</span>
                                  <span>- 10 pecas hot roll</span>
                                </div>
                                <div className="pt-0.5">OBS: Mandar hashi, shoyu e tare</div>
                              </div>
                            )}
                          </div>
                          <div className="flex justify-between gap-2 font-extrabold">
                            <span>2x Refri Lata 350ml (7,00)</span>
                            <span className="shrink-0">R$ 14,00</span>
                          </div>
                        </div>

                        <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap">
                          {sepLine}
                        </div>

                        {receiptPreviewTab === 'mesa' ? (
                          <div className="space-y-0.5 text-[11px]">
                            <div className="flex justify-between text-[10.5px]">
                              <span>Qtd. Total de Itens:</span>
                              <span>3</span>
                            </div>
                            <div className="flex justify-between">
                              <span>Subtotal:</span>
                              <span>R$ 68,90</span>
                            </div>
                            {receiptLayout.table_show_service_fee_suggestion &&
                              receiptLayout.table_service_fee_pct > 0 && (
                                <div className="flex justify-between text-slate-600">
                                  <span>Serviço {receiptLayout.table_service_fee_pct}% (opc):</span>
                                  <span>
                                    {formatBRL(
                                      Math.round((6890 * receiptLayout.table_service_fee_pct) / 100),
                                    )}
                                  </span>
                                </div>
                              )}
                            <div className="flex justify-between font-black text-sm pt-1">
                              <span>TOTAL:</span>
                              <span>R$ 68,90</span>
                            </div>
                            {receiptLayout.table_show_service_fee_suggestion &&
                              receiptLayout.table_service_fee_pct > 0 && (
                                <div className="flex justify-between font-bold text-[10.5px] text-slate-700">
                                  <span>Total c/ {receiptLayout.table_service_fee_pct}%:</span>
                                  <span>
                                    {formatBRL(
                                      6890 +
                                        Math.round(
                                          (6890 * receiptLayout.table_service_fee_pct) / 100,
                                        ),
                                    )}
                                  </span>
                                </div>
                              )}
                            {receiptLayout.table_show_split && (
                              <>
                                <div className="text-slate-400 my-1 overflow-hidden whitespace-nowrap">
                                  {sepLine}
                                </div>
                                <div className="flex justify-between font-bold text-[10.5px]">
                                  <span>Dividido (3x):</span>
                                  <span>R$ 22,97/pess</span>
                                </div>
                              </>
                            )}
                            <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap">
                              {sepLine}
                            </div>
                            <div className="space-y-0.5 text-[10.5px]">
                              <div className="font-extrabold">FORMA DE PAGAMENTO</div>
                              <div className="flex justify-between">
                                <span>A DEFINIR</span>
                                <span>R$ 68,90</span>
                              </div>
                              <div className="text-slate-600 pt-0.5">Atendente: Caixa</div>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="space-y-0.5 text-[11px]">
                              <div className="flex justify-between text-[10.5px]">
                                <span>Qtd. Total de Itens:</span>
                                <span>3</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Subtotal:</span>
                                <span>R$ 68,90</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Taxa de Entrega:</span>
                                <span>R$ 5,00</span>
                              </div>
                              <div className="flex justify-between font-black text-sm pt-1">
                                <span>TOTAL:</span>
                                <span>R$ 73,90</span>
                              </div>
                            </div>

                            <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap">
                              {sepLine}
                            </div>

                            <div className="space-y-0.5 text-[10.5px]">
                              <div className="font-extrabold">FORMA DE PAGAMENTO</div>
                              <div className="flex justify-between">
                                <span>PIX</span>
                                <span>R$ 73,90</span>
                              </div>
                              <div className="text-slate-600 pt-0.5">Atendente: Caixa</div>
                            </div>
                          </>
                        )}

                        <div className="text-slate-400 my-1.5 overflow-hidden whitespace-nowrap">
                          {sepLine}
                        </div>

                        <div className="text-center space-y-0.5 text-[10.5px]">
                          <div className="font-bold">
                            {receiptPreviewTab === 'mesa'
                              ? receiptLayout.table_footer_message ||
                                'Conferência de consumo — não vale como documento fiscal.'
                              : receiptLayout.footer_message || 'Obrigado pela preferência!'}
                          </div>
                          {receiptLayout.footer_social && (
                            <div className="text-[10px] text-slate-600">
                              {receiptLayout.footer_social}
                            </div>
                          )}
                        </div>

                        <div className="mt-3 pt-2 border-t border-dashed border-amber-300 text-center text-[9px] text-slate-400">
                          {receiptLayout.auto_cut ? '✂️ Corte automático ativo' : 'Sem corte automático'}
                          {receiptLayout.open_drawer ? ' • 🔔 Pulso gaveta' : ''}
                        </div>
                      </div>
                    )
                  })()}
                </div>
              </div>
            </div>

            {/* ROTEAMENTO AVANÇADO POR CATEGORIA / OUTROS PCS (RECOLHÍVEL) */}
            <div className="pt-5 border-t border-slate-200 space-y-4">
              <button
                type="button"
                onClick={() => setShowAdvancedPrinters((v) => !v)}
                className="w-full flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200 transition cursor-pointer text-left"
              >
                <div>
                  <h3 className="font-extrabold text-slate-800 text-xs flex items-center gap-2">
                    <Printer className="w-4 h-4 text-[#bd1826]" />
                    Roteamento Avançado por Categoria / Outros PCs (Opcional)
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Abra aqui somente se quiser filtrar categorias específicas por impressora (ex.: só Bebidas no Bar) ou cadastrar impressora de outro computador.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700">
                    {sectorPrinters.filter((s) => s.ativo).length} ativa(s)
                  </span>
                  <span className="text-xs font-extrabold text-slate-600">
                    {showAdvancedPrinters ? 'Ocultar ▲' : 'Abrir ▼'}
                  </span>
                </div>
              </button>

              {showAdvancedPrinters && (
                <div className="space-y-5">

              {/* Formulário de Nova/Editar Impressora */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                      Nome do Setor *
                    </label>
                    <input
                      value={spNome}
                      onChange={(e) => setSpNome(e.target.value)}
                      placeholder="Ex: Caixa, Cozinha, Bar, Forno"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                      Nome no Windows / QZ-Tray
                    </label>
                    <input
                      value={spDevice}
                      onChange={(e) => setSpDevice(e.target.value)}
                      placeholder="Ex: EPSON TM-T20 (ou vazio = padrão)"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                    />
                    {qzPrinters.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {qzPrinters.map((name) => (
                          <button
                            key={`sp-${name}`}
                            type="button"
                            onClick={() => setSpDevice(name)}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border cursor-pointer ${
                              spDevice === name
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                        Largura do Papel
                      </label>
                      <select
                        value={spLargura}
                        onChange={(e) => setSpLargura(Number(e.target.value))}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                      >
                        <option value={80}>80mm (48 col)</option>
                        <option value={58}>58mm (32 col)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                        Vias
                      </label>
                      <select
                        value={spVias}
                        onChange={(e) => setSpVias(Number(e.target.value))}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                      >
                        <option value={1}>1 via</option>
                        <option value={2}>2 vias</option>
                        <option value={3}>3 vias</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Modo de impressão */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSpModo('completa')}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      spModo === 'completa'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold">Pedido Completo (Caixa / Expedição)</div>
                    <div className={`text-[11px] mt-0.5 ${spModo === 'completa' ? 'text-slate-300' : 'text-slate-500'}`}>
                      Imprime todos os itens, valores, frete, pagamento e endereço do cliente.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpModo('categoria')}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      spModo === 'categoria'
                        ? 'bg-[#bd1826] text-white border-[#bd1826]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold">Somente Categorias Selecionadas (Produção)</div>
                    <div className={`text-[11px] mt-0.5 ${spModo === 'categoria' ? 'text-rose-100' : 'text-slate-500'}`}>
                      Imprime comanda de preparo apenas com os produtos das categorias marcadas abaixo.
                    </div>
                  </button>
                </div>

                {spModo === 'categoria' && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-extrabold uppercase text-slate-600">
                      Selecione as categorias que serão enviadas para esta impressora:
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {categories.map((cat) => {
                        const checked = spCatIds.includes(cat.cat_id)
                        return (
                          <button
                            key={cat.cat_id}
                            type="button"
                            onClick={() =>
                              setSpCatIds((prev) =>
                                prev.includes(cat.cat_id)
                                  ? prev.filter((id) => id !== cat.cat_id)
                                  : [...prev, cat.cat_id],
                              )
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                              checked
                                ? 'bg-rose-50 border-[#bd1826] text-[#bd1826]'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            {checked ? '✓ ' : ''}
                            {cat.cat_descr}
                          </button>
                        )
                      })}
                      {categories.length === 0 && (
                        <span className="text-xs text-slate-400">
                          Cadastre categorias no Cardápio para vincular aqui.
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600">
                      Disparo desta Impressora
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setSpAutoPrint(true)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          spAutoPrint
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-extrabold">⚡ Automática ao receber pedido</div>
                        <div className="text-[11px] opacity-80">
                          Imprime sozinho assim que chegar pedido novo
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpAutoPrint(false)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          !spAutoPrint
                            ? 'border-slate-900 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-extrabold">🖨️ Manual (só ao clicar)</div>
                        <div className="text-[11px] opacity-80">
                          Só imprime quando você clicar no botão da impressora
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    {editingPrinterId && (
                      <button
                        type="button"
                        onClick={resetSectorPrinterForm}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
                      >
                        Cancelar edição
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={
                        !spNome.trim() ||
                        (spModo === 'categoria' && spCatIds.length === 0) ||
                        saveSectorPrinterMut.isPending
                      }
                      onClick={() => saveSectorPrinterMut.mutate()}
                      className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {editingPrinterId ? 'Salvar Alterações' : 'Adicionar Impressora'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Lista de Impressoras Cadastradas */}
              <div className="space-y-2.5">
                {sectorPrinters.length === 0 ? (
                  <div className="p-4 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                    Nenhuma impressora por setor cadastrada ainda. Sem setores configurados, o sistema imprime apenas o cupom completo padrão.
                  </div>
                ) : (
                  sectorPrinters.map((sp) => (
                    <div
                      key={sp.id}
                      className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        sp.ativo
                          ? 'bg-white border-slate-200'
                          : 'bg-slate-50 border-slate-200/60 opacity-60'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-900">{sp.nome}</span>
                          <span
                            className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                              sp.modo === 'ambas'
                                ? 'bg-[#bd1826] text-white'
                                : sp.modo === 'completa'
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-rose-100 text-[#bd1826]'
                            }`}
                          >
                            {sp.modo === 'ambas'
                              ? 'As 2 Vias'
                              : sp.modo === 'completa'
                                ? 'Pedido Completo'
                                : 'Por Categoria'}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-500">
                            {sp.largura_mm}mm • {sp.vias} via(s)
                            {sp.printer_name ? ` • ${sp.printer_name}` : ' • Padrão'}
                          </span>
                        </div>
                        {sp.modo === 'categoria' && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {sp.categoria_ids.map((cid) => {
                              const cname =
                                categories.find((c) => c.cat_id === cid)?.cat_descr ||
                                `Cat #${cid}`
                              return (
                                <span
                                  key={cid}
                                  className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700"
                                >
                                  {cname}
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                          <button
                            type="button"
                            disabled={toggleSectorPrinterAutoMut.isPending}
                            onClick={() => {
                              if (!sp.auto_print) toggleSectorPrinterAutoMut.mutate(sp)
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                              sp.auto_print
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                            title="Imprime automaticamente assim que chegar um pedido novo"
                          >
                            ⚡ Automática
                          </button>
                          <button
                            type="button"
                            disabled={toggleSectorPrinterAutoMut.isPending}
                            onClick={() => {
                              if (sp.auto_print) toggleSectorPrinterAutoMut.mutate(sp)
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                              !sp.auto_print
                                ? 'bg-slate-900 text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                            title="Imprime somente quando clicar no botão da impressora no pedido"
                          >
                            🖨️ Manual
                          </button>
                        </div>
                        <Switch
                          checked={sp.ativo}
                          onChange={() => toggleSectorPrinterMut.mutate(sp)}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPrinterId(sp.id)
                            setSpNome(sp.nome)
                            setSpDevice(sp.printer_name)
                            setSpModo(sp.modo)
                            setSpCatIds(sp.categoria_ids)
                            setSpLargura(sp.largura_mm)
                            setSpVias(sp.vias)
                            setSpAutoPrint(sp.auto_print)
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSectorPrinterMut.mutate(sp.id)}
                          className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Excluir impressora"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ================= 4B. FIDELIDADE (PONTOS) ================= */}
        {section === 'loyalty' && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Gift className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-extrabold text-slate-900 text-base">
                      Programa de Pontos & Fidelidade
                    </h2>
                    <p className="text-xs text-slate-500">
                      Seus clientes acumulam pontos a cada pedido e trocam por desconto direto no checkout
                    </p>
                  </div>
                </div>
                <Switch checked={loyaltyAtivo} onChange={setLoyaltyAtivo} />
              </div>

              {/* Presets 1-Clique */}
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Modelos prontos (1 clique)
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    {
                      label: '🎟️ 10 Carimbos = R$ 20 OFF',
                      apply: () => {
                        setLoyaltyAtivo(true)
                        setLoyaltyModo('carimbos')
                        setLoyaltyMinResgate('10')
                        setLoyaltyValorDesc('20,00')
                        setLoyaltyMaxPct('100')
                        setLoyaltyPedidoMin('25,00')
                        setLoyaltyBonusCadastro('1')
                        setLoyaltyAutoRedeem(true)
                        setLoyaltyValidade('180')
                      },
                    },
                    {
                      label: '⚡ 5 Carimbos = R$ 10 OFF',
                      apply: () => {
                        setLoyaltyAtivo(true)
                        setLoyaltyModo('carimbos')
                        setLoyaltyMinResgate('5')
                        setLoyaltyValorDesc('10,00')
                        setLoyaltyMaxPct('100')
                        setLoyaltyPedidoMin('20,00')
                        setLoyaltyBonusCadastro('1')
                        setLoyaltyAutoRedeem(true)
                        setLoyaltyValidade('90')
                      },
                    },
                    {
                      label: '🪙 Cashback 10%',
                      apply: () => {
                        setLoyaltyAtivo(true)
                        setLoyaltyModo('pontos')
                        setLoyaltyPtsPorReal('1')
                        setLoyaltyMinResgate('100')
                        setLoyaltyValorDesc('10,00')
                        setLoyaltyMaxPct('50')
                        setLoyaltyPedidoMin('0,00')
                        setLoyaltyBonusCadastro('10')
                        setLoyaltyAutoRedeem(true)
                        setLoyaltyValidade('180')
                      },
                    },
                    {
                      label: '👑 VIP 5%',
                      apply: () => {
                        setLoyaltyAtivo(true)
                        setLoyaltyModo('pontos')
                        setLoyaltyPtsPorReal('1')
                        setLoyaltyMinResgate('200')
                        setLoyaltyValorDesc('10,00')
                        setLoyaltyMaxPct('50')
                        setLoyaltyPedidoMin('30,00')
                        setLoyaltyBonusCadastro('20')
                        setLoyaltyAutoRedeem(true)
                        setLoyaltyValidade('365')
                      },
                    },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        preset.apply()
                        notify(`Modelo "${preset.label}" preenchido! Clique em Salvar para aplicar.`)
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-900 text-[11px] font-extrabold cursor-pointer transition"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Seletor de Modo: Cartão Carimbado vs Pontos por Real */}
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setLoyaltyModo('carimbos')
                    if ((parseInt(loyaltyMinResgate, 10) || 0) > 30) {
                      setLoyaltyMinResgate('10')
                    }
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    loyaltyModo === 'carimbos'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  🎟️ Cartão Carimbado (por Pedidos)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoyaltyModo('pontos')
                    if ((parseInt(loyaltyMinResgate, 10) || 0) < 20) {
                      setLoyaltyMinResgate('100')
                    }
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    loyaltyModo === 'pontos'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  🪙 Pontos por Real (Cashback)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {loyaltyModo === 'pontos' ? (
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                      Pontos ganhos por R$ 1,00
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={loyaltyPtsPorReal}
                      onChange={(e) => setLoyaltyPtsPorReal(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                      Pedido mínimo p/ ganhar carimbo (R$)
                    </label>
                    <input
                      value={loyaltyPedidoMin}
                      onChange={(e) => setLoyaltyPedidoMin(maskMoney(e.target.value))}
                      placeholder="0,00"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    {loyaltyModo === 'carimbos'
                      ? 'Carimbos para completar o cartão'
                      : 'Mínimo de pontos para trocar'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={loyaltyModo === 'carimbos' ? '30' : undefined}
                    value={loyaltyMinResgate}
                    onChange={(e) => setLoyaltyMinResgate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Prêmio / Desconto ao completar (R$)
                  </label>
                  <input
                    value={loyaltyValorDesc}
                    onChange={(e) => setLoyaltyValorDesc(maskMoney(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Bônus grátis no 1º cadastro ({loyaltyModo === 'carimbos' ? 'carimbos' : 'pontos'})
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={loyaltyBonusCadastro}
                    onChange={(e) => setLoyaltyBonusCadastro(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                  />
                </div>

                {loyaltyModo === 'pontos' && (
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                      Pedido mínimo p/ pontuar (R$)
                    </label>
                    <input
                      value={loyaltyPedidoMin}
                      onChange={(e) => setLoyaltyPedidoMin(maskMoney(e.target.value))}
                      placeholder="0,00"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Limite máximo de desconto (% do pedido)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={loyaltyMaxPct}
                    onChange={(e) => setLoyaltyMaxPct(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                  />
                </div>

                <div className={loyaltyModo === 'carimbos' ? '' : 'sm:col-span-2'}>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Validade (dias, 0 = não expira)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={loyaltyValidade}
                    onChange={(e) => setLoyaltyValidade(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                  />
                </div>
              </div>

              {/* Toggle Resgate Automático */}
              <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200">
                <div>
                  <div className="text-xs font-extrabold text-emerald-950">
                    ⚡ Aplicar desconto automaticamente na sacola
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Assim que o cliente atingir a meta, o desconto já entra marcado automaticamente no próximo pedido
                  </div>
                </div>
                <Switch checked={loyaltyAutoRedeem} onChange={setLoyaltyAutoRedeem} />
              </div>

              {/* Mini Editor Visual do Cartão Fidelidade */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900">
                      🎨 Personalizar Cartão Fidelidade
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Edite o nome, cores e ícone que aparecem no cartão do cliente no cardápio
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                      Nome do Cartão
                    </label>
                    <input
                      value={loyaltyCardTitle}
                      onChange={(e) => setLoyaltyCardTitle(e.target.value)}
                      maxLength={80}
                      placeholder="Ex: Cartão Fidelidade VIP"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold outline-none focus:border-[#bd1826]"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">
                      Frase de destaque (opcional)
                    </label>
                    <input
                      value={loyaltyCardSubtitle}
                      onChange={(e) => setLoyaltyCardSubtitle(e.target.value)}
                      maxLength={140}
                      placeholder="Ex: Cada pedido vale prêmio!"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-[#bd1826]"
                    />
                  </div>
                </div>

                {/* Paletas rápidas + cores personalizadas */}
                <div className="space-y-2">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Cor do Cartão
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { label: 'Preto & Ouro', bg: '#0f172a', accent: '#f59e0b' },
                      { label: 'Fogo & Brasa', bg: '#7f1d1d', accent: '#fb923c' },
                      { label: 'Esmeralda', bg: '#064e3b', accent: '#34d399' },
                      { label: 'Roxo VIP', bg: '#3b0764', accent: '#c084fc' },
                      { label: 'Azul Royal', bg: '#1e3a8a', accent: '#38bdf8' },
                      { label: 'Vinho', bg: '#4c0519', accent: '#fb7185' },
                    ].map((theme) => {
                      const active =
                        loyaltyCardBg.toLowerCase() === theme.bg &&
                        loyaltyCardAccent.toLowerCase() === theme.accent
                      return (
                        <button
                          key={theme.label}
                          type="button"
                          onClick={() => {
                            setLoyaltyCardBg(theme.bg)
                            setLoyaltyCardAccent(theme.accent)
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                            active
                              ? 'border-slate-900 bg-white shadow-xs ring-2 ring-slate-900/15 text-slate-900'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                            style={{
                              background: `linear-gradient(135deg, ${theme.bg} 50%, ${theme.accent} 50%)`,
                            }}
                          />
                          {theme.label}
                        </button>
                      )
                    })}
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border border-slate-200 bg-white text-[10px] font-bold text-slate-600 cursor-pointer">
                      <span>Fundo</span>
                      <input
                        type="color"
                        value={loyaltyCardBg}
                        onChange={(e) => setLoyaltyCardBg(e.target.value)}
                        className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded-xl border border-slate-200 bg-white text-[10px] font-bold text-slate-600 cursor-pointer">
                      <span>Destaque</span>
                      <input
                        type="color"
                        value={loyaltyCardAccent}
                        onChange={(e) => setLoyaltyCardAccent(e.target.value)}
                        className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                      />
                    </label>
                  </div>
                </div>

                {/* Ícone do carimbo */}
                <div className="space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Ícone do Carimbo
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['★', '🍔', '🍕', '🍣', '🔥', '👑', '🎁', '❤️', '🥤', '🌮'].map((ic) => (
                      <button
                        key={ic}
                        type="button"
                        onClick={() => setLoyaltyCardIcon(ic)}
                        className={`w-8 h-8 rounded-xl border text-sm font-bold flex items-center justify-center cursor-pointer transition ${
                          loyaltyCardIcon === ic
                            ? 'border-[#bd1826] bg-rose-50 ring-2 ring-[#bd1826]/20 scale-105'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        {ic}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Prévia Ao Vivo do Cartão Digital do Cliente */}
              {(() => {
                const target = Math.max(1, parseInt(loyaltyMinResgate, 10) || 10)
                const sampleFilled = Math.min(target, Math.max(1, Math.round(target * 0.4)))
                const slots = Math.min(12, target)
                const cardBg = loyaltyCardBg || '#0f172a'
                const cardAccent = loyaltyCardAccent || '#f59e0b'
                const cardIcon = loyaltyCardIcon || '★'
                return (
                  <div
                    className="rounded-3xl text-white p-5 space-y-3.5 shadow-lg border relative overflow-hidden"
                    style={{
                      background: `linear-gradient(135deg, ${cardBg} 0%, ${cardBg}dd 65%, ${cardAccent}55 100%)`,
                      borderColor: `${cardAccent}55`,
                    }}
                  >
                    <div
                      className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full blur-2xl opacity-35"
                      style={{ background: cardAccent }}
                    />
                    <div className="relative z-10 flex items-center justify-between gap-2">
                      <div>
                        <div
                          className="text-[10px] font-extrabold uppercase tracking-widest flex items-center gap-1"
                          style={{ color: cardAccent }}
                        >
                          <span>{cardIcon}</span>
                          <span>{loyaltyCardTitle.trim() || 'Cartão Fidelidade'}</span>
                        </div>
                        <div className="text-sm font-black mt-0.5">
                          {loyaltyCardSubtitle.trim() ||
                            (loyaltyModo === 'carimbos'
                              ? `Complete ${target} pedidos e ganhe R$ ${loyaltyValorDesc || '0,00'} OFF`
                              : `Junte ${target} pontos e ganhe R$ ${loyaltyValorDesc || '0,00'} OFF`)}
                        </div>
                      </div>
                      <span
                        className="px-2.5 py-1 rounded-full text-[11px] font-black tabular-nums border"
                        style={{
                          background: `${cardAccent}28`,
                          borderColor: `${cardAccent}66`,
                          color: cardAccent,
                        }}
                      >
                        {sampleFilled}/{target} {loyaltyModo === 'carimbos' ? 'selos' : 'pts'}
                      </span>
                    </div>

                    {loyaltyModo === 'carimbos' ? (
                      <div className="relative z-10 flex flex-wrap gap-2">
                        {Array.from({ length: slots }).map((_, idx) => {
                          const filled = idx < sampleFilled
                          return (
                            <div
                              key={idx}
                              className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-black transition ${
                                filled
                                  ? 'text-slate-950 shadow-md'
                                  : 'border border-dashed border-white/25 bg-white/5 text-white/35'
                              }`}
                              style={filled ? { background: cardAccent } : undefined}
                            >
                              {filled ? cardIcon : idx + 1}
                            </div>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="relative z-10 space-y-1.5">
                        <div className="h-2.5 rounded-full bg-white/15 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.round((sampleFilled / target) * 100))}%`,
                              background: cardAccent,
                            }}
                          />
                        </div>
                        <div className="text-[11px] text-white/80">
                          A cada <b>R$ 100,00</b> em pedidos ganha{' '}
                          <b>{Math.floor(100 * (parseFloat(loyaltyPtsPorReal.replace(',', '.')) || 0))} pontos</b>.
                        </div>
                      </div>
                    )}

                    <div className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-white/75 font-semibold pt-1.5 border-t border-white/15">
                      {parseReaisToCents(loyaltyPedidoMin) > 0 && (
                        <span>Pedido mín.: R$ {loyaltyPedidoMin}</span>
                      )}
                      {(parseInt(loyaltyBonusCadastro, 10) || 0) > 0 && (
                        <span>
                          🎁 +{loyaltyBonusCadastro} {loyaltyModo === 'carimbos' ? 'carimbo(s)' : 'pts'} no 1º cadastro
                        </span>
                      )}
                      {loyaltyAutoRedeem && <span>⚡ Resgate automático</span>}
                    </div>
                  </div>
                )
              })()}

              <SaveButton
                onClick={() => saveLoyaltyMut.mutate()}
                loading={saveLoyaltyMut.isPending}
                label="Salvar programa de fidelidade"
              />
            </section>

            {/* Ranking / Saldo de Clientes */}
            <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Clientes com Pontos Acumulados
                  </h3>
                  <p className="text-xs text-slate-500">
                    Acompanhe saldos e faça bonificações ou ajustes manuais
                  </p>
                </div>
                <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  {loyaltyData?.customers?.length || 0} cliente(s)
                </span>
              </div>

              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
                {(loyaltyData?.customers || []).length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-400">
                    Nenhum cliente acumulou pontos ainda. Ative o programa ao lado para começar automaticamente nos próximos pedidos!
                  </div>
                ) : (
                  (loyaltyData?.customers || []).map((c) => (
                    <div key={c.user_id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{c.nome}</div>
                        <div className="text-[11px] text-slate-500">
                          {c.celular} • Ganho total: {c.total_ganho} pts • Resgatado: {c.total_resgatado} pts
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-extrabold text-xs">
                          {c.pontos} pts
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            adjustLoyaltyMut.mutate({
                              user_id: c.user_id,
                              delta: 50,
                              motivo: 'Bônus manual +50 pts',
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-extrabold cursor-pointer"
                          title="Bonificar +50 pontos"
                        >
                          +50
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            adjustLoyaltyMut.mutate({
                              user_id: c.user_id,
                              delta: -50,
                              motivo: 'Ajuste manual -50 pts',
                            })
                          }
                          className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-extrabold cursor-pointer"
                          title="Descontar 50 pontos"
                        >
                          -50
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {/* ================= 5. INTEGRAÇÃO IFOOD ================= */}
        {section === 'ifood' && <IfoodIntegrationPanel onNotify={notify} />}

        {/* ================= 6. CHATBOT WHATSAPP ================= */}
        {section === 'chatbot' && <ChatbotPanel onNotify={notify} />}

        {/* ================= 7. SEGURANÇA & ANTIFRAUDE ================= */}
        {section === 'security' && (() => {
          // ESTADO A: PRIMEIRO ACESSO (CRIAR SENHA PRÓPRIA DO COFRE)
          if (!dataSecurity?.has_vault_pin && !vaultUnlocked) {
            return (
              <div className="max-w-lg mx-auto py-6">
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (setupVaultPin.trim().length < 4) {
                      notify('A Senha do Cofre deve ter pelo menos 4 caracteres.', 'err')
                      return
                    }
                    if (setupVaultPin.trim() !== setupVaultConfirm.trim()) {
                      notify('As senhas digitadas não conferem.', 'err')
                      return
                    }
                    setupVaultMut.mutate(setupVaultPin.trim())
                  }}
                  className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-7 space-y-5"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Criar Senha do Cofre de Segurança
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Independente do login do caixa — só quem sabe esta senha abre o cofre e vê/edita os PINs da equipe.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                    <b>Dica antifraude:</b> use uma senha <b>diferente</b> da senha de login do sistema. Ao criar, você receberá um <b>Código de Recuperação</b> caso algum dia esqueça.
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Nova Senha do Cofre (Chave Mestra do Dono)
                      </label>
                      <input
                        type="password"
                        required
                        value={setupVaultPin}
                        onChange={(e) => setSetupVaultPin(e.target.value)}
                        placeholder="Mínimo 4 dígitos ou letras..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-bold tracking-widest outline-none focus:border-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Confirmar Senha do Cofre
                      </label>
                      <input
                        type="password"
                        required
                        value={setupVaultConfirm}
                        onChange={(e) => setSetupVaultConfirm(e.target.value)}
                        placeholder="Repita a senha..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-bold tracking-widest outline-none focus:border-slate-900"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={setupVaultMut.isPending}
                    className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold uppercase tracking-wider shadow-md cursor-pointer disabled:opacity-60"
                  >
                    {setupVaultMut.isPending ? 'Criando Cofre...' : 'Criar Cofre & Gerar Código de Recuperação'}
                  </button>
                </form>
              </div>
            )
          }

          // ESTADO B: COFRE TRANCADO (OU MODO RECUPERAÇÃO)
          if (!vaultUnlocked) {
            return (
              <div className="max-w-md mx-auto py-8">
                {!showRecoverMode ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!vaultUnlockInput.trim() || unlockVaultMut.isPending) return
                      setVaultUnlockError('')
                      unlockVaultMut.mutate(vaultUnlockInput.trim())
                    }}
                    className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-7 space-y-5 text-center"
                  >
                    <div className="w-14 h-14 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto shadow-md">
                      <Lock className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        Cofre de Senhas Trancado
                      </h2>
                      <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                        Digite a <b>Senha do Cofre</b> (exclusiva do proprietário) para ver os PINs dos operadores, cadastrar equipe e consultar a auditoria.
                      </p>
                    </div>

                    <div className="text-left space-y-1.5">
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                        Senha do Cofre (separada do login)
                      </label>
                      <input
                        type="password"
                        autoFocus
                        value={vaultUnlockInput}
                        onChange={(e) => {
                          setVaultUnlockInput(e.target.value)
                          setVaultUnlockError('')
                        }}
                        placeholder="Digite a senha do cofre..."
                        autoComplete="off"
                        className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-slate-900 focus:ring-4 focus:ring-slate-900/10 text-sm font-bold tracking-widest outline-none transition"
                      />
                    </div>

                    {vaultUnlockError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold text-left">
                        {vaultUnlockError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={!vaultUnlockInput.trim() || unlockVaultMut.isPending}
                      className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold uppercase tracking-wider shadow-md inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {unlockVaultMut.isPending ? 'Verificando...' : 'Desbloquear Cofre'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowRecoverMode(true)
                        setVaultUnlockError('')
                      }}
                      className="text-xs font-bold text-slate-500 hover:text-rose-600 underline cursor-pointer"
                    >
                      Esqueci a senha do Cofre (usar Código de Recuperação)
                    </button>
                  </form>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (!recoverCodeInput.trim() || recoverNewPin.trim().length < 4) return
                      setVaultUnlockError('')
                      recoverVaultMut.mutate()
                    }}
                    className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-7 space-y-4"
                  >
                    <div>
                      <h2 className="text-base font-extrabold text-slate-900">
                        Recuperar Senha do Cofre
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Informe o Código de Recuperação (<span className="font-mono font-bold">FORTAL-XXXX-XXXX</span>) gerado ao criar o cofre. Caso tenha perdido também o código, o suporte Master pode resetar o cofre.
                      </p>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Código de Recuperação
                        </label>
                        <input
                          value={recoverCodeInput}
                          onChange={(e) => setRecoverCodeInput(e.target.value.toUpperCase())}
                          placeholder="FORTAL-XXXX-XXXX"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white font-mono text-sm font-extrabold tracking-widest uppercase outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Nova Senha do Cofre (mín. 4 caracteres)
                        </label>
                        <input
                          type="password"
                          value={recoverNewPin}
                          onChange={(e) => setRecoverNewPin(e.target.value)}
                          placeholder="Nova senha do cofre..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-bold tracking-widest outline-none"
                        />
                      </div>
                    </div>

                    {vaultUnlockError && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                        {vaultUnlockError}
                      </div>
                    )}

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowRecoverMode(false)
                          setVaultUnlockError('')
                        }}
                        className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                      >
                        Voltar
                      </button>
                      <button
                        type="submit"
                        disabled={recoverVaultMut.isPending}
                        className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                      >
                        {recoverVaultMut.isPending ? 'Redefinindo...' : 'Redefinir Senha'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )
          }

          // ESTADO C: COFRE DESBLOQUEADO (OPERADORES + REGRAS + AUDITORIA NOMINAL)
          return (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <section className="xl:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-6">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="font-extrabold text-slate-900 text-base">
                          Cofre de Segurança Desbloqueado
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                          Proprietário
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Cadastre 1 PIN individual por funcionário para saber na auditoria <b>exatamente quem</b> fez cada ação.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowSecPins((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
                    >
                      {showSecPins ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {showSecPins ? 'Ocultar' : 'Mostrar'}
                    </button>
                    <button
                      type="button"
                      onClick={lockVault}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Trancar
                    </button>
                  </div>
                </div>

                {/* Banner de Código de Recuperação (quando recém gerado) */}
                {freshRecoveryCode && (
                  <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 space-y-2">
                    <div className="text-xs font-extrabold text-amber-950">
                      Guarde seu Código de Recuperação de Emergência!
                    </div>
                    <p className="text-[11px] text-amber-900">
                      Este código aparece <b>uma única vez</b>. Salve no celular ou anote caso esqueça a Senha do Cofre:
                    </p>
                    <div className="flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-amber-200">
                      <span className="font-mono text-base font-black text-slate-900 tracking-widest">
                        {freshRecoveryCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(freshRecoveryCode).catch(() => {})
                          notify('Código de Recuperação copiado!')
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-extrabold cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copiar
                      </button>
                    </div>
                  </div>
                )}

                {/* LISTA DE OPERADORES COM PIN INDIVIDUAL */}
                <div className="space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                    Operadores & PINs Individuais ({operators.length})
                  </div>

                  {operators.length === 0 ? (
                    <div className="p-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500 text-center">
                      Nenhum operador cadastrado ainda. Enquanto isso, apenas sua <b>Senha do Cofre</b> autoriza as ações protegidas.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {operators.map((op) => (
                        <div
                          key={op.id}
                          className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/60 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-extrabold text-slate-900">
                                {op.nome}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[10px] font-bold">
                                {op.cargo}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-xs font-black text-slate-900 tracking-widest">
                                PIN: {showSecPins ? op.pin || '••••' : '••••'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                              {op.can_add_table && (
                                <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold">
                                  Lançar na Mesa
                                </span>
                              )}
                              {op.can_edit_table && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Excluir Item
                                </span>
                              )}
                              {op.can_cancel_order && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                                  Cancelar Pedido
                                </span>
                              )}
                              {op.can_close_table && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  Fechar Mesa
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {op.pin && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(op.pin).catch(() => {})
                                  notify(`PIN de ${op.nome} copiado!`)
                                }}
                                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                                title="Copiar PIN"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={deleteOperatorMut.isPending}
                              onClick={() => deleteOperatorMut.mutate(op.id)}
                              className="p-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition cursor-pointer"
                              title="Remover operador"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* FORMULÁRIO: ADICIONAR NOVO OPERADOR */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                    <div className="text-xs font-extrabold text-slate-900">
                      + Novo Operador (PIN Individual)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        value={opNome}
                        onChange={(e) => setOpNome(e.target.value)}
                        placeholder="Nome (ex: Carlos)"
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-semibold outline-none focus:border-slate-900"
                      />
                      <select
                        value={opCargo}
                        onChange={(e) => applyRolePreset(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold text-slate-700 outline-none"
                      >
                        <option value="Gerente">Cargo: Gerente</option>
                        <option value="Caixa">Cargo: Caixa</option>
                        <option value="Salão">Cargo: Salão</option>
                      </select>
                      <div className="flex gap-1.5">
                        <input
                          value={opPin}
                          onChange={(e) => setOpPin(e.target.value)}
                          placeholder="PIN (4 dígitos)"
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white font-mono text-xs font-extrabold tracking-widest outline-none focus:border-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => setOpPin(generatePin4())}
                          className="px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-extrabold text-slate-700 cursor-pointer shrink-0"
                        >
                          Gerar
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                      {[
                        { label: 'Lançar itens na mesa', checked: opCanAdd, set: setOpCanAdd },
                        { label: 'Alterar / excluir item', checked: opCanEdit, set: setOpCanEdit },
                        { label: 'Cancelar pedidos', checked: opCanCancel, set: setOpCanCancel },
                        { label: 'Fechar conta da mesa', checked: opCanClose, set: setOpCanClose },
                      ].map((perm) => (
                        <label
                          key={perm.label}
                          className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/70 cursor-pointer font-semibold text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={perm.checked}
                            onChange={(e) => perm.set(e.target.checked)}
                            className="accent-slate-900"
                          />
                          {perm.label}
                        </label>
                      ))}
                    </div>

                    <button
                      type="button"
                      disabled={createOperatorMut.isPending || !opNome.trim() || opPin.trim().length < 4}
                      onClick={() => createOperatorMut.mutate()}
                      className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {createOperatorMut.isPending ? 'Cadastrando...' : 'Adicionar Operador ao Cofre'}
                    </button>
                  </div>
                </div>

                {/* REGRAS DE PROTEÇÃO & TROCA DA SENHA DO COFRE */}
                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-400">
                    Quais ações exigem PIN
                  </div>
                  {[
                    {
                      label: 'Adicionar produto na comanda da mesa pelo sistema',
                      checked: secReqAddTable,
                      onChange: setSecReqAddTable,
                    },
                    {
                      label: 'Alterar quantidade ou excluir item da comanda da mesa',
                      checked: secReqEditTable,
                      onChange: setSecReqEditTable,
                    },
                    {
                      label: 'Cancelar ou excluir pedidos no painel',
                      checked: secReqCancel,
                      onChange: setSecReqCancel,
                    },
                    {
                      label: 'Fechar conta e liberar mesa',
                      checked: secReqCloseTable,
                      onChange: setSecReqCloseTable,
                    },
                  ].map((opt) => (
                    <div
                      key={opt.label}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70"
                    >
                      <span className="text-xs font-bold text-slate-700">{opt.label}</span>
                      <Switch checked={opt.checked} onChange={opt.onChange} color="emerald" />
                    </div>
                  ))}

                  <div className="pt-2">
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">
                      Trocar Senha do Cofre (opcional — mantém o mesmo Código de Recuperação)
                    </label>
                    <input
                      type={showSecPins ? 'text' : 'password'}
                      value={newVaultPinInput}
                      onChange={(e) => setNewVaultPinInput(e.target.value)}
                      placeholder="Deixe em branco para manter a senha atual do Cofre..."
                      autoComplete="new-password"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-bold tracking-wider outline-none focus:border-slate-900"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={saveSecurityMut.isPending}
                    onClick={() => saveSecurityMut.mutate()}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-md cursor-pointer disabled:opacity-60"
                  >
                    <Save className="w-4 h-4" />
                    {saveSecurityMut.isPending ? 'Salvando...' : 'Salvar Regras do Cofre'}
                  </button>
                </div>
              </section>

            {/* Registro de Auditoria */}
            <aside className="xl:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 flex flex-col gap-4">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-sm">
                  Auditoria de Ações Sensíveis
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Histórico automático de exclusões, cancelamentos, lançamentos em mesa e tentativas com senha errada.
                </p>
              </div>

              {!dataSecurity?.recent_logs?.length ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Nenhum evento registrado ainda.
                </div>
              ) : (
                <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
                  {dataSecurity.recent_logs.map((log) => {
                    const isAlert =
                      log.action === 'SENHA_INCORRETA' || log.action === 'SEM_PERMISSAO'
                    return (
                      <div
                        key={log.id}
                        className={`p-3 rounded-xl border text-xs space-y-1 ${
                          isAlert
                            ? 'bg-rose-50/70 border-rose-200'
                            : 'bg-slate-50/70 border-slate-200/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                              isAlert
                                ? 'bg-rose-600 text-white'
                                : 'bg-slate-900 text-white'
                            }`}
                          >
                            {log.action.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {log.created_at}
                          </span>
                        </div>
                        <div className="font-bold text-slate-800">{log.target_ref}</div>
                        {log.details && (
                          <div className="text-[11px] text-slate-500 leading-snug">
                            {log.details}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </aside>
          </div>
          )
        })()}
      </main>
    </div>
  )
}

function Switch({
  checked,
  onChange,
  color = 'rose',
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  color?: 'rose' | 'emerald'
}) {
  const activeBg = color === 'emerald' ? 'bg-emerald-500' : 'bg-[#bd1826]'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="inline-flex items-center cursor-pointer select-none"
    >
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? activeBg : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  )
}
