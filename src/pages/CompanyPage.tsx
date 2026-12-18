import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import L from 'leaflet'
import {
  Building2,
  MapPin,
  Phone,
  Lock,
  Save,
  Upload,
  CheckCircle2,
  Eye,
  EyeOff,
  Search,
  Crosshair,
  Copy,
  Check,
  ExternalLink,
  Navigation,
  Sparkles,
  QrCode,
  Share2,
  Camera,
  RotateCcw,
  ShieldCheck,
  MessageCircle,
  Globe,
  X,
  Printer,
  Smartphone,
  Palette,
  Sun,
  Moon,
  LayoutGrid,
  List as ListIcon,
  Megaphone,
  FileText,
  ChefHat,
  Bike,
  PackageCheck,
  Gift,
  Star,
  Pencil,
} from 'lucide-react'
import { GiftsManagerPanel, ReviewsManagerPanel } from '../components/GiftsReviewsPanels'
import {
  Addon,
  AddonGroup,
  apiFetch,
  Category,
  Combo,
  DEFAULT_STOREFRONT_THEME,
  Product,
  StorefrontTheme,
} from '../lib/api'
import { CatalogPhonePreview } from '../components/CatalogSimulator'
import { resolveStatusTheme, STATUS_PRESETS } from '../lib/statusTheme'
import { parseSegments, SEGMENT_CONFIGS, type RestaurantSegment } from '../lib/segmentConfig'
import { SaveButton } from '../components/SaveButton'
import {
  buildHighResQrUrl,
  buildQrPlatesHtml,
  getPrintStoreBrand,
  openBrandedPrintWindow,
} from '../lib/printTemplates'

interface Company {
  id: number
  nome: string
  sigla: string
  email: string | null
  doc: string | null
  contato_1: string | null
  whatsapp: string | null
  cep: string | null
  endereco: string | null
  numero: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
  desc_landpage: string | null
  lat: string | null
  lng: string | null
  logo: string | null
  bkg: string | null
  username: string | null
  segmento?: string | null
}

type StudioTab = 'identidade' | 'localizacao' | 'canais' | 'brindes' | 'avaliacoes' | 'seguranca'

function maskDoc(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 14)
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2')
  }
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2')
}

function maskCEP(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 8)
  return d.replace(/(\d{5})(\d)/, '$1-$2')
}

function maskPhone(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 10) {
    return d.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '')
  }
  return d.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '')
}

function passwordStrength(pw: string): { label: string; color: string; pct: number } {
  if (!pw) return { label: '', color: '', pct: 0 }
  let score = 0
  if (pw.length >= 6) score++
  if (pw.length >= 10) score++
  if (/[A-Z]/.test(pw) && /[0-9]/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw)) score++
  if (score <= 1) return { label: 'Fraca', color: 'bg-rose-500', pct: 30 }
  if (score === 2) return { label: 'Média', color: 'bg-amber-500', pct: 65 }
  return { label: 'Forte', color: 'bg-emerald-500', pct: 100 }
}

function buildInitialForm(data: Company): Record<string, string> {
  return {
    nome: data.nome || '',
    email: data.email || '',
    doc: data.doc || '',
    contato_1: data.contato_1 || '',
    whatsapp: data.whatsapp || '',
    cep: data.cep || '',
    endereco: data.endereco || '',
    numero: data.numero || '',
    bairro: data.bairro || '',
    cidade: data.cidade || '',
    estado: data.estado || '',
    desc_landpage: data.desc_landpage || '',
    segmento: data.segmento || 'misto',
  }
}

