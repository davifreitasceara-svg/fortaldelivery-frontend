import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  FolderPlus,
  GripVertical,
  Image as ImageIcon,
  Layers,
  Package,
  Pencil,
  Percent,
  Plus,
  Power,
  Search,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  Addon,
  AddonGroup,
  apiFetch,
  Category,
  Combo,
  DEFAULT_STOREFRONT_THEME,
  getStoredUser,
  Product,
  StorefrontTheme,
  Subcategory,
} from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'
import { getSegmentConfig, parseSegments, SEGMENT_CONFIGS } from '../lib/segmentConfig'
import { normalizeSingleOptions, sortAndDedupeSizeVariants } from '../lib/drinkUtils'
import { CatalogSimulator } from '../components/CatalogSimulator'
import { BatchPriceModal } from '../components/BatchPriceModal'
import { CombosPanel } from '../components/CombosPanel'

const CATEGORY_EMOJIS = [
  '🍔', '🍟', '🍕', '🍣', '🍱', '🍙', '🍧', '🍨',
  '🍦', '🍛', '🥩', '🥗', '🥤', '🍺', '🧃', '☕',
  '🍰', '🍩', '🍪', '🔥', '⭐', '🎁', '🎉', '💥',
  '👑', '❤️', '🌮', '🌭',
]

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}

function maskMoneyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  const cents = Number(digits)
  return (cents / 100)
    .toFixed(2)
    .replace('.', ',')
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function resolveImgUrl(img: string | null | undefined): string | null {
  if (!img || !img.trim()) return null
  if (img.startsWith('http://') || img.startsWith('https://') || img.startsWith('/')) {
    return img
  }
  return `/uploads/${img}`
}

export function MenuManager() {
  const qc = useQueryClient()
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)
  const notify = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type })
    if (type === 'ok' && typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('fortal-live-sync')
      ch.postMessage({ type: 'storefront-updated' })
      ch.close()
    }
  }

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2800)
    return () => clearTimeout(t)
  }, [toast])

  // ==================== QUERIES ====================
  const { data: products = [], isLoading } = useQuery({
    queryKey: ['admin-products'],
    queryFn: () => apiFetch<Product[]>('/api/admin/products'),
  })
  const { data: categories = [] } = useQuery({
    queryKey: ['admin-categories'],
    queryFn: () => apiFetch<Category[]>('/api/admin/categories'),
  })
  const { data: subcategories = [] } = useQuery({
    queryKey: ['admin-subcategories'],
    queryFn: () => apiFetch<Subcategory[]>('/api/admin/subcategories'),
  })
  const { data: addons = [] } = useQuery({
    queryKey: ['admin-addons'],
    queryFn: () => apiFetch<Addon[]>('/api/admin/addons'),
  })
  const { data: groups = [] } = useQuery({
    queryKey: ['admin-groups'],
    queryFn: () => apiFetch<AddonGroup[]>('/api/admin/groups'),
  })
  const { data: combos = [] } = useQuery({
    queryKey: ['admin-combos'],
    queryFn: () => apiFetch<Combo[]>('/api/admin/combos'),
  })
  const { data: company } = useQuery({
    queryKey: ['admin-company'],
    queryFn: () => apiFetch<{ segmento?: string | null }>('/api/admin/company'),
  })
  const { data: companyTheme } = useQuery({
    queryKey: ['admin-company-theme'],
    queryFn: () => apiFetch<StorefrontTheme>('/api/admin/company/theme'),
  })
  const featuredIds = companyTheme?.featured_product_ids || []
  const storeSegment = (company?.segmento || 'misto').toLowerCase()
  const selectedSegments = useMemo(() => parseSegments(storeSegment), [storeSegment])
  const isMistoOnly = selectedSegments.length === 1 && selectedSegments[0] === 'misto'

  // ==================== VISUAL BUILDER STATE ====================
  const [selectedCatId, setSelectedCatId] = useState<number | 'all' | 'combos' | 'promos'>('all')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused'>('all')
  const [simulatorOpen, setSimulatorOpen] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [batchPriceOpen, setBatchPriceOpen] = useState(false)
  const [draggingPrdId, setDraggingPrdId] = useState<number | null>(null)
  const [dragOverCatId, setDragOverCatId] = useState<number | null>(null)

  // Inline Category Creation / Edit
  const [newCatOpen, setNewCatOpen] = useState(false)
  const [newCatName, setNewCatName] = useState('')
  const [newCatDisplayMode, setNewCatDisplayMode] = useState<'default' | 'carousel'>('default')
  const [newCatIsCombo, setNewCatIsCombo] = useState(false)
  const [newCatOnlyAddon, setNewCatOnlyAddon] = useState(false)
  const [newCatEmoji, setNewCatEmoji] = useState('')
  const [newCatImg, setNewCatImg] = useState('')
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false)
  const [editingCatId, setEditingCatId] = useState<number | null>(null)
  const [editingCatName, setEditingCatName] = useState('')

  // Inline Price Edit on Product Row
  const [inlinePriceId, setInlinePriceId] = useState<number | null>(null)
  const [inlinePriceVal, setInlinePriceVal] = useState('')

  // ==================== PRODUCT SLIDE-OVER DRAWER ====================
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerTab, setDrawerTab] = useState<'geral' | 'complementos' | 'avancado'>('geral')
  const [editingPrd, setEditingPrd] = useState<Product | null>(null)

  const [prdDescr, setPrdDescr] = useState('')
  const [prdCodigo, setPrdCodigo] = useState('')
  const [prdObs, setPrdObs] = useState('')
  const [prdPreco, setPrdPreco] = useState('')
  const [prdPromoActive, setPrdPromoActive] = useState(false)
  const [prdPromoPreco, setPrdPromoPreco] = useState('')
  const [prdApartir, setPrdApartir] = useState(false)
  const [prdCat, setPrdCat] = useState<number>(0)
  const [prdSub, setPrdSub] = useState<number>(0)
  const [prdImg, setPrdImg] = useState('')
  const [prdShowImg, setPrdShowImg] = useState(true)
  const [prdDisponivel, setPrdDisponivel] = useState(true)
  const [prdOnlyAddon, setPrdOnlyAddon] = useState(false)
  const [prdIfoodId, setPrdIfoodId] = useState('')
  const [prdAlteraPeso, setPrdAlteraPeso] = useState(false)
  const [prdPeso, setPrdPeso] = useState('0')
  const [prdAddonIds, setPrdAddonIds] = useState<number[]>([])
  const [prdGroupIds, setPrdGroupIds] = useState<number[]>([])
  const [prdTipo, setPrdTipo] = useState<string>('padrao')
  const [prdMaxSabores, setPrdMaxSabores] = useState<number>(1)
  const [prdRegraSabores, setPrdRegraSabores] = useState<'maior' | 'media'>('maior')
  const [prdQtdStep, setPrdQtdStep] = useState<number>(1)
  const [prdQtdMin, setPrdQtdMin] = useState<number>(1)
  const [prdUnidadeLabel, setPrdUnidadeLabel] = useState<string>('')
  const [prdExigePontoCarne, setPrdExigePontoCarne] = useState<boolean>(false)
  const [prdQuickOptions, setPrdQuickOptions] = useState<string>('')
  const [prdSingleOptions, setPrdSingleOptions] = useState<string>('')
  const [prdMaxQuickOptions, setPrdMaxQuickOptions] = useState<number>(0)
  const [prdSizePrices, setPrdSizePrices] = useState<Record<string, string>>({})
  const [showTypePicker, setShowTypePicker] = useState<boolean>(false)
  const [showAllProductTypes, setShowAllProductTypes] = useState<boolean>(false)
  const [uploadingImg, setUploadingImg] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Quick Addon / Group creation directly inside the Product Drawer!
  const [quickAddonName, setQuickAddonName] = useState('')
  const [quickAddonPrice, setQuickAddonPrice] = useState('')
  const [quickGroupTitle, setQuickGroupTitle] = useState('')
  const [quickGroupMin, setQuickGroupMin] = useState('0')
  const [quickSubName, setQuickSubName] = useState('')

  // Global Complements Library Drawer (optional management)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [libraryTab, setLibraryTab] = useState<'addons' | 'groups'>('addons')
  const [editingGroupForAddons, setEditingGroupForAddons] = useState<AddonGroup | null>(null)

  // Modal: Adicionar produto já existente à categoria selecionada
  const [addExistingOpen, setAddExistingOpen] = useState(false)
  const [addExistingSearch, setAddExistingSearch] = useState('')
  const [addExistingIds, setAddExistingIds] = useState<number[]>([])
  const [addExistingMode, setAddExistingMode] = useState<'move' | 'copy'>('move')

  // ==================== MUTATIONS ====================
  const getDefaultItemsForSweetCategory = (
    catName: string,
  ): Array<{ nome: string; preco_cents: number }> => {
    const t = catName.toLowerCase()
    if (/(base|creme|cupua)/.test(t)) {
      return [
        { nome: 'Açaí Tradicional', preco_cents: 0 },
        { nome: 'Açaí Zero Açúcar', preco_cents: 0 },
        { nome: 'Cupuaçu', preco_cents: 0 },
        { nome: 'Creme de Ninho', preco_cents: 0 },
        { nome: 'Creme de Morango', preco_cents: 0 },
        { nome: 'Creme de Oreo', preco_cents: 0 },
        { nome: 'Creme de Ovomaltine', preco_cents: 0 },
        { nome: 'Creme de Pistache', preco_cents: 0 },
      ]
    }
    if (/(sabor|sorvet|gelat)/.test(t)) {
      return [
        { nome: 'Chocolate', preco_cents: 0 },
        { nome: 'Morango', preco_cents: 0 },
        { nome: 'Creme', preco_cents: 0 },
        { nome: 'Flocos', preco_cents: 0 },
        { nome: 'Ninho Trufado', preco_cents: 0 },
        { nome: 'Pistache', preco_cents: 0 },
        { nome: 'Maracujá', preco_cents: 0 },
        { nome: 'Limão', preco_cents: 0 },
        { nome: 'Oreo', preco_cents: 0 },
        { nome: 'Doce de Leite', preco_cents: 0 },
        { nome: 'Menta com Chocolate', preco_cents: 0 },
        { nome: 'Napolitano', preco_cents: 0 },
      ]
    }
    if (/fruta/.test(t)) {
      return [
        { nome: 'Morango', preco_cents: 0 },
        { nome: 'Banana', preco_cents: 0 },
        { nome: 'Kiwi', preco_cents: 0 },
        { nome: 'Manga', preco_cents: 0 },
        { nome: 'Uva', preco_cents: 0 },
        { nome: 'Abacaxi', preco_cents: 0 },
      ]
    }
    if (/(calda|cobertura)/.test(t)) {
      return [
        { nome: 'Calda de Chocolate', preco_cents: 0 },
        { nome: 'Calda de Morango', preco_cents: 0 },
        { nome: 'Calda de Caramelo', preco_cents: 0 },
        { nome: 'Leite Condensado', preco_cents: 0 },
        { nome: 'Calda de Menta', preco_cents: 0 },
        { nome: 'Calda de Kiwi', preco_cents: 0 },
        { nome: 'Mel', preco_cents: 0 },
      ]
    }
    if (/(adicional|adicionais|extra)/.test(t)) {
      return [
        { nome: 'Nutella', preco_cents: 400 },
        { nome: 'Creme de Ninho Extra', preco_cents: 300 },
        { nome: 'Creme de Pistache Extra', preco_cents: 450 },
        { nome: 'KitKat', preco_cents: 350 },
        { nome: 'Bis', preco_cents: 250 },
        { nome: 'Oreo', preco_cents: 300 },
        { nome: 'Kinder Bueno', preco_cents: 500 },
        { nome: 'Chantilly', preco_cents: 250 },
        { nome: 'Paçoca Extra', preco_cents: 200 },
        { nome: 'Leite em Pó Extra', preco_cents: 200 },
      ]
    }
    if (/(acomp|topping)/.test(t)) {
      return [
        { nome: 'Leite em Pó', preco_cents: 0 },
        { nome: 'Granola', preco_cents: 0 },
        { nome: 'Paçoca', preco_cents: 0 },
        { nome: 'Confete', preco_cents: 0 },
        { nome: 'Ovomaltine', preco_cents: 0 },
        { nome: 'Granulado', preco_cents: 0 },
        { nome: 'Castanha', preco_cents: 0 },
        { nome: 'Amendoim', preco_cents: 0 },
        { nome: 'Farofa Doce', preco_cents: 0 },
        { nome: 'Sucrilhos', preco_cents: 0 },
        { nome: 'Jujuba', preco_cents: 0 },
        { nome: 'Chocoball', preco_cents: 0 },
      ]
    }
    return []
  }

  const createDefaultProductsInCat = async (
    catId: number,
    items: Array<{ nome: string; preco_cents: number }>,
  ) => {
    for (const item of items) {
      await apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          prd_codigo: 0,
          prd_descr: item.nome,
          prd_obs: '',
          prd_preco: item.preco_cents,
          prd_preco_promo: 0,
          prd_apartir: 0,
          prd_categoria: catId,
          prd_sub: 0,
          prd_adc_limit: 0,
          prd_adc_mult: 1,
          prd_img: '',
          prd_show_img: 1,
          prd_disponivel: 1,
          ifood_id: '',
          altera_peso: 0,
          peso_prd: 0,
          addon_ids: [],
          group_ids: [],
          tipo_produto: 'padrao',
          max_sabores: 1,
          regra_preco_sabores: 'maior',
          qtd_step: 1,
          qtd_min: 1,
          unidade_label: '',
          exige_ponto_carne: 0,
          config_json: '{}',
        }),
      })
    }
  }

  const populateSweetCategoryMut = useMutation({
    mutationFn: async ({ catId, catName }: { catId: number; catName: string }) => {
      const defaults = getDefaultItemsForSweetCategory(catName)
      const existingNames = new Set(
        products
          .filter((p) => p.prd_categoria === catId)
          .map((p) => p.prd_descr.trim().toLowerCase()),
      )
      const toCreate = defaults.filter((d) => !existingNames.has(d.nome.toLowerCase()))
      await createDefaultProductsInCat(catId, toCreate)
      return toCreate.length
    },
    onSuccess: (count) => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify(`${count} item(ns) padrão adicionados à categoria!`)
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const quickCreateSweetStructureMut = useMutation({
    mutationFn: async (cats: Array<{ name: string; emoji: string; isCombo?: boolean }>) => {
      let firstComboId: number | null = null
      let createdProducts = 0
      for (const c of cats) {
        const created = await apiFetch<Category>('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify({
            cat_descr: c.name,
            cat_prioridade: 0,
            // Categorias de ingredientes (Bases, Frutas, Caldas, Acompanhamentos, Sabores, Adicionais) ficam ocultas na vitrine (só usadas no Monte o Seu)
            cat_disponivel: c.isCombo ? 1 : 0,
            show_img: 1,
            display_mode: 'default',
            is_combo_cat: c.isCombo ? 1 : 0,
            cat_emoji: c.emoji,
          }),
        })
        if (c.isCombo && created?.cat_id && firstComboId === null) {
          firstComboId = created.cat_id
        }
        if (!c.isCombo && created?.cat_id) {
          const defaults = getDefaultItemsForSweetCategory(c.name)
          if (defaults.length > 0) {
            await createDefaultProductsInCat(created.cat_id, defaults)
            createdProducts += defaults.length
          }
        }
      }
      return { firstComboId, createdProducts }
    },
    onSuccess: ({ firstComboId, createdProducts }) => {
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      if (firstComboId) setSelectedCatId(firstComboId)
      notify(
        createdProducts > 0
          ? `Categorias criadas com ${createdProducts} itens prontos! Pausar um item pausa no Monte o Seu.`
          : 'Categorias separadas criadas!',
      )
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const createCategoryMut = useMutation({
    mutationFn: (name: string) =>
      apiFetch<Category>('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({
          cat_descr: name.trim(),
          cat_prioridade: 0,
          cat_disponivel: newCatOnlyAddon ? 0 : 1,
          show_img: 1,
          display_mode: newCatDisplayMode,
          is_combo_cat: newCatIsCombo ? 1 : 0,
          cat_emoji: newCatEmoji,
          cat_img: newCatImg,
        }),
      }),
    onSuccess: (created) => {
      setNewCatName('')
      setNewCatDisplayMode('default')
      setNewCatIsCombo(false)
      setNewCatOnlyAddon(false)
      setNewCatEmoji('')
      setNewCatImg('')
      setNewCatOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      if (created?.cat_id) {
        setSelectedCatId(created.cat_id)
      }
      try {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      } catch {
        // ignore
      }
      notify('Categoria criada!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const updateCategoryMut = useMutation({
    mutationFn: ({ c, name }: { c: Category; name: string }) =>
      apiFetch(`/api/admin/categories/${c.cat_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          cat_descr: name.trim(),
          cat_prioridade: c.cat_prioridade,
          cat_disponivel: c.cat_disponivel,
          show_img: c.show_img,
        }),
      }),
    onSuccess: () => {
      setEditingCatId(null)
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      try {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      } catch {
        // ignore
      }
      notify('Categoria atualizada!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const toggleCategoryMut = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number
      payload: {
        cat_disponivel?: number
        show_img?: number
        display_mode?: 'default' | 'carousel'
        is_combo_cat?: number
        cat_emoji?: string
        cat_img?: string
      }
    }) =>
      apiFetch(`/api/admin/categories/${id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      try {
        const ch = new BroadcastChannel('fortal-live-sync')
        ch.postMessage({ type: 'storefront-updated' })
        ch.close()
      } catch {
        // ignore
      }
      notify('Categoria atualizada!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const deleteCategoryMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/categories/${id}`, { method: 'DELETE' }),
    onSuccess: (_, id) => {
      if (selectedCatId === id) setSelectedCatId('all')
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify('Categoria removida.')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const saveProductMut = useMutation({
    mutationFn: () => {
      const computedSizeVariants =
        prdTipo === 'bebida' ||
        prdTipo === 'acai' ||
        prdTipo === 'sorvete' ||
        prdTipo === 'pizza' ||
        prdTipo === 'prato' ||
        (prdTipo === 'sushi' && prdQtdStep === 1)
          ? sortAndDedupeSizeVariants(
              (prdTipo === 'pizza' || prdTipo === 'sushi' || prdTipo === 'prato'
                ? prdUnidadeLabel
                : formatVolumesText(prdUnidadeLabel)
              )
                .split(',')
                .map((s) => s.trim())
                .filter(
                  (s) =>
                    Boolean(s) &&
                    !(
                      prdTipo === 'sushi' &&
                      /^(un|unidade|unidades|peça|peças|peca|pecas)$/i.test(s)
                    ),
                )
                .map((label) => ({
                  label,
                  price_cents:
                    parseReaisToCents(prdSizePrices[label] || '0') ||
                    parseReaisToCents(prdPreco || '0'),
                })),
            )
          : []

      const minVariantCents = computedSizeVariants
        .map((v) => v.price_cents)
        .filter((c) => c > 0)
        .sort((a, b) => a - b)[0]

      const body = {
        prd_codigo: Number(prdCodigo) || 0,
        prd_descr: prdDescr.trim(),
        prd_obs: prdObs.trim(),
        prd_preco:
          computedSizeVariants.length > 0 && minVariantCents !== undefined
            ? minVariantCents
            : parseReaisToCents(prdPreco),
        prd_preco_promo: prdPromoActive ? parseReaisToCents(prdPromoPreco || '0') : 0,
        prd_apartir: prdApartir ? 1 : 0,
        prd_categoria:
          prdCat && !hiddenCategoryIds.has(prdCat)
            ? prdCat
            : sortedCategories[0]?.cat_id || 0,
        prd_sub: prdSub,
        prd_adc_limit: 0,
        prd_adc_mult: 1,
        prd_img: prdImg,
        prd_show_img: prdShowImg ? 1 : 0,
        prd_disponivel: prdDisponivel ? 1 : 0,
        ifood_id: prdIfoodId.trim(),
        altera_peso: prdAlteraPeso ? 1 : 0,
        peso_prd: Number(prdPeso) || 0,
        addon_ids: prdAddonIds,
        group_ids: prdGroupIds,
        tipo_produto: prdTipo,
        max_sabores:
          prdTipo === 'pizza' || prdTipo === 'sorvete' || prdTipo === 'acai' ? prdMaxSabores : 1,
        regra_preco_sabores: prdRegraSabores,
        qtd_step: prdTipo === 'sushi' ? Math.max(1, prdQtdStep) : 1,
        qtd_min: prdTipo === 'sushi' ? Math.max(prdQtdStep, prdQtdMin) : 1,
        unidade_label:
          prdTipo === 'bebida' || prdTipo === 'acai' || prdTipo === 'sorvete'
            ? formatVolumesText(prdUnidadeLabel)
            : prdUnidadeLabel.trim(),
        exige_ponto_carne:
          (prdTipo === 'burger' || prdTipo === 'prato') && prdExigePontoCarne ? 1 : 0,
        config_json: JSON.stringify({
          only_addon: prdOnlyAddon,
          quick_options: prdQuickOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          single_options: normalizeSingleOptions(
            prdSingleOptions.split(','),
            prdDescr,
            prdTipo === 'bebida',
          ),
          max_quick_options:
            prdTipo === 'acai' || prdTipo === 'prato' || prdTipo === 'sorvete'
              ? Math.max(0, prdMaxQuickOptions)
              : 0,
          size_variants: computedSizeVariants,
        }),
      }
      if (editingPrd) {
        return apiFetch(`/api/admin/products/${editingPrd.prd_id}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        })
      }
      return apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify(body),
      })
    },
    onSuccess: () => {
      setDrawerOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      notify(editingPrd ? 'Produto salvo!' : 'Produto adicionado ao cardápio!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const toggleProductMut = useMutation({
    mutationFn: ({ id, disponivel }: { id: number; disponivel: number }) =>
      apiFetch(`/api/admin/products/${id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ prd_disponivel: disponivel }),
      }),
    onSuccess: (_, v) => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify(v.disponivel === 1 ? 'Produto ativado.' : 'Produto pausado.')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const toggleFeaturedMut = useMutation({
    mutationFn: (prdId: number) => {
      const base: StorefrontTheme = {
        ...DEFAULT_STOREFRONT_THEME,
        ...(companyTheme || {}),
      }
      const exists = (base.featured_product_ids || []).includes(prdId)
      const nextIds = exists
        ? base.featured_product_ids.filter((id) => id !== prdId)
        : [...base.featured_product_ids, prdId]
      return apiFetch<StorefrontTheme>('/api/admin/company/theme', {
        method: 'PUT',
        body: JSON.stringify({
          ...base,
          show_featured: exists ? base.show_featured : true,
          featured_mode: 'manual',
          featured_product_ids: nextIds,
        }),
      })
    },
    onSuccess: (saved, prdId) => {
      qc.setQueryData(['admin-company-theme'], saved)
      qc.invalidateQueries({ queryKey: ['admin-company-theme'] })
      const added = (saved.featured_product_ids || []).includes(prdId)
      const title = saved.featured_title || 'Destaques da Casa'
      notify(added ? `⭐ Adicionado em "${title}"!` : `Removido de "${title}".`)
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const inlinePriceMut = useMutation({
    mutationFn: ({ id, prd_preco }: { id: number; prd_preco: number }) =>
      apiFetch(`/api/admin/products/${id}/price`, {
        method: 'PATCH',
        body: JSON.stringify({ prd_preco }),
      }),
    onSuccess: () => {
      setInlinePriceId(null)
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify('Preço atualizado!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const clearPromoMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/products/${id}/promo`, {
        method: 'PATCH',
        body: JSON.stringify({ prd_preco_promo: 0 }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify('Desconto removido do produto!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const duplicateProductMut = useMutation({
    mutationFn: (p: Product) =>
      apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          prd_codigo: 0,
          prd_descr: `${p.prd_descr} (Cópia)`,
          prd_obs: p.prd_obs || '',
          prd_preco: p.prd_preco,
          prd_apartir: p.prd_apartir,
          prd_categoria: p.prd_categoria,
          prd_sub: p.prd_sub,
          prd_adc_limit: p.prd_adc_limit,
          prd_adc_mult: p.prd_adc_mult,
          prd_img: p.prd_img || '',
          prd_show_img: p.prd_show_img,
          prd_disponivel: p.prd_disponivel,
          ifood_id: '',
          altera_peso: p.altera_peso,
          peso_prd: p.peso_prd,
          addon_ids: p.addon_ids || [],
          group_ids: p.group_ids || [],
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify('Produto duplicado!')
    },
  })

  const deleteProductMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/products/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setDrawerOpen(false)
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      notify('Produto removido.')
    },
  })

  const addExistingToCategoryMut = useMutation({
    mutationFn: async ({
      targetCatId,
      picked,
      mode,
    }: {
      targetCatId: number
      picked: Product[]
      mode: 'move' | 'copy'
    }) => {
      await Promise.all(
        picked.map((p) => {
          const payload = {
            prd_codigo: mode === 'copy' ? 0 : p.prd_codigo,
            prd_descr: p.prd_descr,
            prd_obs: p.prd_obs || '',
            prd_preco: p.prd_preco,
            prd_apartir: p.prd_apartir,
            prd_categoria: targetCatId,
            prd_sub: p.prd_sub,
            prd_adc_limit: p.prd_adc_limit,
            prd_adc_mult: p.prd_adc_mult,
            prd_img: p.prd_img || '',
            prd_show_img: p.prd_show_img,
            prd_disponivel: p.prd_disponivel,
            ifood_id: mode === 'copy' ? '' : p.ifood_id || '',
            altera_peso: p.altera_peso,
            peso_prd: p.peso_prd,
            addon_ids: p.addon_ids || [],
            group_ids: p.group_ids || [],
          }
          if (mode === 'copy') {
            return apiFetch('/api/admin/products', {
              method: 'POST',
              body: JSON.stringify(payload),
            })
          }
          return apiFetch(`/api/admin/products/${p.prd_id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        }),
      )
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      setAddExistingOpen(false)
      setAddExistingIds([])
      setAddExistingSearch('')
      notify(
        vars.mode === 'copy'
          ? `${vars.picked.length} produto(s) duplicado(s) para esta categoria!`
          : `${vars.picked.length} produto(s) adicionado(s) à categoria!`,
      )
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const batchActionMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/api/admin/products/batch-action', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      qc.invalidateQueries({ queryKey: ['admin-categories'] })
      setBatchPriceOpen(false)
      if (vars.action !== 'move') {
        setSelectedIds([])
        setSelectMode(false)
      }
      notify('Alteração aplicada com sucesso!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const toggleSelectId = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const createAddonMut = useMutation({
    mutationFn: () =>
      apiFetch<{ adc_id?: number }>('/api/admin/addons', {
        method: 'POST',
        body: JSON.stringify({
          adc_cod: 0,
          adc_descr: quickAddonName.trim(),
          adc_comentario: '',
          adc_valor: parseReaisToCents(quickAddonPrice),
          adc_detalhes: '',
          ifood_id: '',
          adc_is_ativo: 1,
        }),
      }),
    onSuccess: (res) => {
      setQuickAddonName('')
      setQuickAddonPrice('')
      qc.invalidateQueries({ queryKey: ['admin-addons'] })
      if (res?.adc_id && drawerOpen) {
        setPrdAddonIds((prev) =>
          prev.includes(res.adc_id!) ? prev : [...prev, res.adc_id!],
        )
      }
      notify('Adicional criado!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const deleteAddonMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/addons/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-addons'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify('Adicional excluído.')
    },
  })

  const createGroupMut = useMutation({
    mutationFn: () =>
      apiFetch<{ grp_id?: number }>('/api/admin/groups', {
        method: 'POST',
        body: JSON.stringify({
          grp_titulo: quickGroupTitle.trim(),
          grp_identificador: quickGroupTitle.trim().toLowerCase().replace(/\s+/g, '_'),
          is_qtd: 0,
          min_qtd: Number(quickGroupMin) || 0,
          addon_ids: [],
        }),
      }),
    onSuccess: (res) => {
      setQuickGroupTitle('')
      setQuickGroupMin('0')
      qc.invalidateQueries({ queryKey: ['admin-groups'] })
      if (res?.grp_id && drawerOpen) {
        setPrdGroupIds((prev) =>
          prev.includes(res.grp_id!) ? prev : [...prev, res.grp_id!],
        )
      }
      notify('Grupo criado!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const updateGroupAddonsMut = useMutation({
    mutationFn: ({ g, addonIds }: { g: AddonGroup; addonIds: number[] }) =>
      apiFetch(`/api/admin/groups/${g.grp_id}`, {
        method: 'PUT',
        body: JSON.stringify({
          grp_titulo: g.grp_titulo,
          grp_identificador: g.grp_identificador,
          is_qtd: g.is_qtd,
          min_qtd: g.min_qtd,
          addon_ids: addonIds,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-groups'] })
      notify('Complementos do grupo salvos!')
    },
  })

  const deleteGroupMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/groups/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setEditingGroupForAddons(null)
      qc.invalidateQueries({ queryKey: ['admin-groups'] })
      qc.invalidateQueries({ queryKey: ['admin-products'] })
      notify('Grupo removido.')
    },
  })

  const createSubMut = useMutation({
    mutationFn: (name: string) =>
      apiFetch('/api/admin/subcategories', {
        method: 'POST',
        body: JSON.stringify({ sub_descr: name.trim() }),
      }),
    onSuccess: () => {
      setQuickSubName('')
      qc.invalidateQueries({ queryKey: ['admin-subcategories'] })
      notify('Subcategoria criada!')
    },
  })

  // ==================== HELPERS ====================
  const formatSingleVolume = (raw: string): string => {
    const t = raw.trim()
    if (!t) return ''
    // Ex.: "1l", "2 l", "1.5l", "1,5 l"
    const literMatch = t.match(/^(\d+(?:[.,]\d+)?)\s*(?:l|lt|litro|litros)$/i)
    if (literMatch) {
      const num = parseFloat(literMatch[1].replace(',', '.'))
      if (!Number.isNaN(num) && num > 0) {
        const fmt = Number.isInteger(num) ? String(num) : String(num).replace('.', ',')
        return num === 1 ? '1 Litro' : `${fmt} Litros`
      }
    }
    // Ex.: "350 ml", "500ml"
    const mlMatch = t.match(/^(\d+)\s*ml$/i)
    if (mlMatch) {
      const n = Number(mlMatch[1])
      if (n >= 1000 && n % 500 === 0) {
        const l = n / 1000
        const fmt = Number.isInteger(l) ? String(l) : String(l).replace('.', ',')
        return l === 1 ? '1 Litro' : `${fmt} Litros`
      }
      return `${n}ml`
    }
    // Número puro: ex. "350" -> "350ml", "1" -> "1 Litro", "2" -> "2 Litros", "1000" -> "1 Litro"
    const pureNum = t.match(/^(\d+(?:[.,]\d+)?)$/)
    if (pureNum) {
      const val = parseFloat(pureNum[1].replace(',', '.'))
      if (!Number.isNaN(val) && val > 0) {
        if (val <= 5) {
          const fmt = Number.isInteger(val) ? String(val) : String(val).replace('.', ',')
          return val === 1 ? '1 Litro' : `${fmt} Litros`
        }
        if (val >= 1000 && val % 500 === 0) {
          const l = val / 1000
          const fmt = Number.isInteger(l) ? String(l) : String(l).replace('.', ',')
          return l === 1 ? '1 Litro' : `${fmt} Litros`
        }
        return `${Math.round(val)}ml`
      }
    }
    return t
  }

  const formatVolumesText = (raw: string): string => {
    const parts = raw
      .split(/[,;]+/)
      .map(formatSingleVolume)
      .filter(Boolean)
    return Array.from(new Set(parts)).join(', ')
  }

  const segmentMeta = useMemo(() => {
    const cfg = getSegmentConfig(storeSegment)
    return {
      label: cfg.label,
      shortLabel: cfg.shortLabel,
      emoji: cfg.emoji,
      defaultTipo: cfg.defaultProductType,
      productPlaceholder: cfg.productPlaceholder,
      descPlaceholder: cfg.descPlaceholder,
      suggestedCategories: cfg.suggestedCategories,
    }
  }, [storeSegment])

  const inferProductType = (catId: number, prdName = ''): string => {
    const catName = categories.find((c) => c.cat_id === catId)?.cat_descr || ''
    const text = `${catName} ${prdName}`.toLowerCase()
    if (
      /(bebida|refri|suco|cervej|água|agua|drink|chopp|coca|guaran|fanta|sprite|pepsi|t[oô]nic|mate|ch[aá]|kuat|sukita|ituba|dolly|monster|red\s?bull|ice\s?tea|vitamina|limonada|energ[eé]tico)/.test(
        text,
      )
    ) {
      return 'bebida'
    }
    if (/(acomp|por[cç]|batata|frita|an[eé]is|onion|nugget|molho|salada|entrada|petisc|calda|cobertura)/.test(text)) {
      return 'padrao'
    }
    // Se a loja definiu 1 segmento específico em Minha Empresa, ele manda no padrão do cardápio;
    // se marcou vários segmentos (ex.: Hamburgueria + Pizzaria), detecta primeiro pelo nome/categoria!
    if (selectedSegments.length === 1 && !isMistoOnly) {
      return segmentMeta.defaultTipo
    }
    if (/(pizza)/.test(text)) return 'pizza'
    if (/(sushi|japon|temaki|sashimi|uramaki|hossomaki|niguiri|hot\s?roll)/.test(text)) return 'sushi'
    if (/(burger|hamb|sandu|lanche|smash)/.test(text)) return 'burger'
    if (/(aça|acai)/.test(text)) return 'acai'
    if (/(sorvet|gelat|picol|milk\s?shake)/.test(text)) return 'sorvete'
    if (/(prato|marmit|almo|executiv|refei)/.test(text)) return 'prato'
    return !isMistoOnly ? segmentMeta.defaultTipo : 'padrao'
  }

  const isUnitSushiItem = (catId: number, prdName = ''): boolean => {
    const catName = categories.find((c) => c.cat_id === catId)?.cat_descr || ''
    const text = `${catName} ${prdName}`.toLowerCase()
    return /(temaki|yakisoba|harumaki|sunomono|poke|pok[eé]|guioza|gyoza|shimeji|missoshiru|barca|combinado)/.test(
      text,
    )
  }

  const openNewProduct = () => {
    setEditingPrd(null)
    setDrawerTab('geral')
    setPrdDescr('')
    setPrdCodigo('')
    setPrdObs('')
    setPrdPreco('')
    setPrdPromoActive(false)
    setPrdPromoPreco('')
    setPrdApartir(false)
    const initialCatId =
      typeof selectedCatId === 'number' && sortedCategories.some((c) => c.cat_id === selectedCatId)
        ? selectedCatId
        : sortedCategories[0]?.cat_id || 0
    setPrdCat(initialCatId)
    setPrdSub(0)
    setPrdImg('')
    setPrdShowImg(true)
    setPrdDisponivel(true)
    const initialCatObj = categories.find((c) => c.cat_id === initialCatId)
    setPrdOnlyAddon(Boolean(initialCatObj && isSweetIngredientCategory(initialCatObj)))
    setPrdIfoodId('')
    setPrdAlteraPeso(false)
    setPrdPeso('0')
    setPrdAddonIds([])
    setPrdGroupIds([])
    const detected = inferProductType(initialCatId)
    const unitSushi = detected === 'sushi' && isUnitSushiItem(initialCatId)
    setPrdTipo(detected)
    setPrdMaxSabores(detected === 'pizza' || detected === 'sorvete' ? 2 : 1)
    setPrdRegraSabores('maior')
    setPrdQtdStep(detected === 'sushi' && !unitSushi ? 4 : 1)
    setPrdQtdMin(detected === 'sushi' && !unitSushi ? 4 : 1)
    setPrdUnidadeLabel(detected === 'sushi' && !unitSushi ? 'peças' : '')
    setPrdExigePontoCarne(detected === 'burger')
    setPrdQuickOptions('')
    setPrdSingleOptions('')
    setPrdMaxQuickOptions(0)
    setPrdSizePrices({})
    setShowTypePicker(false)
    setShowAllProductTypes(false)
    setDrawerOpen(true)
  }

  const ACAI_SIZE_PRESETS = ['200ml', '300ml', '400ml', '500ml', '700ml', '1 Litro', 'Barca']
  const ACAI_BASE_PRESETS = [
    'Açaí Tradicional',
    'Açaí Zero Açúcar',
    'Cupuaçu',
    'Creme de Ninho',
    'Creme de Morango',
    'Creme de Oreo',
  ]
  const ACAI_QUICK_PRESETS = [
    'Leite em Pó',
    'Granola',
    'Paçoca',
    'Leite Condensado',
    'Morango',
    'Banana',
    'Kiwi',
    'Confete',
    'Ovomaltine',
    'Nutella',
    'Calda de Chocolate',
    'Calda de Morango',
  ]
  const SORVETE_SIZE_PRESETS = ['Casquinha', '200ml', '300ml', '500ml', '700ml', '1 Litro', '2 Litros']
  const SORVETE_FLAVOR_PRESETS = [
    'Chocolate',
    'Morango',
    'Creme',
    'Flocos',
    'Ninho Trufado',
    'Pistache',
    'Maracujá',
    'Limão',
    'Oreo',
    'Doce de Leite',
  ]
  const SORVETE_QUICK_PRESETS = [
    'Calda de Chocolate',
    'Calda de Morango',
    'Calda de Caramelo',
    'Granulado',
    'Castanha',
    'Paçoca',
    'Chantilly',
    'Confete',
  ]
  const BEBIDA_SIZE_PRESETS = ['250ml', '350ml', '400ml', '500ml', '600ml', '1 Litro', '2 Litros']
  const BEBIDA_QUICK_PRESETS = ['Bem gelada', 'Com gelo', 'Gelo e limão', 'Sem gelo']

  const toggleCommaPreset = (current: string, item: string): string => {
    const list = current
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const exists = list.some((x) => x.toLowerCase() === item.toLowerCase())
    const next = exists ? list.filter((x) => x.toLowerCase() !== item.toLowerCase()) : [...list, item]
    return next.join(', ')
  }

  const extractCustomText = (value: string, presets: string[]): string => {
    const presetLower = new Set(presets.map((p) => p.toLowerCase()))
    return value
      .split(',')
      .filter((raw) => {
        const clean = raw.trim().toLowerCase()
        return !clean || !presetLower.has(clean)
      })
      .join(',')
      .replace(/^\s+/, '')
  }

  const mergePresetsAndCustom = (
    currentValue: string,
    presets: string[],
    nextCustomText: string,
  ): string => {
    const presetLower = new Set(presets.map((p) => p.toLowerCase()))
    const activePresets = currentValue
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && presetLower.has(s.toLowerCase()))
    const customRaw = nextCustomText.replace(/^\s+/, '')
    if (!customRaw) return activePresets.join(', ')
    if (activePresets.length === 0) return customRaw
    return `${activePresets.join(', ')}, ${customRaw}`
  }

  const openEditProduct = (
    p: Product,
    initialTab: 'geral' | 'complementos' | 'avancado' = 'geral',
  ) => {
    setEditingPrd(p)
    setDrawerTab(initialTab)
    setPrdDescr(p.prd_descr)
    setPrdCodigo(p.prd_codigo ? String(p.prd_codigo) : '')
    setPrdObs(p.prd_obs || '')
    setPrdPreco(centsToInput(p.prd_preco))
    const hasPromo = (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco
    setPrdPromoActive(hasPromo)
    setPrdPromoPreco(hasPromo ? centsToInput(p.prd_preco_promo || 0) : '')
    setPrdApartir(p.prd_apartir === 1)
    setPrdCat(p.prd_categoria)
    setPrdSub(p.prd_sub || 0)
    setPrdImg(p.prd_img || '')
    const effectiveTipo =
      p.tipo_produto && p.tipo_produto !== 'padrao'
        ? p.tipo_produto
        : inferProductType(p.prd_categoria, p.prd_descr)
    setPrdTipo(effectiveTipo)
    setPrdMaxSabores(p.max_sabores || 1)
    setPrdRegraSabores(p.regra_preco_sabores === 'media' ? 'media' : 'maior')
    setPrdQtdStep(p.qtd_step || 1)
    setPrdQtdMin(p.qtd_min || 1)
    setPrdUnidadeLabel(p.unidade_label || '')
    setPrdExigePontoCarne(p.exige_ponto_carne === 1)
    setShowTypePicker(false)
    setShowAllProductTypes(false)
    try {
      const parsed = p.config_json ? JSON.parse(p.config_json) : {}
      setPrdQuickOptions(Array.isArray(parsed.quick_options) ? parsed.quick_options.join(', ') : '')
      setPrdSingleOptions(
        Array.isArray(parsed.single_options)
          ? normalizeSingleOptions(parsed.single_options, p.prd_descr, p.tipo_produto === 'bebida').join(', ')
          : '',
      )
      setPrdMaxQuickOptions(Number(parsed.max_quick_options) || 0)
      setPrdOnlyAddon(Boolean(parsed.only_addon))
      const spMap: Record<string, string> = {}
      if (Array.isArray(parsed.size_variants)) {
        for (const sv of parsed.size_variants) {
          if (sv?.label && sv?.price_cents > 0) {
            spMap[String(sv.label)] = centsToInput(Number(sv.price_cents))
          }
        }
      }
      setPrdSizePrices(spMap)
    } catch {
      setPrdQuickOptions('')
      setPrdSingleOptions('')
      setPrdMaxQuickOptions(0)
      setPrdOnlyAddon(false)
      setPrdSizePrices({})
    }
    setPrdShowImg(p.prd_show_img !== 0)
    setPrdDisponivel(p.prd_disponivel === 1)
    setPrdIfoodId(p.ifood_id || '')
    setPrdAlteraPeso(p.altera_peso === 1)
    setPrdPeso(String(p.peso_prd || 0))
    setPrdAddonIds(p.addon_ids || [])
    setPrdGroupIds(p.group_ids || [])
    setDrawerOpen(true)
  }

  const handleImageUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      notify('Selecione um arquivo de imagem válido (JPG, PNG ou WebP)', 'err')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('A imagem deve ter no máximo 5MB', 'err')
      return
    }
    setUploadingImg(true)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Não foi possível ler a imagem'))
        reader.readAsDataURL(file)
      })
      const data = await apiFetch<{ ok: boolean; url: string }>(
        '/api/admin/products/upload-image',
        {
          method: 'POST',
          body: JSON.stringify({ data_url: dataUrl }),
        },
      )
      setPrdImg(data.url || '')
      setPrdShowImg(true)
      notify('Foto carregada! Clique em Salvar para confirmar.')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Erro no upload da foto', 'err')
    } finally {
      setUploadingImg(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const isSweetFeaturedBuilder = (c: Category): boolean =>
    c.is_combo_cat === 1 && /monte.*(a[çc]a[íi]|sorvet)/i.test(c.cat_descr)

  const isSweetIngredientCategory = (c: Category): boolean => {
    if (isSweetFeaturedBuilder(c) || c.is_combo_cat === 1) return false
    const name = c.cat_descr.trim()
    if (
      /^(bases?\s*(&|e)?\s*cremes?|sabores?\s*(de\s*sorvete)?|frutas?|caldas?\s*(&|e)?\s*coberturas?|coberturas?|adicionais?|toppings?)$/i.test(
        name,
      )
    ) {
      return true
    }
    if (/^acompanhamentos?$/i.test(name)) {
      if (c.cat_emoji === '🥜') return true
      const catProds = products.filter((p) => p.prd_categoria === c.cat_id)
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

  const sortedCategories = useMemo(() => {
    const hasAcai = isMistoOnly || selectedSegments.includes('acaiteria')
    const hasSorvete = isMistoOnly || selectedSegments.includes('sorveteria')
    const visible = categories.filter((c) => {
      const n = c.cat_descr.trim()
      if (c.is_combo_cat === 1 && /monte.*a[çc]a[íi]/i.test(n) && !hasAcai) return false
      if (c.is_combo_cat === 1 && /monte.*sorvet/i.test(n) && !hasSorvete) return false
      if (isSweetIngredientCategory(c)) {
        if (/^sabores?\s*(de\s*sorvete)?$/i.test(n) && !hasSorvete) return false
        if (/^(bases?\s*(&|e)?\s*cremes?|frutas?)$/i.test(n) && !hasAcai) return false
        if (!hasAcai && !hasSorvete) return false
      }
      return true
    })
    return [...visible].sort((a, b) => {
      const aFeat = isSweetFeaturedBuilder(a) ? 1 : 0
      const bFeat = isSweetFeaturedBuilder(b) ? 1 : 0
      if (bFeat !== aFeat) return bFeat - aFeat
      if (b.cat_prioridade !== a.cat_prioridade) {
        return b.cat_prioridade - a.cat_prioridade
      }
      return a.cat_descr.localeCompare(b.cat_descr, 'pt-BR')
    })
  }, [categories, isMistoOnly, selectedSegments, products])

  const hiddenCategoryIds = useMemo(() => {
    const visibleIds = new Set(sortedCategories.map((c) => c.cat_id))
    return new Set(categories.filter((c) => !visibleIds.has(c.cat_id)).map((c) => c.cat_id))
  }, [categories, sortedCategories])

  const visibleSegmentProducts = useMemo(() => {
    const hasAcai = isMistoOnly || selectedSegments.includes('acaiteria')
    const hasSorvete = isMistoOnly || selectedSegments.includes('sorveteria')
    return products.filter((p) => {
      if (hiddenCategoryIds.has(p.prd_categoria)) return false
      const tipo = (p.tipo_produto || '').toLowerCase()
      const descr = (p.prd_descr || '').trim()
      if (!hasAcai && (tipo === 'acai' || /^monte\s+(seu|sua)\s+a[çc]a[íi]/i.test(descr))) {
        return false
      }
      if (!hasSorvete && (tipo === 'sorvete' || /^monte\s+(seu|sua)\s+sorvet/i.test(descr))) {
        return false
      }
      return true
    })
  }, [products, hiddenCategoryIds, isMistoOnly, selectedSegments])

  const promoProducts = useMemo(
    () =>
      visibleSegmentProducts.filter(
        (p) => (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco,
      ),
    [visibleSegmentProducts],
  )

  // Se o último desconto for removido, sai automaticamente da categoria Promoções
  useEffect(() => {
    if (selectedCatId === 'promos' && promoProducts.length === 0) {
      setSelectedCatId('all')
    }
  }, [selectedCatId, promoProducts.length])

  const selectedCategoryObj =
    typeof selectedCatId !== 'number'
      ? null
      : sortedCategories.find((c) => c.cat_id === selectedCatId) || null

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return visibleSegmentProducts.filter((p) => {
      if (selectedCatId === 'promos') {
        const hasPromo =
          (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco
        if (!hasPromo) return false
      } else if (typeof selectedCatId === 'number' && p.prd_categoria !== selectedCatId) {
        return false
      }
      if (statusFilter === 'active' && p.prd_disponivel !== 1) return false
      if (statusFilter === 'paused' && p.prd_disponivel === 1) return false
      if (!q) return true
      return (
        p.prd_descr.toLowerCase().includes(q) ||
        String(p.prd_codigo).includes(q) ||
        (p.prd_obs || '').toLowerCase().includes(q)
      )
    })
  }, [visibleSegmentProducts, selectedCatId, statusFilter, search])

  const countByCat = useMemo(() => {
    const m = new Map<number, number>()
    for (const p of products) {
      m.set(p.prd_categoria, (m.get(p.prd_categoria) || 0) + 1)
    }
    return m
  }, [products])

  const onSubmitProduct = (e: FormEvent) => {
    e.preventDefault()
    if (!prdDescr.trim()) {
      notify('Informe o nome do item.', 'err')
      return
    }
    saveProductMut.mutate()
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1560px] mx-auto space-y-5">
      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-xs font-bold text-white anim-fade-in ${
            toast.type === 'ok' ? 'bg-slate-900' : 'bg-rose-600'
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

      {/* Top Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar item no cardápio..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 focus:ring-4 focus:ring-rose-500/10 outline-none text-xs sm:text-sm font-medium transition"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <Link
            to="/admin/empresa"
            title="Clique para alterar o tipo de restaurante em Minha Empresa"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50/80 hover:bg-rose-100/80 border border-rose-200/80 text-xs font-extrabold text-rose-700 transition shrink-0"
          >
            <span>{segmentMeta.emoji}</span>
            <span>Modo {segmentMeta.shortLabel}</span>
          </Link>

          <div className="hidden md:inline-flex rounded-xl bg-slate-100/90 p-0.5 border border-slate-200/70">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'active', label: 'Ativos' },
                { id: 'paused', label: 'Pausados' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  statusFilter === f.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setSelectMode((v) => !v)
              setSelectedIds([])
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
              selectMode
                ? 'bg-rose-50 border-rose-300 text-rose-700'
                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
            }`}
          >
            <Percent className="w-3.5 h-3.5" />
            <span>{selectMode ? 'Sair Seleção' : 'Ações em Lote'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLibraryOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 transition cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <span>Complementos ({addons.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setSimulatorOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer"
          >
            <Smartphone className="w-3.5 h-3.5 text-orange-400" />
            <span className="hidden sm:inline">Prévia Celular</span>
          </button>

          <button
            type="button"
            onClick={openNewProduct}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs shadow-rose-600/20 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo Item
          </button>
        </div>
      </div>

      {/* 2-Column Visual Menu Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: Categories Master List */}
        <aside className="lg:col-span-4 xl:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-extrabold text-slate-900">
                Categorias
              </h2>
              <p className="text-[11px] text-slate-400">
                {sortedCategories.length} seção(ões) no cardápio
              </p>
            </div>
            <button
              type="button"
              onClick={() => setNewCatOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              Nova
            </button>
          </div>

          {newCatOpen && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (newCatName.trim()) createCategoryMut.mutate(newCatName)
              }}
              className="p-3 bg-slate-50 border-b border-slate-100 space-y-2.5"
            >
              <input
                autoFocus
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder="Nome da categoria (ex: Combos Casal)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold outline-none focus:border-rose-400"
              />

              {/* Sugestões rápidas de categoria para o segmento da loja */}
              {(() => {
                const existingNames = new Set(
                  categories.map((c) => c.cat_descr.trim().toLowerCase()),
                )
                const suggestions = segmentMeta.suggestedCategories.filter(
                  (s) => !existingNames.has(s.name.toLowerCase()),
                )
                if (suggestions.length === 0) return null
                return (
                  <div className="space-y-1">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      Sugestões para {segmentMeta.shortLabel}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {suggestions.map((s) => (
                        <button
                          key={s.name}
                          type="button"
                          onClick={() => {
                            setNewCatName(s.name)
                            setNewCatEmoji(s.emoji)
                            setNewCatIsCombo(Boolean(s.isCombo))
                            setNewCatDisplayMode(s.isCombo ? 'carousel' : 'default')
                          }}
                          className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-[10px] font-bold text-slate-700 cursor-pointer transition"
                        >
                          {s.emoji} {s.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })()}

              {/* Figurinha / Emoji da Categoria */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Figurinha / Emoji (opcional)
                  </span>
                  {newCatEmoji && (
                    <button
                      type="button"
                      onClick={() => setNewCatEmoji('')}
                      className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Limpar
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {CATEGORY_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setNewCatEmoji(newCatEmoji === em ? '' : em)}
                      className={`w-7 h-7 rounded-lg text-sm flex items-center justify-center transition cursor-pointer ${
                        newCatEmoji === em
                          ? 'bg-rose-600 ring-2 ring-rose-300 scale-105'
                          : 'bg-white border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tipo da categoria: Produtos ou Combos (Junção de Produtos) */}
              <div className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Tipo da categoria
                </div>
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-200/70">
                  <button
                    type="button"
                    onClick={() => {
                      setNewCatIsCombo(false)
                      setNewCatOnlyAddon(false)
                    }}
                    className={`py-1 px-1.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                      !newCatIsCombo && !newCatOnlyAddon
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Produtos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewCatIsCombo(true)
                      setNewCatOnlyAddon(false)
                      setNewCatDisplayMode('carousel')
                    }}
                    className={`py-1 px-1.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                      newCatIsCombo
                        ? 'bg-rose-600 text-white shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Combos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewCatIsCombo(false)
                      setNewCatOnlyAddon(true)
                    }}
                    className={`py-1 px-1.5 rounded-md text-[10px] font-bold transition cursor-pointer ${
                      newCatOnlyAddon
                        ? 'bg-indigo-600 text-white shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Só Acomp.
                  </button>
                </div>
                {newCatOnlyAddon && (
                  <p className="text-[10px] text-indigo-700 font-semibold leading-snug">
                    🔒 Não aparece à venda avulsa no cardápio — usada só como acompanhamento/combo.
                  </p>
                )}
              </div>

              {/* Estilo de exibição no cardápio */}
              <div className="space-y-1">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                  Formato no cardápio
                </div>
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-200/70">
                  <button
                    type="button"
                    onClick={() => setNewCatDisplayMode('default')}
                    className={`py-1 px-2 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      newCatDisplayMode === 'default'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Lista Padrão
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewCatDisplayMode('carousel')}
                    className={`py-1 px-2 rounded-md text-[11px] font-bold transition cursor-pointer ${
                      newCatDisplayMode === 'carousel'
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'text-slate-500'
                    }`}
                  >
                    Faixa Carrossel
                  </button>
                </div>
              </div>

              {/* Foto do círculo no cardápio (opcional) */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0">
                    {newCatImg ? (
                      <img
                        src={
                          newCatImg.startsWith('http') || newCatImg.startsWith('/')
                            ? newCatImg
                            : `/uploads/${newCatImg}`
                        }
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-sm">{newCatEmoji || '🍴'}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-slate-700 leading-tight">
                      Foto do círculo (opcional)
                    </div>
                    <div className="text-[10px] text-slate-400 leading-tight">
                      Aparece no topo do cardápio
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <label className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-rose-300 text-[11px] font-bold text-slate-600 cursor-pointer">
                    {newCatImg ? 'Trocar' : 'Escolher'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (!file) return
                        if (file.size > 5 * 1024 * 1024) {
                          notify('A imagem deve ter no máximo 5MB', 'err')
                          return
                        }
                        try {
                          const dataUrl = await new Promise<string>((resolve, reject) => {
                            const reader = new FileReader()
                            reader.onload = () => resolve(String(reader.result || ''))
                            reader.onerror = () =>
                              reject(new Error('Não foi possível ler a imagem'))
                            reader.readAsDataURL(file)
                          })
                          const up = await apiFetch<{ ok: boolean; url: string }>(
                            '/api/admin/products/upload-image',
                            {
                              method: 'POST',
                              body: JSON.stringify({ data_url: dataUrl }),
                            },
                          )
                          setNewCatImg(up.url || '')
                        } catch (err) {
                          notify(
                            err instanceof Error ? err.message : 'Erro ao enviar foto',
                            'err',
                          )
                        }
                      }}
                    />
                  </label>
                  {newCatImg && (
                    <button
                      type="button"
                      onClick={() => setNewCatImg('')}
                      className="p-1 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="Remover foto"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => setNewCatOpen(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:bg-slate-200/70 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createCategoryMut.isPending || !newCatName.trim()}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Criar Categoria
                </button>
              </div>
            </form>
          )}

          {/* Category Items (Horizontal scroll on mobile, vertical list on desktop) */}
          <div className="p-2 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
            <button
              type="button"
              onClick={() => setSelectedCatId('all')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 lg:w-full ${
                selectedCatId === 'all'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <span>Todos os Itens</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] tabular-nums ${
                  selectedCatId === 'all'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {visibleSegmentProducts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedCatId('combos')}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 lg:w-full ${
                selectedCatId === 'combos'
                  ? 'bg-rose-600 text-white shadow-2xs'
                  : 'text-rose-700 bg-rose-50/70 hover:bg-rose-50'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5" />
                Combos
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] tabular-nums ${
                  selectedCatId === 'combos'
                    ? 'bg-white/20 text-white'
                    : 'bg-white text-rose-700'
                }`}
              >
                {combos.filter((c) => (c.categoria_id || 0) === 0).length}
              </span>
            </button>

            {/* Categoria automática Promoções / Descontos (só aparece quando há produtos com desconto!) */}
            {promoProducts.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedCatId('promos')}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 lg:w-full ${
                  selectedCatId === 'promos'
                    ? 'bg-emerald-600 text-white shadow-2xs'
                    : 'text-emerald-700 bg-emerald-50/80 hover:bg-emerald-50'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Percent className="w-3.5 h-3.5" />
                  Descontos
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] tabular-nums ${
                    selectedCatId === 'promos'
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-emerald-700'
                  }`}
                >
                  {promoProducts.length}
                </span>
              </button>
            )}

            {sortedCategories.map((cat) => {
              const active = selectedCatId === cat.cat_id
              const count =
                cat.is_combo_cat === 1
                  ? combos.filter((c) => c.categoria_id === cat.cat_id).length
                  : countByCat.get(cat.cat_id) || 0
              const isEditing = editingCatId === cat.cat_id

              if (isEditing) {
                return (
                  <form
                    key={cat.cat_id}
                    onSubmit={(e) => {
                      e.preventDefault()
                      if (editingCatName.trim()) {
                        updateCategoryMut.mutate({ c: cat, name: editingCatName })
                      }
                    }}
                    className="flex items-center gap-1.5 p-1.5 rounded-xl bg-rose-50 border border-rose-200 shrink-0 lg:w-full"
                  >
                    <input
                      autoFocus
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      className="flex-1 min-w-[110px] px-2 py-1 rounded-lg bg-white border border-rose-200 text-xs font-bold outline-none"
                    />
                    <button
                      type="submit"
                      className="p-1 rounded-lg bg-rose-600 text-white cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )
              }

              const isDropTarget = dragOverCatId === cat.cat_id
              const isFeaturedAcai =
                cat.is_combo_cat === 1 && /monte.*a[çc]a[íi]/i.test(cat.cat_descr)
              const isFeaturedSorvete =
                cat.is_combo_cat === 1 && /monte.*sorvet/i.test(cat.cat_descr)
              const isFeaturedBuilder = isFeaturedAcai || isFeaturedSorvete
              const isIngredientCat = isSweetIngredientCategory(cat)
              return (
                <div
                  key={cat.cat_id}
                  onClick={() => setSelectedCatId(cat.cat_id)}
                  onDragOver={(e) => {
                    if (draggingPrdId !== null) {
                      e.preventDefault()
                      setDragOverCatId(cat.cat_id)
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverCatId === cat.cat_id) setDragOverCatId(null)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    setDragOverCatId(null)
                    if (draggingPrdId !== null) {
                      batchActionMut.mutate({
                        action: 'move',
                        product_ids: [draggingPrdId],
                        target_category_id: cat.cat_id,
                      })
                      setDraggingPrdId(null)
                    }
                  }}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 lg:w-full ${
                    isDropTarget
                      ? 'bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500 scale-[1.01]'
                      : isFeaturedAcai
                        ? active
                          ? 'bg-purple-600 text-white shadow-sm shadow-purple-600/25'
                          : 'bg-gradient-to-r from-purple-50 to-fuchsia-50 text-purple-900 border border-purple-200 hover:border-purple-300'
                        : isFeaturedSorvete
                          ? active
                            ? 'bg-pink-600 text-white shadow-sm shadow-pink-600/25'
                            : 'bg-gradient-to-r from-pink-50 to-rose-50 text-pink-900 border border-pink-200 hover:border-pink-300'
                          : active
                            ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/80'
                            : 'text-slate-600 hover:bg-slate-50'
                  } ${cat.cat_disponivel === 0 && !isIngredientCat ? 'opacity-55' : ''}`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {isFeaturedBuilder ? (
                      <span className="text-sm leading-none shrink-0">
                        {isFeaturedAcai ? '🍧' : '🍨'}
                      </span>
                    ) : (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          isIngredientCat
                            ? 'bg-indigo-400'
                            : cat.cat_disponivel === 1
                              ? 'bg-emerald-500'
                              : 'bg-slate-300'
                        }`}
                      />
                    )}
                    <span className={`truncate ${isFeaturedBuilder ? 'font-extrabold' : ''}`}>
                      {cat.cat_descr}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isIngredientCat && (
                      <span
                        className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70"
                        title="Categoria interna usada no Monte seu Açaí / Sorvete (não aparece avulsa para o cliente)"
                      >
                        Só montagem
                      </span>
                    )}
                    {isFeaturedBuilder && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wide ${
                          active
                            ? 'bg-white/20 text-white'
                            : isFeaturedAcai
                              ? 'bg-purple-200/80 text-purple-900'
                              : 'bg-pink-200/80 text-pink-900'
                        }`}
                      >
                        Destaque
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] tabular-nums ${
                        active
                          ? isFeaturedBuilder
                            ? 'bg-white text-slate-900 font-extrabold'
                            : 'bg-rose-600 text-white'
                          : isFeaturedAcai
                            ? 'bg-purple-600 text-white'
                            : isFeaturedSorvete
                              ? 'bg-pink-600 text-white'
                              : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                </div>
              )
            })}

            {/* Atalhos rápidos na lista de Categorias para criar estrutura separada de Açaí / Sorvete */}
            {(selectedSegments.includes('acaiteria') || selectedSegments.includes('sorveteria')) && (() => {
              const existingLower = new Set(categories.map((c) => c.cat_descr.trim().toLowerCase()))
              const desiredCats: Array<{ name: string; emoji: string; isCombo?: boolean }> = []
              if (selectedSegments.includes('acaiteria')) {
                desiredCats.push(
                  { name: 'Monte seu Açaí', emoji: '🍧', isCombo: true },
                  { name: 'Bases & Cremes', emoji: '🍨' },
                  { name: 'Acompanhamentos', emoji: '🥜' },
                  { name: 'Frutas', emoji: '🍓' },
                  { name: 'Caldas & Coberturas', emoji: '🍫' },
                  { name: 'Adicionais', emoji: '✨' },
                )
              }
              if (selectedSegments.includes('sorveteria')) {
                desiredCats.push(
                  { name: 'Monte seu Sorvete', emoji: '🍨', isCombo: true },
                  { name: 'Sabores de Sorvete', emoji: '🍦' },
                  { name: 'Caldas & Coberturas', emoji: '🍫' },
                  { name: 'Acompanhamentos', emoji: '🥜' },
                  { name: 'Adicionais', emoji: '✨' },
                )
              }
              const dedupMissing: Array<{ name: string; emoji: string; isCombo?: boolean }> = []
              const seen = new Set<string>()
              for (const item of desiredCats) {
                const k = item.name.toLowerCase()
                if (!existingLower.has(k) && !seen.has(k)) {
                  seen.add(k)
                  dedupMissing.push(item)
                }
              }
              if (dedupMissing.length === 0) return null
              return (
                <div className="shrink-0 lg:w-full mt-1.5 pt-2 border-t border-slate-100 space-y-1.5">
                  <button
                    type="button"
                    disabled={quickCreateSweetStructureMut.isPending}
                    onClick={() => quickCreateSweetStructureMut.mutate(dedupMissing)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-extrabold border border-dashed border-purple-300 bg-purple-50/70 text-purple-800 hover:bg-purple-100 transition cursor-pointer disabled:opacity-50"
                  >
                    <span className="truncate">
                      {quickCreateSweetStructureMut.isPending
                        ? 'Criando categorias e itens...'
                        : '✨ Criar categorias + itens prontos'}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-purple-200/80 text-purple-900 shrink-0">
                      +{dedupMissing.length}
                    </span>
                  </button>
                  <div className="flex flex-wrap gap-1 px-0.5">
                    {dedupMissing.map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        disabled={quickCreateSweetStructureMut.isPending}
                        onClick={() =>
                          quickCreateSweetStructureMut.mutate([item])
                        }
                        className="px-2 py-0.5 rounded-md bg-white hover:bg-purple-50 border border-slate-200 text-[10px] font-bold text-slate-600 cursor-pointer"
                        title={`Criar apenas a categoria ${item.name}`}
                      >
                        + {item.emoji} {item.name}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })()}
          </div>
        </aside>

        {/* RIGHT COLUMN: Products of Selected Category (or Combos) */}
        <section className="lg:col-span-8 xl:col-span-9 space-y-4">
          {selectedCatId === 'combos' ? (
            <CombosPanel
              combos={combos}
              products={visibleSegmentProducts}
              search={search}
              statusFilter={statusFilter}
              storeSegment={storeSegment}
              onNotify={notify}
            />
          ) : (
            <>
          {/* Header da Categoria Automática de Descontos */}
          {selectedCatId === 'promos' && (
            <div className="bg-white rounded-2xl border border-emerald-200/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-base font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Percent className="w-4 h-4 text-emerald-600" />
                    Produtos com Desconto
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700">
                    Automático
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Estes itens aparecem automaticamente na faixa de Promoções do cardápio. Ao remover todos os descontos, esta seção some sozinha.
                </p>
              </div>
              <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-xl">
                {promoProducts.length} oferta(s) ativa(s)
              </span>
            </div>
          )}

          {/* Category Context Header */}
          {selectedCategoryObj && (
            <>
              <div className="bg-white rounded-2xl border border-slate-200/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display text-base font-extrabold text-slate-900">
                      {selectedCategoryObj.cat_emoji ? `${selectedCategoryObj.cat_emoji} ` : ''}
                      {selectedCategoryObj.cat_descr}
                    </h2>
                    {isSweetIngredientCategory(selectedCategoryObj) ? (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-200/80">
                        Não está à venda avulsa
                      </span>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          selectedCategoryObj.cat_disponivel === 1
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {selectedCategoryObj.cat_disponivel === 1 ? 'Visível' : 'Pausada'}
                      </span>
                    )}
                  {selectedCategoryObj.is_combo_cat === 1 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700">
                      Junção / Combos
                    </span>
                  )}
                  {selectedCategoryObj.display_mode === 'carousel' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700">
                      Faixa Carrossel
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {selectedCategoryObj.is_combo_cat === 1
                    ? `${combos.filter((c) => c.categoria_id === selectedCategoryObj.cat_id).length} combo(s) nesta categoria`
                    : `${filteredProducts.length} item(ns) nesta categoria`}
                </p>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {selectedCategoryObj.is_combo_cat !== 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setAddExistingIds([])
                        setAddExistingSearch('')
                        setAddExistingMode('move')
                        setAddExistingOpen(true)
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Produto Existente
                    </button>
                    <button
                      type="button"
                      onClick={openNewProduct}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Criar Novo
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() =>
                    toggleCategoryMut.mutate({
                      id: selectedCategoryObj.cat_id,
                      payload: {
                        display_mode:
                          selectedCategoryObj.display_mode === 'carousel'
                            ? 'default'
                            : 'carousel',
                      },
                    })
                  }
                  title="Alternar exibição no cardápio entre Lista Padrão e Faixa Carrossel"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${
                    selectedCategoryObj.display_mode === 'carousel'
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {selectedCategoryObj.display_mode === 'carousel'
                    ? 'Faixa Carrossel'
                    : 'Lista Padrão'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    toggleCategoryMut.mutate({
                      id: selectedCategoryObj.cat_id,
                      payload: {
                        is_combo_cat: selectedCategoryObj.is_combo_cat === 1 ? 0 : 1,
                      },
                    })
                  }
                  title="Alternar entre categoria de Produtos Individuais ou Combos (Junção de Produtos)"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition ${
                    selectedCategoryObj.is_combo_cat === 1
                      ? 'bg-rose-50 border-rose-200 text-rose-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  {selectedCategoryObj.is_combo_cat === 1
                    ? 'Modo Combos'
                    : 'Virar Combos'}
                </button>
                <div className="relative flex items-center gap-1">
                  <label
                    title="Trocar foto do círculo desta categoria no cardápio"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    {selectedCategoryObj.cat_img ? (
                      <img
                        src={
                          selectedCategoryObj.cat_img.startsWith('http') ||
                          selectedCategoryObj.cat_img.startsWith('/')
                            ? selectedCategoryObj.cat_img
                            : `/uploads/${selectedCategoryObj.cat_img}`
                        }
                        alt=""
                        className="w-4 h-4 rounded-full object-cover"
                      />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Foto</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (!file) return
                        if (file.size > 5 * 1024 * 1024) {
                          notify('A imagem deve ter no máximo 5MB', 'err')
                          return
                        }
                        try {
                          const dataUrl = await new Promise<string>((resolve, reject) => {
                            const reader = new FileReader()
                            reader.onload = () => resolve(String(reader.result || ''))
                            reader.onerror = () =>
                              reject(new Error('Não foi possível ler a imagem'))
                            reader.readAsDataURL(file)
                          })
                          const up = await apiFetch<{ ok: boolean; url: string }>(
                            '/api/admin/products/upload-image',
                            {
                              method: 'POST',
                              body: JSON.stringify({ data_url: dataUrl }),
                            },
                          )
                          toggleCategoryMut.mutate({
                            id: selectedCategoryObj.cat_id,
                            payload: { cat_img: up.url || '' },
                          })
                        } catch (err) {
                          notify(
                            err instanceof Error ? err.message : 'Erro ao enviar foto',
                            'err',
                          )
                        }
                      }}
                    />
                  </label>
                  {selectedCategoryObj.cat_img && (
                    <button
                      type="button"
                      title="Remover foto personalizada (voltar para automático)"
                      onClick={() =>
                        toggleCategoryMut.mutate({
                          id: selectedCategoryObj.cat_id,
                          payload: { cat_img: '' },
                        })
                      }
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setEmojiPickerOpen((v) => !v)}
                    title="Escolher figurinha / emoji para a categoria"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <span>{selectedCategoryObj.cat_emoji || segmentMeta.emoji}</span>
                    <span>Figurinha</span>
                  </button>
                  {emojiPickerOpen && (
                    <div className="absolute right-0 mt-1.5 w-64 p-3 rounded-2xl bg-white border border-slate-200 shadow-xl z-40 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold text-slate-700">
                          Escolha um emoji
                        </span>
                        {selectedCategoryObj.cat_emoji && (
                          <button
                            type="button"
                            onClick={() => {
                              toggleCategoryMut.mutate({
                                id: selectedCategoryObj.cat_id,
                                payload: { cat_emoji: '' },
                              })
                              setEmojiPickerOpen(false)
                            }}
                            className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-7 gap-1">
                        {CATEGORY_EMOJIS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              toggleCategoryMut.mutate({
                                id: selectedCategoryObj.cat_id,
                                payload: { cat_emoji: em },
                              })
                              setEmojiPickerOpen(false)
                            }}
                            className={`h-8 rounded-lg text-base flex items-center justify-center transition cursor-pointer ${
                              selectedCategoryObj.cat_emoji === em
                                ? 'bg-rose-100 ring-2 ring-rose-400'
                                : 'hover:bg-slate-100'
                            }`}
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCatId(selectedCategoryObj.cat_id)
                    setEditingCatName(selectedCategoryObj.cat_descr)
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Renomear
                </button>
                <button
                  type="button"
                  onClick={() =>
                    toggleCategoryMut.mutate({
                      id: selectedCategoryObj.cat_id,
                      payload: {
                        show_img: selectedCategoryObj.show_img === 0 ? 1 : 0,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {selectedCategoryObj.show_img === 0 ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" /> Fotos Ocultas
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 text-emerald-600" /> Com Fotos
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    toggleCategoryMut.mutate({
                      id: selectedCategoryObj.cat_id,
                      payload: {
                        cat_disponivel:
                          selectedCategoryObj.cat_disponivel === 1 ? 0 : 1,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {selectedCategoryObj.cat_disponivel === 1 ? 'Pausar' : 'Ativar'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      confirm(
                        `Excluir a categoria "${selectedCategoryObj.cat_descr}"?`,
                      )
                    ) {
                      deleteCategoryMut.mutate(selectedCategoryObj.cat_id)
                    }
                  }}
                  className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="Excluir categoria"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              </div>
              {isSweetIngredientCategory(selectedCategoryObj) && (
                <div className="px-4 py-3 rounded-2xl bg-indigo-50/80 border border-indigo-200/80 text-xs text-indigo-900 flex items-start gap-2.5">
                  <span className="text-base leading-none mt-0.5 shrink-0">🔒</span>
                  <div className="leading-snug">
                    <strong className="font-extrabold">
                      Observação: esta categoria NÃO está à venda avulsa no cardápio.
                    </strong>{' '}
                    O cliente não consegue comprar esses itens sozinhos — eles aparecem apenas dentro do{' '}
                    <strong>Monte seu Açaí / Monte seu Sorvete</strong>. Use esta lista para controlar o estoque (se pausar um item aqui, ele some lá automaticamente).
                  </div>
                </div>
              )}
            </>
          )}

          {/* Product List (or CombosPanel when category is a Combo/Bundle category) */}
          {selectedCategoryObj?.is_combo_cat === 1 ? (
            <CombosPanel
              combos={combos}
              products={visibleSegmentProducts}
              search={search}
              statusFilter={statusFilter}
              categoryId={selectedCategoryObj.cat_id}
              categoryName={selectedCategoryObj.cat_descr}
              storeSegment={storeSegment}
              onNotify={notify}
            />
          ) : isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-28 rounded-2xl bg-white border border-slate-200/70 animate-pulse"
                />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-14 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <ImageIcon className="w-6 h-6" />
              </div>
              <div className="font-display font-bold text-slate-800">
                Nenhum item encontrado
              </div>
              <p className="text-xs text-slate-400">
                {selectedCategoryObj
                  ? `Adicione um produto já existente ou crie um novo dentro de "${selectedCategoryObj.cat_descr}".`
                  : 'Clique em "Novo Item" para adicionar ao seu cardápio.'}
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                {selectedCategoryObj &&
                  (selectedSegments.includes('acaiteria') ||
                    selectedSegments.includes('sorveteria')) &&
                  getDefaultItemsForSweetCategory(selectedCategoryObj.cat_descr).length > 0 && (
                    <button
                      type="button"
                      disabled={populateSweetCategoryMut.isPending}
                      onClick={() =>
                        populateSweetCategoryMut.mutate({
                          catId: selectedCategoryObj.cat_id,
                          catName: selectedCategoryObj.cat_descr,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold cursor-pointer transition disabled:opacity-50"
                    >
                      <span>✨</span>
                      <span>
                        {populateSweetCategoryMut.isPending
                          ? 'Preenchendo...'
                          : `Preencher itens padrão (${getDefaultItemsForSweetCategory(selectedCategoryObj.cat_descr).length})`}
                      </span>
                    </button>
                  )}
                {selectedCategoryObj && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddExistingIds([])
                      setAddExistingSearch('')
                      setAddExistingMode('move')
                      setAddExistingOpen(true)
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar produto existente
                  </button>
                )}
                <button
                  type="button"
                  onClick={openNewProduct}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer transition"
                >
                  <Plus className="w-4 h-4" />
                  {selectedCategoryObj ? 'Criar novo produto' : 'Criar primeiro item'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {(() => {
                // Quando em "Todos os Itens", agrupa por categoria configurada; caso contrário exibe lista direta
                const groupsToRender: Array<{
                  key: string
                  title: string | null
                  catId?: number
                  badge?: string
                  items: Product[]
                }> =
                  selectedCatId === 'all'
                    ? [
                        ...sortedCategories
                          .filter((c) => c.is_combo_cat !== 1)
                          .map((c) => ({
                            key: `cat-${c.cat_id}`,
                            title: `${c.cat_emoji ? `${c.cat_emoji} ` : ''}${c.cat_descr}`,
                            catId: c.cat_id,
                            badge:
                              c.display_mode === 'carousel' ? 'Faixa Carrossel' : undefined,
                            items: filteredProducts.filter(
                              (p) => p.prd_categoria === c.cat_id,
                            ),
                          }))
                          .filter((g) => g.items.length > 0),
                        ...(() => {
                          const knownIds = new Set(sortedCategories.map((c) => c.cat_id))
                          const uncat = filteredProducts.filter(
                            (p) => !knownIds.has(p.prd_categoria),
                          )
                          return uncat.length > 0
                            ? [{ key: 'uncat', title: 'Sem categoria', items: uncat }]
                            : []
                        })(),
                      ]
                    : [{ key: 'flat', title: null, items: filteredProducts }]

                return groupsToRender.map((grp) => (
                  <div key={grp.key} className="space-y-2.5">
                    {grp.title && (
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-sm font-extrabold text-slate-800">
                            {grp.title}
                          </h3>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold tabular-nums">
                            {grp.items.length}
                          </span>
                          {grp.badge && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[10px] font-bold">
                              {grp.badge}
                            </span>
                          )}
                        </div>
                        {grp.catId && (
                          <button
                            type="button"
                            onClick={() => setSelectedCatId(grp.catId!)}
                            className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            Gerenciar categoria →
                          </button>
                        )}
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {grp.items.map((p) => {
                const imgUrl = resolveImgUrl(p.prd_img)
                const complementsCount =
                  (p.addon_ids?.length || 0) + (p.group_ids?.length || 0)
                const isPaused = p.prd_disponivel !== 1
                const isSelected = selectedIds.includes(p.prd_id)

                return (
                  <article
                    key={p.prd_id}
                    draggable={!selectMode}
                    onDragStart={() => setDraggingPrdId(p.prd_id)}
                    onDragEnd={() => {
                      setDraggingPrdId(null)
                      setDragOverCatId(null)
                    }}
                    onClick={() =>
                      selectMode ? toggleSelectId(p.prd_id) : openEditProduct(p)
                    }
                    className={`group bg-white rounded-2xl border p-3.5 transition cursor-pointer flex gap-3 items-stretch ${
                      isSelected
                        ? 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/20'
                        : 'border-slate-200/80 hover:border-rose-300 hover:shadow-md'
                    } ${isPaused ? 'opacity-65 bg-slate-50/70' : ''}`}
                  >
                    {/* Drag handle or selection checkbox */}
                    <div className="flex items-center shrink-0">
                      {selectMode ? (
                        <div
                          className={`w-5 h-5 rounded-md border flex items-center justify-center transition ${
                            isSelected
                              ? 'bg-rose-600 border-rose-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                        </div>
                      ) : (
                        <GripVertical
                          className="w-4 h-4 text-slate-300 group-hover:text-slate-400 cursor-grab"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    {/* Thumbnail */}
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center relative">
                      {imgUrl && p.prd_show_img !== 0 ? (
                        <img
                          src={imgUrl}
                          alt={p.prd_descr}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        />
                      ) : (
                        <ImageIcon className="w-6 h-6 text-slate-300" />
                      )}
                      {isPaused && (
                        <span className="absolute inset-x-1 bottom-1 py-0.5 rounded-md bg-slate-900/80 text-white text-[9px] font-extrabold text-center uppercase">
                          Pausado
                        </span>
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <h3 className="font-bold text-sm text-slate-900 group-hover:text-rose-700 transition truncate">
                              {p.prd_descr}
                            </h3>
                            {(p.prd_preco_promo || 0) > 0 &&
                              (p.prd_preco_promo || 0) < p.prd_preco && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-extrabold shrink-0">
                                  -
                                  {Math.round(
                                    ((p.prd_preco - (p.prd_preco_promo || 0)) /
                                      p.prd_preco) *
                                      100,
                                  )}
                                  %
                                </span>
                              )}
                          </div>
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {(p.prd_preco_promo || 0) > 0 &&
                              (p.prd_preco_promo || 0) < p.prd_preco && (
                                <button
                                  type="button"
                                  onClick={() => clearPromoMut.mutate(p.prd_id)}
                                  title="Remover desconto"
                                  className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10px] font-bold cursor-pointer"
                                >
                                  Tirar desc.
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => openEditProduct(p, 'complementos')}
                              title="Gerenciar adicionais e grupos deste produto"
                              className={`px-2 py-1 rounded-lg text-[10px] font-extrabold transition cursor-pointer inline-flex items-center gap-1 ${
                                (p.addon_ids?.length || 0) + (p.group_ids?.length || 0) > 0
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-rose-700'
                              }`}
                            >
                              <Plus className="w-3 h-3" />
                              {(p.addon_ids?.length || 0) + (p.group_ids?.length || 0) > 0
                                ? `${(p.addon_ids?.length || 0) + (p.group_ids?.length || 0)} Adic.`
                                : 'Adicionais'}
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleFeaturedMut.mutate(p.prd_id)}
                              title={
                                featuredIds.includes(p.prd_id)
                                  ? `Remover de "${companyTheme?.featured_title || 'Destaques da Casa'}"`
                                  : `Ativar em "${companyTheme?.featured_title || 'Destaques da Casa'}"`
                              }
                              className={`p-1.5 rounded-lg transition cursor-pointer ${
                                featuredIds.includes(p.prd_id)
                                  ? 'text-amber-500 bg-amber-50 hover:bg-amber-100'
                                  : 'text-slate-300 hover:text-amber-500 hover:bg-amber-50/70'
                              }`}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  featuredIds.includes(p.prd_id) ? 'fill-amber-400' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateProductMut.mutate(p)}
                              title="Duplicar item"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleProductMut.mutate({
                                  id: p.prd_id,
                                  disponivel: isPaused ? 1 : 0,
                                })
                              }
                              title={isPaused ? 'Ativar item' : 'Pausar item'}
                              className={`w-9 h-5 rounded-full transition relative cursor-pointer ${
                                isPaused ? 'bg-slate-300' : 'bg-emerald-500'
                              }`}
                            >
                              <span
                                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-xs transition-all ${
                                  isPaused ? 'left-0.5' : 'left-4.5'
                                }`}
                              />
                            </button>
                          </div>
                        </div>

                        {p.prd_obs && (
                          <p className="text-xs text-slate-500 line-clamp-2 mt-0.5 leading-relaxed">
                            {p.prd_obs}
                          </p>
                        )}
                      </div>

                      <div
                        className="mt-2.5 flex items-center justify-between gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {/* Inline 1-click price editor (ou chips de tamanho/preço para bebidas e itens com tamanhos) */}
                        {(() => {
                          let cardSizeVariants: Array<{ label: string; price_cents: number }> = []
                          try {
                            const cfg = p.config_json ? JSON.parse(p.config_json) : null
                            if (Array.isArray(cfg?.size_variants)) {
                              cardSizeVariants = cfg.size_variants.filter(
                                (v: { label?: string; price_cents?: number }) => Boolean(v?.label),
                              )
                            }
                          } catch {
                            // ignore
                          }

                          if (p.tipo_produto === 'bebida' || cardSizeVariants.length >= 2) {
                            return (
                              <button
                                type="button"
                                onClick={() => openEditProduct(p)}
                                title="Clique para editar o preço de cada tamanho"
                                className="flex flex-wrap items-center gap-1 text-left cursor-pointer group/sz"
                              >
                                {cardSizeVariants.length > 0 ? (
                                  cardSizeVariants.map((sv) => (
                                    <span
                                      key={sv.label}
                                      className="px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200/80 text-[11px] font-extrabold text-sky-900 group-hover/sz:border-sky-400 transition tabular-nums"
                                    >
                                      {sv.label} · {formatBRL(sv.price_cents || p.prd_preco)}
                                    </span>
                                  ))
                                ) : (
                                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] font-extrabold text-slate-700 group-hover/sz:border-rose-300 transition tabular-nums">
                                    {formatBRL(p.prd_preco)} · Editar tamanhos
                                  </span>
                                )}
                              </button>
                            )
                          }

                          return inlinePriceId === p.prd_id ? (
                            <form
                              onSubmit={(e) => {
                                e.preventDefault()
                                inlinePriceMut.mutate({
                                  id: p.prd_id,
                                  prd_preco: parseReaisToCents(inlinePriceVal),
                                })
                              }}
                              className="flex items-center gap-1"
                            >
                              <input
                                autoFocus
                                value={inlinePriceVal}
                                onChange={(e) =>
                                  setInlinePriceVal(maskMoneyInput(e.target.value))
                                }
                                onBlur={() => setInlinePriceId(null)}
                                className="w-24 px-2 py-1 rounded-lg border border-rose-400 text-xs font-extrabold text-slate-900 outline-none"
                              />
                              <button
                                type="submit"
                                onMouseDown={(e) => e.preventDefault()}
                                className="p-1 rounded-lg bg-rose-600 text-white cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setInlinePriceId(p.prd_id)
                                setInlinePriceVal(centsToInput(p.prd_preco))
                              }}
                              title="Clique para editar o preço rápido"
                              className="font-display text-sm font-extrabold text-slate-900 hover:text-rose-600 px-1.5 py-0.5 -ml-1.5 rounded-lg hover:bg-rose-50 transition tabular-nums cursor-pointer inline-flex items-center gap-1.5"
                            >
                              {(p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco ? (
                                <>
                                  <span className="text-emerald-600">
                                    {formatBRL(p.prd_preco_promo!)}
                                  </span>
                                  <span className="text-xs line-through text-slate-400 font-semibold">
                                    {formatBRL(p.prd_preco)}
                                  </span>
                                </>
                              ) : (
                                formatBRL(p.prd_preco)
                              )}
                            </button>
                          )
                        })()}

                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
                          {(() => {
                            try {
                              if (p.config_json && JSON.parse(p.config_json)?.only_addon) {
                                return (
                                  <span
                                    className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10px] font-extrabold shrink-0"
                                    title="Não aparece à venda avulsa — usado só como acompanhamento/combo"
                                  >
                                    🔒 Só acompanhamento
                                  </span>
                                )
                              }
                            } catch {
                              // ignore
                            }
                            return null
                          })()}
                          {p.tipo_produto === 'pizza' && (p.max_sabores || 1) > 1 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold shrink-0">
                              🍕 Até {p.max_sabores} sabores
                            </span>
                          )}
                          {(p.qtd_step || 1) > 1 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[10px] font-extrabold shrink-0">
                              🍣 {p.qtd_step} em {p.qtd_step} {p.unidade_label || 'un'}
                            </span>
                          )}
                          {p.exige_ponto_carne === 1 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-extrabold shrink-0">
                              🍔 Ponto da carne
                            </span>
                          )}
                          {selectedCatId === 'all' && p.cat_descr && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-bold truncate max-w-[110px]">
                              {p.cat_descr}
                            </span>
                          )}
                          {complementsCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-orange-50 text-orange-700 text-[10px] font-bold">
                              <SlidersHorizontal className="w-2.5 h-2.5" />
                              {complementsCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                )
              })}
                    </div>
                  </div>
                ))
              })()}
            </div>
          )}
            </>
          )}
        </section>
      </div>

      {/* ==================== SLIDE-OVER PRODUCT EDITOR DRAWER ==================== */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <form
            onSubmit={onSubmitProduct}
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-lg h-full shadow-2xl flex flex-col anim-fade-in"
          >
            {/* Drawer Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  {editingPrd ? 'Editar Item' : 'Novo Item no Cardápio'}
                </h3>
                <p className="text-xs text-slate-400">
                  Configure detalhes, foto e complementos no mesmo lugar
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Internal 3-Tab Pill Switcher */}
            <div className="px-6 pt-3 pb-2 border-b border-slate-100 shrink-0">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
                {(
                  [
                    { id: 'geral', label: 'Geral & Foto' },
                    {
                      id: 'complementos',
                      label: `Adicionais (${prdAddonIds.length + prdGroupIds.length})`,
                    },
                    { id: 'avancado', label: 'Avançado' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDrawerTab(t.id)}
                    className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                      drawerTab === t.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {drawerTab === 'geral' && (
                <>
                  {/* Live Customer Card Preview */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3 text-rose-500" />
                        Prévia ao vivo no celular do cliente
                      </span>
                      <span>{prdDisponivel ? 'Visível' : 'Pausado'}</span>
                    </div>
                    <div className="bg-white rounded-xl border border-slate-200/80 p-3 flex items-stretch justify-between gap-3">
                      <div className="flex-1 min-w-0 flex flex-col justify-between">
                        <div>
                          <div className="font-bold text-xs text-slate-900 truncate">
                            {prdDescr.trim() || 'Nome do produto...'}
                          </div>
                          <div className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">
                            {prdObs.trim() || 'Descrição que aparece no cardápio...'}
                          </div>
                        </div>
                        <div className="mt-2 font-display text-xs font-extrabold text-slate-900">
                          {prdApartir ? 'A partir de ' : ''}
                          {formatBRL(parseReaisToCents(prdPreco || '0'))}
                        </div>
                      </div>
                      {prdShowImg && (
                        <div className="w-16 h-16 rounded-lg bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                          {resolveImgUrl(prdImg) ? (
                            <img
                              src={resolveImgUrl(prdImg)!}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 text-slate-300" />
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Photo Upload */}
                  <div className="flex items-center gap-4">
                    <div className="w-24 h-24 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                      {resolveImgUrl(prdImg) ? (
                        <img
                          src={resolveImgUrl(prdImg)!}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-7 h-7 text-slate-300" />
                      )}
                    </div>
                    <div className="flex-1 space-y-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0]
                          if (f) handleImageUpload(f)
                        }}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={uploadingImg}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingImg ? 'Enviando...' : 'Escolher Foto'}
                        </button>
                        {prdImg && (
                          <button
                            type="button"
                            onClick={() => setPrdImg('')}
                            className="px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            Remover
                          </button>
                        )}
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs text-slate-500 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={!prdShowImg}
                          onChange={(e) => setPrdShowImg(!e.target.checked)}
                        />
                        Não exibir foto no cardápio público
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Nome do produto *
                    </label>
                    <input
                      required
                      value={prdDescr}
                      onChange={(e) => {
                        const val = e.target.value
                        setPrdDescr(val)
                        if (!editingPrd) {
                          const lower = val.toLowerCase()
                          if (prdTipo !== 'pizza' && /\bpizza/.test(lower)) {
                            setPrdTipo('pizza')
                            setPrdMaxSabores((prev) => (prev < 2 ? 2 : prev))
                            setPrdQtdStep(1)
                            setPrdQtdMin(1)
                            setPrdExigePontoCarne(false)
                          } else if (
                            prdTipo !== 'bebida' &&
                            !/\bpizza/.test(lower) &&
                            /(coca|guaran|fanta|sprite|pepsi|suco|refri|água|agua|cervej|chopp|h2o|energ[eé]tico|t[oô]nic|mate|ch[aá]|kuat|sukita|monster|red\s?bull|limonada)/.test(
                              lower,
                            )
                          ) {
                            setPrdTipo('bebida')
                            setPrdQtdStep(1)
                            setPrdQtdMin(1)
                            setPrdUnidadeLabel('')
                            setPrdExigePontoCarne(false)
                          } else if (
                            prdTipo === 'sushi' &&
                            prdQtdStep > 1 &&
                            isUnitSushiItem(prdCat, val)
                          ) {
                            setPrdQtdStep(1)
                            setPrdQtdMin(1)
                            setPrdUnidadeLabel('')
                          }
                        }
                      }}
                      placeholder={segmentMeta.productPlaceholder}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-sm font-semibold"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Categoria
                      </label>
                      <select
                        value={prdCat}
                        onChange={(e) => {
                          const cid = Number(e.target.value)
                          setPrdCat(cid)
                          const inferred = inferProductType(cid, prdDescr)
                          setPrdTipo(inferred)
                          setPrdExigePontoCarne(inferred === 'burger')
                          if (inferred === 'sushi') {
                            const unitSushi = isUnitSushiItem(cid, prdDescr)
                            setPrdQtdStep(unitSushi ? 1 : 4)
                            setPrdQtdMin(unitSushi ? 1 : 4)
                            setPrdUnidadeLabel(unitSushi ? '' : 'peças')
                          }
                          if (inferred === 'pizza' || inferred === 'sorvete') {
                            setPrdMaxSabores((prev) => (prev < 2 ? 2 : prev))
                          } else {
                            setPrdMaxSabores(1)
                          }
                        }}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white text-sm font-semibold outline-none"
                      >
                        {sortedCategories.length === 0 && (
                          <option value={0}>Sem categoria (criar depois)</option>
                        )}
                        {sortedCategories.map((c) => (
                          <option key={c.cat_id} value={c.cat_id}>
                            {c.cat_descr}
                          </option>
                        ))}
                      </select>
                    </div>

                    {(() => {
                      const supportsSizes =
                        prdTipo === 'bebida' ||
                        prdTipo === 'acai' ||
                        prdTipo === 'sorvete' ||
                        prdTipo === 'pizza' ||
                        prdTipo === 'prato' ||
                        (prdTipo === 'sushi' && prdQtdStep === 1)
                      const activeSizes = supportsSizes
                        ? prdUnidadeLabel
                            .split(',')
                            .map((s) => s.trim())
                            .filter(
                              (s) =>
                                Boolean(s) &&
                                !/^(un|unidade|unidades|peça|peças|peca|pecas)$/i.test(s),
                            )
                        : []
                      if (
                        (prdTipo === 'bebida' && activeSizes.length >= 1) ||
                        activeSizes.length >= 2
                      ) {
                        const prices = activeSizes
                          .map((sz) => parseReaisToCents(prdSizePrices[sz] || '0'))
                          .filter((c) => c > 0)
                        const minCents =
                          prices.length > 0
                            ? Math.min(...prices)
                            : parseReaisToCents(prdPreco || '0')
                        return (
                          <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-slate-700">
                              Preço (definido nos tamanhos abaixo)
                            </label>
                            <div className="w-full px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-sm font-extrabold flex items-center justify-between gap-2">
                              <span>
                                {activeSizes.length > 1 ? 'A partir de ' : ''}
                                {formatBRL(minCents)}
                              </span>
                              <span className="text-[10px] font-bold text-emerald-700">
                                {activeSizes.length}{' '}
                                {activeSizes.length === 1 ? 'tamanho' : 'tamanhos'} ↓
                              </span>
                            </div>
                          </div>
                        )
                      }
                      return (
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold text-slate-700">
                            Preço (R$)
                          </label>
                          <input
                            value={prdPreco}
                            onChange={(e) => setPrdPreco(maskMoneyInput(e.target.value))}
                            placeholder="0,00"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-sm font-extrabold"
                          />
                        </div>
                      )
                    })()}
                  </div>

                  {/* Desconto / Promoção no Produto */}
                  {(() => {
                    const baseCents = parseReaisToCents(prdPreco || '0')
                    const promoCents = parseReaisToCents(prdPromoPreco || '0')
                    const validPromo =
                      prdPromoActive && promoCents > 0 && promoCents < baseCents
                    const pct = validPromo
                      ? Math.round(((baseCents - promoCents) / baseCents) * 100)
                      : 0
                    return (
                      <div className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                              <Percent className="w-3.5 h-3.5 text-emerald-600" />
                              Aplicar desconto neste produto
                            </div>
                            <p className="text-[11px] text-slate-500">
                              Ativa automaticamente a seção de Descontos no cardápio.
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={prdPromoActive}
                            onClick={() => {
                              const next = !prdPromoActive
                              setPrdPromoActive(next)
                              if (next && !prdPromoPreco && baseCents > 0) {
                                setPrdPromoPreco(
                                  centsToInput(Math.round(baseCents * 0.9)),
                                )
                              }
                            }}
                            className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 cursor-pointer ${
                              prdPromoActive
                                ? 'bg-emerald-500 justify-end'
                                : 'bg-slate-300 justify-start'
                            }`}
                          >
                            <span className="w-4.5 h-4.5 rounded-full bg-white shadow-xs" />
                          </button>
                        </div>

                        {prdPromoActive && (
                          <div className="space-y-2.5 pt-2 border-t border-slate-200/70">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] text-slate-500 mr-0.5">
                                Desconto rápido:
                              </span>
                              {[10, 15, 20, 25, 30].map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  disabled={baseCents <= 0}
                                  onClick={() =>
                                    setPrdPromoPreco(
                                      centsToInput(Math.round(baseCents * (1 - p / 100))),
                                    )
                                  }
                                  className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer disabled:opacity-40"
                                >
                                  -{p}%
                                </button>
                              ))}
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                Preço promocional (R$)
                              </label>
                              <input
                                value={prdPromoPreco}
                                onChange={(e) =>
                                  setPrdPromoPreco(maskMoneyInput(e.target.value))
                                }
                                placeholder="0,00"
                                className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-sm font-extrabold text-emerald-700 outline-none"
                              />
                            </div>

                            {validPromo ? (
                              <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 flex items-center justify-between">
                                <span>
                                  De <span className="line-through opacity-75">{formatBRL(baseCents)}</span> por{' '}
                                  <span>{formatBRL(promoCents)}</span>
                                </span>
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px]">
                                  -{pct}%
                                </span>
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-700 font-semibold">
                                O preço promocional precisa ser menor que {formatBRL(baseCents)}.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })()}

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Descrição / Ingredientes
                    </label>
                    <textarea
                      rows={3}
                      value={prdObs}
                      onChange={(e) => setPrdObs(e.target.value)}
                      placeholder={segmentMeta.descPlaceholder}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-sm"
                    />
                  </div>

                  {/* TIPO DE PRODUTO & REGRAS MULTI-SEGMENTO (Auto-detectado pela Categoria!) */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                          <span>
                            {prdTipo === 'pizza'
                              ? '🍕 Regras de Pizza'
                              : prdTipo === 'sushi'
                                ? '🍣 Regras de Sushi / Japonês'
                                : prdTipo === 'burger'
                                  ? '🍔 Regras de Hambúrguer'
                                  : prdTipo === 'acai'
                                    ? '🍧 Regras de Açaí'
                                    : prdTipo === 'sorvete'
                                      ? '🍨 Regras de Sorvete'
                                      : prdTipo === 'prato'
                                        ? '🍛 Regras de Prato / Marmita'
                                        : prdTipo === 'bebida'
                                          ? '🥤 Regras de Bebida'
                                          : '🍽️ Produto Padrão'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {storeSegment !== 'misto'
                            ? `Configurado pelo segmento da loja (${segmentMeta.label}).`
                            : 'Detectado automaticamente pela categoria.'}
                        </p>
                      </div>
                      {!editingPrd && (
                        <button
                          type="button"
                          onClick={() => setShowTypePicker((v) => !v)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0"
                        >
                          {showTypePicker ? 'Fechar' : 'Alterar tipo'}
                        </button>
                      )}
                    </div>

                    {!editingPrd && showTypePicker && (() => {
                      const allTypes = [
                        { id: 'padrao', label: '🍽️ Padrão' },
                        { id: 'pizza', label: '🍕 Pizza' },
                        { id: 'sushi', label: '🍣 Sushi' },
                        { id: 'burger', label: '🍔 Burger' },
                        { id: 'acai', label: '🍧 Açaí' },
                        { id: 'sorvete', label: '🍨 Sorvete' },
                        { id: 'prato', label: '🍛 Prato' },
                        { id: 'bebida', label: '🥤 Bebida' },
                      ]
                      const allowedSegmentTypes = new Set(
                        selectedSegments.map((s) => SEGMENT_CONFIGS[s]?.defaultProductType || 'padrao'),
                      )
                      const hasAcaiOrIce =
                        selectedSegments.includes('acaiteria') || selectedSegments.includes('sorveteria')
                      const visibleTypes =
                        !isMistoOnly && !showAllProductTypes
                          ? allTypes.filter(
                              (t) =>
                                allowedSegmentTypes.has(t.id) ||
                                (hasAcaiOrIce && (t.id === 'acai' || t.id === 'sorvete')) ||
                                t.id === 'bebida' ||
                                t.id === 'padrao' ||
                                t.id === prdTipo,
                            )
                          : allTypes
                      return (
                        <div className="space-y-2 pt-1">
                          <div className={`grid gap-1.5 ${visibleTypes.length <= 3 ? 'grid-cols-3' : 'grid-cols-4'}`}>
                            {visibleTypes.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  setPrdTipo(t.id)
                                  setShowTypePicker(false)
                                  if (t.id === 'pizza') {
                                    setPrdMaxSabores(2)
                                    setPrdRegraSabores('maior')
                                    setPrdQtdStep(1)
                                    setPrdQtdMin(1)
                                    setPrdExigePontoCarne(false)
                                  } else if (t.id === 'sushi') {
                                    setPrdMaxSabores(1)
                                    setPrdQtdStep(4)
                                    setPrdQtdMin(4)
                                    setPrdUnidadeLabel('peças')
                                    setPrdExigePontoCarne(false)
                                  } else if (t.id === 'burger') {
                                    setPrdMaxSabores(1)
                                    setPrdQtdStep(1)
                                    setPrdQtdMin(1)
                                    setPrdExigePontoCarne(true)
                                  } else if (t.id === 'sorvete') {
                                    setPrdMaxSabores(2)
                                    setPrdQtdStep(1)
                                    setPrdQtdMin(1)
                                    setPrdExigePontoCarne(false)
                                  } else {
                                    setPrdMaxSabores(1)
                                    setPrdQtdStep(1)
                                    setPrdQtdMin(1)
                                    setPrdExigePontoCarne(false)
                                  }
                                }}
                                className={`px-2 py-1.5 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                                  prdTipo === t.id
                                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {t.label}
                              </button>
                            ))}
                          </div>
                          {storeSegment !== 'misto' && (
                            <button
                              type="button"
                              onClick={() => setShowAllProductTypes((v) => !v)}
                              className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer"
                            >
                              {showAllProductTypes ? 'Mostrar apenas da minha loja' : 'Ver outros tipos de produto'}
                            </button>
                          )}
                        </div>
                      )
                    })()}

                    {/* ===== CAMPOS EXCLUSIVOS: PIZZA ===== */}
                    {prdTipo === 'pizza' && (
                      <div className="space-y-3 pt-1 border-t border-slate-200/80">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Máx. de sabores
                            </label>
                            <select
                              value={prdMaxSabores}
                              onChange={(e) => setPrdMaxSabores(Number(e.target.value))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            >
                              <option value={1}>1 sabor (inteira)</option>
                              <option value={2}>Até 2 sabores (meio a meio)</option>
                              <option value={3}>Até 3 sabores</option>
                              <option value={4}>Até 4 sabores</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Regra de preço
                            </label>
                            <select
                              value={prdRegraSabores}
                              onChange={(e) =>
                                setPrdRegraSabores(e.target.value === 'media' ? 'media' : 'maior')
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            >
                              <option value="maior">Maior valor</option>
                              <option value="media">Média dos sabores</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Tamanho / Fatias
                            </label>
                            <input
                              value={prdUnidadeLabel}
                              onChange={(e) => setPrdUnidadeLabel(e.target.value)}
                              placeholder="Ex: Grande (8 fatias)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Tipos de Massa (escolha única — separados por vírgula)
                          </label>
                          <input
                            value={prdSingleOptions}
                            onChange={(e) => setPrdSingleOptions(e.target.value)}
                            placeholder="Massa Tradicional, Massa Fina, Massa Pan"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Bordas disponíveis (separadas por vírgula)
                          </label>
                          <input
                            value={prdQuickOptions}
                            onChange={(e) => setPrdQuickOptions(e.target.value)}
                            placeholder="Borda Tradicional, Borda Catupiry, Borda Cheddar"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                          />
                        </div>
                      </div>
                    )}

                    {/* ===== CAMPOS EXCLUSIVOS: SUSHI / JAPONÊS ===== */}
                    {prdTipo === 'sushi' && (
                      <div className="space-y-3 pt-1 border-t border-slate-200/80">
                        <div>
                          <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                            Formato rápido do pedido
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { step: 4, min: 4, unit: 'peças', label: '4 em 4 peças' },
                              { step: 8, min: 8, unit: 'peças', label: '8 em 8 peças' },
                              { step: 2, min: 2, unit: 'peças', label: '2 em 2 peças' },
                              { step: 1, min: 1, unit: '', label: '1 em 1 (Temaki / Unidade)' },
                            ].map((preset) => {
                              const active = prdQtdStep === preset.step && prdQtdMin === preset.min
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => {
                                    setPrdQtdStep(preset.step)
                                    setPrdQtdMin(preset.min)
                                    if (preset.step > 1) {
                                      setPrdUnidadeLabel(preset.unit)
                                    } else if (/^(peça|peças|peca|pecas)$/i.test(prdUnidadeLabel.trim())) {
                                      setPrdUnidadeLabel('')
                                    }
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border cursor-pointer transition ${
                                    active
                                      ? 'bg-sky-600 text-white border-sky-600'
                                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        {prdQtdStep === 1 ? (
                          <div className="space-y-2.5 p-3 rounded-xl bg-white border border-sky-200/80">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <label className="block text-[11px] font-extrabold text-sky-900">
                                🍙 Tamanhos e Preços por Unidade (opcional — ex.: Temaki)
                              </label>
                              <div className="flex items-center gap-1 flex-wrap">
                                {[
                                  { label: 'Mini / Trad / Grande', val: 'Mini, Tradicional, Grande' },
                                  { label: 'P / M / G', val: 'Pequeno, Médio, Grande' },
                                  { label: 'Único', val: '' },
                                ].map((p) => (
                                  <button
                                    key={p.label}
                                    type="button"
                                    onClick={() => setPrdUnidadeLabel(p.val)}
                                    className="px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[10px] font-bold text-sky-800 cursor-pointer"
                                  >
                                    {p.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <input
                              value={prdUnidadeLabel}
                              onChange={(e) => setPrdUnidadeLabel(e.target.value)}
                              placeholder="Ex: Mini, Tradicional, Grande (deixe vazio se tiver só 1 tamanho)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white text-xs font-semibold outline-none"
                            />
                            {(() => {
                              const sizes = prdUnidadeLabel
                                .split(',')
                                .map((s) => s.trim())
                                .filter(
                                  (s) =>
                                    Boolean(s) &&
                                    !/^(un|unidade|unidades|peça|peças|peca|pecas)$/i.test(s),
                                )
                              if (sizes.length === 0) return null
                              return (
                                <div className="space-y-1.5 pt-1">
                                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                                    Preço de cada tamanho (R$)
                                  </div>
                                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                    {sizes.map((sz) => (
                                      <div
                                        key={sz}
                                        className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1"
                                      >
                                        <div className="text-[11px] font-extrabold text-slate-700 truncate">
                                          {sz}
                                        </div>
                                        <input
                                          value={prdSizePrices[sz] ?? ''}
                                          onChange={(e) =>
                                            setPrdSizePrices((prev) => ({
                                              ...prev,
                                              [sz]: maskMoneyInput(e.target.value),
                                            }))
                                          }
                                          placeholder={prdPreco || '0,00'}
                                          className="w-full px-2 py-1 rounded-md border border-slate-200 bg-white text-xs font-extrabold text-slate-900 outline-none"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )
                            })()}
                          </div>
                        ) : (
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              De quantas em quantas
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={prdQtdStep}
                              onChange={(e) => {
                                const v = Math.max(1, Number(e.target.value) || 1)
                                setPrdQtdStep(v)
                                if (prdQtdMin < v) setPrdQtdMin(v)
                              }}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Pedido mínimo
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={200}
                              value={prdQtdMin}
                              onChange={(e) =>
                                setPrdQtdMin(Math.max(prdQtdStep, Number(e.target.value) || 1))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Unidade
                            </label>
                            <input
                              value={prdUnidadeLabel}
                              onChange={(e) => setPrdUnidadeLabel(e.target.value)}
                              placeholder="peças"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                            />
                          </div>
                        </div>
                        )}

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Molhos, Hashi & Preferências (separados por vírgula)
                          </label>
                          <input
                            value={prdQuickOptions}
                            onChange={(e) => setPrdQuickOptions(e.target.value)}
                            placeholder="Shoyu, Molho Tarê, Gengibre, Wasabi, Hashi, Sem Cream Cheese"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                          />
                        </div>
                      </div>
                    )}

                    {/* ===== CAMPOS EXCLUSIVOS: HAMBÚRGUER ===== */}
                    {prdTipo === 'burger' && (
                      <div className="space-y-3 pt-1 border-t border-slate-200/80">
                        <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-white border border-slate-200 cursor-pointer">
                          <div>
                            <div className="text-xs font-extrabold text-slate-800">
                              🥩 Solicitar Ponto da Carne
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Cliente escolhe entre Mal passado, Ao ponto ou Bem passado
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={prdExigePontoCarne}
                            onChange={(e) => setPrdExigePontoCarne(e.target.checked)}
                            className="w-4 h-4 accent-[#bd1826]"
                          />
                        </label>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Tipo de Pão (escolha única — opcional)
                          </label>
                          <input
                            value={prdSingleOptions}
                            onChange={(e) => setPrdSingleOptions(e.target.value)}
                            placeholder="Pão Brioche, Pão Australiano, Pão Tradicional"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">
                            Personalizações / Remoções rápidas (separadas por vírgula)
                          </label>
                          <input
                            value={prdQuickOptions}
                            onChange={(e) => setPrdQuickOptions(e.target.value)}
                            placeholder="Sem Cebola, Sem Picles, Sem Tomate, Maionese à parte"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                          />
                        </div>
                      </div>
                    )}

                    {/* ===== CAMPOS EXCLUSIVOS: AÇAÍ ===== */}
                    {prdTipo === 'acai' && (
                      <div className="space-y-3 pt-1 border-t border-slate-200/80">
                        <div>
                          <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                            1º Tamanhos em ml / Barca (atalhos rápidos ou edite abaixo)
                          </div>
                          <div className="flex flex-wrap gap-1 mb-1.5">
                            {ACAI_SIZE_PRESETS.map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => setPrdUnidadeLabel((cur) => toggleCommaPreset(cur, sz))}
                                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer ${
                                  prdUnidadeLabel
                                    .split(',')
                                    .map((s) => s.trim().toLowerCase())
                                    .includes(sz.toLowerCase())
                                    ? 'bg-purple-600 text-white border-purple-600'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-purple-50'
                                }`}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                          <input
                            value={extractCustomText(prdUnidadeLabel, ACAI_SIZE_PRESETS)}
                            onChange={(e) =>
                              setPrdUnidadeLabel((cur) =>
                                mergePresetsAndCustom(cur, ACAI_SIZE_PRESETS, e.target.value),
                              )
                            }
                            onBlur={() => setPrdUnidadeLabel((v) => formatVolumesText(v))}
                            placeholder="Coloque aqui outro tamanho (ex: 250ml, 1.5 Litro)"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                          />
                          {(() => {
                            const sizes = formatVolumesText(prdUnidadeLabel)
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                            if (sizes.length < 2) return null
                            return (
                              <div className="mt-2 p-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                                <div className="text-[10px] font-extrabold uppercase text-slate-500">
                                  Preço de cada tamanho (R$)
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  {sizes.map((sz) => (
                                    <div key={sz} className="flex items-center gap-1.5 bg-slate-50 px-2 py-1.5 rounded-lg border border-slate-200/80">
                                      <span className="text-[11px] font-extrabold text-slate-700 truncate flex-1">
                                        {sz}
                                      </span>
                                      <input
                                        value={prdSizePrices[sz] ?? ''}
                                        onChange={(e) =>
                                          setPrdSizePrices((prev) => ({
                                            ...prev,
                                            [sz]: maskMoneyInput(e.target.value),
                                          }))
                                        }
                                        placeholder={prdPreco || '0,00'}
                                        className="w-16 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-xs font-extrabold text-right tabular-nums"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )
                          })()}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Quantas bases?
                            </label>
                            <select
                              value={prdMaxSabores}
                              onChange={(e) => setPrdMaxSabores(Number(e.target.value))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            >
                              <option value={1}>1 base</option>
                              <option value={2}>Até 2 bases (meio a meio)</option>
                              <option value={3}>Até 3 bases</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              2º Bases / Cremes (clique ou digite)
                            </label>
                            <div className="flex flex-wrap gap-1 mb-1.5">
                              {ACAI_BASE_PRESETS.map((base) => {
                                const active = prdSingleOptions
                                  .split(',')
                                  .map((s) => s.trim().toLowerCase())
                                  .includes(base.toLowerCase())
                                return (
                                  <button
                                    key={base}
                                    type="button"
                                    onClick={() =>
                                      setPrdSingleOptions((cur) => toggleCommaPreset(cur, base))
                                    }
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                      active
                                        ? 'bg-purple-600 text-white border-purple-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-purple-50'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {base}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={extractCustomText(prdSingleOptions, ACAI_BASE_PRESETS)}
                              onChange={(e) =>
                                setPrdSingleOptions((cur) =>
                                  mergePresetsAndCustom(cur, ACAI_BASE_PRESETS, e.target.value),
                                )
                              }
                              placeholder="Coloque aqui outra base/creme (separadas por vírgula)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              3º Acompanhamentos, Frutas & Caldas (clique ou digite)
                            </label>
                            <div className="flex flex-wrap gap-1 mb-1.5">
                              {ACAI_QUICK_PRESETS.map((acc) => {
                                const active = prdQuickOptions
                                  .split(',')
                                  .map((s) => s.trim().toLowerCase())
                                  .includes(acc.toLowerCase())
                                return (
                                  <button
                                    key={acc}
                                    type="button"
                                    onClick={() =>
                                      setPrdQuickOptions((cur) => toggleCommaPreset(cur, acc))
                                    }
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {acc}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={extractCustomText(prdQuickOptions, ACAI_QUICK_PRESETS)}
                              onChange={(e) =>
                                setPrdQuickOptions((cur) =>
                                  mergePresetsAndCustom(cur, ACAI_QUICK_PRESETS, e.target.value),
                                )
                              }
                              placeholder="Coloque aqui outra opção (separadas por vírgula)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Máx. grátis (0 = livre)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={20}
                              value={prdMaxQuickOptions}
                              onChange={(e) =>
                                setPrdMaxQuickOptions(Math.max(0, Number(e.target.value) || 0))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ===== CAMPOS EXCLUSIVOS: SORVETE / GELATO ===== */}
                    {prdTipo === 'sorvete' && (
                      <div className="space-y-3 pt-1 border-t border-slate-200/80">
                        <div>
                          <div className="text-[11px] font-bold text-slate-600 mb-1.5">
                            1º Tamanhos em ml / Potes / Casquinha
                          </div>
                          <div className="flex flex-wrap gap-1 mb-1.5">
                            {SORVETE_SIZE_PRESETS.map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                onClick={() => setPrdUnidadeLabel((cur) => toggleCommaPreset(cur, sz))}
                                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer ${
                                  prdUnidadeLabel
                                    .split(',')
                                    .map((s) => s.trim().toLowerCase())
                                    .includes(sz.toLowerCase())
                                    ? 'bg-pink-600 text-white border-pink-600'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-pink-50'
                                }`}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                          <input
                            value={extractCustomText(prdUnidadeLabel, SORVETE_SIZE_PRESETS)}
                            onChange={(e) =>
                              setPrdUnidadeLabel((cur) =>
                                mergePresetsAndCustom(cur, SORVETE_SIZE_PRESETS, e.target.value),
                              )
                            }
                            onBlur={() => setPrdUnidadeLabel((v) => formatVolumesText(v))}
                            placeholder="Coloque aqui outro tamanho (ex: 150ml, Pote 1.5L)"
                            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                          />
                          {(() => {
                            const sizes = formatVolumesText(prdUnidadeLabel)
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                            if (sizes.length < 2) return null
                            return (
                              <div className="mt-2 p-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                                <div className="text-[10px] font-extrabold uppercase text-slate-500">
                                  Preço de cada tamanho (R$)
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  {sizes.map((sz) => (
                                    <div key={sz} className="flex items-center gap-1.5 bg-slate-50 px-2 py-1.5 rounded-lg border border-slate-200/80">
                                      <span className="text-[11px] font-extrabold text-slate-700 truncate flex-1">
                                        {sz}
                                      </span>
                                      <input
                                        value={prdSizePrices[sz] ?? ''}
                                        onChange={(e) =>
                                          setPrdSizePrices((prev) => ({
                                            ...prev,
                                            [sz]: maskMoneyInput(e.target.value),
                                          }))
                                        }
                                        placeholder={prdPreco || '0,00'}
                                        className="w-16 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-xs font-extrabold text-right tabular-nums"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )
                          })()}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Quantos sabores?
                            </label>
                            <select
                              value={prdMaxSabores}
                              onChange={(e) => setPrdMaxSabores(Number(e.target.value))}
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            >
                              <option value={1}>1 sabor</option>
                              <option value={2}>Até 2 sabores</option>
                              <option value={3}>Até 3 sabores</option>
                              <option value={4}>Até 4 sabores</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              2º Sabores de Sorvete (clique ou digite)
                            </label>
                            <div className="flex flex-wrap gap-1 mb-1.5">
                              {SORVETE_FLAVOR_PRESETS.map((fl) => {
                                const active = prdSingleOptions
                                  .split(',')
                                  .map((s) => s.trim().toLowerCase())
                                  .includes(fl.toLowerCase())
                                return (
                                  <button
                                    key={fl}
                                    type="button"
                                    onClick={() =>
                                      setPrdSingleOptions((cur) => toggleCommaPreset(cur, fl))
                                    }
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                      active
                                        ? 'bg-pink-600 text-white border-pink-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-pink-50'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {fl}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={extractCustomText(prdSingleOptions, SORVETE_FLAVOR_PRESETS)}
                              onChange={(e) =>
                                setPrdSingleOptions((cur) =>
                                  mergePresetsAndCustom(cur, SORVETE_FLAVOR_PRESETS, e.target.value),
                                )
                              }
                              placeholder="Coloque aqui outro sabor (separados por vírgula)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              3º Caldas & Coberturas (clique ou digite)
                            </label>
                            <div className="flex flex-wrap gap-1 mb-1.5">
                              {SORVETE_QUICK_PRESETS.map((top) => {
                                const active = prdQuickOptions
                                  .split(',')
                                  .map((s) => s.trim().toLowerCase())
                                  .includes(top.toLowerCase())
                                return (
                                  <button
                                    key={top}
                                    type="button"
                                    onClick={() =>
                                      setPrdQuickOptions((cur) => toggleCommaPreset(cur, top))
                                    }
                                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {top}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={extractCustomText(prdQuickOptions, SORVETE_QUICK_PRESETS)}
                              onChange={(e) =>
                                setPrdQuickOptions((cur) =>
                                  mergePresetsAndCustom(cur, SORVETE_QUICK_PRESETS, e.target.value),
                                )
                              }
                              placeholder="Coloque aqui outra opção (separadas por vírgula)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              Máx. grátis (0 = livre)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={20}
                              value={prdMaxQuickOptions}
                              onChange={(e) =>
                                setPrdMaxQuickOptions(Math.max(0, Number(e.target.value) || 0))
                              }
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold"
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ===== CAMPOS EXCLUSIVOS: PRATO / MARMITA ===== */}
                    {prdTipo === 'prato' && (() => {
                      const pratoSizes = prdUnidadeLabel
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                      const togglePratoSize = (sz: string) => {
                        const exists = pratoSizes.some((x) => x.toLowerCase() === sz.toLowerCase())
                        const next = exists
                          ? pratoSizes.filter((x) => x.toLowerCase() !== sz.toLowerCase())
                          : [...pratoSizes, sz]
                        setPrdUnidadeLabel(next.join(', '))
                      }

                      const currentProteins = prdSingleOptions
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                      const toggleProtein = (opt: string) => {
                        const exists = currentProteins.some((x) => x.toLowerCase() === opt.toLowerCase())
                        const next = exists
                          ? currentProteins.filter((x) => x.toLowerCase() !== opt.toLowerCase())
                          : [...currentProteins, opt]
                        setPrdSingleOptions(next.join(', '))
                      }

                      const currentSides = prdQuickOptions
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                      const toggleSide = (opt: string) => {
                        const exists = currentSides.some((x) => x.toLowerCase() === opt.toLowerCase())
                        const next = exists
                          ? currentSides.filter((x) => x.toLowerCase() !== opt.toLowerCase())
                          : [...currentSides, opt]
                        setPrdQuickOptions(next.join(', '))
                      }

                      return (
                        <div className="space-y-3.5 pt-1 border-t border-slate-200/80">
                          {/* 1º Tamanhos / Porções com preço individual */}
                          <div className="space-y-2">
                            <label className="block text-[11px] font-extrabold text-slate-700">
                              1º Tamanhos / Porções da Marmita ou Prato (clique ou digite)
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                'Pequena (P)',
                                'Média (M)',
                                'Grande (G)',
                                'Extra Grande (GG)',
                                'Individual',
                                'Serve 2',
                              ].map((sz) => {
                                const active = pratoSizes.some((x) => x.toLowerCase() === sz.toLowerCase())
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => togglePratoSize(sz)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                                      active
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-300'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {sz}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={prdUnidadeLabel}
                              onChange={(e) => setPrdUnidadeLabel(e.target.value)}
                              placeholder="Ex: Pequena (P), Média (M), Grande (G)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                            />

                            {pratoSizes.length > 0 && (
                              <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-2">
                                <div className="text-[10px] font-extrabold uppercase text-emerald-800">
                                  Preço por tamanho (deixe vazio para usar o preço principal)
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  {pratoSizes.map((sz) => (
                                    <div key={sz} className="space-y-1">
                                      <div className="text-[10px] font-bold text-slate-600 truncate">
                                        {sz}
                                      </div>
                                      <input
                                        value={prdSizePrices[sz] || ''}
                                        onChange={(e) =>
                                          setPrdSizePrices((prev) => ({
                                            ...prev,
                                            [sz]: maskMoneyInput(e.target.value),
                                          }))
                                        }
                                        placeholder={prdPreco || '0,00'}
                                        className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs font-bold tabular-nums"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* 2º Proteína / Carne Principal (escolha única) */}
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-extrabold text-slate-700">
                              2º Opções de Proteína / Carne (opcional — escolha do cliente)
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                'Frango Grelhado',
                                'Bife Acebolado',
                                'Carne de Panela',
                                'Calabresa',
                                'Bisteca Suína',
                                'Filé de Peixe',
                                'Strogonoff',
                                'Parmegiana',
                              ].map((opt) => {
                                const active = currentProteins.some(
                                  (x) => x.toLowerCase() === opt.toLowerCase(),
                                )
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => toggleProtein(opt)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-400'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {opt}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={prdSingleOptions}
                              onChange={(e) => setPrdSingleOptions(e.target.value)}
                              placeholder="Ex: Frango Grelhado, Bife Acebolado, Calabresa"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>

                          {/* 3º Guarnições / Acompanhamentos + limite */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className="block text-[11px] font-extrabold text-slate-700">
                                3º Guarnições / Acompanhamentos (clique ou digite)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-slate-500">
                                  Máx. (0 = livre):
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={20}
                                  value={prdMaxQuickOptions}
                                  onChange={(e) =>
                                    setPrdMaxQuickOptions(Math.max(0, Number(e.target.value) || 0))
                                  }
                                  className="w-16 px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-center"
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                'Arroz Branco',
                                'Arroz à Grega',
                                'Baião de Dois',
                                'Feijão Carioca',
                                'Feijão Preto',
                                'Macarrão',
                                'Farofa',
                                'Vinagrete',
                                'Purê de Batata',
                                'Batata Frita',
                                'Salada Verde',
                                'Ovo Frito',
                              ].map((opt) => {
                                const active = currentSides.some(
                                  (x) => x.toLowerCase() === opt.toLowerCase(),
                                )
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => toggleSide(opt)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                                      active
                                        ? 'bg-amber-600 text-white border-amber-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:border-amber-300'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {opt}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={prdQuickOptions}
                              onChange={(e) => setPrdQuickOptions(e.target.value)}
                              placeholder="Arroz Branco, Feijão, Baião de Dois, Farofa, Vinagrete, Purê, Salada"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>

                          <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={prdExigePontoCarne}
                              onChange={(e) => setPrdExigePontoCarne(e.target.checked)}
                              className="accent-[#bd1826]"
                            />
                            🥩 Este prato tem carne com escolha de ponto (Mal passado / Ao ponto / Bem passado)
                          </label>
                        </div>
                      )
                    })()}

                    {/* ===== CAMPOS EXCLUSIVOS: BEBIDA ===== */}
                    {prdTipo === 'bebida' && (() => {
                      const lowerDrink = prdDescr.toLowerCase()
                      const isSpecificBrand =
                        /(coca|guaran|pepsi|fanta|sprite|kuat|ituba|dolly|sukita|soda|h2o|schweppes|t[oô]nic|heineken|brahma|skol|budweiser|monster|red\s?bull|cervej|chopp|energ[eé]tico)/.test(
                          lowerDrink,
                        )
                      const drinkMeta = /(suco|vitamina|polpa|creme|limonada)/.test(lowerDrink)
                        ? {
                            label: '2º Sabores da bebida (clique ou digite)',
                            hint: 'Marque os sabores disponíveis para o cliente escolher:',
                            presets: ['Laranja', 'Limão', 'Maracujá', 'Uva', 'Morango', 'Abacaxi', 'Acerola', 'Manga'],
                            placeholder: 'Ex: Laranja, Limão, Maracujá, Uva',
                          }
                        : /(água|agua)/.test(lowerDrink)
                          ? {
                              label: '2º Tipo / versão da água (clique ou digite)',
                              hint: 'Marque as opções disponíveis para este item:',
                              presets: ['Sem Gás', 'Com Gás', 'Tônica'],
                              placeholder: 'Ex: Sem Gás, Com Gás',
                            }
                          : /(ch[aá]|mate|ice\s?tea)/.test(lowerDrink)
                            ? {
                                label: '2º Sabores / versões do chá (clique ou digite)',
                                hint: 'Marque os sabores ou versões disponíveis:',
                                presets: ['Limão', 'Pêssego', 'Natural', 'Zero Açúcar'],
                                placeholder: 'Ex: Limão, Pêssego, Zero Açúcar',
                              }
                            : /(refrigerante|refri|bebida|lata|garrafa)/.test(lowerDrink) && !isSpecificBrand
                              ? {
                                  label: '2º Opções / sabores incluídos (clique ou digite)',
                                  hint: 'Para bebida genérica (ex: Refrigerante Lata), marque quais bebidas o cliente pode escolher:',
                                  presets: [
                                    'Coca-Cola Normal',
                                    'Coca-Cola Sem Açúcar',
                                    'Guaraná Normal',
                                    'Guaraná Zero',
                                    'Fanta Laranja',
                                    'Sprite',
                                  ],
                                  placeholder: 'Ex: Coca-Cola Normal, Coca-Cola Sem Açúcar, Guaraná, Sprite',
                                }
                              : {
                                  label: '2º Versões desta bebida (ex.: Normal e Sem Açúcar)',
                                  hint: 'Se o produto tem versão Normal e Sem Açúcar/Zero, marque abaixo (deixe vazio se for única):',
                                  presets: ['Normal', 'Sem Açúcar', 'Com Limão'],
                                  placeholder: 'Ex: Normal, Sem Açúcar (ou deixe vazio se for versão única)',
                                }

                      const currentSingleList = prdSingleOptions
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                      const toggleSinglePreset = (item: string) => {
                        const exists = currentSingleList.some(
                          (x) => x.toLowerCase() === item.toLowerCase(),
                        )
                        const next = exists
                          ? currentSingleList.filter((x) => x.toLowerCase() !== item.toLowerCase())
                          : [...currentSingleList, item]
                        setPrdSingleOptions(next.join(', '))
                      }

                      const currentQuickList = prdQuickOptions
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean)
                      const toggleQuickPreset = (item: string) => {
                        const exists = currentQuickList.some(
                          (x) => x.toLowerCase() === item.toLowerCase(),
                        )
                        const next = exists
                          ? currentQuickList.filter((x) => x.toLowerCase() !== item.toLowerCase())
                          : [...currentQuickList, item]
                        setPrdQuickOptions(next.join(', '))
                      }

                      return (
                        <div className="space-y-3 pt-1 border-t border-slate-200/80">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                              1º Tamanhos disponíveis (clique ou digite os números — preenche ml/L automático)
                            </label>
                            <div className="flex flex-wrap gap-1 mb-1.5">
                              {BEBIDA_SIZE_PRESETS.map((sz) => {
                                const formatted = formatVolumesText(prdUnidadeLabel)
                                const parts = formatted
                                  .split(',')
                                  .map((s) => s.trim())
                                  .filter(Boolean)
                                const active = parts.includes(sz)
                                return (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => {
                                      const next = active
                                        ? parts.filter((x) => x !== sz)
                                        : [...parts, sz]
                                      setPrdUnidadeLabel(next.join(', '))
                                    }}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer transition ${
                                      active
                                        ? 'bg-sky-600 text-white border-sky-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-sky-50'
                                    }`}
                                  >
                                    {active ? '✓ ' : ''}
                                    {sz}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={extractCustomText(prdUnidadeLabel, BEBIDA_SIZE_PRESETS)}
                              onChange={(e) =>
                                setPrdUnidadeLabel((cur) =>
                                  mergePresetsAndCustom(cur, BEBIDA_SIZE_PRESETS, e.target.value),
                                )
                              }
                              onBlur={() => setPrdUnidadeLabel((v) => formatVolumesText(v))}
                              placeholder="Coloque aqui outro tamanho (ex: 310ml, 1.5 Litro)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                            />
                          </div>

                          {/* Preço por Tamanho (ex.: 350ml R$ 6,00 | 600ml R$ 9,00 | 2 Litros R$ 14,00) */}
                          {(() => {
                            const sizes = formatVolumesText(prdUnidadeLabel)
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                            if (sizes.length === 0) return null
                            return (
                              <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1.5">
                                <div className="text-[10px] font-extrabold uppercase text-slate-500">
                                  Preço de cada tamanho (R$)
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                  {sizes.map((sz) => (
                                    <div key={sz} className="flex items-center gap-1.5 bg-slate-50 px-2 py-1.5 rounded-lg border border-slate-200/80">
                                      <span className="text-[11px] font-extrabold text-slate-700 truncate flex-1">
                                        {sz}
                                      </span>
                                      <input
                                        value={prdSizePrices[sz] ?? ''}
                                        onChange={(e) =>
                                          setPrdSizePrices((prev) => ({
                                            ...prev,
                                            [sz]: maskMoneyInput(e.target.value),
                                          }))
                                        }
                                        placeholder={prdPreco || '0,00'}
                                        className="w-16 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-xs font-extrabold text-right tabular-nums"
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )
                          })()}

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-0.5">
                              {drinkMeta.label}
                            </label>
                            <p className="text-[10px] text-slate-500 mb-1.5">{drinkMeta.hint}</p>
                            <div className="flex flex-wrap gap-1 mb-1.5">
                              {drinkMeta.presets.map((preset) => {
                                const active = currentSingleList.some(
                                  (x) => x.toLowerCase() === preset.toLowerCase(),
                                )
                                return (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => toggleSinglePreset(preset)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer transition ${
                                      active
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {preset}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={extractCustomText(prdSingleOptions, drinkMeta.presets)}
                              onChange={(e) =>
                                setPrdSingleOptions((cur) =>
                                  mergePresetsAndCustom(cur, drinkMeta.presets, e.target.value),
                                )
                              }
                              placeholder="Coloque aqui outra opção (separadas por vírgula)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              3º Preferências de serviço (opcional — clique ou digite)
                            </label>
                            <div className="flex flex-wrap gap-1 mb-1.5">
                              {BEBIDA_QUICK_PRESETS.map((pref) => {
                                const active = currentQuickList.some(
                                  (x) => x.toLowerCase() === pref.toLowerCase(),
                                )
                                return (
                                  <button
                                    key={pref}
                                    type="button"
                                    onClick={() => toggleQuickPreset(pref)}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition ${
                                      active
                                        ? 'bg-sky-600 text-white border-sky-600'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-sky-50'
                                    }`}
                                  >
                                    {active ? '✓ ' : '+ '}
                                    {pref}
                                  </button>
                                )
                              })}
                            </div>
                            <input
                              value={extractCustomText(prdQuickOptions, BEBIDA_QUICK_PRESETS)}
                              onChange={(e) =>
                                setPrdQuickOptions((cur) =>
                                  mergePresetsAndCustom(cur, BEBIDA_QUICK_PRESETS, e.target.value),
                                )
                              }
                              placeholder="Coloque aqui outra preferência (separadas por vírgula)"
                              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                            />
                          </div>
                        </div>
                      )
                    })()}

                    {/* ===== CAMPOS EXCLUSIVOS: PADRÃO ===== */}
                    {prdTipo === 'padrao' && (
                      <div className="pt-1 border-t border-slate-200/80">
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Observações rápidas opcionais (separadas por vírgula)
                        </label>
                        <input
                          value={prdQuickOptions}
                          onChange={(e) => setPrdQuickOptions(e.target.value)}
                          placeholder="Ex: Sem cebola, Molho à parte, Bem passado..."
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prdDisponivel}
                        onChange={(e) => setPrdDisponivel(e.target.checked)}
                      />
                      Disponível para venda
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prdApartir}
                        onChange={(e) => setPrdApartir(e.target.checked)}
                      />
                      Exibir &ldquo;A partir de&rdquo;
                    </label>
                  </div>
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-indigo-200/80 bg-indigo-50/50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prdOnlyAddon}
                      onChange={(e) => setPrdOnlyAddon(e.target.checked)}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <div className="text-xs leading-snug">
                      <span className="font-extrabold text-indigo-900">
                        🔒 Não vender avulso — usar só como acompanhamento / complemento
                      </span>
                      <p className="text-[11px] text-indigo-700/90 mt-0.5">
                        Este item não aparece para compra sozinha no cardápio, mas fica disponível dentro de combos e do Monte seu Açaí / Sorvete / Marmita.
                      </p>
                    </div>
                  </label>
                </>
              )}

              {drawerTab === 'complementos' && (
                <div className="space-y-6">
                  {/* Groups Section */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Grupos de Complementos
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {prdGroupIds.length} vinculado(s)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {groups.map((g) => {
                        const checked = prdGroupIds.includes(g.grp_id)
                        return (
                          <button
                            key={g.grp_id}
                            type="button"
                            onClick={() =>
                              setPrdGroupIds((prev) =>
                                checked
                                  ? prev.filter((x) => x !== g.grp_id)
                                  : [...prev, g.grp_id],
                              )
                            }
                            className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                              checked
                                ? 'border-rose-500 bg-rose-50/70 text-rose-800'
                                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">
                                {g.grp_titulo}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {g.addon_ids.length} opção(ões)
                                {g.min_qtd > 0 ? ` · Mín ${g.min_qtd}` : ''}
                              </div>
                            </div>
                            {checked && <Check className="w-4 h-4 text-rose-600 shrink-0" />}
                          </button>
                        )
                      })}
                    </div>

                    {/* Quick Create Group Inline */}
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={quickGroupTitle}
                        onChange={(e) => setQuickGroupTitle(e.target.value)}
                        placeholder="Novo grupo (ex: Ponto da Carne)"
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-rose-400"
                      />
                      <input
                        value={quickGroupMin}
                        onChange={(e) => setQuickGroupMin(e.target.value)}
                        placeholder="Mín"
                        className="w-14 px-2 py-2 rounded-xl border border-slate-200 text-xs text-center outline-none"
                      />
                      <button
                        type="button"
                        disabled={!quickGroupTitle.trim() || createGroupMut.isPending}
                        onClick={() => createGroupMut.mutate()}
                        className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                      >
                        + Grupo
                      </button>
                    </div>
                  </div>

                  {/* Individual Addons Section */}
                  <div className="space-y-2.5 pt-4 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Adicionais do Produto ({prdAddonIds.length})
                      </div>
                      <div className="flex items-center gap-2">
                        {addons.length > 0 && prdAddonIds.length < addons.length && (
                          <button
                            type="button"
                            onClick={() => setPrdAddonIds(addons.map((a) => a.adc_id))}
                            className="text-[11px] font-bold text-emerald-600 hover:underline cursor-pointer"
                          >
                            Marcar todos
                          </button>
                        )}
                        {prdAddonIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setPrdAddonIds([])}
                            className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                      {addons.map((a) => {
                        const checked = prdAddonIds.includes(a.adc_id)
                        return (
                          <button
                            key={a.adc_id}
                            type="button"
                            onClick={() =>
                              setPrdAddonIds((prev) =>
                                checked
                                  ? prev.filter((x) => x !== a.adc_id)
                                  : [...prev, a.adc_id],
                              )
                            }
                            className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                              checked
                                ? 'border-rose-500 bg-rose-50/70 text-rose-800'
                                : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span className="text-xs font-bold truncate">
                              {a.adc_descr}
                            </span>
                            <span className="text-[11px] font-extrabold text-emerald-600 shrink-0">
                              +{formatBRL(a.adc_valor)}
                            </span>
                          </button>
                        )
                      })}
                    </div>

                    {/* Quick Create Addon Inline */}
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={quickAddonName}
                        onChange={(e) => setQuickAddonName(e.target.value)}
                        placeholder="Novo adicional (ex: Bacon Extra)"
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-rose-400"
                      />
                      <input
                        value={quickAddonPrice}
                        onChange={(e) =>
                          setQuickAddonPrice(maskMoneyInput(e.target.value))
                        }
                        placeholder="R$ 0,00"
                        className="w-20 px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
                      />
                      <button
                        type="button"
                        disabled={!quickAddonName.trim() || createAddonMut.isPending}
                        onClick={() => createAddonMut.mutate()}
                        className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {drawerTab === 'avancado' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Código interno (#)
                      </label>
                      <input
                        value={prdCodigo}
                        onChange={(e) =>
                          setPrdCodigo(e.target.value.replace(/\D/g, ''))
                        }
                        placeholder="Auto"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm font-mono outline-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700">
                        Código iFood (PDV)
                      </label>
                      <input
                        value={prdIfoodId}
                        onChange={(e) => setPrdIfoodId(e.target.value)}
                        placeholder="Opcional"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm outline-none"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Subcategoria (opcional)
                    </label>
                    <select
                      value={prdSub}
                      onChange={(e) => setPrdSub(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-sm outline-none"
                    >
                      <option value={0}>Nenhuma</option>
                      {subcategories.map((s) => (
                        <option key={s.sub_id} value={s.sub_id}>
                          {s.sub_descr}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        value={quickSubName}
                        onChange={(e) => setQuickSubName(e.target.value)}
                        placeholder="Criar nova subcategoria..."
                        className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs outline-none"
                      />
                      <button
                        type="button"
                        disabled={!quickSubName.trim()}
                        onClick={() => createSubMut.mutate(quickSubName)}
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-40"
                      >
                        Criar
                      </button>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-2.5">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prdAlteraPeso}
                        onChange={(e) => setPrdAlteraPeso(e.target.checked)}
                      />
                      Produto vendido com peso/porção específica (gramas)
                    </label>
                    {prdAlteraPeso && (
                      <input
                        type="number"
                        value={prdPeso}
                        onChange={(e) => setPrdPeso(e.target.value)}
                        placeholder="Ex: 350"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm outline-none"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Drawer Footer */}
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-slate-50/60">
              {editingPrd ? (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Excluir "${editingPrd.prd_descr}"?`)) {
                      deleteProductMut.mutate(editingPrd.prd_id)
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Excluir
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saveProductMut.isPending}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {saveProductMut.isPending ? 'Salvando...' : 'Salvar Item'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== COMPLEMENTOS LIBRARY DRAWER ==================== */}
      {libraryOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex justify-end"
          onClick={() => setLibraryOpen(false)}
        >
          <div
            className="bg-white w-full max-w-md h-full shadow-2xl flex flex-col anim-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  Biblioteca de Complementos
                </h3>
                <p className="text-xs text-slate-400">
                  Adicionais e grupos reutilizáveis em todo o cardápio
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLibraryOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 pt-3 pb-2 border-b border-slate-100">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setLibraryTab('addons')}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    libraryTab === 'addons'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Adicionais ({addons.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLibraryTab('groups')}
                  className={`py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    libraryTab === 'groups'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500'
                  }`}
                >
                  Grupos ({groups.length})
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {libraryTab === 'addons' ? (
                <>
                  <div className="flex items-center gap-2">
                    <input
                      value={quickAddonName}
                      onChange={(e) => setQuickAddonName(e.target.value)}
                      placeholder="Nome do adicional..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
                    />
                    <input
                      value={quickAddonPrice}
                      onChange={(e) =>
                        setQuickAddonPrice(maskMoneyInput(e.target.value))
                      }
                      placeholder="0,00"
                      className="w-20 px-2.5 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
                    />
                    <button
                      type="button"
                      disabled={!quickAddonName.trim() || createAddonMut.isPending}
                      onClick={() => createAddonMut.mutate()}
                      className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl">
                    {addons.map((a) => (
                      <div
                        key={a.adc_id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-800">{a.adc_descr}</div>
                          <div className="text-[11px] text-emerald-600 font-semibold">
                            +{formatBRL(a.adc_valor)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteAddonMut.mutate(a.adc_id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <input
                      value={quickGroupTitle}
                      onChange={(e) => setQuickGroupTitle(e.target.value)}
                      placeholder="Título do grupo..."
                      className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none"
                    />
                    <button
                      type="button"
                      disabled={!quickGroupTitle.trim() || createGroupMut.isPending}
                      onClick={() => createGroupMut.mutate()}
                      className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
                    >
                      + Criar
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {groups.map((g) => {
                      const expanded = editingGroupForAddons?.grp_id === g.grp_id
                      return (
                        <div
                          key={g.grp_id}
                          className="rounded-2xl border border-slate-200/80 overflow-hidden"
                        >
                          <div className="px-3.5 py-3 flex items-center justify-between gap-2 bg-slate-50/70">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingGroupForAddons(expanded ? null : g)
                              }
                              className="text-left flex-1 cursor-pointer"
                            >
                              <div className="text-xs font-extrabold text-slate-900">
                                {g.grp_titulo}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {g.addon_ids.length} opção(ões) · clique para vincular
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteGroupMut.mutate(g.grp_id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {expanded && (
                            <div className="p-3 bg-white border-t border-slate-100 flex flex-wrap gap-1.5">
                              {addons.map((a) => {
                                const inGrp = g.addon_ids.includes(a.adc_id)
                                return (
                                  <button
                                    key={a.adc_id}
                                    type="button"
                                    onClick={() => {
                                      const next = inGrp
                                        ? g.addon_ids.filter((x) => x !== a.adc_id)
                                        : [...g.addon_ids, a.adc_id]
                                      updateGroupAddonsMut.mutate({ g, addonIds: next })
                                    }}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                      inGrp
                                        ? 'bg-rose-50 border-rose-300 text-rose-700'
                                        : 'bg-slate-50 border-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {a.adc_descr}
                                  </button>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Batch Action Bar */}
      {selectMode && selectedIds.length > 0 && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-3 flex-wrap max-w-[95vw] anim-fade-in">
          <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-rose-600 tabular-nums">
            {selectedIds.length} selecionado(s)
          </span>
          <button
            type="button"
            onClick={() =>
              batchActionMut.mutate({ action: 'activate', product_ids: selectedIds })
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-emerald-600 text-xs font-bold transition cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" /> Ativar
          </button>
          <button
            type="button"
            onClick={() =>
              batchActionMut.mutate({ action: 'pause', product_ids: selectedIds })
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-amber-600 text-xs font-bold transition cursor-pointer"
          >
            <Power className="w-3.5 h-3.5" /> Pausar
          </button>
          <button
            type="button"
            onClick={() => setBatchPriceOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold transition cursor-pointer"
          >
            <Percent className="w-3.5 h-3.5" /> Reajustar Preços
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedIds([])
              setSelectMode(false)
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Batch Price Modal */}
      {batchPriceOpen && (
        <BatchPriceModal
          selectedProducts={products.filter((p) => selectedIds.includes(p.prd_id))}
          isPending={batchActionMut.isPending}
          onClose={() => setBatchPriceOpen(false)}
          onConfirm={(params) =>
            batchActionMut.mutate({
              action: 'adjust_price',
              product_ids: selectedIds,
              ...params,
            })
          }
        />
      )}

      {/* Modal: Adicionar Produto Já Existente na Categoria */}
      {addExistingOpen && selectedCategoryObj && (() => {
        const q = addExistingSearch.trim().toLowerCase()
        const catNameById = new Map(categories.map((c) => [c.cat_id, c.cat_descr]))
        const available = visibleSegmentProducts
          .filter((p) => p.prd_categoria !== selectedCategoryObj.cat_id)
          .filter(
            (p) =>
              !q ||
              p.prd_descr.toLowerCase().includes(q) ||
              (catNameById.get(p.prd_categoria) || '').toLowerCase().includes(q),
          )
        const pickedProducts = visibleSegmentProducts.filter((p) => addExistingIds.includes(p.prd_id))
        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setAddExistingOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]"
            >
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-extrabold text-slate-900">
                    Adicionar produto existente
                  </h3>
                  <p className="text-xs text-slate-500">
                    Categoria destino: <strong className="text-slate-800">{selectedCategoryObj.cat_descr}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddExistingOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-6 pt-4 pb-3 space-y-3 border-b border-slate-100">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    autoFocus
                    value={addExistingSearch}
                    onChange={(e) => setAddExistingSearch(e.target.value)}
                    placeholder="Buscar produto já cadastrado..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-xs font-medium"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                  <button
                    type="button"
                    onClick={() => setAddExistingMode('move')}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      addExistingMode === 'move'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Mover para cá
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddExistingMode('copy')}
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      addExistingMode === 'copy'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Duplicar para cá
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-3 py-2">
                {available.length === 0 ? (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Nenhum produto disponível em outras categorias.
                  </div>
                ) : (
                  available.map((p) => {
                    const checked = addExistingIds.includes(p.prd_id)
                    const pImg = resolveImgUrl(p.prd_img)
                    return (
                      <button
                        key={p.prd_id}
                        type="button"
                        onClick={() =>
                          setAddExistingIds((prev) =>
                            checked
                              ? prev.filter((id) => id !== p.prd_id)
                              : [...prev, p.prd_id],
                          )
                        }
                        className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                          checked ? 'bg-rose-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-rose-600 border-rose-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          {pImg && (
                            <img
                              src={pImg}
                              alt=""
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {p.prd_descr}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {catNameById.get(p.prd_categoria) || 'Sem categoria'}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-slate-700 tabular-nums shrink-0">
                          {formatBRL(p.prd_preco)}
                        </span>
                      </button>
                    )
                  })
                )}
              </div>

              <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setAddExistingOpen(false)
                    openNewProduct()
                  }}
                  className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  Ou criar produto do zero
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAddExistingOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={pickedProducts.length === 0 || addExistingToCategoryMut.isPending}
                    onClick={() =>
                      addExistingToCategoryMut.mutate({
                        targetCatId: selectedCategoryObj.cat_id,
                        picked: pickedProducts,
                        mode: addExistingMode,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-40"
                  >
                    {addExistingToCategoryMut.isPending
                      ? 'Salvando...'
                      : addExistingMode === 'copy'
                        ? `Duplicar (${pickedProducts.length})`
                        : `Mover (${pickedProducts.length})`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Mobile Live Simulator */}
      {simulatorOpen && (
        <CatalogSimulator
          storeName={getStoredUser()?.store_name || 'Minha Loja'}
          products={visibleSegmentProducts}
          categories={sortedCategories}
          addons={addons}
          groups={groups}
          onClose={() => setSimulatorOpen(false)}
        />
      )}
    </div>
  )
}