export function CompanyPage() {
  const qc = useQueryClient()
  const { data } = useQuery({
    queryKey: ['admin-company'],
    queryFn: () => apiFetch<Company>('/api/admin/company'),
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiFetch<Category[]>('/api/admin/categories'),
  })

  const { data: products = [] } = useQuery({
    queryKey: ['admin-products'],
    queryFn: () => apiFetch<Product[]>('/api/admin/products'),
  })

  const { data: addons = [] } = useQuery({
    queryKey: ['admin-addons'],
    queryFn: () => apiFetch<Addon[]>('/api/admin/addons'),
  })

  const { data: groups = [] } = useQuery({
    queryKey: ['admin-groups'],
    queryFn: () => apiFetch<AddonGroup[]>('/api/admin/groups'),
  })

  const { data: coupons = [] } = useQuery({
    queryKey: ['admin-coupons'],
    queryFn: () =>
      apiFetch<
        Array<{
          cupom_id: number
          cupom_codigo: string
          cupom_desconto: number
          cupom_data_ate: string | null
        }>
      >('/api/admin/coupons'),
  })

  const activeCoupons = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10)
    return coupons.filter((c) => !c.cupom_data_ate || c.cupom_data_ate >= todayIso)
  }, [coupons])

  const { data: combos = [] } = useQuery({
    queryKey: ['admin-combos'],
    queryFn: () => apiFetch<Combo[]>('/api/admin/combos'),
  })

  const { data: serverTheme } = useQuery({
    queryKey: ['admin-company-theme'],
    queryFn: () => apiFetch<StorefrontTheme>('/api/admin/company/theme'),
  })

  const [themeForm, setThemeForm] = useState<StorefrontTheme>(DEFAULT_STOREFRONT_THEME)
  useEffect(() => {
    if (serverTheme) setThemeForm(serverTheme)
  }, [serverTheme])

  const saveThemeMut = useMutation({
    mutationFn: () =>
      apiFetch<StorefrontTheme>('/api/admin/company/theme', {
        method: 'PUT',
        body: JSON.stringify({ ...themeForm, featured_mode: 'manual' }),
      }),
    onSuccess: (saved) => {
      setThemeForm(saved)
      qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
      setToast('Personalização do cardápio aplicada ao vivo!')
      setTimeout(() => setToast(''), 3000)
      try {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      } catch {
        // ignore
      }
    },
  })

  const [activeTab, setActiveTab] = useState<StudioTab>('identidade')
  const [form, setForm] = useState<Record<string, string>>({})
  const [initialForm, setInitialForm] = useState<Record<string, string>>({})
  const [novoUsername, setNovoUsername] = useState('')
  const [novaSenha, setNovaSenha] = useState('')
  const [authError, setAuthError] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [cepLoading, setCepLoading] = useState(false)
  const [locatingMap, setLocatingMap] = useState(false)
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: -3.7258,
    lng: -38.4936,
  })
  const [dragKind, setDragKind] = useState<'logo' | 'bkg' | null>(null)
  const [copiedLink, setCopiedLink] = useState(false)
  const [qrModalOpen, setQrModalOpen] = useState(false)
  const [identidadeView, setIdentidadeView] = useState<'vitrine' | 'status'>('vitrine')
  const [statusPreviewStep, setStatusPreviewStep] = useState<1 | 2 | 3 | 4 | 5>(3)
  const [toast, setToast] = useState('')
  const [uploadingCatPhotoKey, setUploadingCatPhotoKey] = useState<string | null>(null)
  const [editingCatKey, setEditingCatKey] = useState<string | null>(null)
  const [editingCatLabel, setEditingCatLabel] = useState('')
  const [savingCatLabel, setSavingCatLabel] = useState(false)
  const catPhotoInputRef = useRef<HTMLInputElement>(null)
  const catPhotoTargetRef = useRef<string | null>(null)

  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)

  const showToast = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2800)
  }

  const broadcastStorefrontSync = () => {
    try {
      const ch = new BroadcastChannel('fortal-live-sync')
      ch.postMessage({ type: 'storefront-updated' })
      ch.close()
    } catch {
      // ignore
    }
  }

  const resolveThumbUrl = (raw?: string | null) =>
    raw && raw.trim()
      ? raw.startsWith('http') || raw.startsWith('/')
        ? raw
        : `/uploads/${raw}`
      : null

  const applyCategoryCirclePhoto = async (target: string, url: string) => {
    if (target === 'all' || target === 'combos') {
      const nextTheme: StorefrontTheme =
        target === 'all'
          ? { ...themeForm, category_all_img: url }
          : { ...themeForm, category_combos_img: url }
      setThemeForm(nextTheme)
      await apiFetch<StorefrontTheme>('/api/admin/company/theme', {
        method: 'PUT',
        body: JSON.stringify({ ...nextTheme, featured_mode: 'manual' }),
      })
      qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
      broadcastStorefrontSync()
      showToast(url ? 'Foto do círculo atualizada!' : 'Foto restaurada para o padrão!')
      return
    }
    if (target.startsWith('cat:')) {
      const catId = Number(target.slice(4))
      await apiFetch(`/api/admin/categories/${catId}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ cat_img: url }),
      })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      broadcastStorefrontSync()
      showToast(url ? 'Foto da categoria atualizada!' : 'Foto restaurada para automático!')
    }
  }

  const saveCategoryCircleLabel = async (target: string, rawLabel: string) => {
    const clean = rawLabel.trim()
    setSavingCatLabel(true)
    try {
      if (target === 'all' || target === 'combos') {
        const nextTheme: StorefrontTheme =
          target === 'all'
            ? { ...themeForm, category_all_label: clean }
            : { ...themeForm, category_combos_label: clean }
        setThemeForm(nextTheme)
        await apiFetch<StorefrontTheme>('/api/admin/company/theme', {
          method: 'PUT',
          body: JSON.stringify({ ...nextTheme, featured_mode: 'manual' }),
        })
        qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
        broadcastStorefrontSync()
        showToast('Nome atualizado no cardápio!')
      } else if (target.startsWith('cat:')) {
        if (!clean) {
          showToast('Informe um nome para a categoria.')
          return
        }
        const catId = Number(target.slice(4))
        const existing = categories.find((c) => c.cat_id === catId)
        if (!existing) return
        await apiFetch(`/api/admin/categories/${catId}`, {
          method: 'PUT',
          body: JSON.stringify({
            cat_descr: clean,
            cat_disponivel: existing.cat_disponivel,
            cat_prioridade: existing.cat_prioridade,
            show_img: existing.show_img,
            display_mode: existing.display_mode || 'default',
            is_combo_cat: existing.is_combo_cat || 0,
            cat_img: existing.cat_img || '',
          }),
        })
        qc.invalidateQueries({ queryKey: ['admin-categories'] })
        broadcastStorefrontSync()
        showToast('Nome da categoria atualizado!')
      }
      setEditingCatKey(null)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao renomear categoria')
    } finally {
      setSavingCatLabel(false)
    }
  }

  const handleCatCircleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    const target = catPhotoTargetRef.current
    e.target.value = ''
    if (!file || !target) return
    if (file.size > 5 * 1024 * 1024) {
      showToast('A imagem deve ter no máximo 5MB.')
      return
    }
    setUploadingCatPhotoKey(target)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Não foi possível ler a imagem'))
        reader.readAsDataURL(file)
      })
      const up = await apiFetch<{ ok: boolean; url: string }>(
        '/api/admin/products/upload-image',
        {
          method: 'POST',
          body: JSON.stringify({ data_url: dataUrl }),
        },
      )
      await applyCategoryCirclePhoto(target, up.url || '')
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erro ao enviar foto')
    } finally {
      setUploadingCatPhotoKey(null)
    }
  }

  useEffect(() => {
    if (!data) return
    const next = buildInitialForm(data)
    setForm(next)
    setInitialForm(next)
    setNovoUsername(data.username || '')
    if (data.lat && data.lng && data.lat.trim() && data.lng.trim()) {
      setCoords({ lat: parseFloat(data.lat), lng: parseFloat(data.lng) })
    }
  }, [data])

  const hasUnsavedChanges = useMemo(() => {
    if (novaSenha.trim().length > 0) return true
    if (data && novoUsername.trim() !== (data.username || '').trim()) return true
    return Object.keys(form).some((k) => (form[k] || '') !== (initialForm[k] || ''))
  }, [form, initialForm, novaSenha, novoUsername, data])

  const saveCoordsMut = useMutation({
    mutationFn: ({ lat, lng }: { lat: number; lng: number }) =>
      apiFetch('/api/admin/company/coords', {
        method: 'PATCH',
        body: JSON.stringify({ lat: String(lat), lng: String(lng) }),
      }),
    onSuccess: (_, vars) => {
      setCoords(vars)
      qc.invalidateQueries({ queryKey: ['admin-company'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-combos'] })
      qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
      showToast('Coordenadas da loja salvas!')
    },
  })

  // Initialize Leaflet map when Location tab is active
  useEffect(() => {
    if (activeTab !== 'localizacao' || !data || !mapContainerRef.current) return
    if (mapRef.current) return

    const lat = coords.lat || -3.7258
    const lng = coords.lng || -38.4936

    const map = L.map(mapContainerRef.current).setView([lat, lng], 16)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)

    const pinIcon = L.divIcon({
      className: '',
      html: `<div style="width:28px;height:28px;border-radius:50% 50% 50% 0;background:#e11d48;transform:rotate(-45deg);border:3px solid #fff;box-shadow:0 4px 14px rgba(225,29,72,0.45);"></div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 28],
    })

    const marker = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map)
    marker
      .bindPopup(
        `<div style="font-family:Inter,sans-serif;text-align:center;">
          <b>${form.nome || data.nome}</b><br/><span style="font-size:11px;color:#64748b;">Ponto de saída das entregas</span>
        </div>`,
      )
      .openPopup()

    marker.on('dragend', () => {
      const pos = marker.getLatLng()
      saveCoordsMut.mutate({ lat: pos.lat, lng: pos.lng })
    })

    map.on('click', (ev: L.LeafletMouseEvent) => {
      marker.setLatLng(ev.latlng)
      saveCoordsMut.mutate({ lat: ev.latlng.lat, lng: ev.latlng.lng })
    })

    mapRef.current = map
    markerRef.current = marker

    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [activeTab, data?.id])

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; username?: string | null }>('/api/admin/company', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          novo_username:
            data && novoUsername.trim() !== (data.username || '').trim()
              ? novoUsername.trim()
              : '',
          nova_senha: novaSenha,
        }),
      }),
    onSuccess: (res) => {
      setAuthError('')
      setNovaSenha('')
      setInitialForm(form)
      if (res?.username) {
        try {
          const raw = localStorage.getItem('fortal_user')
          if (raw) {
            const parsed = JSON.parse(raw)
            parsed.username = res.username
            localStorage.setItem('fortal_user', JSON.stringify(parsed))
          }
        } catch {
          // ignore
        }
      }
      qc.invalidateQueries({ queryKey: ['admin-company'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-combos'] })
      qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      showToast('Alterações salvas com sucesso!')
    },
    onError: (err) => {
      setAuthError(err instanceof Error ? err.message : 'Erro ao salvar credenciais')
    },
  })

  const saveSegmentMut = useMutation({
    mutationFn: (nextSegmentStr: string) =>
      apiFetch<{ ok: boolean }>('/api/admin/company', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          nome: form.nome || data?.nome || 'Minha Loja',
          segmento: nextSegmentStr,
          novo_username: '',
          nova_senha: '',
        }),
      }),
    onSuccess: (_, nextSegmentStr) => {
      setForm((p) => ({ ...p, segmento: nextSegmentStr }))
      setInitialForm((p) => ({ ...p, segmento: nextSegmentStr }))
      qc.setQueryData<Company | undefined>(['admin-company'], (old) =>
        old ? { ...old, segmento: nextSegmentStr } : old,
      )
      qc.invalidateQueries({ queryKey: ['admin-company'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-combos'] })
      qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      const label = parseSegments(nextSegmentStr)
        .map((id) => `${SEGMENT_CONFIGS[id]?.emoji || ''} ${SEGMENT_CONFIGS[id]?.shortLabel || id}`.trim())
        .join(' + ')
      showToast(`Sistema configurado para ${label}!`)
    },
    onError: (err) => {
      showToast(err instanceof Error ? err.message : 'Erro ao salvar segmento')
    },
  })

  const uploadMediaMut = useMutation({
    mutationFn: ({ kind, data_url }: { kind: 'logo' | 'bkg'; data_url: string }) =>
      apiFetch<{ url: string }>('/api/admin/company/media', {
        method: 'POST',
        body: JSON.stringify({ kind, data_url }),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-company'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-combos'] })
      qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      }
      showToast(
        vars.kind === 'logo'
          ? 'Logomarca atualizada na vitrine!'
          : 'Capa da vitrine atualizada!',
      )
    },
  })

  const processFile = (kind: 'logo' | 'bkg', file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        uploadMediaMut.mutate({ kind, data_url: reader.result })
      }
    }
    reader.readAsDataURL(file)
  }

  const handleFileChange = (kind: 'logo' | 'bkg') => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processFile(kind, file)
  }

  const handleDrop = (kind: 'logo' | 'bkg') => (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    setDragKind(null)
    const file = e.dataTransfer.files?.[0]
    if (file && file.type.startsWith('image/')) processFile(kind, file)
  }

  const handleCepLookup = async (rawCep: string) => {
    const digits = rawCep.replace(/\D/g, '')
    if (digits.length !== 8) return
    setCepLoading(true)
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`)
      const addr = await res.json()
      if (!addr.erro) {
        setForm((prev) => ({
          ...prev,
          endereco: addr.logradouro || prev.endereco,
          bairro: addr.bairro || prev.bairro,
          cidade: addr.localidade || prev.cidade,
          estado: addr.uf || prev.estado,
        }))
        showToast('Endereço preenchido automaticamente pelo CEP!')
      }
    } catch {
      // ignore offline
    } finally {
      setCepLoading(false)
    }
  }

  const locateAddressOnMap = async () => {
    const query = [form.endereco, form.numero, form.bairro, form.cidade, form.estado, 'Brasil']
      .filter(Boolean)
      .join(', ')
    if (!query) return
    setLocatingMap(true)
    try {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`,
        { headers: { 'Accept-Language': 'pt-BR' } },
      )
      const items = await r.json()
      if (Array.isArray(items) && items.length > 0) {
        const lat = parseFloat(items[0].lat)
        const lng = parseFloat(items[0].lon)
        mapRef.current?.flyTo([lat, lng], 16)
        markerRef.current?.setLatLng([lat, lng])
        saveCoordsMut.mutate({ lat, lng })
      } else {
        showToast('Endereço não encontrado no mapa.')
      }
    } finally {
      setLocatingMap(false)
    }
  }

  const useBrowserGps = () => {
    if (!navigator.geolocation) {
      showToast('GPS não suportado neste navegador.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        mapRef.current?.flyTo([lat, lng], 16)
        markerRef.current?.setLatLng([lat, lng])
        saveCoordsMut.mutate({ lat, lng })
      },
      () => showToast('Permissão de GPS negada.'),
    )
  }

  const checklist = [
    { label: 'Nome da marca', ok: Boolean(form.nome?.trim()), tab: 'identidade' as StudioTab },
    { label: 'Logo enviada', ok: Boolean(data?.logo), tab: 'identidade' as StudioTab },
    { label: 'Capa da vitrine', ok: Boolean(data?.bkg), tab: 'identidade' as StudioTab },
    { label: 'Endereço & pino', ok: Boolean(form.endereco?.trim()), tab: 'localizacao' as StudioTab },
    { label: 'WhatsApp ativo', ok: Boolean(form.whatsapp?.trim()), tab: 'canais' as StudioTab },
    { label: 'CNPJ / CPF', ok: Boolean(form.doc?.trim()), tab: 'identidade' as StudioTab },
  ]
  const completeness = Math.round(
    (checklist.filter((c) => c.ok).length / checklist.length) * 100,
  )

  const publicStoreUrl = `${window.location.origin}/pedir/${data?.sigla || 'fortal'}`
  const publicTotemUrl = `${window.location.origin}/totem/${data?.sigla || 'fortal'}`
  const qrImageUrl = buildHighResQrUrl(publicStoreUrl)
  const pwStrength = passwordStrength(novaSenha)
  const cleanWhats = (form.whatsapp || '').replace(/\D/g, '')

  const copyStoreLink = () => {
    navigator.clipboard?.writeText(publicStoreUrl).catch(() => {})
    setCopiedLink(true)
    showToast('Link da vitrine copiado!')
    setTimeout(() => setCopiedLink(false), 1800)
  }

  const shareOnWhatsApp = () => {
    const msg = `🍽️ Peça direto no nosso cardápio digital sem taxas:\n*${form.nome || 'Nossa Loja'}*\n👉 ${publicStoreUrl}`
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank')
  }

  const printQrPoster = async () => {
    const brand = await getPrintStoreBrand({
      nome: form.nome || data?.nome || 'Minha Empresa',
      logo: data?.logo,
    })
    const html = buildQrPlatesHtml({
      brand,
      docTitle: `Cardápio Digital — ${brand.nome}`,
      layout: 'single',
      accentColor: themeForm.primary_color || '#e11d48',
      items: [
        {
          badge: 'CARDÁPIO DIGITAL',
          title: 'PEÇA ONLINE',
          subtitle: 'Aponte a câmera do celular para acessar nosso cardápio digital sem taxas',
          url: publicStoreUrl,
          steps: [
            'Aponte a câmera',
            'Escolha seus itens',
            'Receba ou retire rápido',
          ],
        },
      ],
    })
    openBrandedPrintWindow(html, 760, 900)
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1520px] mx-auto space-y-6 pb-24">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-2xl bg-slate-900 text-white text-xs font-bold shadow-xl flex items-center gap-2 border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Top Studio Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                Estúdio da Marca
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                {completeness}% completo
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Personalize a vitrine que o cliente vê ao vivo, ajuste localização, canais e acesso
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setQrModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-rose-600" />
            QR Code
          </button>
          <button
            type="button"
            onClick={copyStoreLink}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer"
          >
            {copiedLink ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
            {copiedLink ? 'Copiado!' : 'Copiar Link'}
          </button>
          <a
            href={publicStoreUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-xs transition"
          >
            Ver Vitrine <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Studio Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'identidade', label: 'Identidade & Vitrine', icon: Sparkles },
            { id: 'localizacao', label: 'Localização & Mapa', icon: MapPin },
            { id: 'canais', label: 'Canais & Divulgação', icon: Share2 },
            { id: 'brindes', label: 'Brindes', icon: Gift },
            { id: 'avaliacoes', label: 'Avaliações', icon: Star },
            { id: 'seguranca', label: 'Acesso & Segurança', icon: ShieldCheck },
          ] as const
        ).map((t) => {
          const Icon = t.icon
          const active = activeTab === t.id
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-white border border-slate-200/80 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          )
        })}
      </div>

      {/* Main Studio Workspace: Left Editor (8 cols) + Right Live Phone Preview (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-5">
          {/* TAB 1: IDENTIDADE & VITRINE */}
          {activeTab === 'identidade' && (
            <div className="space-y-5">
              {/* Botão alternador: Vitrine do Cardápio <-> Interface de Status do Pedido */}
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-2 flex flex-wrap items-center justify-between gap-2">
                <div className="grid grid-cols-2 gap-1.5 flex-1 min-w-[260px]">
                  <button
                    type="button"
                    onClick={() => setIdentidadeView('vitrine')}
                    className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      identidadeView === 'vitrine'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Palette className="w-4 h-4" />
                    Vitrine & Cardápio
                  </button>
                  <button
                    type="button"
                    onClick={() => setIdentidadeView('status')}
                    className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      identidadeView === 'status'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <PackageCheck className="w-4 h-4" />
                    Interface de Status
                  </button>
                </div>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] font-semibold text-slate-500">
                  {identidadeView === 'vitrine'
                    ? 'Editando capa, marca e cardápio'
                    : 'Editando tela de acompanhamento (/pedido)'}
                </span>
              </div>

              {identidadeView === 'vitrine' && (
                <>
              {/* Interactive Visual Brand Canvas (Drag & Drop Cover + Logo right on the hero) */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragKind('bkg')
                  }}
                  onDragLeave={() => setDragKind(null)}
                  onDrop={handleDrop('bkg')}
                  className={`relative h-44 sm:h-52 bg-gradient-to-br from-slate-900 via-slate-800 to-rose-950 transition ${
                    dragKind === 'bkg' ? 'ring-4 ring-rose-500 ring-inset' : ''
                  }`}
                  style={
                    data?.bkg
                      ? {
                          backgroundImage: `linear-gradient(to top, rgba(15,23,42,0.75), rgba(15,23,42,0.18)), url('${data.bkg}')`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : undefined
                  }
                >
                  <label className="absolute top-4 right-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-xs text-white text-xs font-bold border border-white/20 transition cursor-pointer">
                    <Camera className="w-3.5 h-3.5" />
                    {uploadMediaMut.isPending ? 'Enviando...' : 'Trocar Capa'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange('bkg')}
                      className="hidden"
                    />
                  </label>

                  <div className="absolute bottom-3 left-28 sm:left-32 text-white/80 text-[11px] font-medium hidden sm:block">
                    Arraste uma imagem na capa ou clique em Trocar Capa (1200×400px)
                  </div>
                </div>

                {/* Overlapping Logo Uploader + Identity Inputs */}
                <div className="px-6 pb-6">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 mb-6 relative z-10">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault()
                        setDragKind('logo')
                      }}
                      onDragLeave={() => setDragKind(null)}
                      onDrop={handleDrop('logo')}
                      className="relative group"
                    >
                      <div
                        className={`w-24 h-24 rounded-2xl bg-white p-1.5 shadow-lg border-2 flex items-center justify-center overflow-hidden ${
                          dragKind === 'logo' ? 'border-rose-500' : 'border-white'
                        }`}
                      >
                        {data?.logo ? (
                          <img
                            src={data.logo}
                            alt="Logo"
                            className="w-full h-full object-contain rounded-xl"
                          />
                        ) : (
                          <Building2 className="w-9 h-9 text-slate-300" />
                        )}
                      </div>
                      <label
                        title="Alterar logomarca"
                        className="absolute -bottom-2 -right-2 w-8 h-8 rounded-xl bg-slate-900 hover:bg-rose-600 text-white flex items-center justify-center shadow-md border-2 border-white transition cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleFileChange('logo')}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {/* Smart Clickable Checklist Pills */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {checklist.map((c) => (
                        <button
                          key={c.label}
                          type="button"
                          onClick={() => setActiveTab(c.tab)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                            c.ok
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          {c.ok ? '✓' : '!'} {c.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-7">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Nome da Marca / Loja
                      </label>
                      <input
                        required
                        value={form.nome || ''}
                        onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))}
                        placeholder={
                          form.segmento === 'sorveteria'
                            ? 'Ex: Gelato & Sorveteria Artesanal'
                            : form.segmento === 'pizzaria'
                              ? 'Ex: Pizzaria Bella Napoli'
                              : form.segmento === 'sushi'
                                ? 'Ex: Kibo Sushi House'
                                : form.segmento === 'acaiteria'
                                  ? 'Ex: Point do Açaí'
                                  : form.segmento === 'restaurante'
                                    ? 'Ex: Restaurante Sabor da Casa'
                                    : 'Ex: Fortal Burger & Grill'
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/10 focus:border-rose-400 text-sm font-semibold transition"
                      />
                    </div>

                    <div className="md:col-span-5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        CNPJ / CPF
                      </label>
                      <input
                        value={form.doc || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, doc: maskDoc(e.target.value) }))
                        }
                        placeholder="00.000.000/0001-00"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/10 focus:border-rose-400 text-sm font-mono transition"
                      />
                    </div>

                    <div className="md:col-span-12">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                        Descrição da Vitrine (aparece no topo do cardápio)
                      </label>
                      <textarea
                        rows={3}
                        value={form.desc_landpage || ''}
                        onChange={(e) =>
                          setForm((p) => ({ ...p, desc_landpage: e.target.value }))
                        }
                        placeholder="Ex: Os melhores smash burgers artesanais de Fortaleza, feitos na brasa e entregues quentinhos!"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-4 focus:ring-rose-500/10 focus:border-rose-400 text-sm transition resize-none"
                      />
                    </div>

                    {/* Tipo de Restaurante / Segmento — auto-configura o cardápio e os combos */}
                    <div className="md:col-span-12 pt-3 border-t border-slate-100">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                          Tipo de Restaurante / Segmento
                        </label>
                        <span className="text-[11px] font-semibold text-rose-600 bg-rose-50 border border-rose-200/80 px-2.5 py-0.5 rounded-full">
                          Configura o Cardápio e Combos automaticamente
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mb-3">
                        Você pode marcar <strong>1 ou mais segmentos</strong> (ex.: Hamburgueria + Açaiteria). O cadastro de produtos e a montagem de combos vão se adaptar sozinhos para todos os formatos escolhidos.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {[
                          {
                            id: 'hamburgueria' as RestaurantSegment,
                            emoji: '🍔',
                            label: 'Hamburgueria',
                            desc: 'Ponto da carne, combos com acompanhamentos e bebidas',
                          },
                          {
                            id: 'pizzaria' as RestaurantSegment,
                            emoji: '🍕',
                            label: 'Pizzaria',
                            desc: 'Meio a meio (2 a 4 sabores), bordas e combos de pizza',
                          },
                          {
                            id: 'sushi' as RestaurantSegment,
                            emoji: '🍣',
                            label: 'Sushi / Japonês',
                            desc: 'Contagem por peças, lotes (ex: 4 em 4) e combinados',
                          },
                          {
                            id: 'acaiteria' as RestaurantSegment,
                            emoji: '🍧',
                            label: 'Açaiteria',
                            desc: 'Tamanhos em ml/Litros, preço por tamanho e complementos',
                          },
                          {
                            id: 'sorveteria' as RestaurantSegment,
                            emoji: '🍨',
                            label: 'Sorveteria',
                            desc: 'Tamanhos/potes, sabores, caldas e acompanhamentos',
                          },
                          {
                            id: 'restaurante' as RestaurantSegment,
                            emoji: '🍛',
                            label: 'Restaurante / Marmitaria',
                            desc: 'Pratos, marmitas, proteínas e acompanhamentos',
                          },
                          {
                            id: 'misto' as RestaurantSegment,
                            emoji: '🍽️',
                            label: 'Misto / Vários Tipos',
                            desc: 'Cardápio variado com detecção automática por produto',
                          },
                        ].map((seg) => {
                          const selectedSegs = parseSegments(form.segmento)
                          const active = selectedSegs.includes(seg.id)
                          const handleToggleSeg = () => {
                            let nextSegs: RestaurantSegment[]
                            if (seg.id === 'misto') {
                              nextSegs = ['misto']
                            } else {
                              const specific = selectedSegs.filter((s) => s !== 'misto')
                              nextSegs = specific.includes(seg.id)
                                ? specific.filter((s) => s !== seg.id)
                                : [...specific, seg.id]
                              if (nextSegs.length === 0) nextSegs = ['misto']
                            }
                            const nextStr = nextSegs.join(',')
                            setForm((p) => ({ ...p, segmento: nextStr }))
                            saveSegmentMut.mutate(nextStr)
                          }
                          return (
                            <button
                              key={seg.id}
                              type="button"
                              disabled={saveSegmentMut.isPending}
                              onClick={handleToggleSeg}
                              className={`text-left p-3 rounded-2xl border transition cursor-pointer flex items-start gap-2.5 ${
                                active
                                  ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/15 shadow-xs'
                                  : 'border-slate-200 bg-slate-50/50 hover:bg-white hover:border-slate-300'
                              }`}
                            >
                              <span className="text-xl leading-none mt-0.5 shrink-0">{seg.emoji}</span>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span
                                    className={`text-xs font-extrabold ${
                                      active ? 'text-rose-700' : 'text-slate-800'
                                    }`}
                                  >
                                    {seg.label}
                                  </span>
                                  {active && (
                                    <CheckCircle2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                  {seg.desc}
                                </p>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card de Personalização Visual do Cardápio (Tempo Real no Celular) */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-6">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs"
                      style={{ backgroundColor: themeForm.primary_color }}
                    >
                      <Palette className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-extrabold text-slate-900">
                        Personalização do Cardápio
                      </h2>
                      <p className="text-xs text-slate-500">
                        Customize cores, tema, layout dos itens e faixa promocional — veja ao vivo no celular ao lado
                      </p>
                    </div>
                  </div>
                </div>

                {/* 1. Cor Principal da Marca */}
                <div className="space-y-2.5">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Cor Principal da Loja
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { hex: '#bd1826', name: 'Fortal' },
                      { hex: '#ea580c', name: 'Grill' },
                      { hex: '#18181b', name: 'Preto' },
                      { hex: '#059669', name: 'Verde' },
                      { hex: '#7c3aed', name: 'Açaí' },
                      { hex: '#1d4ed8', name: 'Azul' },
                      { hex: '#db2777', name: 'Rosa' },
                      { hex: '#d97706', name: 'Dourado' },
                    ].map((swatch) => {
                      const active =
                        themeForm.primary_color.toLowerCase() === swatch.hex.toLowerCase()
                      return (
                        <button
                          key={swatch.hex}
                          type="button"
                          onClick={() =>
                            setThemeForm((t) => ({ ...t, primary_color: swatch.hex }))
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                            active
                              ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-white/40 shadow-2xs shrink-0"
                            style={{ backgroundColor: swatch.hex }}
                          />
                          {swatch.name}
                        </button>
                      )
                    })}

                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-600 cursor-pointer">
                      <input
                        type="color"
                        value={themeForm.primary_color}
                        onChange={(e) =>
                          setThemeForm((t) => ({ ...t, primary_color: e.target.value }))
                        }
                        className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                      />
                      Personalizada
                    </label>
                  </div>
                </div>

                {/* 2. Aparência + Layout + Cantos */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Aparência da Vitrine
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          setThemeForm((t) => ({ ...t, surface_mode: 'light' }))
                        }
                        className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          themeForm.surface_mode === 'light'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5 text-amber-500" />
                        Claro
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setThemeForm((t) => ({ ...t, surface_mode: 'dark' }))
                        }
                        className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          themeForm.surface_mode === 'dark'
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5 text-indigo-400" />
                        Escuro
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Layout dos Produtos
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                      <button
                        type="button"
                        onClick={() =>
                          setThemeForm((t) => ({ ...t, card_layout: 'list' }))
                        }
                        className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          themeForm.card_layout === 'list'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <ListIcon className="w-3.5 h-3.5" />
                        Lista
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setThemeForm((t) => ({ ...t, card_layout: 'grid' }))
                        }
                        className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                          themeForm.card_layout === 'grid'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        Grade
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                      Estilo dos Cantos
                    </label>
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
                      {(
                        [
                          { id: 'sharp', label: 'Reto' },
                          { id: 'rounded', label: 'Suave' },
                          { id: 'pill', label: 'Pílula' },
                        ] as const
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() =>
                            setThemeForm((t) => ({ ...t, button_radius: r.id }))
                          }
                          className={`py-2 px-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            themeForm.button_radius === r.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Estilo das Categorias no Cardápio (Círculos com Foto vs Abas Clássicas) */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Estilo das Categorias no Cardápio
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100">
                    {(
                      [
                        { id: 'circles', label: '⭕ Círculos com Foto (Visual)' },
                        { id: 'tabs', label: '📑 Abas Clássicas (Texto)' },
                      ] as const
                    ).map((opt) => {
                      const active = (themeForm.category_style || 'circles') === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setThemeForm((t) => ({ ...t, category_style: opt.id }))
                          }
                          className={`py-2 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            active
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-500 hover:text-slate-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>

                  {(themeForm.category_style || 'circles') === 'circles' && (
                    <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2.5">
                      <input
                        ref={catPhotoInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleCatCircleFileChange}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold text-slate-800">
                            Círculos das Categorias (Foto e Nome)
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Sincronizado automaticamente com as categorias do seu Cardápio. Clique na foto para trocar ou no nome para editar.
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3 pb-1 pt-1">
                        {[
                          {
                            key: 'all',
                            label: themeForm.category_all_label?.trim() || 'Todos',
                            customImg: themeForm.category_all_img || '',
                            previewImg:
                              resolveThumbUrl(themeForm.category_all_img) ||
                              resolveThumbUrl(data?.logo),
                            emoji: '🍽️',
                          },
                          ...(combos.some((c) => (c.categoria_id || 0) === 0)
                            ? [
                                {
                                  key: 'combos',
                                  label: themeForm.category_combos_label?.trim() || 'Combos',
                                  customImg: themeForm.category_combos_img || '',
                                  previewImg:
                                    resolveThumbUrl(themeForm.category_combos_img) ||
                                    resolveThumbUrl(
                                      combos.find((c) => (c.categoria_id || 0) === 0 && c.img)?.img,
                                    ),
                                  emoji: '🎁',
                                },
                              ]
                            : []),
                          ...categories
                            .filter((c) => c.cat_disponivel === 1)
                            .map((c) => ({
                            key: `cat:${c.cat_id}`,
                            label: c.cat_descr,
                            customImg: c.cat_img || '',
                            previewImg: resolveThumbUrl(
                              c.cat_img ||
                                products.find((p) => p.prd_categoria === c.cat_id && p.prd_img)
                                  ?.prd_img ||
                                combos.find((cb) => cb.categoria_id === c.cat_id && cb.img)?.img,
                            ),
                            emoji: c.cat_emoji || '🍴',
                          })),
                        ].map((item) => {
                          const isBusy = uploadingCatPhotoKey === item.key
                          const isEditingName = editingCatKey === item.key
                          return (
                            <div
                              key={item.key}
                              className="relative flex flex-col items-center gap-1.5 w-[92px] shrink-0"
                            >
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  catPhotoTargetRef.current = item.key
                                  catPhotoInputRef.current?.click()
                                }}
                                title={`Trocar foto de ${item.label}`}
                                className="group relative w-14 h-14 rounded-full p-[2px] bg-slate-200 hover:bg-rose-400 transition cursor-pointer disabled:opacity-50"
                              >
                                <div className="w-full h-full rounded-full overflow-hidden bg-white border-2 border-white flex items-center justify-center">
                                  {item.previewImg ? (
                                    <img
                                      src={item.previewImg}
                                      alt={item.label}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <span className="text-xl">{item.emoji}</span>
                                  )}
                                </div>
                                <span className="absolute inset-0 rounded-full bg-slate-950/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                                  <Camera className="w-4 h-4" />
                                </span>
                                {isBusy && (
                                  <span className="absolute inset-0 rounded-full bg-slate-950/60 flex items-center justify-center text-[10px] font-bold text-white">
                                    ...
                                  </span>
                                )}
                              </button>
                              {item.customImg && !isBusy && (
                                <button
                                  type="button"
                                  onClick={() => applyCategoryCirclePhoto(item.key, '')}
                                  title="Voltar para foto automática"
                                  className="absolute -top-0.5 right-2.5 w-4.5 h-4.5 rounded-full bg-slate-900 text-white hover:bg-rose-600 flex items-center justify-center shadow cursor-pointer"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              )}
                              {isEditingName ? (
                                <div className="w-full flex flex-col items-center gap-1">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingCatLabel}
                                    onChange={(e) => setEditingCatLabel(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault()
                                        saveCategoryCircleLabel(item.key, editingCatLabel)
                                      } else if (e.key === 'Escape') {
                                        setEditingCatKey(null)
                                      }
                                    }}
                                    className="w-full px-1.5 py-0.5 text-[10px] font-bold text-center rounded-md border border-rose-400 bg-white focus:outline-none"
                                  />
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={savingCatLabel}
                                      onClick={() =>
                                        saveCategoryCircleLabel(item.key, editingCatLabel)
                                      }
                                      className="p-0.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                                      title="Salvar nome"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingCatKey(null)}
                                      className="p-0.5 rounded bg-slate-200 text-slate-600 hover:bg-slate-300 cursor-pointer"
                                      title="Cancelar"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCatKey(item.key)
                                    setEditingCatLabel(item.label)
                                  }}
                                  title="Clique para editar o nome"
                                  className="group/lbl inline-flex items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600 hover:text-rose-600 text-center leading-tight w-full cursor-pointer"
                                >
                                  <span className="line-clamp-2">{item.label}</span>
                                  <Pencil className="w-2.5 h-2.5 shrink-0 opacity-40 group-hover/lbl:opacity-100" />
                                </button>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Faixa Promocional / Aviso no Topo */}
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-rose-600" />
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          Faixa de Aviso / Promoção no Topo
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Destaque cupons, frete grátis ou recados importantes logo abaixo da capa
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={themeForm.banner_enabled}
                      onClick={() =>
                        setThemeForm((t) => ({ ...t, banner_enabled: !t.banner_enabled }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                        themeForm.banner_enabled ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform mt-0.5 ${
                          themeForm.banner_enabled ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {themeForm.banner_enabled && (
                    <div className="space-y-2">
                      <input
                        value={themeForm.banner_text}
                        onChange={(e) =>
                          setThemeForm((t) => ({ ...t, banner_text: e.target.value }))
                        }
                        placeholder="Ex: 🔥 Frete grátis acima de R$ 50! Use o cupom FORTAL10"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-rose-400"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {activeCoupons.map((c) => {
                          const pct = (c.cupom_desconto / 100).toLocaleString('pt-BR', {
                            maximumFractionDigits: 1,
                          })
                          const text = `${pct}% OFF no seu pedido · Use o cupom ${c.cupom_codigo}`
                          return (
                            <button
                              key={`cupom-${c.cupom_id}`}
                              type="button"
                              onClick={() =>
                                setThemeForm((t) => ({ ...t, banner_text: text }))
                              }
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-[10px] font-extrabold text-emerald-800 transition cursor-pointer"
                            >
                              Cupom ativo: {pct}% OFF ({c.cupom_codigo})
                            </button>
                          )
                        })}
                        {[
                          'Frete grátis acima de R$ 50,00!',
                          'Combo Burger + Batata + Refri com preço especial hoje!',
                          'Peça pelo site e receba quentinho sem taxas de app!',
                        ].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setThemeForm((t) => ({ ...t, banner_text: preset }))
                            }
                            className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-[10px] font-bold text-slate-600 hover:text-rose-700 transition cursor-pointer"
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. Gestão dos Destaques da Casa (Ativar/Desativar + Modo Auto/Manual + Escolher Produtos) */}
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          Seção &ldquo;Destaques da Casa&rdquo;
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Ative ou desative o carrossel de destaque e escolha exatamente quais itens aparecem lá
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={themeForm.show_featured}
                      onClick={() =>
                        setThemeForm((t) => ({ ...t, show_featured: !t.show_featured }))
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
                        themeForm.show_featured ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform mt-0.5 ${
                          themeForm.show_featured ? 'translate-x-5.5' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {themeForm.show_featured && (
                    <div className="space-y-3 pt-2 border-t border-slate-200/70">
                      <div>
                        <label className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                          Título da Seção
                        </label>
                        <input
                          value={themeForm.featured_title}
                          onChange={(e) =>
                            setThemeForm((t) => ({ ...t, featured_title: e.target.value }))
                          }
                          placeholder="Ex: Destaques da Casa, Mais Pedidos, Sugestão do Chef..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 outline-none focus:border-rose-400"
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
                          <span className="font-bold text-slate-600">
                            Escolha quais produtos aparecem nesta seção (ou clique na ⭐ direto no Cardápio):
                          </span>
                          <span className="font-extrabold text-rose-600 tabular-nums">
                            {themeForm.featured_product_ids.length} ativo(s)
                          </span>
                        </div>
                        {products.filter((p) => p.prd_disponivel === 1).length === 0 ? (
                          <div className="p-3 rounded-xl bg-white border border-dashed border-slate-200 text-xs text-slate-500 text-center">
                            Cadastre produtos no Cardápio para escolher seus destaques.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                            {products
                              .filter((p) => p.prd_disponivel === 1)
                              .map((p) => {
                                const orderIdx = themeForm.featured_product_ids.indexOf(p.prd_id)
                                const picked = orderIdx !== -1
                                return (
                                  <button
                                    key={p.prd_id}
                                    type="button"
                                    onClick={() =>
                                      setThemeForm((t) => ({
                                        ...t,
                                        featured_mode: 'manual',
                                        featured_product_ids: picked
                                          ? t.featured_product_ids.filter((id) => id !== p.prd_id)
                                          : [...t.featured_product_ids, p.prd_id],
                                      }))
                                    }
                                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                                      picked
                                        ? 'border-rose-300 bg-rose-50/80 text-rose-900 font-extrabold'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 font-semibold'
                                    }`}
                                  >
                                    <span className="truncate">{p.prd_descr}</span>
                                    {picked ? (
                                      <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black shrink-0">
                                        {orderIdx === 0 ? '⭐ #1' : `#${orderIdx + 1}`}
                                      </span>
                                    ) : (
                                      <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                        + Ativar
                                      </span>
                                    )}
                                  </button>
                                )
                              })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* 5. Elementos Visíveis */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    Elementos da Vitrine
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { key: 'show_search' as const, label: 'Barra de busca' },
                      { key: 'show_address' as const, label: 'Endereço na capa' },
                      { key: 'show_coupons' as const, label: 'Vitrine de cupons' },
                      { key: 'show_whatsapp_btn' as const, label: 'Botão do WhatsApp' },
                    ].map((opt) => {
                      const active = themeForm[opt.key]
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() =>
                            setThemeForm((t) => ({ ...t, [opt.key]: !t[opt.key] }))
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                            active
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-slate-400'
                          }`}
                        >
                          <Check className={`w-3.5 h-3.5 ${active ? 'opacity-100' : 'opacity-30'}`} />
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                  {themeForm.show_whatsapp_btn && !cleanWhats && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      <span>
                        Cadastre o número do WhatsApp da loja para o botão aparecer no cardápio.
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('canais')}
                        className="shrink-0 font-bold underline cursor-pointer"
                      >
                        Informar número
                      </button>
                    </div>
                  )}
                </div>

                <SaveButton
                  onClick={() => saveThemeMut.mutate()}
                  loading={saveThemeMut.isPending}
                  label="Aplicar personalização"
                  hint="Atualiza a vitrine pública (/pedir) em tempo real"
                />
              </div>
                </>
              )}

              {/* Personalização da Tela de Status do Pedido */}
              {identidadeView === 'status' && (() => {
                const resolved = resolveStatusTheme(themeForm)
                const useBrand = themeForm.status_use_brand_color !== false
                const statusAccent = resolved.accent
                const statusSecondary = resolved.secondary
                const headerStyle = resolved.headerStyle
                const showLogo = resolved.showLogo

                return (
                  <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-9 h-9 rounded-xl text-white flex items-center justify-center shadow-xs"
                          style={{ background: resolved.headerStyle === 'minimal' ? statusAccent : resolved.headerBg }}
                        >
                          <PackageCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <h2 className="text-sm font-extrabold text-slate-900">
                            Personalização da Tela de Status do Pedido
                          </h2>
                          <p className="text-xs text-slate-500">
                            Escolha um estilo pronto ou monte suas próprias cores — sem degradê fixo
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 1. Estilos Prontos (1 clique) */}
                    <div className="space-y-2.5">
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                        Estilos Prontos (1 clique)
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {STATUS_PRESETS.map((preset) => {
                          const p1 =
                            preset.patch.status_use_brand_color === true
                              ? themeForm.primary_color
                              : preset.previewColors[0]
                          const p2 =
                            preset.patch.status_use_brand_color === true &&
                            preset.patch.status_header_style === 'minimal'
                              ? '#f1f5f9'
                              : preset.previewColors[1]
                          const isMatch =
                            (preset.patch.status_surface_mode || 'light') ===
                              (themeForm.status_surface_mode || 'light') &&
                            (preset.patch.status_header_style || 'gradient') === headerStyle &&
                            Boolean(preset.patch.status_use_brand_color) === useBrand &&
                            (preset.patch.status_use_brand_color ||
                              (preset.patch.status_accent_color || '').toLowerCase() ===
                                statusAccent.toLowerCase())
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                setThemeForm((t) => ({
                                  ...t,
                                  ...preset.patch,
                                }))
                              }
                              className={`group rounded-2xl border p-3 text-left transition cursor-pointer ${
                                isMatch
                                  ? 'border-slate-900 bg-slate-50 ring-1 ring-slate-900/10'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 mb-2">
                                <div
                                  className="h-6 w-14 rounded-lg border border-black/10 shadow-2xs"
                                  style={{
                                    background:
                                      preset.patch.status_header_style === 'minimal'
                                        ? '#ffffff'
                                        : `linear-gradient(120deg, ${p1}, ${p2})`,
                                  }}
                                />
                                {isMatch && (
                                  <span className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center">
                                    <Check className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                              <div className="text-xs font-extrabold text-slate-900">
                                {preset.name}
                              </div>
                              <div className="text-[10.5px] text-slate-500 leading-snug mt-0.5">
                                {preset.desc}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* 2. Cores Principais e Secundária (sempre visíveis) */}
                    <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-4">
                      <div className="space-y-2">
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Cor Principal dos Status
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setThemeForm((t) => ({
                                ...t,
                                status_use_brand_color: true,
                                status_secondary_color: '',
                              }))
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                              useBrand
                                ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                              style={{ backgroundColor: themeForm.primary_color }}
                            />
                            Cor da Loja
                          </button>

                          {[
                            { hex: '#bd1826', name: 'Carmim' },
                            { hex: '#18181b', name: 'Preto' },
                            { hex: '#059669', name: 'Esmeralda' },
                            { hex: '#2563eb', name: 'Azul' },
                            { hex: '#7c3aed', name: 'Roxo' },
                            { hex: '#db2777', name: 'Rosa' },
                            { hex: '#d97706', name: 'Dourado' },
                          ].map((sw) => {
                            const active =
                              !useBrand &&
                              statusAccent.toLowerCase() === sw.hex.toLowerCase()
                            return (
                              <button
                                key={sw.hex}
                                type="button"
                                onClick={() =>
                                  setThemeForm((t) => ({
                                    ...t,
                                    status_use_brand_color: false,
                                    status_accent_color: sw.hex,
                                    status_secondary_color: '',
                                  }))
                                }
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                                  active
                                    ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                <span
                                  className="w-3.5 h-3.5 rounded-full border border-white/40 shrink-0"
                                  style={{ backgroundColor: sw.hex }}
                                />
                                {sw.name}
                              </button>
                            )
                          })}

                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-dashed border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer">
                            <input
                              type="color"
                              value={statusAccent}
                              onChange={(e) =>
                                setThemeForm((t) => ({
                                  ...t,
                                  status_use_brand_color: false,
                                  status_accent_color: e.target.value,
                                  status_secondary_color: '',
                                }))
                              }
                              className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                            />
                            Escolher cor
                          </label>
                        </div>
                      </div>

                      {/* 2ª Cor do Degradê (quando Estilo do Topo = Degradê) */}
                      {headerStyle === 'gradient' && (
                        <div className="pt-3 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                              2ª Cor do Degradê
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Por padrão gera um tom escuro da mesma cor (sem laranja fixo)
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {themeForm.status_secondary_color && (
                              <button
                                type="button"
                                onClick={() =>
                                  setThemeForm((t) => ({ ...t, status_secondary_color: '' }))
                                }
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-bold text-slate-600 cursor-pointer"
                              >
                                Automático
                              </button>
                            )}
                            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer">
                              <input
                                type="color"
                                value={statusSecondary}
                                onChange={(e) =>
                                  setThemeForm((t) => ({
                                    ...t,
                                    status_secondary_color: e.target.value,
                                  }))
                                }
                                className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                              />
                              {themeForm.status_secondary_color ? 'Personalizada' : 'Tom harmônico'}
                            </label>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 3. Controles Visuais */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* Aparência Claro / Escuro */}
                      <div className="space-y-2">
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Fundo da Tela de Status
                        </label>
                        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                          <button
                            type="button"
                            onClick={() =>
                              setThemeForm((t) => ({ ...t, status_surface_mode: 'light' }))
                            }
                            className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              (themeForm.status_surface_mode || 'light') === 'light'
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            <Sun className="w-3.5 h-3.5 text-amber-500" />
                            Claro
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setThemeForm((t) => ({ ...t, status_surface_mode: 'dark' }))
                            }
                            className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              themeForm.status_surface_mode === 'dark'
                                ? 'bg-slate-900 text-white shadow-xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            <Moon className="w-3.5 h-3.5 text-indigo-400" />
                            Escuro
                          </button>
                        </div>
                      </div>

                      {/* Estilo do Cabeçalho */}
                      <div className="space-y-2">
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Estilo do Topo
                        </label>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
                          {(
                            [
                              { id: 'gradient', label: 'Degradê' },
                              { id: 'solid', label: 'Sólido' },
                              { id: 'minimal', label: 'Clean' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setThemeForm((t) => ({ ...t, status_header_style: opt.id }))
                              }
                              className={`py-2 px-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                                headerStyle === opt.id
                                  ? 'bg-white text-slate-900 shadow-xs'
                                  : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Exibir Logo */}
                      <div className="space-y-2">
                        <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                          Logo no Acompanhamento
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setThemeForm((t) => ({
                              ...t,
                              status_show_logo: !(t.status_show_logo !== false),
                            }))
                          }
                          className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold inline-flex items-center justify-between transition cursor-pointer ${
                            showLogo
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-slate-200 bg-white text-slate-500'
                          }`}
                        >
                          <span>Exibir logo da loja</span>
                          <Check className={`w-4 h-4 ${showLogo ? 'opacity-100' : 'opacity-25'}`} />
                        </button>
                      </div>
                    </div>

                    {/* Textos & Mensagens Personalizadas */}
                    <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-3">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          Saudação e Mensagens das Etapas (opcional)
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Use <code className="px-1 py-0.5 rounded bg-white border border-slate-200 font-bold text-slate-700">{'{nome}'}</code> para puxar o primeiro nome do cliente. Campos em branco usam o texto padrão.
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="md:col-span-2">
                          <label className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                            Saudação no Topo
                          </label>
                          <input
                            value={themeForm.status_greeting ?? 'Olá, {nome}!'}
                            onChange={(e) =>
                              setThemeForm((t) => ({ ...t, status_greeting: e.target.value }))
                            }
                            placeholder="Ex: Olá, {nome}! ou Obrigado pelo pedido, {nome}!"
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 outline-none focus:border-rose-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                            1. Pedido Recebido
                          </label>
                          <input
                            value={themeForm.status_msg_pending || ''}
                            onChange={(e) =>
                              setThemeForm((t) => ({ ...t, status_msg_pending: e.target.value }))
                            }
                            placeholder="Padrão: Recebemos seu pedido! Aguardando confirmação."
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-rose-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                            2. Em Preparo
                          </label>
                          <input
                            value={themeForm.status_msg_preparing || ''}
                            onChange={(e) =>
                              setThemeForm((t) => ({ ...t, status_msg_preparing: e.target.value }))
                            }
                            placeholder="Padrão: Sua comida está sendo preparada com carinho!"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-rose-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                            3. Saiu para Entrega / Retirada
                          </label>
                          <input
                            value={themeForm.status_msg_delivery || ''}
                            onChange={(e) =>
                              setThemeForm((t) => ({ ...t, status_msg_delivery: e.target.value }))
                            }
                            placeholder="Padrão: O entregador já saiu com seu pedido!"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-rose-400"
                          />
                        </div>

                        <div>
                          <label className="block text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                            4. Pedido Entregue / Finalizado
                          </label>
                          <input
                            value={themeForm.status_msg_finished || ''}
                            onChange={(e) =>
                              setThemeForm((t) => ({ ...t, status_msg_finished: e.target.value }))
                            }
                            placeholder="Padrão: Pedido entregue! Obrigado pela preferência!"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 outline-none focus:border-rose-400"
                          />
                        </div>
                      </div>
                    </div>

                    <SaveButton
                      onClick={() => saveThemeMut.mutate()}
                      loading={saveThemeMut.isPending}
                      label="Salvar tela de status"
                      hint="Aplica imediatamente na página de acompanhamento (/pedido)"
                    />
                  </div>
                )
              })()}
            </div>
          )}

          {/* TAB 2: LOCALIZAÇÃO & MAPA */}
          {activeTab === 'localizacao' && (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      Endereço & Ponto de Saída
                    </h2>
                    <p className="text-xs text-slate-500">
                      Usado no rodapé da vitrine e no cálculo de frete por distância
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={useBrowserGps}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5 text-emerald-600" />
                      Usar GPS
                    </button>
                    <button
                      type="button"
                      disabled={locatingMap}
                      onClick={locateAddressOnMap}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
                    >
                      <Crosshair className="w-3.5 h-3.5" />
                      {locatingMap ? 'Buscando...' : 'Posicionar no Mapa'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      CEP {cepLoading && <span className="text-rose-500">(buscando...)</span>}
                    </label>
                    <div className="relative">
                      <input
                        value={form.cep || ''}
                        onChange={(e) => {
                          const masked = maskCEP(e.target.value)
                          setForm((p) => ({ ...p, cep: masked }))
                          if (masked.replace(/\D/g, '').length === 8) handleCepLookup(masked)
                        }}
                        placeholder="60000-000"
                        className="w-full px-3.5 pr-9 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm font-mono transition"
                      />
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="md:col-span-6">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Logradouro
                    </label>
                    <input
                      value={form.endereco || ''}
                      onChange={(e) => setForm((p) => ({ ...p, endereco: e.target.value }))}
                      placeholder="Av. Beira Mar"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Número
                    </label>
                    <input
                      value={form.numero || ''}
                      onChange={(e) => setForm((p) => ({ ...p, numero: e.target.value }))}
                      placeholder="1500"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Bairro
                    </label>
                    <input
                      value={form.bairro || ''}
                      onChange={(e) => setForm((p) => ({ ...p, bairro: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Cidade
                    </label>
                    <input
                      value={form.cidade || ''}
                      onChange={(e) => setForm((p) => ({ ...p, cidade: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      UF
                    </label>
                    <input
                      maxLength={2}
                      value={form.estado || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, estado: e.target.value.toUpperCase() }))
                      }
                      className="w-full px-2 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm font-bold text-center uppercase"
                    />
                  </div>
                </div>
              </div>

              {/* Full-width interactive Leaflet Map */}
              <div className="border-t border-slate-100">
                <div ref={mapContainerRef} className="h-[310px] w-full z-0" />
                <div className="px-6 py-3 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>Arraste o pino ou clique no mapa para ajustar o ponto exato da loja.</span>
                  <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 font-mono text-[11px] font-bold text-slate-700">
                    {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: CANAIS & DIVULGAÇÃO */}
          {activeTab === 'canais' && (
            <div className="space-y-5">
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2 font-extrabold text-slate-900 text-sm">
                    <Phone className="w-4 h-4 text-rose-500" />
                    Atendimento ao Cliente
                  </div>
                  {cleanWhats && (
                    <a
                      href={`https://wa.me/55${cleanWhats}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white text-xs font-bold transition"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      Testar WhatsApp
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      WhatsApp Principal
                    </label>
                    <input
                      value={form.whatsapp || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, whatsapp: maskPhone(e.target.value) }))
                      }
                      placeholder="(85) 99999-9999"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Telefone Fixo
                    </label>
                    <input
                      value={form.contato_1 || ''}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, contato_1: maskPhone(e.target.value) }))
                      }
                      placeholder="(85) 3333-4444"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      E-mail de Contato
                    </label>
                    <input
                      type="email"
                      value={form.email || ''}
                      onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="contato@sualoja.com.br"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                  </div>
                </div>

                {/* Toggle direto do Botão do WhatsApp no Cardápio */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                      Exibir botão flutuante do WhatsApp no cardápio
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Mostra o ícone verde do WhatsApp no canto do cardápio para o cliente chamar sua loja.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setThemeForm((prev) => ({
                        ...prev,
                        show_whatsapp_btn: !prev.show_whatsapp_btn,
                      }))
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                      themeForm.show_whatsapp_btn ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        themeForm.show_whatsapp_btn ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                {serverTheme &&
                  themeForm.show_whatsapp_btn !== serverTheme.show_whatsapp_btn && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                      <span>Alteração pendente — clique para publicar no cardápio.</span>
                      <button
                        type="button"
                        disabled={saveThemeMut.isPending}
                        onClick={() => saveThemeMut.mutate()}
                        className="shrink-0 px-3 py-1 rounded-lg bg-slate-900 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        {saveThemeMut.isPending ? 'Aplicando...' : 'Aplicar personalização'}
                      </button>
                    </div>
                  )}
              </div>

              {/* Instant Marketing & Sharing Kit */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6">
                <div className="flex flex-col md:flex-row items-center gap-6">
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 shrink-0">
                    <img
                      src={qrImageUrl}
                      alt="QR Code do Cardápio"
                      className="w-36 h-36 rounded-xl"
                    />
                  </div>
                  <div className="flex-1 space-y-3 text-center md:text-left">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 text-[11px] font-extrabold">
                      <Globe className="w-3 h-3" /> Kit de Divulgação Direta
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      Seu link direto sem comissões
                    </h3>
                    <div className="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 break-all">
                      {publicStoreUrl}
                    </div>
                    <div className="flex flex-wrap items-center justify-center md:justify-start gap-2 pt-1">
                      <button
                        type="button"
                        onClick={copyStoreLink}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" /> Copiar Link
                      </button>
                      <button
                        type="button"
                        onClick={shareOnWhatsApp}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> Divulgar no WhatsApp
                      </button>
                      <button
                        type="button"
                        onClick={printQrPoster}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Imprimir Placa QR
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Link Exclusivo do Totem de Autoatendimento */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-extrabold mb-1.5">
                      <Smartphone className="w-3 h-3" /> Totem de Autoatendimento (Isolado)
                    </div>
                    <h3 className="text-base font-extrabold text-slate-900">
                      Link exclusivo para instalar no Totem da loja
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Abra este link no navegador do totem (sem login do painel). O cliente só consegue fazer pedidos — sem acesso ao sistema da loja.
                    </p>
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 break-all">
                  {publicTotemUrl}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(publicTotemUrl).catch(() => {})
                      showToast('Link do Totem copiado!')
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copiar Link do Totem
                  </button>
                  <a
                    href={publicTotemUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Abrir Totem em Nova Aba
                  </a>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: ACESSO & SEGURANÇA */}
          {activeTab === 'seguranca' && (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
              <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Credenciais do Painel Administrativo
                  </h2>
                  <p className="text-xs text-slate-500">
                    Deixe a nova senha em branco se não quiser alterá-la agora.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Usuário de Login
                  </label>
                  <input
                    value={novoUsername}
                    onChange={(e) => {
                      setAuthError('')
                      setNovoUsername(e.target.value.replace(/\s+/g, ''))
                    }}
                    placeholder="Ex: minha_loja"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-slate-900 text-sm font-bold transition"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Mínimo 3 caracteres, sem espaços. Use este usuário no próximo login.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Nova Senha
                  </label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={novaSenha}
                      onChange={(e) => setNovaSenha(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full px-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPass ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                  </div>
                  {novaSenha && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${pwStrength.color}`}
                          style={{ width: `${pwStrength.pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-bold text-slate-500">
                        {pwStrength.label}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {authError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                  {authError}
                </div>
              )}

              <SaveButton
                onClick={() => saveMut.mutate()}
                loading={saveMut.isPending}
                label="Salvar acesso"
                hint="Atualiza seu usuário e senha imediatamente no banco"
              />
            </div>
          )}

          {/* TAB 5: BRINDES PROMOCIONAIS */}
          {activeTab === 'brindes' && <GiftsManagerPanel />}

          {/* TAB 6: AVALIAÇÕES DOS CLIENTES */}
          {activeTab === 'avaliacoes' && <ReviewsManagerPanel />}
        </div>

        {/* RIGHT STICKY COLUMN: Live Interactive Mobile Storefront / Status Preview */}
        <div className="xl:col-span-4 xl:sticky xl:top-20">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <Smartphone className="w-4 h-4 text-rose-600" />
                {identidadeView === 'status' && activeTab === 'identidade'
                  ? 'Prévia da Tela de Status'
                  : 'Prévia ao Vivo no Celular'}
              </div>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('identidade')
                    setIdentidadeView('vitrine')
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                    identidadeView === 'vitrine'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Vitrine
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('identidade')
                    setIdentidadeView('status')
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold transition cursor-pointer ${
                    identidadeView === 'status'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Status
                </button>
              </div>
            </div>

            {identidadeView === 'status' && activeTab === 'identidade' ? (
              (() => {
                const resolved = resolveStatusTheme(themeForm)
                const statusAccent = resolved.accent
                const statusDark = resolved.isDark
                const headerStyle = resolved.headerStyle
                const showLogo = resolved.showLogo
                const greetingPreview = resolved.greeting.replace(/\{nome\}/gi, 'Davi')
                const previewMeta = [
                  {
                    step: 1 as const,
                    badge: 'NOVO PEDIDO',
                    label: 'Pedido',
                    msg:
                      themeForm.status_msg_pending?.trim() ||
                      'Recebemos seu pedido! Aguardando confirmação da cozinha.',
                  },
                  {
                    step: 2 as const,
                    badge: 'ACEITO',
                    label: 'Aceito',
                    msg: 'Pedido confirmado! Logo começaremos o preparo.',
                  },
                  {
                    step: 3 as const,
                    badge: 'EM PREPARO',
                    label: 'Preparo',
                    msg:
                      themeForm.status_msg_preparing?.trim() ||
                      'Sua comida está sendo preparada com carinho!',
                  },
                  {
                    step: 4 as const,
                    badge: 'SAIU P/ ENTREGA',
                    label: 'Entrega',
                    msg:
                      themeForm.status_msg_delivery?.trim() ||
                      'O entregador já saiu com seu pedido! Prepare-se para receber.',
                  },
                  {
                    step: 5 as const,
                    badge: 'ENTREGUE',
                    label: 'Entregue',
                    msg:
                      themeForm.status_msg_finished?.trim() ||
                      'Pedido entregue! Obrigado pela preferência e bom apetite!',
                  },
                ]
                const activeMeta =
                  previewMeta.find((m) => m.step === statusPreviewStep) || previewMeta[2]
                const isPrevFinished = statusPreviewStep === 5
                const prevRank = Math.min(4, statusPreviewStep)

                return (
                  <div className="space-y-3">
                    {/* Seletor de etapa simulada */}
                    <div className="flex flex-wrap justify-center gap-1">
                      {previewMeta.map((m) => (
                        <button
                          key={m.step}
                          type="button"
                          onClick={() => setStatusPreviewStep(m.step)}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold transition cursor-pointer ${
                            statusPreviewStep === m.step
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Moldura do celular com a tela de status */}
                    <div className="mx-auto w-full max-w-[300px] rounded-[2.2rem] bg-slate-950 p-2.5 shadow-xl border border-slate-800">
                      <div className="w-20 h-1.5 rounded-full bg-slate-800 mx-auto mb-2" />
                      <div
                        className={`rounded-[1.6rem] overflow-hidden min-h-[470px] flex flex-col transition-colors ${
                          statusDark ? 'bg-slate-950 text-white' : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        {/* Topo */}
                        <div
                          className="px-3.5 pt-3 pb-10 relative overflow-hidden"
                          style={{
                            background: resolved.headerBg,
                            borderBottom:
                              headerStyle === 'minimal'
                                ? statusDark
                                  ? '1px solid rgba(255,255,255,0.08)'
                                  : '1px solid #e2e8f0'
                                : undefined,
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9.5px] font-bold ${
                                headerStyle === 'minimal'
                                  ? statusDark
                                    ? 'bg-white/10 text-slate-200'
                                    : 'bg-slate-100 text-slate-700'
                                  : 'bg-black/20 text-white'
                              }`}
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              Tempo real
                            </span>
                            {showLogo && data?.logo && (
                              <img
                                src={data.logo}
                                alt={data.nome}
                                className="w-7 h-7 rounded-full object-cover ring-2 ring-white/80 shadow-xs bg-white"
                              />
                            )}
                          </div>
                        </div>

                        {/* Conteúdo da tela de status */}
                        <div className="px-3 pb-3 -mt-6 relative z-10 space-y-2.5 flex-1">
                          {/* Card 1: Status */}
                          <div
                            className={`rounded-2xl border p-3.5 shadow-sm ${
                              statusDark
                                ? 'bg-slate-900 border-slate-800'
                                : 'bg-white border-slate-200/80'
                            }`}
                          >
                            <div className="text-center">
                              <span
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[9.5px] font-extrabold uppercase tracking-wider border"
                                style={
                                  isPrevFinished
                                    ? {
                                        backgroundColor: statusDark
                                          ? 'rgba(16,185,129,0.18)'
                                          : '#ecfdf5',
                                        color: statusDark ? '#6ee7b7' : '#047857',
                                        borderColor: statusDark
                                          ? 'rgba(16,185,129,0.35)'
                                          : '#a7f3d0',
                                      }
                                    : {
                                        backgroundColor: statusDark
                                          ? `${statusAccent}28`
                                          : `${statusAccent}16`,
                                        color: statusDark ? '#ffffff' : statusAccent,
                                        borderColor: `${statusAccent}44`,
                                      }
                                }
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{
                                    backgroundColor: isPrevFinished ? '#10b981' : statusAccent,
                                  }}
                                />
                                {activeMeta.badge}
                              </span>
                              <div className="text-base font-extrabold mt-2 tracking-tight">
                                {greetingPreview}
                              </div>
                              <div
                                className={`text-[10px] font-medium ${
                                  statusDark ? 'text-slate-400' : 'text-slate-500'
                                }`}
                              >
                                Pedido <strong className={statusDark ? 'text-white' : 'text-slate-900'}>#42</strong> · Hoje às 19:30
                              </div>
                            </div>

                            <div
                              className="mt-2.5 rounded-xl border px-2.5 py-2 text-[11px] font-semibold flex items-center gap-2"
                              style={
                                isPrevFinished
                                  ? {
                                      backgroundColor: statusDark
                                        ? 'rgba(16,185,129,0.12)'
                                        : '#ecfdf5',
                                      borderColor: statusDark
                                        ? 'rgba(16,185,129,0.3)'
                                        : '#a7f3d0',
                                      color: statusDark ? '#a7f3d0' : '#065f46',
                                    }
                                  : {
                                      backgroundColor: statusDark
                                        ? 'rgba(255,255,255,0.04)'
                                        : `${statusAccent}0e`,
                                      borderColor: `${statusAccent}33`,
                                      color: statusDark ? '#e2e8f0' : '#1e293b',
                                    }
                              }
                            >
                              <div
                                className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0 text-white"
                                style={{
                                  backgroundColor: isPrevFinished ? '#10b981' : statusAccent,
                                }}
                              >
                                {isPrevFinished ? (
                                  <Check className="w-3 h-3" />
                                ) : statusPreviewStep === 4 ? (
                                  <Bike className="w-3 h-3" />
                                ) : statusPreviewStep === 3 ? (
                                  <ChefHat className="w-3 h-3" />
                                ) : (
                                  <FileText className="w-3 h-3" />
                                )}
                              </div>
                              <span className="leading-snug">{activeMeta.msg}</span>
                            </div>

                            {/* Linha do tempo */}
                            <div className="mt-3.5 relative px-1">
                              <div
                                className={`absolute top-3.5 left-[12.5%] right-[12.5%] h-0.5 rounded-full ${
                                  statusDark ? 'bg-slate-800' : 'bg-slate-200'
                                }`}
                              >
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${((prevRank - 1) / 3) * 100}%`,
                                    background: isPrevFinished ? '#10b981' : resolved.progressBg,
                                  }}
                                />
                              </div>
                              <div className="relative grid grid-cols-4 gap-0.5 text-center">
                                {[
                                  { id: 1, label: 'PEDIDO', Icon: FileText },
                                  { id: 2, label: 'ACEITO', Icon: Check },
                                  { id: 3, label: 'PREPARO', Icon: ChefHat },
                                  { id: 4, label: 'ENTREGA', Icon: Bike },
                                ].map(({ id, label, Icon }) => {
                                  const reached = prevRank >= id
                                  const isCur = prevRank === id && !isPrevFinished
                                  const done = reached && !isCur
                                  return (
                                    <div key={id} className="flex flex-col items-center">
                                      <div
                                        className="w-7 h-7 rounded-full flex items-center justify-center border-2 transition"
                                        style={
                                          isCur
                                            ? {
                                                backgroundColor: statusDark ? '#0f172a' : '#ffffff',
                                                borderColor: statusAccent,
                                                color: statusAccent,
                                              }
                                            : done
                                              ? {
                                                  backgroundColor: isPrevFinished
                                                    ? '#10b981'
                                                    : statusAccent,
                                                  borderColor: isPrevFinished
                                                    ? '#10b981'
                                                    : statusAccent,
                                                  color: '#ffffff',
                                                }
                                              : {
                                                  backgroundColor: statusDark
                                                    ? '#0f172a'
                                                    : '#ffffff',
                                                  borderColor: statusDark ? '#334155' : '#e2e8f0',
                                                  color: '#94a3b8',
                                                }
                                        }
                                      >
                                        {done ? (
                                          <Check className="w-3 h-3" />
                                        ) : (
                                          <Icon className="w-3 h-3" />
                                        )}
                                      </div>
                                      <span
                                        className={`mt-1 text-[8px] font-extrabold ${
                                          reached
                                            ? statusDark
                                              ? 'text-white'
                                              : 'text-slate-800'
                                            : 'text-slate-400'
                                        }`}
                                      >
                                        {label}
                                      </span>
                                    </div>
                                  )
                                })}
                              </div>
                            </div>
                          </div>

                          {/* Card 2 simulado: Resumo do pedido */}
                          <div
                            className={`rounded-2xl border p-3 space-y-2 ${
                              statusDark
                                ? 'bg-slate-900 border-slate-800'
                                : 'bg-white border-slate-200/80'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold">
                              <span className="truncate">{form.nome || 'Sua Loja'}</span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[9.5px] ${
                                  statusDark
                                    ? 'bg-slate-800 text-slate-300'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                PIX
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold">
                                <span
                                  className="inline-block px-1.5 py-0.5 rounded text-[10px] font-extrabold mr-1.5"
                                  style={{
                                    backgroundColor: statusDark
                                      ? `${statusAccent}28`
                                      : `${statusAccent}16`,
                                    color: statusDark ? '#ffffff' : statusAccent,
                                  }}
                                >
                                  1x
                                </span>
                                Combinado Especial
                              </span>
                              <span className="font-extrabold tabular-nums">R$ 50,00</span>
                            </div>
                            <div
                              className={`pt-2 border-t flex items-center justify-between text-xs font-black ${
                                statusDark ? 'border-slate-800' : 'border-slate-100'
                              }`}
                            >
                              <span>Total</span>
                              <span className="tabular-nums">R$ 55,00</span>
                            </div>
                          </div>

                          {/* Botão WhatsApp simulado */}
                          <div className="py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 text-white text-[11px] font-extrabold text-center shadow-sm">
                            Chamar Estabelecimento
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })()
            ) : (
              /* Simulador unificado — 100% idêntico ao Simulador do Cardápio */
              <CatalogPhonePreview
                storeName={form.nome || 'Minha Empresa'}
                storeSigla={data?.sigla}
                storeLogo={data?.logo}
                storeBkg={data?.bkg}
                storeBio={form.desc_landpage}
                storeAddress={[form.endereco, form.numero, form.bairro]
                  .filter(Boolean)
                  .join(', ')}
                categories={categories}
                products={products}
                addons={addons}
                groups={groups}
                combos={combos}
                coupons={activeCoupons}
                theme={themeForm}
              />
            )}
          </div>
        </div>
      </div>

      {/* Floating Dirty-State Save Bar */}
      {hasUnsavedChanges && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-xl bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="text-xs font-bold truncate">
              Você tem alterações não salvas na sua loja
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setForm(initialForm)
                setNovaSenha('')
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Descartar
            </button>
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => saveMut.mutate()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              {saveMut.isPending ? 'Salvando...' : 'Salvar agora'}
            </button>
          </div>
        </div>
      )}

      {/* QR Code Modal */}
      {qrModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-3xl shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div className="font-extrabold text-slate-900 flex items-center gap-2">
                <QrCode className="w-4 h-4 text-rose-600" />
                QR Code da Vitrine
              </div>
              <button
                type="button"
                onClick={() => setQrModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 text-center space-y-4">
              <div className="inline-block p-3 rounded-2xl bg-slate-50 border border-slate-200">
                <img src={qrImageUrl} alt="QR Code" className="w-52 h-52 rounded-xl" />
              </div>
              <div>
                <div className="font-extrabold text-slate-900">{form.nome}</div>
                <div className="text-[11px] font-mono text-slate-500 mt-1 break-all">
                  {publicStoreUrl}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={copyStoreLink}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Copiar Link
                </button>
                <button
                  type="button"
                  onClick={printQrPoster}
                  className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimir Placa
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
