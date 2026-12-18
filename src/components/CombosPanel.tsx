import { FormEvent, useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Image as ImageIcon,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { apiFetch, Combo, ComboGroup, Product } from '../lib/api'
import { formatBRL, parseReaisToCents } from '../lib/format'
import { parseSegments } from '../lib/segmentConfig'
import {
  normalizeSingleOptions,
  sortAndDedupeSizeVariants,
  stripAccentsLower,
} from '../lib/drinkUtils'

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

function resolveImg(img: string | null | undefined): string | null {
  if (!img || !img.trim()) return null
  if (img.startsWith('http://') || img.startsWith('https://') || img.startsWith('/')) {
    return img
  }
  return `/uploads/${img}`
}

interface CombosPanelProps {
  combos: Combo[]
  products: Product[]
  search: string
  statusFilter: 'all' | 'active' | 'paused'
  categoryId?: number
  categoryName?: string
  storeSegment?: string
  onNotify: (msg: string, type?: 'ok' | 'err') => void
}

export function CombosPanel({
  combos,
  products,
  search,
  statusFilter,
  categoryId = 0,
  categoryName,
  storeSegment = 'misto',
  onNotify,
}: CombosPanelProps) {
  const qc = useQueryClient()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editing, setEditing] = useState<Combo | null>(null)
  const [nome, setNome] = useState('')
  const [descricao, setDescricao] = useState('')
  const [img, setImg] = useState('')
  const [preco, setPreco] = useState('')
  const [disponivel, setDisponivel] = useState(true)
  const [comboTipo, setComboTipo] = useState<string>('padrao')
  const [pickedItems, setPickedItems] = useState<Array<{ prd_id: number; qtd: number }>>([])
  const [comboGroups, setComboGroups] = useState<ComboGroup[]>([])
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null)
  const [showFixedItems, setShowFixedItems] = useState(false)
  const [groupOptionDraft, setGroupOptionDraft] = useState<Record<string, string>>({})
  const [pickerCatId, setPickerCatId] = useState<number | 'all'>('all')
  const [pickerSearch, setPickerSearch] = useState('')
  const [showAllInStage, setShowAllInStage] = useState<boolean>(false)
  const [showOtherPresets, setShowOtherPresets] = useState<boolean>(false)
  const [drinkSize, setDrinkSize] = useState<string>('')
  const [iceSize, setIceSize] = useState<string>('')
  const [prdSearch, setPrdSearch] = useState('')
  const [uploadingImg, setUploadingImg] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const isProductOnlyAddon = (p: Product): boolean => {
    try {
      const cfg = p.config_json ? JSON.parse(p.config_json) : {}
      return Boolean(cfg.only_addon)
    } catch {
      return false
    }
  }

  const activeProducts = useMemo(() => {
    const segs = parseSegments(storeSegment)
    const isMisto = segs.length === 0 || segs.includes('misto')
    const hasAcai = isMisto || segs.includes('acaiteria')
    const hasSorvete = isMisto || segs.includes('sorveteria')
    return products.filter((p) => {
      if (p.prd_disponivel !== 1) return false
      if ((p.prd_categoria || 0) <= 0 || !(p.cat_descr || '').trim()) return false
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
  }, [products, storeSegment])

  const classifyProductRole = (
    p: Product,
  ):
    | 'bebida'
    | 'acomp'
    | 'doce_acomp'
    | 'pizza'
    | 'sushi'
    | 'temaki'
    | 'sorvete'
    | 'burger'
    | 'prato'
    | 'outro' => {
    const tipo = (p.tipo_produto || '').toLowerCase()
    const cat = (p.cat_descr || '').toLowerCase()
    const name = (p.prd_descr || '').toLowerCase()
    const text = `${cat} ${name}`

    // Prioridade absoluta para o tipo explícito cadastrado no produto
    if (tipo === 'bebida') return 'bebida'
    if (tipo === 'pizza') return 'pizza'
    if (tipo === 'sushi') return 'sushi'
    if (tipo === 'burger') return 'burger'
    if (tipo === 'prato') return 'prato'
    if (tipo === 'acai' || tipo === 'sorvete') return 'sorvete'

    if (/\bpizza/.test(text)) return 'pizza'
    if (
      /(bebida|refri|suco|coca|guaran|fanta|sprite|pepsi|água|agua|cervej|chopp|h2o|soda|energ[eé]tico|drink|lata\s*350|long\s*neck)/.test(
        text,
      )
    ) {
      return 'bebida'
    }
    if (
      /(sorvet|gelat|a[cç]a[ií]|acai|picol|milk\s?shake)/.test(text)
    ) {
      return 'sorvete'
    }
    if (
      /(calda|cobertura|granola|pa[çc]oca|leite\s*(em\s*p[oó]|condensado)|morango|banana|kiwi|confete|ovomaltine|nutella|castanha|chantilly|fruta|topping|granulado)/.test(
        text,
      )
    ) {
      return 'doce_acomp'
    }
    if (/(temaki|yakisoba|harumaki|poke|pok[eé]|sunomono|guioza|gyoza)/.test(text)) {
      return 'temaki'
    }
    if (/(sushi|japon|sashimi|uramaki|hossomaki|niguiri|hot\s?roll)/.test(text)) {
      return 'sushi'
    }
    if (/(burger|hamb|smash|sandu|lanche|x-|grill|cl[aá]ssico|bacon|veggie|cheddar)/.test(text)) {
      return 'burger'
    }
    if (
      /(acomp|por[cç]|batata|frita|an[eé]is|onion|nugget|molho|salada|farofa|arroz|feij[aã]o|vinagrete|pur[eê]|petisc|entrada)/.test(
        text,
      )
    ) {
      return 'acomp'
    }
    if (/(prato|marmit|almo|executiv|fil[eé]|bife|frango|peixe)/.test(text)) {
      return 'prato'
    }
    const segs = parseSegments(storeSegment)
    if (segs.length === 1) {
      if (segs[0] === 'hamburgueria') return 'burger'
      if (segs[0] === 'pizzaria') return 'pizza'
      if (segs[0] === 'sushi') return 'sushi'
      if (segs[0] === 'acaiteria' || segs[0] === 'sorveteria') return 'sorvete'
      if (segs[0] === 'restaurante') return 'prato'
    }
    return 'outro'
  }

  const inferStageRole = (
    grp: ComboGroup,
  ):
    | 'bebida'
    | 'acomp'
    | 'doce_acomp'
    | 'pizza'
    | 'sushi'
    | 'temaki'
    | 'sorvete'
    | 'burger'
    | 'prato'
    | 'livre' => {
    if (grp.kind === 'bebida' || /(bebida|refri|suco|drink)/i.test(grp.titulo)) return 'bebida'
    if (grp.kind === 'sorvete' || /(sorvete|gelato|aça|acai)/i.test(grp.titulo)) return 'sorvete'
    if (/(temaki|yakisoba|harumaki|poke|pok[eé]|unit[aá]rio)/i.test(grp.titulo)) return 'temaki'
    if (
      /(fruta|calda|cobertura|topping|granola|pa[çc]oca)/i.test(grp.titulo) ||
      ((comboTipo === 'acai' || comboTipo === 'sorvete') &&
        /(acomp|complem)/i.test(grp.titulo))
    ) {
      return 'doce_acomp'
    }
    if (/(acomp|complem|guarni|por[cç]|batata)/i.test(grp.titulo)) return 'acomp'
    // Verifica combinado/peças/sushi antes de "livre", pois títulos como "(20 peças · Livre)" usam a palavra "Livre"
    if (/(sushi|combinado|pe[cç]as)/i.test(grp.titulo) || comboTipo === 'sushi') return 'sushi'
    if (/pizza/i.test(grp.titulo) || comboTipo === 'pizza') return 'pizza'
    if (/(burger|hamb|lanche)/i.test(grp.titulo) || comboTipo === 'burger') return 'burger'
    if (/(prato|marmit)/i.test(grp.titulo) || comboTipo === 'prato') return 'prato'
    if (comboTipo === 'livre' || /combo\s+livre|itens?\s+livres?/i.test(grp.titulo)) return 'livre'
    return 'livre'
  }

  const getExactPieceSteps = (totalPieces: number): number[] => {
    const tot = Math.max(1, totalPieces)
    const steps: number[] = [1]
    for (let st = 2; st <= Math.min(20, tot); st++) {
      if (st < tot && tot % st === 0) steps.push(st)
    }
    return steps
  }

  const resolveExactPieceStep = (totalPieces: number, desiredStep: number): number => {
    const valid = getExactPieceSteps(totalPieces)
    return valid.includes(desiredStep) ? desiredStep : ([...valid].reverse().find((s) => s <= desiredStep) ?? 1)
  }

  const getProductVariantsAndFlavors = (p: Product) => {
    let cfg: {
      size_variants?: Array<{ label?: string; price_cents?: number }>
      single_options?: string[]
    } = {}
    try {
      cfg = p.config_json ? JSON.parse(p.config_json) : {}
    } catch {
      cfg = {}
    }
    const isDrinkProduct =
      p.tipo_produto === 'bebida' || classifyProductRole(p) === 'bebida'
    const isVariantProduct =
      isDrinkProduct ||
      p.tipo_produto === 'acai' ||
      p.tipo_produto === 'sorvete' ||
      (Array.isArray(cfg.size_variants) && cfg.size_variants.length > 0)
    const rawVariants =
      isVariantProduct && Array.isArray(cfg.size_variants) && cfg.size_variants.length > 0
        ? cfg.size_variants
            .filter((v) => v?.label)
            .map((v) => ({
              label: String(v.label).trim(),
              price_cents: Number(v.price_cents) || p.prd_preco,
            }))
        : isVariantProduct && p.unidade_label && (p.unidade_label.includes(',') || (Array.isArray(cfg.single_options) && cfg.single_options.length > 0))
          ? p.unidade_label
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .map((label) => ({ label, price_cents: p.prd_preco }))
          : []
    const variants = sortAndDedupeSizeVariants(rawVariants)
    const flavors =
      isVariantProduct && Array.isArray(cfg.single_options)
        ? normalizeSingleOptions(cfg.single_options, p.prd_descr, isDrinkProduct)
        : []
    return { variants, flavors }
  }

  const formatDrinkOptionLabel = (productName: string, flavor: string, sizeLabel = ''): string => {
    const cleanProd = productName.trim()
    const cleanFlav = flavor.trim()
    const prodWords = cleanProd
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 4)
    const flavLower = cleanFlav.toLowerCase()
    const isGenericBuilder = /^monte\s+(seu|sua)\s+/i.test(cleanProd)
    const hasOverlap = prodWords.some((w) => flavLower.includes(w))
    const combined = isGenericBuilder || hasOverlap ? cleanFlav : `${cleanProd} ${cleanFlav}`
    return sizeLabel ? `${combined} (${sizeLabel})` : combined
  }

  const getOptionMatchNames = (productName: string, flavor: string, sizeLabel = ''): string[] => {
    const flavorAliases = [flavor]
    const normFl = stripAccentsLower(flavor)
    if (normFl === 'normal') flavorAliases.push('com açucar', 'com açúcar', 'com acucar')
    if (normFl === 'sem acucar') flavorAliases.push('sem açucar', 'sem acucar', 'zero açucar', 'zero acucar')
    const names: string[] = []
    for (const fl of flavorAliases) {
      names.push(formatDrinkOptionLabel(productName, fl, sizeLabel))
      names.push(sizeLabel ? `${productName} ${fl} (${sizeLabel})` : `${productName} ${fl}`)
      names.push(sizeLabel ? `${productName} · ${fl} (${sizeLabel})` : `${productName} · ${fl}`)
      names.push(sizeLabel ? `${fl} (${sizeLabel})` : `${productName} - ${fl}`)
    }
    return Array.from(new Set(names.map((n) => stripAccentsLower(n))))
  }

  type ExpandedProductOpt = {
    prd_id: number
    nome: string
    price_cents: number
    size: string
    cat_id: number
  }

  const expandProductOptions = (p: Product): ExpandedProductOpt[] => {
    const { variants, flavors } = getProductVariantsAndFlavors(p)

    if (variants.length > 0 && flavors.length > 0) {
      const out: ExpandedProductOpt[] = []
      for (const v of variants) {
        for (const fl of flavors) {
          out.push({
            prd_id: p.prd_id,
            nome: formatDrinkOptionLabel(p.prd_descr, fl, v.label),
            price_cents: v.price_cents,
            size: v.label,
            cat_id: p.prd_categoria || 0,
          })
        }
      }
      return out
    }
    if (variants.length > 0) {
      return variants.map((v) => ({
        prd_id: p.prd_id,
        nome: `${p.prd_descr} (${v.label})`,
        price_cents: v.price_cents,
        size: v.label,
        cat_id: p.prd_categoria || 0,
      }))
    }
    if (flavors.length > 0) {
      const sz = (p.unidade_label || '').trim()
      return flavors.map((fl) => ({
        prd_id: p.prd_id,
        nome: formatDrinkOptionLabel(p.prd_descr, fl, sz),
        price_cents: p.prd_preco,
        size: sz,
        cat_id: p.prd_categoria || 0,
      }))
    }
    return [
      {
        prd_id: p.prd_id,
        nome: p.prd_descr,
        price_cents: p.prd_preco,
        size: (p.unidade_label || '').trim(),
        cat_id: p.prd_categoria || 0,
      },
    ]
  }

  const findRealProducts = (tipos: string[], keywords: string[]) => {
    const targetRole =
      tipos.includes('bebida') || keywords.includes('bebida')
        ? 'bebida'
        : keywords.includes('doce_acomp')
          ? 'doce_acomp'
          : keywords.includes('acomp')
            ? 'acomp'
            : tipos.includes('pizza')
              ? 'pizza'
              : tipos.includes('sushi')
                ? 'sushi'
                : tipos.includes('acai') || tipos.includes('sorvete')
                  ? 'sorvete'
                  : tipos.includes('burger')
                    ? 'burger'
                    : tipos.includes('prato')
                      ? 'prato'
                      : null

    if (targetRole) {
      const matched = activeProducts.filter((p) => classifyProductRole(p) === targetRole)
      if (matched.length > 0) {
        if (targetRole === 'bebida' || targetRole === 'sorvete') {
          return matched.slice(0, 12).flatMap((p) => {
            const expanded = expandProductOptions(p)
            const firstSize = expanded[0]?.size || ''
            const chosen = firstSize ? expanded.filter((o) => o.size === firstSize) : expanded
            return chosen.map((o) => ({
              prd_id: o.prd_id,
              nome: o.nome,
              extra_cents: 0,
            }))
          })
        }
        return matched.slice(0, 12).map((p) => ({
          prd_id: p.prd_id,
          nome: p.prd_descr,
          extra_cents: 0,
        }))
      }
    }
    return []
  }

  const isDrinkGroup = (g: ComboGroup): boolean =>
    g.kind === 'bebida' || (!g.kind && /(bebida|refri|suco|drink)/i.test(g.titulo))

  const isIceGroup = (g: ComboGroup): boolean =>
    g.kind === 'sorvete' || (!g.kind && /(sorvete|gelato|aça|acai)/i.test(g.titulo))

  const extractProductSizes = (list: Product[]): string[] => {
    const found = new Set<string>()
    const re = /(\b\d+\s?(?:ml|l|litro|litros)\b|lata|casquinha|pote|long\s?neck|600|350|500|300|200|700)/gi
    for (const p of list) {
      const src = `${p.prd_descr} ${p.unidade_label || ''}`
      const matches = src.match(re)
      if (matches) {
        for (const m of matches) {
          const clean = m.trim()
          if (clean.length >= 2) found.add(clean)
        }
      }
    }
    return Array.from(found).slice(0, 10)
  }

  const getProductsForSweetStage = (stageTitle: string): Product[] => {
    const t = stageTitle.toLowerCase()
    const isSavory = (p: Product) =>
      /(batata|frita|an[eé]is|onion|nugget|salada|farofa|arroz|feij[aã]o|hamb|burger|pizza|sushi|temaki)/.test(
        `${p.cat_descr || ''} ${p.prd_descr}`.toLowerCase(),
      )
    return activeProducts.filter((p) => {
      if (classifyProductRole(p) === 'bebida' || isSavory(p)) return false
      const cat = (p.cat_descr || '').toLowerCase()
      if (/(base|creme)/.test(t)) {
        return /(base|creme|cupua)/.test(cat)
      }
      if (/(sabor|sorvet)/.test(t)) {
        return /(sabor|sorvet|gelat)/.test(cat)
      }
      if (/(calda|cobertura)/.test(t)) {
        return /(calda|cobertura)/.test(cat)
      }
      if (/(adicional|adicionais|pago)/.test(t)) {
        return /(adicional|adicionais|extra|premium)/.test(cat)
      }
      if (/(fruta)/.test(t) && /(acomp)/.test(t)) {
        return /(fruta|acomp|complem|topping)/.test(cat)
      }
      if (/(fruta)/.test(t)) {
        return /fruta/.test(cat)
      }
      if (/(acomp|complem|topping)/.test(t)) {
        return /(acomp|complem|topping)/.test(cat)
      }
      return false
    })
  }

  const applyComboPreset = (tipo: string) => {
    setComboTipo(tipo)
    setPickerCatId('all')
    setPickerSearch('')
    setShowAllInStage(false)
    setDrinkSize('')
    setIceSize('')
    const uid = () => `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    let nextGroups: ComboGroup[] = []
    if (tipo === 'burger') {
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍔 Escolha seu Hambúrguer',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: findRealProducts(['burger'], ['burger', 'hamb', 'lanche', 'sandu']),
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍟 Escolha o Acompanhamento',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: findRealProducts([], ['acomp', 'porç', 'porc', 'batata', 'petisc']),
        },
        {
          id: uid(),
          kind: 'bebida',
          titulo: '🥤 Escolha sua Bebida',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: findRealProducts(['bebida'], ['bebida', 'refri', 'suco', 'drink']),
        },
      ]
    } else if (tipo === 'pizza') {
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍕 Escolha os Sabores da Pizza (até 2 metades)',
          min_qtd: 1,
          max_qtd: 2,
          step_qtd: 1,
          unit_label: 'sabores',
          fraction_mode: true,
          allow_repeat: false,
          options: findRealProducts(['pizza'], ['pizza']),
        },
        {
          id: uid(),
          kind: 'bebida',
          titulo: '🥤 Escolha sua Bebida',
          min_qtd: 1,
          max_qtd: 1,
          step_qtd: 1,
          unit_label: '',
          fraction_mode: false,
          allow_repeat: false,
          options: findRealProducts(['bebida'], ['bebida', 'refri', 'suco']),
        },
      ]
    } else if (tipo === 'sushi') {
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍣 Monte seu Combinado (20 peças)',
          min_qtd: 20,
          max_qtd: 20,
          step_qtd: 1,
          unit_label: 'peças',
          fraction_mode: false,
          allow_repeat: true,
          options: findRealProducts(['sushi'], ['sushi', 'japon', 'hot', 'temaki', 'sashimi']),
        },
        {
          id: uid(),
          kind: 'bebida',
          titulo: '🥤 Bebida (opcional)',
          min_qtd: 0,
          max_qtd: 1,
          step_qtd: 1,
          unit_label: '',
          fraction_mode: false,
          allow_repeat: false,
          options: findRealProducts(['bebida'], ['bebida', 'refri', 'suco']),
        },
      ]
    } else if (tipo === 'marmita') {
      if (!nome.trim()) setNome('Monte sua Marmita')
      if (!descricao.trim()) {
        setDescricao('Escolha o tamanho da marmita, a base, suas carnes/proteínas e guarnições favoritas!')
      }
      if (!preco.trim()) setPreco('0,00')
      const baseProds = activeProducts
        .filter((p) => /(base|arroz|feij|bai[aã]o|macarr)/i.test(`${p.cat_descr || ''} ${p.prd_descr}`))
        .map((p) => ({ prd_id: p.prd_id, nome: p.prd_descr, extra_cents: 0 }))
      const proteinProds = findRealProducts(['prato'], ['prato', 'carne', 'frango', 'bife', 'peixe'])
      const sideProds = findRealProducts([], ['acomp', 'guarni', 'salada', 'farofa', 'pur[eê]'])
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🥡 1º Tamanho da Marmita',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: [
            { prd_id: 0, nome: 'Pequena (P)', extra_cents: 1800 },
            { prd_id: 0, nome: 'Média (M)', extra_cents: 2200 },
            { prd_id: 0, nome: 'Grande (G)', extra_cents: 2600 },
          ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍚 2º Base (Arroz / Feijão / Baião)',
          min_qtd: 1,
          max_qtd: 2,
          allow_repeat: false,
          options: baseProds,
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🥩 3º Escolha a Proteína / Carne',
          min_qtd: 1,
          max_qtd: 2,
          allow_repeat: true,
          options: proteinProds,
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🥗 4º Guarnições & Saladas',
          min_qtd: 0,
          max_qtd: 3,
          allow_repeat: false,
          options: sideProds,
        },
        {
          id: uid(),
          kind: 'bebida',
          titulo: '🥤 5º Bebida (Opcional)',
          min_qtd: 0,
          max_qtd: 1,
          allow_repeat: false,
          options: findRealProducts(['bebida'], ['bebida', 'refri', 'suco']),
        },
      ]
    } else if (tipo === 'prato') {
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍛 1º Escolha o Prato / Marmita',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: findRealProducts(['prato'], ['prato', 'marmit', 'almo', 'executiv', 'carne']),
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🥗 2º Guarnição / Acompanhamento (Opcional)',
          min_qtd: 0,
          max_qtd: 2,
          allow_repeat: false,
          options: findRealProducts([], ['acomp', 'guarni', 'salada', 'batata', 'porç']),
        },
        {
          id: uid(),
          kind: 'bebida',
          titulo: '🥤 3º Escolha sua Bebida',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: findRealProducts(['bebida'], ['bebida', 'refri', 'suco']),
        },
      ]
    } else if (tipo === 'acai') {
      if (!nome.trim()) setNome('Monte seu Açaí')
      if (!descricao.trim()) {
        setDescricao('Escolha o tamanho, a base/creme, acompanhamentos grátis, caldas e adicionais!')
      }
      if (!preco.trim()) setPreco('0,00')
      const baseProds = getProductsForSweetStage('Base / Creme')
      const acompProds = getProductsForSweetStage('Acompanhamentos & Frutas')
      const caldaProds = getProductsForSweetStage('Caldas & Coberturas')
      const adicProds = getProductsForSweetStage('Adicionais Pagos')
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍧 1º Escolha o Tamanho',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: [
            { prd_id: 0, nome: 'Copo 300ml', extra_cents: 1500 },
            { prd_id: 0, nome: 'Copo 500ml', extra_cents: 2000 },
            { prd_id: 0, nome: 'Copo 700ml', extra_cents: 2600 },
          ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍨 2º Escolha a Base / Creme',
          min_qtd: 1,
          max_qtd: 2,
          allow_repeat: false,
          options:
            baseProds.length > 0
              ? baseProds.map((p) => ({ prd_id: p.prd_id, nome: p.prd_descr, extra_cents: 0 }))
              : [
                  { prd_id: 0, nome: 'Açaí Tradicional', extra_cents: 0 },
                  { prd_id: 0, nome: 'Açaí Zero Açúcar', extra_cents: 0 },
                  { prd_id: 0, nome: 'Cupuaçu', extra_cents: 0 },
                  { prd_id: 0, nome: 'Creme de Ninho', extra_cents: 0 },
                ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍓 3º Acompanhamentos & Frutas (Grátis)',
          min_qtd: 0,
          max_qtd: 3,
          allow_repeat: false,
          options:
            acompProds.length > 0
              ? acompProds.map((p) => ({ prd_id: p.prd_id, nome: p.prd_descr, extra_cents: 0 }))
              : [
                  { prd_id: 0, nome: 'Leite em Pó', extra_cents: 0 },
                  { prd_id: 0, nome: 'Granola', extra_cents: 0 },
                  { prd_id: 0, nome: 'Paçoca', extra_cents: 0 },
                  { prd_id: 0, nome: 'Morango', extra_cents: 0 },
                  { prd_id: 0, nome: 'Banana', extra_cents: 0 },
                ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍫 4º Caldas & Coberturas',
          min_qtd: 0,
          max_qtd: 2,
          allow_repeat: false,
          options:
            caldaProds.length > 0
              ? caldaProds.map((p) => ({ prd_id: p.prd_id, nome: p.prd_descr, extra_cents: 0 }))
              : [
                  { prd_id: 0, nome: 'Calda de Chocolate', extra_cents: 0 },
                  { prd_id: 0, nome: 'Calda de Morango', extra_cents: 0 },
                  { prd_id: 0, nome: 'Leite Condensado', extra_cents: 0 },
                ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '✨ 5º Adicionais Pagos',
          min_qtd: 0,
          max_qtd: 5,
          allow_repeat: true,
          options:
            adicProds.length > 0
              ? adicProds.map((p) => ({
                  prd_id: p.prd_id,
                  nome: p.prd_descr,
                  extra_cents: p.prd_preco,
                }))
              : [
                  { prd_id: 0, nome: 'Nutella', extra_cents: 400 },
                  { prd_id: 0, nome: 'Creme de Ninho Extra', extra_cents: 300 },
                  { prd_id: 0, nome: 'KitKat', extra_cents: 350 },
                ],
        },
      ]
    } else if (tipo === 'sorvete') {
      if (!nome.trim()) setNome('Monte seu Sorvete')
      if (!descricao.trim()) {
        setDescricao('Escolha o tamanho/recipiente, os sabores, caldas e complementos favoritos!')
      }
      if (!preco.trim()) setPreco('0,00')
      const saborProds = getProductsForSweetStage('Sabores')
      const caldaProds = getProductsForSweetStage('Caldas & Coberturas')
      const compProds = getProductsForSweetStage('Complementos / Adicionais')
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍦 1º Recipiente / Tamanho',
          min_qtd: 1,
          max_qtd: 1,
          allow_repeat: false,
          options: [
            { prd_id: 0, nome: 'Casquinha', extra_cents: 1000 },
            { prd_id: 0, nome: 'Copo 200ml', extra_cents: 1400 },
            { prd_id: 0, nome: 'Pote 500ml', extra_cents: 2400 },
            { prd_id: 0, nome: 'Pote 1 Litro', extra_cents: 3800 },
          ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍨 2º Escolha os Sabores',
          min_qtd: 1,
          max_qtd: 2,
          unit_label: 'sabores',
          allow_repeat: true,
          options:
            saborProds.length > 0
              ? saborProds.map((p) => ({ prd_id: p.prd_id, nome: p.prd_descr, extra_cents: 0 }))
              : [
                  { prd_id: 0, nome: 'Chocolate', extra_cents: 0 },
                  { prd_id: 0, nome: 'Morango', extra_cents: 0 },
                  { prd_id: 0, nome: 'Creme', extra_cents: 0 },
                  { prd_id: 0, nome: 'Flocos', extra_cents: 0 },
                  { prd_id: 0, nome: 'Ninho Trufado', extra_cents: 0 },
                  { prd_id: 0, nome: 'Pistache', extra_cents: 0 },
                ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '🍫 3º Caldas & Coberturas',
          min_qtd: 0,
          max_qtd: 2,
          allow_repeat: false,
          options:
            caldaProds.length > 0
              ? caldaProds.map((p) => ({ prd_id: p.prd_id, nome: p.prd_descr, extra_cents: 0 }))
              : [
                  { prd_id: 0, nome: 'Calda de Chocolate', extra_cents: 0 },
                  { prd_id: 0, nome: 'Calda de Morango', extra_cents: 0 },
                  { prd_id: 0, nome: 'Calda de Caramelo', extra_cents: 0 },
                ],
        },
        {
          id: uid(),
          kind: 'produtos',
          titulo: '✨ 4º Complementos / Adicionais',
          min_qtd: 0,
          max_qtd: 4,
          allow_repeat: true,
          options:
            compProds.length > 0
              ? compProds.map((p) => ({
                  prd_id: p.prd_id,
                  nome: p.prd_descr,
                  extra_cents: p.prd_preco,
                }))
              : [
                  { prd_id: 0, nome: 'Granulado', extra_cents: 0 },
                  { prd_id: 0, nome: 'Castanha', extra_cents: 0 },
                  { prd_id: 0, nome: 'Paçoca', extra_cents: 0 },
                  { prd_id: 0, nome: 'Nutella', extra_cents: 400 },
                ],
        },
      ]
    } else if (tipo === 'livre') {
      nextGroups = [
        {
          id: uid(),
          kind: 'produtos',
          titulo: '✨ Monte seu Combo Livre (até 3 itens)',
          min_qtd: 1,
          max_qtd: 3,
          allow_repeat: true,
          options: [],
        },
      ]
    }
    setComboGroups(nextGroups)
    setExpandedGroupId(nextGroups[0]?.id ?? null)
  }

  const productById = useMemo(
    () => new Map(products.map((p) => [p.prd_id, p])),
    [products],
  )

  const filteredCombos = useMemo(() => {
    const q = search.trim().toLowerCase()
    return combos.filter((c) => {
      if ((c.categoria_id || 0) !== categoryId) return false
      if (statusFilter === 'active' && !c.disponivel) return false
      if (statusFilter === 'paused' && c.disponivel) return false
      if (!q) return true
      return (
        c.nome.toLowerCase().includes(q) ||
        c.descricao.toLowerCase().includes(q) ||
        c.items.some((i) => i.prd_descr.toLowerCase().includes(q))
      )
    })
  }, [combos, categoryId, search, statusFilter])

  const priceBreakdown = useMemo(() => {
    const lines: Array<{ label: string; minCents: number; maxCents: number }> = []
    for (const it of pickedItems) {
      const p = productById.get(it.prd_id)
      if (!p || p.prd_preco <= 0) continue
      const total = p.prd_preco * it.qtd
      lines.push({
        label: `${it.qtd}× ${p.prd_descr}`,
        minCents: total,
        maxCents: total,
      })
    }
    for (const grp of comboGroups) {
      if (grp.min_qtd <= 0 || grp.options.length === 0) continue
      const isPiecesStage = (grp.unit_label || '').trim().toLowerCase() === 'peças'
      const prices = grp.options
        .map((o) => {
          const p = productById.get(o.prd_id)
          if (!p) return 0
          try {
            const cfg = p.config_json ? JSON.parse(p.config_json) : {}
            if (Array.isArray(cfg.size_variants)) {
              const matched = cfg.size_variants.find(
                (sv: { label?: string; price_cents?: number }) =>
                  sv?.label && o.nome.toLowerCase().includes(String(sv.label).toLowerCase()),
              )
              if (matched?.price_cents > 0) return Number(matched.price_cents)
            }
          } catch {
            // ignore
          }
          if (isPiecesStage && (p.qtd_step || 1) > 1) {
            return Math.max(1, Math.round(p.prd_preco / Math.max(1, p.qtd_step || 1)))
          }
          return p.prd_preco
        })
        .filter((v) => v > 0)
      if (prices.length === 0) continue
      const countForPrice = grp.fraction_mode
        ? 1
        : isPiecesStage
          ? Math.max(1, grp.min_qtd)
          : Math.max(1, Math.round(grp.min_qtd / Math.max(1, grp.step_qtd || 1)))
      const minCents = Math.min(...prices) * countForPrice
      const maxCents = Math.max(...prices) * countForPrice
      const cleanTitle = grp.titulo.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}\s]+/u, '').trim()
      lines.push({
        label: countForPrice > 1 && !isPiecesStage ? `${countForPrice}× ${cleanTitle}` : cleanTitle,
        minCents,
        maxCents,
      })
    }
    const minTotal = lines.reduce((s, l) => s + l.minCents, 0)
    const maxTotal = lines.reduce((s, l) => s + l.maxCents, 0)
    return { lines, minTotal, maxTotal }
  }, [pickedItems, comboGroups, productById])

  const originalSumCents = priceBreakdown.minTotal
  const comboPriceCents = parseReaisToCents(preco || '0')
  const minPricedOptionCents = useMemo(() => {
    const extras = comboGroups
      .filter((g) => g.min_qtd > 0)
      .flatMap((g) => g.options.map((o) => o.extra_cents || 0))
      .filter((v) => v > 0)
    return extras.length > 0 ? Math.min(...extras) : 0
  }, [comboGroups])
  const isPricedBySize = comboPriceCents === 0 && minPricedOptionCents > 0
  const savingsCents =
    comboPriceCents > 0 && originalSumCents > comboPriceCents
      ? originalSumCents - comboPriceCents
      : 0
  const overchargeCents =
    comboPriceCents > 0 && originalSumCents > 0 && comboPriceCents > originalSumCents
      ? comboPriceCents - originalSumCents
      : 0
  const savingsPct =
    originalSumCents > 0 && savingsCents > 0
      ? Math.round((savingsCents / originalSumCents) * 100)
      : 0

  const selectableProducts = useMemo(() => {
    const q = prdSearch.trim().toLowerCase()
    return products
      .filter((p) => p.prd_disponivel === 1)
      .filter((p) => !q || p.prd_descr.toLowerCase().includes(q))
  }, [products, prdSearch])

  const segmentToComboPreset = (seg: string): string => {
    switch (seg) {
      case 'hamburgueria':
        return 'burger'
      case 'pizzaria':
        return 'pizza'
      case 'sushi':
        return 'sushi'
      case 'acaiteria':
        return 'acai'
      case 'sorveteria':
        return 'sorvete'
      case 'restaurante':
        return 'prato'
      default:
        return 'padrao'
    }
  }

  const openNew = () => {
    setEditing(null)
    setNome('')
    setDescricao('')
    setImg('')
    setPreco('')
    setDisponivel(true)
    setPickedItems([])
    setShowFixedItems(false)
    setGroupOptionDraft({})
    setPickerCatId('all')
    setPickerSearch('')
    setPrdSearch('')
    setShowOtherPresets(false)
    const segs = parseSegments(storeSegment)
    const catLower = (categoryName || '').toLowerCase()
    const defaultPreset = /a[çc]a[íi]/.test(catLower)
      ? 'acai'
      : /(sorvet|gelat)/.test(catLower)
        ? 'sorvete'
        : /marmit/.test(catLower)
          ? 'marmita'
          : segmentToComboPreset(segs[0] || 'misto')
    if (defaultPreset !== 'padrao') {
      applyComboPreset(defaultPreset)
    } else {
      setComboTipo('padrao')
      setComboGroups([])
      setExpandedGroupId(null)
    }
    setDrawerOpen(true)
  }

  const openEdit = (c: Combo) => {
    setEditing(c)
    setNome(c.nome)
    setDescricao(c.descricao || '')
    setImg(c.img || '')
    setPreco(centsToInput(c.preco_cents))
    setDisponivel(c.disponivel)
    setComboTipo(c.combo_tipo || 'padrao')
    setPickedItems(c.items.map((i) => ({ prd_id: i.prd_id, qtd: i.qtd })))
    const rawGroups: ComboGroup[] = c.groups ? JSON.parse(JSON.stringify(c.groups)) : []
    // Remove opções antigas de bebida que não existem mais no cadastro (versões/tamanhos apagados ou renomeados)
    const loadedGroups: ComboGroup[] = rawGroups.map((g) => {
      const seen = new Set<string>()
      const cleaned = g.options.filter((o) => {
        const key = `${o.prd_id}|${o.nome}`
        if (seen.has(key)) return false
        seen.add(key)
        const p = o.prd_id ? productById.get(o.prd_id) : undefined
        const role = p ? classifyProductRole(p) : null
        if (!p || (role !== 'bebida' && role !== 'sorvete')) return true
        const validNames = expandProductOptions(p).map((x) => stripAccentsLower(x.nome))
        return (p.prd_categoria || 0) > 0 && validNames.includes(stripAccentsLower(o.nome))
      })
      return { ...g, options: cleaned }
    })
    setComboGroups(loadedGroups)
    setExpandedGroupId(loadedGroups[0]?.id ?? null)
    setShowFixedItems(c.items.length > 0 && loadedGroups.length === 0)
    setGroupOptionDraft({})
    setPickerCatId('all')
    setPickerSearch('')
    setPrdSearch('')
    setDrawerOpen(true)
  }

  const updatePickedQty = (prdId: number, delta: number) => {
    setPickedItems((prev) => {
      const existing = prev.find((i) => i.prd_id === prdId)
      if (!existing) {
        if (delta <= 0) return prev
        return [...prev, { prd_id: prdId, qtd: delta }]
      }
      const nextQty = existing.qtd + delta
      if (nextQty <= 0) return prev.filter((i) => i.prd_id !== prdId)
      return prev.map((i) => (i.prd_id === prdId ? { ...i, qtd: nextQty } : i))
    })
  }

  const applyDiscountPct = (pct: number) => {
    if (originalSumCents <= 0) return
    const discounted = Math.round(originalSumCents * (1 - pct / 100))
    setPreco(centsToInput(discounted))
  }

  const handleImageUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      onNotify('Selecione uma imagem válida (JPG, PNG ou WebP)', 'err')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify('A imagem deve ter no máximo 5MB', 'err')
      return
    }
    setUploadingImg(true)
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Falha ao ler imagem'))
        reader.readAsDataURL(file)
      })
      const data = await apiFetch<{ ok: boolean; url: string }>(
        '/api/admin/products/upload-image',
        { method: 'POST', body: JSON.stringify({ data_url: dataUrl }) },
      )
      setImg(data.url || '')
      onNotify('Foto do combo carregada!')
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Erro ao enviar foto', 'err')
    } finally {
      setUploadingImg(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const saveMut = useMutation({
    mutationFn: () => {
      const payload = {
        categoria_id: editing ? (editing.categoria_id ?? categoryId) : categoryId,
        nome: nome.trim(),
        descricao: descricao.trim(),
        img: img.trim(),
        preco_cents: comboPriceCents,
        disponivel,
        prioridade: editing?.prioridade ?? 0,
        combo_tipo: comboTipo,
        items: pickedItems,
        groups: comboGroups,
      }
      if (editing) {
        return apiFetch(`/api/admin/combos/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      }
      return apiFetch('/api/admin/combos', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-combos'] })
      setDrawerOpen(false)
      onNotify(editing ? 'Combo atualizado!' : 'Combo criado com sucesso!')
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const toggleMut = useMutation({
    mutationFn: ({ id, next }: { id: number; next: boolean }) =>
      apiFetch(`/api/admin/combos/${id}/availability`, {
        method: 'PATCH',
        body: JSON.stringify({ disponivel: next }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-combos'] })
      onNotify('Status do combo atualizado!')
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/combos/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-combos'] })
      onNotify('Combo removido!')
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!nome.trim()) return onNotify('Informe o nome do combo', 'err')
    if (pickedItems.length === 0 && comboGroups.length === 0)
      return onNotify('Adicione pelo menos 1 etapa de escolha ou 1 produto fixo ao combo', 'err')
    const hasPricedRequiredGroup = comboGroups.some(
      (g) => g.min_qtd > 0 && g.options.some((o) => (o.extra_cents || 0) > 0),
    )
    if (comboPriceCents <= 0 && !hasPricedRequiredGroup)
      return onNotify('Informe o preço do combo (ou defina os valores nas opções de tamanho)', 'err')
    saveMut.mutate()
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Package className="w-4 h-4 text-rose-600" />
            {categoryName ? `${categoryName} (Combos)` : 'Combos Promocionais'}
            <span className="text-xs font-bold text-slate-400">
              ({filteredCombos.length})
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Combine produtos do seu cardápio com preço especial para aumentar o ticket médio.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo Combo
        </button>
      </div>

      {/* List */}
      {filteredCombos.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-800">
              Nenhum combo cadastrado ainda
            </div>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Crie combos como &ldquo;Burger + Batata + Refri&rdquo; com desconto automático e destaque no cardápio digital.
            </p>
          </div>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Criar primeiro combo
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {filteredCombos.map((c) => {
            const cImg = resolveImg(c.img)
            const diff = Math.max(0, c.preco_original_cents - c.preco_cents)
            const pct =
              c.preco_original_cents > 0 && diff > 0
                ? Math.round((diff / c.preco_original_cents) * 100)
                : 0
            return (
              <div
                key={c.id}
                className={`px-5 py-4 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition ${
                  !c.disponivel ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200/80 overflow-hidden shrink-0 flex items-center justify-center">
                    {cImg ? (
                      <img
                        src={cImg}
                        alt={c.nome}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="w-5 h-5 text-slate-300" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm text-slate-900 truncate">
                        {c.nome}
                      </span>
                      {pct > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">
                          -{pct}% OFF
                        </span>
                      )}
                      {!c.disponivel && (
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-bold">
                          Pausado
                        </span>
                      )}
                    </div>
                    {c.descricao && (
                      <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                        {c.descricao}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {c.items.map((it) => (
                        <span
                          key={it.prd_id}
                          className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold"
                        >
                          {it.qtd}x {it.prd_descr}
                        </span>
                      ))}
                      {(c.groups || []).map((g) => (
                        <span
                          key={g.id}
                          className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200/70 text-rose-800 text-[11px] font-semibold"
                        >
                          {g.titulo} ({g.options.length})
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    {c.preco_original_cents > c.preco_cents && (
                      <div className="text-[11px] text-slate-400 line-through tabular-nums">
                        {formatBRL(c.preco_original_cents)}
                      </div>
                    )}
                    <div className="text-sm font-extrabold text-slate-900 tabular-nums">
                      {(() => {
                        if (c.preco_cents > 0) return formatBRL(c.preco_cents)
                        const minExtra = (c.groups || [])
                          .filter((g) => g.min_qtd > 0)
                          .flatMap((g) => g.options.map((o) => o.extra_cents || 0))
                          .filter((v) => v > 0)
                          .sort((a, b) => a - b)[0]
                        return minExtra ? `A partir de ${formatBRL(minExtra)}` : formatBRL(0)
                      })()}
                    </div>
                  </div>

                  {/* Switch Ativo / Pausado */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={c.disponivel}
                    onClick={() =>
                      toggleMut.mutate({ id: c.id, next: !c.disponivel })
                    }
                    title={c.disponivel ? 'Pausar combo' : 'Ativar combo'}
                    className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center cursor-pointer ${
                      c.disponivel
                        ? 'bg-emerald-500 justify-end'
                        : 'bg-slate-300 justify-start'
                    }`}
                  >
                    <span className="w-4.5 h-4.5 rounded-full bg-white shadow-xs" />
                  </button>

                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    title="Editar combo"
                    className="p-2 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer transition"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Remover o combo "${c.nome}"?`)) {
                        deleteMut.mutate(c.id)
                      }
                    }}
                    title="Excluir combo"
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Slide-over Drawer: Criar / Editar Combo */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex justify-end"
          onClick={() => setDrawerOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  {editing ? 'Editar Combo' : 'Novo Combo'}
                </h3>
                <p className="text-xs text-slate-500">
                  Selecione os produtos inclusos e defina o preço promocional.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Foto do Combo */}
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                  {resolveImg(img) ? (
                    <img
                      src={resolveImg(img)!}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-6 h-6 text-slate-300" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <input
                    ref={fileRef}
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
                      onClick={() => fileRef.current?.click()}
                      disabled={uploadingImg}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingImg ? 'Enviando...' : 'Escolher Foto'}
                    </button>
                    {img && (
                      <button
                        type="button"
                        onClick={() => setImg('')}
                        className="px-2.5 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Opcional · JPG, PNG ou WebP até 5MB
                  </p>
                </div>
              </div>

              {/* Nome e Descrição */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nome do Combo *
                  </label>
                  <input
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder={
                      storeSegment === 'sorveteria'
                        ? 'Ex: Combo Família 2 Potes + Calda'
                        : storeSegment === 'acaiteria'
                          ? 'Ex: Combo Casal 2 Açaís 500ml'
                          : storeSegment === 'pizzaria'
                            ? 'Ex: Combo Pizza Grande + Refri 2L'
                            : storeSegment === 'sushi'
                              ? 'Ex: Combinado Salmão 24 peças + Bebida'
                              : storeSegment === 'restaurante'
                                ? 'Ex: Combo Almoço Executivo + Suco'
                                : 'Ex: Combo Casal Smash'
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Descrição (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Ex: Perfeito para dividir — acompanha molho especial"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 outline-none text-sm"
                  />
                </div>
              </div>

              {/* Modelos Prontos por Tipo de Comida */}
              {(() => {
                const allPresets = [
                  { id: 'burger', label: '🍔 Burger' },
                  { id: 'pizza', label: '🍕 Pizza' },
                  { id: 'sushi', label: '🍣 Sushi' },
                  { id: 'marmita', label: '🥡 Monte sua Marmita' },
                  { id: 'prato', label: '🍛 Combo Prato' },
                  { id: 'acai', label: '🍧 Monte seu Açaí' },
                  { id: 'sorvete', label: '🍨 Monte seu Sorvete' },
                  { id: 'livre', label: '✨ Combo Livre' },
                ]
                const selectedSegs = parseSegments(storeSegment)
                const selectedPresets = selectedSegs
                  .map(segmentToComboPreset)
                  .filter((p) => p !== 'padrao')
                const hasSpecificSegment = selectedPresets.length > 0
                const isAcaiOrIceSegment =
                  selectedSegs.includes('acaiteria') || selectedSegs.includes('sorveteria')
                const isRestauranteSegment = selectedSegs.includes('restaurante')
                const visiblePresets =
                  hasSpecificSegment && !showOtherPresets
                    ? allPresets.filter(
                        (m) =>
                          selectedPresets.includes(m.id) ||
                          (isAcaiOrIceSegment && (m.id === 'acai' || m.id === 'sorvete')) ||
                          (isRestauranteSegment && (m.id === 'marmita' || m.id === 'prato')) ||
                          m.id === 'livre' ||
                          m.id === comboTipo,
                      )
                    : allPresets
                return (
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold text-slate-900">
                          Montagem Rápida do Combo
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {hasSpecificSegment
                            ? 'Configurado automaticamente para os segmentos da sua loja.'
                            : 'Escolha um modelo pronto (cria as etapas automaticamente) ou monte do seu jeito:'}
                        </p>
                      </div>
                      {hasSpecificSegment && (
                        <button
                          type="button"
                          onClick={() => setShowOtherPresets((v) => !v)}
                          className="text-[11px] font-bold text-slate-500 hover:text-slate-800 underline cursor-pointer shrink-0"
                        >
                          {showOtherPresets ? 'Ocultar outros' : 'Outros tipos'}
                        </button>
                      )}
                    </div>
                    <div className={`grid gap-1.5 ${visiblePresets.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                      {visiblePresets.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => applyComboPreset(m.id)}
                          className={`px-2.5 py-2 rounded-xl text-[11px] font-extrabold border transition cursor-pointer ${
                            comboTipo === m.id
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })()}

              {/* Etapas de Escolha do Cliente (100% Produtos Reais do Cardápio) */}
              {(() => {
                const addGroup = (
                  kind: 'produtos' | 'bebida' | 'sorvete',
                  titulo: string,
                  max = 1,
                  repeat = false,
                ) => {
                  const newId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
                  setComboGroups((prev) => [
                    ...prev,
                    { id: newId, kind, titulo, min_qtd: 1, max_qtd: max, allow_repeat: repeat, options: [] },
                  ])
                  setExpandedGroupId(newId)
                  setPickerCatId('all')
                  setPickerSearch('')
                  setDrinkSize('')
                  setIceSize('')
                }

                const addActions =
                  comboTipo === 'acai'
                    ? [
                        { label: '+ Tamanho', fn: () => addGroup('produtos', '🍧 Escolha o Tamanho', 1, false), cls: 'bg-purple-600 hover:bg-purple-700 text-white' },
                        { label: '+ Base / Creme', fn: () => addGroup('produtos', '🍨 Escolha a Base / Creme', 2, false), cls: 'bg-fuchsia-600 hover:bg-fuchsia-700 text-white' },
                        { label: '+ Acompanhamentos', fn: () => addGroup('produtos', '🍓 Acompanhamentos & Frutas', 3, false), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                        { label: '+ Caldas', fn: () => addGroup('produtos', '🍫 Caldas & Coberturas', 2, false), cls: 'bg-amber-700 hover:bg-amber-800 text-white' },
                        { label: '+ Adicionais', fn: () => addGroup('produtos', '✨ Adicionais Pagos', 5, true), cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
                        { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                      ]
                    : comboTipo === 'sorvete'
                      ? [
                          { label: '+ Tamanho', fn: () => addGroup('produtos', '🍦 Recipiente / Tamanho', 1, false), cls: 'bg-pink-600 hover:bg-pink-700 text-white' },
                          { label: '+ Sabores', fn: () => addGroup('produtos', '🍨 Escolha os Sabores', 2, true), cls: 'bg-fuchsia-600 hover:bg-fuchsia-700 text-white' },
                          { label: '+ Caldas', fn: () => addGroup('produtos', '🍫 Caldas & Coberturas', 2, false), cls: 'bg-amber-700 hover:bg-amber-800 text-white' },
                          { label: '+ Adicionais', fn: () => addGroup('produtos', '✨ Complementos / Adicionais', 4, true), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                          { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                        ]
                      : comboTipo === 'burger'
                        ? [
                            { label: '+ Lanche / Acomp.', fn: () => addGroup('produtos', '🍔 Escolha o Lanche', 1, false), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                            { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                          ]
                        : comboTipo === 'pizza'
                          ? [
                              { label: '+ Pizza', fn: () => addGroup('produtos', '🍕 Escolha sua Pizza', 1, false), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                              { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                            ]
                          : comboTipo === 'sushi'
                            ? [
                                { label: '+ Peças / Sushi', fn: () => addGroup('produtos', '🍣 Monte seu Combinado (16 peças)', 16, true), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                                { label: '+ Temaki (unidade)', fn: () => addGroup('produtos', '🍙 Escolha seu Temaki', 1, false), cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
                                { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                              ]
                            : comboTipo === 'marmita'
                              ? [
                                  { label: '+ Tamanho', fn: () => addGroup('produtos', '🥡 Tamanho da Marmita', 1, false), cls: 'bg-emerald-600 hover:bg-emerald-700 text-white' },
                                  { label: '+ Proteína', fn: () => addGroup('produtos', '🥩 Escolha a Proteína / Carne', 2, true), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                                  { label: '+ Guarnições', fn: () => addGroup('produtos', '🥗 Guarnições & Saladas', 3, false), cls: 'bg-amber-600 hover:bg-amber-700 text-white' },
                                  { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                                ]
                            : comboTipo === 'prato'
                              ? [
                                  { label: '+ Prato / Marmita', fn: () => addGroup('produtos', '🍛 Escolha o Prato / Marmita', 1, false), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                                  { label: '+ Guarnição', fn: () => addGroup('produtos', '🥗 Guarnição / Acompanhamento', 2, false), cls: 'bg-amber-600 hover:bg-amber-700 text-white' },
                                  { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                                ]
                              : [
                                  { label: '+ Nova Etapa', fn: () => addGroup('produtos', '✨ Escolha os Itens', 3, true), cls: 'bg-slate-900 hover:bg-slate-800 text-white' },
                                  { label: '+ Bebida', fn: () => addGroup('bebida', '🥤 Escolha sua Bebida', 1, false), cls: 'bg-sky-600 hover:bg-sky-700 text-white' },
                                ]

                const realDrinks = activeProducts.filter((p) => classifyProductRole(p) === 'bebida')
                const realIce = activeProducts.filter((p) => classifyProductRole(p) === 'sorvete')

                return (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-slate-900">
                        O que o cliente escolhe ({comboGroups.length} {comboGroups.length === 1 ? 'etapa' : 'etapas'})
                      </div>
                      <div className="flex items-center gap-1.5">
                        {addActions.map((act) => (
                          <button
                            key={act.label}
                            type="button"
                            onClick={act.fn}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition ${act.cls}`}
                          >
                            {act.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {comboGroups.length === 0 ? (
                      <div className="p-5 rounded-2xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                        Selecione um <strong>tipo de combo acima</strong> ou adicione uma etapa usando os produtos do seu cardápio.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {comboGroups.map((grp, gIdx) => {
                          const drinkMode = isDrinkGroup(grp)
                          const iceMode = !drinkMode && isIceGroup(grp)
                          const isOpen = expandedGroupId === grp.id

                          type ExpandedOpt = {
                            prd_id: number
                            nome: string
                            price_cents: number
                            size: string
                            cat_id: number
                          }

                          const expandProduct = expandProductOptions

                          const toggleExpandedOpt = (item: ExpandedOpt) => {
                            setComboGroups((prev) =>
                              prev.map((g) => {
                                if (g.id !== grp.id) return g
                                const exists = g.options.some(
                                  (o) => o.prd_id === item.prd_id && o.nome === item.nome,
                                )
                                return {
                                  ...g,
                                  options: exists
                                    ? g.options.filter(
                                        (o) => !(o.prd_id === item.prd_id && o.nome === item.nome),
                                      )
                                    : [...g.options, { prd_id: item.prd_id, nome: item.nome, extra_cents: 0 }],
                                }
                              }),
                            )
                          }

                          const stageRole = inferStageRole(grp)
                          const isSweetCombo = comboTipo === 'acai' || comboTipo === 'sorvete'
                          const isMarmitaOrPrato = comboTipo === 'marmita' || comboTipo === 'prato'
                          const stageEligibleProducts = activeProducts.filter((p) => {
                            // Acompanhamentos internos (only_addon) entram em etapas de açaí/sorvete/marmita
                            if (
                              isProductOnlyAddon(p) &&
                              !isSweetCombo &&
                              !isMarmitaOrPrato &&
                              stageRole !== 'doce_acomp'
                            ) {
                              return false
                            }
                            return true
                          })
                          const stageMatchedProducts =
                            stageRole === 'livre'
                              ? stageEligibleProducts
                              : stageEligibleProducts.filter((p) => classifyProductRole(p) === stageRole)
                          const savoryFallbackProducts = stageEligibleProducts.filter((p) => {
                            const r = classifyProductRole(p)
                            return r !== 'bebida' && r !== 'sorvete' && r !== 'doce_acomp'
                          })
                          // Numa etapa de bebida ou sorvete, NUNCA misturar comidas automaticamente se não houver itens; só mostrar tudo se o usuário clicar em "Ver todo o cardápio"
                          const isStrictRole = stageRole === 'bebida' || stageRole === 'sorvete'
                          const usingFallbackAll =
                            showAllInStage ||
                            stageRole === 'livre' ||
                            (!isStrictRole && stageMatchedProducts.length === 0)
                          const sourceProducts =
                            showAllInStage || stageRole === 'livre'
                              ? stageEligibleProducts
                              : stageMatchedProducts.length > 0
                                ? stageMatchedProducts
                                : isStrictRole
                                  ? []
                                  : savoryFallbackProducts.length > 0
                                    ? savoryFallbackProducts
                                    : stageEligibleProducts
                          const stageCategories = Array.from(
                            sourceProducts.reduce((map, p) => {
                              const cid = p.prd_categoria || 0
                              const cname = (p.cat_descr || '').trim()
                              if (cid > 0 && cname && !map.has(cid)) {
                                map.set(cid, { id: cid, name: cname })
                              }
                              return map
                            }, new Map<number, { id: number; name: string }>()).values(),
                          ).sort((a, b) => a.name.localeCompare(b.name))

                          const expandedAll: ExpandedOpt[] = sourceProducts.flatMap(expandProduct)
                          const sizePills =
                            drinkMode || iceMode
                              ? Array.from(
                                  new Set([
                                    ...expandedAll.map((x) => x.size).filter(Boolean),
                                    ...extractProductSizes(sourceProducts),
                                  ]),
                                ).slice(0, 10)
                              : []
                          const activeSizeFilter = drinkMode ? drinkSize : iceMode ? iceSize : ''

                          const visibleList = expandedAll
                            .filter((item) => {
                              if ((!drinkMode && !iceMode) || usingFallbackAll) {
                                if (pickerCatId !== 'all') return item.cat_id === pickerCatId
                              }
                              return true
                            })
                            .filter((item) => {
                              if (!activeSizeFilter) return true
                              const hay = `${item.nome} ${item.size}`.toLowerCase()
                              return hay.includes(activeSizeFilter.toLowerCase())
                            })
                            .filter((item) => {
                              const q = pickerSearch.trim().toLowerCase()
                              return !q || item.nome.toLowerCase().includes(q)
                            })

                          return (
                            <div
                              key={grp.id}
                              className={`rounded-2xl border transition overflow-hidden ${
                                isOpen
                                  ? 'border-slate-300 bg-white shadow-sm'
                                  : 'border-slate-200 bg-slate-50/70 hover:bg-white'
                              }`}
                            >
                              {/* Cabeçalho compacto */}
                              <div
                                onClick={() => {
                                  setExpandedGroupId(isOpen ? null : grp.id)
                                  setPickerSearch('')
                                  setPickerCatId('all')
                                  setShowAllInStage(false)
                                  setDrinkSize('')
                                  setIceSize('')
                                }}
                                className="px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-6 h-6 rounded-lg text-white text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                                      drinkMode ? 'bg-sky-600' : iceMode ? 'bg-pink-600' : 'bg-slate-900'
                                    }`}
                                  >
                                    {gIdx + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="text-xs font-extrabold text-slate-900 truncate">
                                      {grp.titulo}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {grp.options.length} {grp.options.length === 1 ? 'produto' : 'produtos'} ·{' '}
                                      {grp.fraction_mode
                                        ? grp.max_qtd <= 1
                                          ? 'Pizza inteira (1 sabor)'
                                          : `Até ${grp.max_qtd} sabores (1/${grp.max_qtd})`
                                        : (grp.unit_label || '').trim().toLowerCase() === 'peças'
                                          ? (grp.step_qtd || 1) > 1
                                            ? `${grp.max_qtd} peças (${grp.step_qtd} em ${grp.step_qtd})`
                                            : `${grp.max_qtd} peças (1 em 1)`
                                          : grp.min_qtd === 0
                                            ? `Opcional (até ${grp.max_qtd})`
                                            : grp.min_qtd === grp.max_qtd
                                              ? `Escolhe ${grp.min_qtd}`
                                              : `De ${grp.min_qtd} a ${grp.max_qtd}`}
                                    </div>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[11px] font-bold text-rose-600 px-2 py-1 rounded-lg bg-rose-50">
                                    {isOpen ? 'Concluir' : 'Editar'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setComboGroups((prev) => prev.filter((g) => g.id !== grp.id))
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                    title="Remover etapa"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Corpo da Etapa */}
                              {isOpen && (
                                <div className="px-3.5 pb-4 pt-3 border-t border-slate-100 space-y-3 bg-white">
                                  {(() => {
                                    const isPizzaRule = !drinkMode && !iceMode && comboTipo === 'pizza'
                                    const isSushiRule =
                                      !drinkMode && !iceMode && comboTipo === 'sushi' && stageRole !== 'temaki'
                                    const isStandardRule = !isPizzaRule && !isSushiRule
                                    const isRequired = (grp.min_qtd || 0) > 0
                                    const maxQ = Math.max(1, grp.max_qtd || 1)
                                    const minQ = isRequired ? Math.min(Math.max(1, grp.min_qtd || 1), maxQ) : 0
                                    const updateRule = (patch: Partial<ComboGroup>) =>
                                      setComboGroups((prev) =>
                                        prev.map((g) => (g.id === grp.id ? { ...g, ...patch } : g)),
                                      )

                                    return (
                                      <div className="space-y-2.5">
                                        <div className={`grid grid-cols-1 ${isStandardRule ? '' : 'sm:grid-cols-12'} gap-2`}>
                                          <div className={isStandardRule ? '' : 'sm:col-span-7'}>
                                            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-0.5">
                                              Nome da etapa
                                            </label>
                                            <input
                                              value={grp.titulo}
                                              onChange={(e) => updateRule({ titulo: e.target.value })}
                                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-900 outline-none focus:border-slate-400"
                                            />
                                          </div>
                                          {!isStandardRule && (
                                            <div className="sm:col-span-5">
                                              {isPizzaRule ? (
                                                <>
                                                  <label className="block text-[10px] font-bold uppercase text-amber-700 mb-0.5">
                                                    🍕 Quantas metades / sabores?
                                                  </label>
                                                  <select
                                                    value={grp.max_qtd}
                                                    onChange={(e) => {
                                                      const mx = Number(e.target.value)
                                                      const nextTitle =
                                                        mx === 1
                                                          ? '🍕 Escolha sua Pizza (1 sabor · Inteira)'
                                                          : `🍕 Escolha sua Pizza (até ${mx} sabores · 1/${mx})`
                                                      updateRule({
                                                        titulo: nextTitle,
                                                        min_qtd: 1,
                                                        max_qtd: mx,
                                                        step_qtd: 1,
                                                        unit_label: 'sabores',
                                                        fraction_mode: mx > 1,
                                                        allow_repeat: false,
                                                      })
                                                    }}
                                                    className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-extrabold text-amber-900"
                                                  >
                                                    <option value={1}>1 sabor (Pizza inteira)</option>
                                                    <option value={2}>Até 2 sabores (Meio a meio · 1/2)</option>
                                                    <option value={3}>Até 3 sabores (1/3 cada)</option>
                                                    <option value={4}>Até 4 sabores (1/4 cada)</option>
                                                  </select>
                                                </>
                                              ) : (
                                                (() => {
                                                  const tot = Math.max(1, grp.max_qtd || 20)
                                                  const validSteps = getExactPieceSteps(tot)
                                                  const effectiveStep = resolveExactPieceStep(
                                                    tot,
                                                    Math.max(1, grp.step_qtd || 1),
                                                  )
                                                  return (
                                                    <>
                                                      <label className="block text-[10px] font-bold uppercase text-sky-700 mb-0.5">
                                                        🍣 Como o cliente escolhe as peças?
                                                      </label>
                                                      <select
                                                        value={effectiveStep}
                                                        onChange={(e) => {
                                                          const st = Math.max(1, Number(e.target.value) || 1)
                                                          const total = Math.max(1, grp.max_qtd || 20)
                                                          const nextTitle =
                                                            st > 1
                                                              ? `🍣 Monte seu Combinado (${total} peças · ${st} em ${st})`
                                                              : `🍣 Monte seu Combinado (${total} peças · 1 em 1)`
                                                          updateRule({
                                                            titulo: nextTitle,
                                                            step_qtd: st,
                                                            min_qtd: total,
                                                            max_qtd: total,
                                                            unit_label: 'peças',
                                                            allow_repeat: true,
                                                          })
                                                        }}
                                                        className="w-full px-2.5 py-1.5 rounded-lg border border-sky-300 bg-sky-50 text-xs font-extrabold text-sky-900"
                                                      >
                                                        {validSteps.map((st) => (
                                                          <option key={st} value={st}>
                                                            {st === 1
                                                              ? `1 em 1 peça (${tot}x = ${tot} exato)`
                                                              : `${st} em ${st} peças (${tot / st}x = ${tot} exato)`}
                                                          </option>
                                                        ))}
                                                      </select>
                                                    </>
                                                  )
                                                })()
                                              )}
                                            </div>
                                          )}
                                        </div>

                                        {/* Controle visual limpo da Regra de Escolha (Obrigatório/Opcional + Mín/Máx + Pode repetir) */}
                                        {isStandardRule && (
                                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                              {/* Obrigatório vs Opcional */}
                                              <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5">
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    updateRule({
                                                      min_qtd: Math.max(1, minQ || 1),
                                                      max_qtd: Math.max(1, maxQ),
                                                    })
                                                  }
                                                  className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition cursor-pointer ${
                                                    isRequired
                                                      ? 'bg-slate-900 text-white shadow-2xs'
                                                      : 'text-slate-600 hover:text-slate-900'
                                                  }`}
                                                >
                                                  Obrigatório
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => updateRule({ min_qtd: 0 })}
                                                  className={`px-2.5 py-1 rounded-md text-[11px] font-extrabold transition cursor-pointer ${
                                                    !isRequired
                                                      ? 'bg-white text-slate-900 shadow-2xs'
                                                      : 'text-slate-600 hover:text-slate-900'
                                                  }`}
                                                >
                                                  Opcional
                                                </button>
                                              </div>

                                              {/* Mínimo (quando Obrigatório) */}
                                              {isRequired && (
                                                <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-0.5">
                                                  <span className="text-[10px] font-bold uppercase text-slate-400">
                                                    Mín
                                                  </span>
                                                  <button
                                                    type="button"
                                                    disabled={minQ <= 1}
                                                    onClick={() =>
                                                      updateRule({ min_qtd: Math.max(1, minQ - 1) })
                                                    }
                                                    className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                                                  >
                                                    <Minus className="w-3 h-3" />
                                                  </button>
                                                  <span className="w-5 text-center text-xs font-extrabold tabular-nums text-slate-900">
                                                    {minQ}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    disabled={minQ >= 20}
                                                    onClick={() => {
                                                      const nextMin = Math.min(20, minQ + 1)
                                                      updateRule({
                                                        min_qtd: nextMin,
                                                        max_qtd: Math.max(maxQ, nextMin),
                                                      })
                                                    }}
                                                    className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                                                  >
                                                    <Plus className="w-3 h-3" />
                                                  </button>
                                                </div>
                                              )}

                                              {/* Máximo */}
                                              <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-2 py-0.5">
                                                <span className="text-[10px] font-bold uppercase text-slate-400">
                                                  {isRequired ? 'Máx' : 'Até'}
                                                </span>
                                                <button
                                                  type="button"
                                                  disabled={maxQ <= 1}
                                                  onClick={() => {
                                                    const nextMax = Math.max(1, maxQ - 1)
                                                    updateRule({
                                                      max_qtd: nextMax,
                                                      min_qtd: isRequired
                                                        ? Math.min(minQ, nextMax)
                                                        : 0,
                                                      allow_repeat:
                                                        nextMax <= 1 ? false : grp.allow_repeat,
                                                    })
                                                  }}
                                                  className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                                                >
                                                  <Minus className="w-3 h-3" />
                                                </button>
                                                <span className="w-5 text-center text-xs font-extrabold tabular-nums text-slate-900">
                                                  {maxQ}
                                                </span>
                                                <button
                                                  type="button"
                                                  disabled={maxQ >= 20}
                                                  onClick={() =>
                                                    updateRule({ max_qtd: Math.min(20, maxQ + 1) })
                                                  }
                                                  className="w-5 h-5 rounded flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                                                >
                                                  <Plus className="w-3 h-3" />
                                                </button>
                                              </div>

                                              {/* Pode repetir (só aparece quando Máx > 1) */}
                                              {maxQ > 1 && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    updateRule({ allow_repeat: !grp.allow_repeat })
                                                  }
                                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                                    grp.allow_repeat
                                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                                  }`}
                                                >
                                                  {grp.allow_repeat ? '✓ Pode repetir' : 'Sem repetir'}
                                                </button>
                                              )}
                                            </div>

                                            <span className="text-[11px] font-semibold text-slate-500">
                                              {!isRequired
                                                ? `Cliente pode escolher até ${maxQ}${maxQ > 1 ? (grp.allow_repeat ? ' (repetindo)' : ' diferentes') : ''}`
                                                : minQ === maxQ
                                                  ? `Cliente escolhe exatamente ${maxQ}`
                                                  : `Cliente escolhe de ${minQ} a ${maxQ}`}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    )
                                  })()}

                                  {/* Seletor de Total de Peças exclusivo para Combo de Sushi com matemática exata */}
                                  {!drinkMode && !iceMode && comboTipo === 'sushi' && stageRole !== 'temaki' && (() => {
                                    const curTot = Math.max(1, grp.max_qtd || 20)
                                    const effectiveStep = resolveExactPieceStep(curTot, Math.max(1, grp.step_qtd || 1))
                                    const applyTotalPieces = (tot: number) => {
                                      const clampedTot = Math.max(1, Math.min(200, tot))
                                      setComboGroups((prev) =>
                                        prev.map((g) => {
                                          if (g.id !== grp.id) return g
                                          const st = resolveExactPieceStep(clampedTot, Math.max(1, g.step_qtd || 1))
                                          const nextTitle =
                                            st > 1
                                              ? `🍣 Monte seu Combinado (${clampedTot} peças · ${st} em ${st})`
                                              : `🍣 Monte seu Combinado (${clampedTot} peças · 1 em 1)`
                                          return {
                                            ...g,
                                            titulo: nextTitle,
                                            step_qtd: st,
                                            min_qtd: clampedTot,
                                            max_qtd: clampedTot,
                                            unit_label: 'peças',
                                            allow_repeat: true,
                                            options: g.options.map((o) =>
                                              o.max_qtd && o.max_qtd > clampedTot
                                                ? { ...o, max_qtd: clampedTot }
                                                : o,
                                            ),
                                          }
                                        }),
                                      )
                                    }

                                    return (
                                      <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="text-[10px] font-extrabold uppercase text-sky-900 mr-1">
                                            Total de peças do combinado:
                                          </span>
                                          {[12, 16, 18, 20, 24, 30, 32, 40].map((tot) => {
                                            const active = curTot === tot
                                            return (
                                              <button
                                                key={tot}
                                                type="button"
                                                onClick={() => applyTotalPieces(tot)}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer transition ${
                                                  active
                                                    ? 'bg-sky-600 text-white border-sky-600'
                                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-sky-50'
                                                }`}
                                              >
                                                {tot} peças
                                              </button>
                                            )
                                          })}
                                          <div className="inline-flex items-center gap-1 ml-1">
                                            <span className="text-[10px] font-bold text-sky-800">Outro:</span>
                                            <input
                                              type="number"
                                              min={1}
                                              max={200}
                                              step={1}
                                              value={curTot}
                                              onChange={(e) => applyTotalPieces(Number(e.target.value) || 1)}
                                              className="w-16 px-2 py-1 rounded-lg border border-sky-300 bg-white text-[11px] font-extrabold text-sky-900 outline-none"
                                            />
                                          </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                                          <span>
                                            ✓ Conta exata: {curTot / effectiveStep} escolha(s) de {effectiveStep} em {effectiveStep} = {curTot} peças
                                          </span>
                                        </div>
                                      </div>
                                    )
                                  })()}

                                  {/* Construtor estilo Anota AI para Monte seu Açaí / Sorvete (1 clique + opção customizada, sem depender de produto avulso) */}
                                  {(() => {
                                    const isSweetBuilderStage =
                                      !drinkMode &&
                                      (comboTipo === 'acai' ||
                                        comboTipo === 'sorvete' ||
                                        stageRole === 'doce_acomp')
                                    if (!isSweetBuilderStage) return null

                                    const tLower = grp.titulo.toLowerCase()
                                    const stagePresetCfg = /(tamanho|recipiente|copo|pote|barca)/.test(tLower)
                                      ? comboTipo === 'sorvete'
                                        ? {
                                            heading: '🍦 Marque os tamanhos / recipientes (defina o preço em +R$ abaixo):',
                                            presets: [
                                              { nome: 'Casquinha', extra: 1000 },
                                              { nome: 'Cascão', extra: 1300 },
                                              { nome: 'Copo 200ml', extra: 1400 },
                                              { nome: 'Copo 300ml', extra: 1800 },
                                              { nome: 'Pote 500ml', extra: 2400 },
                                              { nome: 'Pote 1 Litro', extra: 3800 },
                                              { nome: 'Pote 2 Litros', extra: 6500 },
                                              { nome: 'Taça', extra: 2200 },
                                            ],
                                            placeholder: 'Coloque aqui outro tamanho (ex: Pote 1.5 Litro)',
                                          }
                                        : {
                                            heading: '🍧 Marque os tamanhos disponíveis (defina o preço em +R$ abaixo):',
                                            presets: [
                                              { nome: 'Copo 200ml', extra: 1200 },
                                              { nome: 'Copo 300ml', extra: 1500 },
                                              { nome: 'Copo 400ml', extra: 1800 },
                                              { nome: 'Copo 500ml', extra: 2000 },
                                              { nome: 'Copo 700ml', extra: 2600 },
                                              { nome: 'Pote 1 Litro', extra: 3500 },
                                              { nome: 'Barca 1 Litro', extra: 4500 },
                                            ],
                                            placeholder: 'Coloque aqui outro tamanho (ex: Copo 250ml, Barca P)',
                                          }
                                      : /(base|creme)/.test(tLower)
                                        ? {
                                            heading: '🍨 Marque as bases / cremes disponíveis:',
                                            presets: [
                                              { nome: 'Açaí Tradicional', extra: 0 },
                                              { nome: 'Açaí Zero Açúcar', extra: 0 },
                                              { nome: 'Cupuaçu', extra: 0 },
                                              { nome: 'Creme de Ninho', extra: 0 },
                                              { nome: 'Creme de Morango', extra: 0 },
                                              { nome: 'Creme de Oreo', extra: 0 },
                                              { nome: 'Creme de Pistache', extra: 200 },
                                              { nome: 'Creme de Ovomaltine', extra: 0 },
                                            ],
                                            placeholder: 'Coloque aqui outra base/creme (ex: Creme de Maracujá)',
                                          }
                                        : /(sabor|sorvet)/.test(tLower)
                                          ? {
                                              heading: '🍨 Marque os sabores de sorvete disponíveis:',
                                              presets: [
                                                { nome: 'Chocolate', extra: 0 },
                                                { nome: 'Morango', extra: 0 },
                                                { nome: 'Creme', extra: 0 },
                                                { nome: 'Flocos', extra: 0 },
                                                { nome: 'Ninho Trufado', extra: 0 },
                                                { nome: 'Pistache', extra: 0 },
                                                { nome: 'Maracujá', extra: 0 },
                                                { nome: 'Limão', extra: 0 },
                                                { nome: 'Oreo', extra: 0 },
                                                { nome: 'Doce de Leite', extra: 0 },
                                                { nome: 'Menta com Chocolate', extra: 0 },
                                                { nome: 'Napolitano', extra: 0 },
                                              ],
                                              placeholder: 'Coloque aqui outro sabor (ex: Coco, Uva, Amendoim)',
                                            }
                                          : /(calda|cobertura)/.test(tLower)
                                            ? {
                                                heading: '🍫 Marque as caldas / coberturas disponíveis:',
                                                presets: [
                                                  { nome: 'Calda de Chocolate', extra: 0 },
                                                  { nome: 'Calda de Morango', extra: 0 },
                                                  { nome: 'Calda de Caramelo', extra: 0 },
                                                  { nome: 'Leite Condensado', extra: 0 },
                                                  { nome: 'Calda de Menta', extra: 0 },
                                                  { nome: 'Calda de Kiwi', extra: 0 },
                                                  { nome: 'Chantilly', extra: 0 },
                                                  { nome: 'Mel', extra: 0 },
                                                ],
                                                placeholder: 'Coloque aqui outra calda (ex: Calda de Amora)',
                                              }
                                            : /(adicional|adicionais|pago)/.test(tLower)
                                              ? {
                                                  heading: '✨ Marque os adicionais pagos (ajuste o valor em +R$ abaixo):',
                                                  presets: [
                                                    { nome: 'Nutella', extra: 400 },
                                                    { nome: 'Creme de Ninho Extra', extra: 300 },
                                                    { nome: 'Creme de Pistache', extra: 450 },
                                                    { nome: 'KitKat', extra: 350 },
                                                    { nome: 'Bis', extra: 250 },
                                                    { nome: 'Oreo', extra: 300 },
                                                    { nome: 'Kinder Bueno', extra: 500 },
                                                    { nome: 'Chantilly', extra: 250 },
                                                    { nome: 'Paçoca Extra', extra: 200 },
                                                    { nome: 'Leite em Pó Extra', extra: 200 },
                                                  ],
                                                  placeholder: 'Coloque aqui outro adicional (ex: Ferrero, Sonho de Valsa)',
                                                }
                                              : {
                                                  heading: '🍓 Marque os acompanhamentos / frutas disponíveis:',
                                                  presets: [
                                                    { nome: 'Leite em Pó', extra: 0 },
                                                    { nome: 'Granola', extra: 0 },
                                                    { nome: 'Paçoca', extra: 0 },
                                                    { nome: 'Leite Condensado', extra: 0 },
                                                    { nome: 'Morango', extra: 0 },
                                                    { nome: 'Banana', extra: 0 },
                                                    { nome: 'Kiwi', extra: 0 },
                                                    { nome: 'Confete', extra: 0 },
                                                    { nome: 'Ovomaltine', extra: 0 },
                                                    { nome: 'Castanha', extra: 0 },
                                                    { nome: 'Granulado', extra: 0 },
                                                    { nome: 'Amendoim', extra: 0 },
                                                  ],
                                                  placeholder: 'Coloque aqui outra opção (ex: Manga, Uva, Sucrilhos)',
                                                }

                                    const draft = groupOptionDraft[grp.id] || ''
                                    const toggleSweetOpt = (item: { nome: string; extra: number }) => {
                                      setComboGroups((prev) =>
                                        prev.map((g) => {
                                          if (g.id !== grp.id) return g
                                          const exists = g.options.some(
                                            (o) => o.nome.toLowerCase() === item.nome.toLowerCase(),
                                          )
                                          return {
                                            ...g,
                                            options: exists
                                              ? g.options.filter(
                                                  (o) => o.nome.toLowerCase() !== item.nome.toLowerCase(),
                                                )
                                              : [
                                                  ...g.options,
                                                  { prd_id: 0, nome: item.nome, extra_cents: item.extra },
                                                ],
                                          }
                                        }),
                                      )
                                    }
                                    const addDraftOpt = () => {
                                      const parts = draft
                                        .split(',')
                                        .map((s) => s.trim())
                                        .filter(Boolean)
                                      if (parts.length === 0) return
                                      setComboGroups((prev) =>
                                        prev.map((g) => {
                                          if (g.id !== grp.id) return g
                                          const existing = new Set(
                                            g.options.map((o) => o.nome.toLowerCase()),
                                          )
                                          const toAdd = parts
                                            .filter((nm) => !existing.has(nm.toLowerCase()))
                                            .map((nm) => ({ prd_id: 0, nome: nm, extra_cents: 0 }))
                                          return { ...g, options: [...g.options, ...toAdd] }
                                        }),
                                      )
                                      setGroupOptionDraft((prev) => ({ ...prev, [grp.id]: '' }))
                                    }
                                    const catProducts = getProductsForSweetStage(grp.titulo)
                                    const isPaidExtraStage = /(adicional|adicionais|pago)/.test(tLower)
                                    const toggleCatProduct = (p: Product) => {
                                      setComboGroups((prev) =>
                                        prev.map((g) => {
                                          if (g.id !== grp.id) return g
                                          const exists = g.options.some(
                                            (o) =>
                                              o.prd_id === p.prd_id ||
                                              o.nome.toLowerCase() === p.prd_descr.toLowerCase(),
                                          )
                                          return {
                                            ...g,
                                            options: exists
                                              ? g.options.filter(
                                                  (o) =>
                                                    !(
                                                      o.prd_id === p.prd_id ||
                                                      o.nome.toLowerCase() === p.prd_descr.toLowerCase()
                                                    ),
                                                )
                                              : [
                                                  ...g.options,
                                                  {
                                                    prd_id: p.prd_id,
                                                    nome: p.prd_descr,
                                                    extra_cents: isPaidExtraStage ? p.prd_preco : 0,
                                                  },
                                                ],
                                          }
                                        }),
                                      )
                                    }
                                    return (
                                      <div className="p-3 rounded-xl border border-purple-200/80 bg-purple-50/40 space-y-2.5">
                                        {catProducts.length > 0 && (
                                          <div className="p-2.5 rounded-lg bg-white border border-purple-200/80 space-y-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="text-[10px] font-extrabold uppercase text-emerald-700">
                                                📦 Do seu cardápio (controlados por categoria — pausar lá pausa aqui)
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setComboGroups((prev) =>
                                                    prev.map((g) => {
                                                      if (g.id !== grp.id) return g
                                                      const existing = new Set(
                                                        g.options.map((o) => o.nome.toLowerCase()),
                                                      )
                                                      const toAdd = catProducts
                                                        .filter(
                                                          (p) => !existing.has(p.prd_descr.toLowerCase()),
                                                        )
                                                        .map((p) => ({
                                                          prd_id: p.prd_id,
                                                          nome: p.prd_descr,
                                                          extra_cents: isPaidExtraStage ? p.prd_preco : 0,
                                                        }))
                                                      return { ...g, options: [...g.options, ...toAdd] }
                                                    }),
                                                  )
                                                }
                                                className="text-[10px] font-extrabold text-purple-700 hover:underline cursor-pointer shrink-0"
                                              >
                                                Marcar todos ({catProducts.length})
                                              </button>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                              {catProducts.map((p) => {
                                                const active = grp.options.some(
                                                  (o) =>
                                                    o.prd_id === p.prd_id ||
                                                    o.nome.toLowerCase() === p.prd_descr.toLowerCase(),
                                                )
                                                return (
                                                  <button
                                                    key={p.prd_id}
                                                    type="button"
                                                    onClick={() => toggleCatProduct(p)}
                                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer inline-flex items-center gap-1 ${
                                                      active
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                                                    }`}
                                                  >
                                                    <span>{active ? '✓ ' : '+ '}{p.prd_descr}</span>
                                                    {isPaidExtraStage && p.prd_preco > 0 && (
                                                      <span className={`text-[10px] tabular-nums ${active ? 'opacity-90' : 'text-slate-400'}`}>
                                                        +{formatBRL(p.prd_preco)}
                                                      </span>
                                                    )}
                                                  </button>
                                                )
                                              })}
                                            </div>
                                          </div>
                                        )}
                                        <div className="text-[10px] font-extrabold uppercase text-purple-800">
                                          {stagePresetCfg.heading}
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                          {stagePresetCfg.presets.map((item) => {
                                            const active = grp.options.some(
                                              (o) => o.nome.toLowerCase() === item.nome.toLowerCase(),
                                            )
                                            return (
                                              <button
                                                key={item.nome}
                                                type="button"
                                                onClick={() => toggleSweetOpt(item)}
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                                                  active
                                                    ? 'bg-purple-600 text-white border-purple-600'
                                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-purple-50'
                                                }`}
                                              >
                                                {active ? '✓ ' : '+ '}
                                                {item.nome}
                                              </button>
                                            )
                                          })}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                          <input
                                            value={draft}
                                            onChange={(e) =>
                                              setGroupOptionDraft((prev) => ({
                                                ...prev,
                                                [grp.id]: e.target.value,
                                              }))
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault()
                                                addDraftOpt()
                                              }
                                            }}
                                            placeholder={stagePresetCfg.placeholder}
                                            className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-purple-400"
                                          />
                                          <button
                                            type="button"
                                            onClick={addDraftOpt}
                                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                                          >
                                            + Adicionar
                                          </button>
                                        </div>
                                      </div>
                                    )
                                  })()}

                                  {/* Seletor 100% de Produtos Reais cadastrados pelo ADM */}
                                  {(drinkMode ||
                                    (comboTipo !== 'acai' &&
                                      comboTipo !== 'sorvete' &&
                                      stageRole !== 'doce_acomp')) && (
                                  <div
                                    className={`p-3 rounded-xl border space-y-2 ${
                                      drinkMode
                                        ? 'bg-sky-50/50 border-sky-200/80'
                                        : iceMode
                                          ? 'bg-pink-50/50 border-pink-200/80'
                                          : 'bg-slate-50 border-slate-200/80'
                                    }`}
                                  >
                                    {/* Indicador da Separação Inteligente + opção discreta para ver tudo se precisar */}
                                    {stageRole !== 'livre' && (
                                      <div className="flex items-center justify-between gap-2 text-[10px]">
                                        <span className="font-extrabold uppercase text-slate-500">
                                          {showAllInStage
                                            ? 'Mostrando todo o cardápio'
                                            : stageMatchedProducts.length > 0
                                              ? `Filtrado automaticamente: somente ${
                                                  stageRole === 'bebida'
                                                    ? 'Bebidas'
                                                    : stageRole === 'acomp'
                                                      ? 'Acompanhamentos / Complementos'
                                                      : stageRole === 'burger'
                                                        ? 'Hambúrgueres'
                                                        : stageRole === 'pizza'
                                                          ? 'Pizzas'
                                                          : stageRole === 'sushi'
                                                            ? 'Sushis (Peças)'
                                                            : stageRole === 'temaki'
                                                              ? 'Temakis / Pratos Unitários'
                                                              : stageRole === 'sorvete'
                                                              ? 'Sorvetes / Açaís'
                                                              : 'Pratos'
                                                }`
                                              : stageRole === 'bebida'
                                                ? 'Nenhuma bebida cadastrada no cardápio'
                                                : stageRole === 'sorvete'
                                                  ? 'Nenhum sorvete ou açaí cadastrado'
                                                  : 'Nenhum item específico encontrado — exibindo itens do cardápio'}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => setShowAllInStage((v) => !v)}
                                          className="font-bold text-rose-600 hover:underline cursor-pointer shrink-0"
                                        >
                                          {showAllInStage ? 'Filtrar só da etapa' : 'Ver todo o cardápio'}
                                        </button>
                                      </div>
                                    )}

                                    {/* Filtro de Categorias REAIS (para Combo Livre ou quando clicou em "Ver todo o cardápio") */}
                                    {usingFallbackAll && stageCategories.length > 1 && (
                                      <div className="flex flex-wrap gap-1">
                                        <button
                                          type="button"
                                          onClick={() => setPickerCatId('all')}
                                          className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                                            pickerCatId === 'all'
                                              ? 'bg-slate-900 text-white'
                                              : 'bg-white border border-slate-200 text-slate-600'
                                          }`}
                                        >
                                          Todas
                                        </button>
                                        {stageCategories.map((cat) => (
                                          <button
                                            key={cat.id}
                                            type="button"
                                            onClick={() => setPickerCatId(cat.id)}
                                            className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer ${
                                              pickerCatId === cat.id
                                                ? 'bg-slate-900 text-white'
                                                : 'bg-white border border-slate-200 text-slate-600'
                                            }`}
                                          >
                                            {cat.name}
                                          </button>
                                        ))}
                                      </div>
                                    )}

                                    <div className="flex items-center gap-1.5">
                                      <input
                                        value={pickerSearch}
                                        onChange={(e) => setPickerSearch(e.target.value)}
                                        placeholder={
                                          !showAllInStage && drinkMode
                                            ? 'Buscar nas bebidas cadastradas...'
                                            : !showAllInStage && iceMode
                                              ? 'Buscar nos sorvetes/açaís cadastrados...'
                                              : 'Buscar produto do cardápio...'
                                        }
                                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs outline-none focus:border-slate-400"
                                      />
                                      {visibleList.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setComboGroups((prev) =>
                                              prev.map((g) => {
                                                if (g.id !== grp.id) return g
                                                const ex = new Set(g.options.map((o) => `${o.prd_id}|${o.nome}`))
                                                const toAdd = visibleList
                                                  .filter((item) => !ex.has(`${item.prd_id}|${item.nome}`))
                                                  .map((item) => ({
                                                    prd_id: item.prd_id,
                                                    nome: item.nome,
                                                    extra_cents: 0,
                                                  }))
                                                return { ...g, options: [...g.options, ...toAdd] }
                                              }),
                                            )
                                          }
                                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-extrabold cursor-pointer shrink-0"
                                        >
                                          Marcar todos ({visibleList.length})
                                        </button>
                                      )}
                                    </div>

                                    <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                                      {(() => {
                                        const q = pickerSearch.trim().toLowerCase()
                                        const filteredProds = sourceProducts
                                          .filter((p) => {
                                            if (usingFallbackAll && pickerCatId !== 'all') {
                                              return (p.prd_categoria || 0) === pickerCatId
                                            }
                                            return true
                                          })
                                          .filter((p) => {
                                            if (!q) return true
                                            const opts = expandProduct(p)
                                            return (
                                              p.prd_descr.toLowerCase().includes(q) ||
                                              opts.some((o) => o.nome.toLowerCase().includes(q))
                                            )
                                          })

                                        if (filteredProds.length === 0) {
                                          return (
                                            <div className="py-5 px-3 text-center text-[11px] text-slate-500">
                                              Nenhum produto encontrado com esse filtro.
                                            </div>
                                          )
                                        }

                                        return filteredProds.map((p) => {
                                          const { variants, flavors } = getProductVariantsAndFlavors(p)

                                          const opts = expandProduct(p)
                                          if (opts.length === 1) {
                                            const item = opts[0]
                                            const checked = grp.options.some(
                                              (o) => o.prd_id === item.prd_id && o.nome === item.nome,
                                            )
                                            return (
                                              <label
                                                key={p.prd_id}
                                                className={`px-2.5 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer ${
                                                  checked ? 'bg-rose-50/70' : 'hover:bg-slate-50'
                                                }`}
                                              >
                                                <span className="flex items-center gap-2 min-w-0">
                                                  <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => toggleExpandedOpt(item)}
                                                    className="accent-rose-600"
                                                  />
                                                  <span className="font-bold text-slate-800 truncate">
                                                    {item.nome}
                                                  </span>
                                                </span>
                                                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                                  {formatBRL(item.price_cents)}
                                                </span>
                                              </label>
                                            )
                                          }

                                          const selectedCountInProd = opts.filter((item) =>
                                            grp.options.some(
                                              (o) =>
                                                o.prd_id === item.prd_id &&
                                                stripAccentsLower(o.nome) === stripAccentsLower(item.nome),
                                            ),
                                          ).length

                                          const activeBtnCls = drinkMode
                                            ? 'bg-sky-600 text-white border-sky-600'
                                            : iceMode
                                              ? 'bg-pink-600 text-white border-pink-600'
                                              : 'bg-rose-600 text-white border-rose-600'

                                          // Caso 1: Produto com Tamanhos + Versões/Sabores -> 1º escolhe o Tamanho, 2º marca as Versões/Sabores (sem repetir botões!)
                                          if (variants.length > 0 && flavors.length > 0) {
                                            const allVariationKeys = flavors

                                            // Quais tamanhos têm pelo menos 1 opção selecionada
                                            const activeSizes = variants.filter((v) =>
                                              allVariationKeys.some((vk) => {
                                                const matchNames = getOptionMatchNames(p.prd_descr, vk, v.label)
                                                return grp.options.some(
                                                  (o) =>
                                                    o.prd_id === p.prd_id &&
                                                    matchNames.includes(stripAccentsLower(o.nome)),
                                                )
                                              }),
                                            )

                                            // Quais variações estão marcadas nos tamanhos ativos
                                            const isVarCheckedInActive = (vk: string) =>
                                              activeSizes.length > 0 &&
                                              activeSizes.every((v) => {
                                                const matchNames = getOptionMatchNames(p.prd_descr, vk, v.label)
                                                return grp.options.some(
                                                  (o) =>
                                                    o.prd_id === p.prd_id &&
                                                    matchNames.includes(stripAccentsLower(o.nome)),
                                                )
                                              })

                                            const toggleSize = (v: { label: string; price_cents: number }) => {
                                              const sizeMatchNames = allVariationKeys.flatMap((vk) =>
                                                getOptionMatchNames(p.prd_descr, vk, v.label),
                                              )
                                              const alreadyOn = sizeMatchNames.some((nm) =>
                                                grp.options.some(
                                                  (o) =>
                                                    o.prd_id === p.prd_id &&
                                                    stripAccentsLower(o.nome) === nm,
                                                ),
                                              )
                                              setComboGroups((prev) =>
                                                prev.map((g) => {
                                                  if (g.id !== grp.id) return g
                                                  if (alreadyOn) {
                                                    return {
                                                      ...g,
                                                      options: g.options.filter(
                                                        (o) =>
                                                          !(
                                                            o.prd_id === p.prd_id &&
                                                            sizeMatchNames.includes(stripAccentsLower(o.nome))
                                                          ),
                                                      ),
                                                    }
                                                  }
                                                  // Ao ativar um tamanho, inclui todas as versões já ativas (ou todas se for o 1º tamanho)
                                                  const chosenVars =
                                                    activeSizes.length > 0
                                                      ? allVariationKeys.filter((vk) =>
                                                          activeSizes.some((av) => {
                                                            const matchNames = getOptionMatchNames(
                                                              p.prd_descr,
                                                              vk,
                                                              av.label,
                                                            )
                                                            return g.options.some(
                                                              (o) =>
                                                                o.prd_id === p.prd_id &&
                                                                matchNames.includes(stripAccentsLower(o.nome)),
                                                            )
                                                          }),
                                                        )
                                                      : allVariationKeys
                                                  const toAdd = (chosenVars.length > 0 ? chosenVars : allVariationKeys)
                                                    .map((vk) => formatDrinkOptionLabel(p.prd_descr, vk, v.label))
                                                    .filter(
                                                      (nm) =>
                                                        !g.options.some(
                                                          (o) =>
                                                            o.prd_id === p.prd_id &&
                                                            stripAccentsLower(o.nome) === stripAccentsLower(nm),
                                                        ),
                                                    )
                                                    .map((nm) => ({
                                                      prd_id: p.prd_id,
                                                      nome: nm,
                                                      extra_cents: 0,
                                                    }))
                                                  return { ...g, options: [...g.options, ...toAdd] }
                                                }),
                                              )
                                            }

                                            const toggleVariation = (vk: string) => {
                                              if (activeSizes.length === 0) return
                                              const currentlyOn = isVarCheckedInActive(vk)
                                              setComboGroups((prev) =>
                                                prev.map((g) => {
                                                  if (g.id !== grp.id) return g
                                                  const removeNames = activeSizes.flatMap((v) =>
                                                    getOptionMatchNames(p.prd_descr, vk, v.label),
                                                  )
                                                  if (currentlyOn) {
                                                    return {
                                                      ...g,
                                                      options: g.options.filter(
                                                        (o) =>
                                                          !(
                                                            o.prd_id === p.prd_id &&
                                                            removeNames.includes(stripAccentsLower(o.nome))
                                                          ),
                                                      ),
                                                    }
                                                  }
                                                  const toAdd = activeSizes
                                                    .map((v) => formatDrinkOptionLabel(p.prd_descr, vk, v.label))
                                                    .filter(
                                                      (nm) =>
                                                        !g.options.some(
                                                          (o) =>
                                                            o.prd_id === p.prd_id &&
                                                            stripAccentsLower(o.nome) === stripAccentsLower(nm),
                                                        ),
                                                    )
                                                    .map((nm) => ({
                                                      prd_id: p.prd_id,
                                                      nome: nm,
                                                      extra_cents: 0,
                                                    }))
                                                  return { ...g, options: [...g.options, ...toAdd] }
                                                }),
                                              )
                                            }

                                            const selectedCountInDrink = grp.options.filter(
                                              (o) => o.prd_id === p.prd_id,
                                            ).length

                                            return (
                                              <div
                                                key={p.prd_id}
                                                className={`px-3 py-2.5 space-y-2 ${
                                                  selectedCountInDrink > 0 ? 'bg-sky-50/35' : ''
                                                }`}
                                              >
                                                <div className="flex items-center justify-between gap-2">
                                                  <span className="text-xs font-extrabold text-slate-900">
                                                    {p.prd_descr}
                                                  </span>
                                                  {selectedCountInDrink > 0 ? (
                                                    <span className="text-[10px] font-extrabold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-full">
                                                      {selectedCountInDrink} opção(ões) no combo
                                                    </span>
                                                  ) : (
                                                    <span className="text-[10px] font-semibold text-slate-400">
                                                      Clique no tamanho
                                                    </span>
                                                  )}
                                                </div>

                                                {/* 1º Tamanhos (1 única fila limpa) */}
                                                <div className="flex flex-wrap gap-1.5">
                                                  {variants.map((v) => {
                                                    const isOn = activeSizes.some((av) => av.label === v.label)
                                                    return (
                                                      <button
                                                        key={v.label}
                                                        type="button"
                                                        onClick={() => toggleSize(v)}
                                                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                                                          isOn
                                                            ? activeBtnCls
                                                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                                                        }`}
                                                      >
                                                        <span>
                                                          {isOn ? '✓ ' : ''}
                                                          {v.label}
                                                        </span>
                                                        <span
                                                          className={`text-[10px] tabular-nums ${
                                                            isOn ? 'opacity-90' : 'text-slate-400'
                                                          }`}
                                                        >
                                                          {formatBRL(v.price_cents)}
                                                        </span>
                                                      </button>
                                                    )
                                                  })}
                                                </div>

                                                {/* 2º Versões / Sabores (aparece uma única vez quando algum tamanho está marcado!) */}
                                                {activeSizes.length > 0 && (
                                                  <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                                                    <span className="text-[10px] font-extrabold uppercase text-slate-400 mr-0.5">
                                                      Versões / sabores:
                                                    </span>
                                                    {allVariationKeys.map((vk) => {
                                                      const checked = isVarCheckedInActive(vk)
                                                      return (
                                                        <button
                                                          key={vk}
                                                          type="button"
                                                          onClick={() => toggleVariation(vk)}
                                                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold border transition cursor-pointer ${
                                                            checked
                                                              ? 'bg-slate-900 text-white border-slate-900'
                                                              : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                                                          }`}
                                                        >
                                                          {checked ? '✓ ' : '+ '}
                                                          {vk}
                                                        </button>
                                                      )
                                                    })}
                                                  </div>
                                                )}
                                              </div>
                                            )
                                          }

                                          // Caso 2: Produto só com Tamanhos (ou só com Sabores) -> pílulas curtas e organizadas
                                          return (
                                            <div
                                              key={p.prd_id}
                                              className={`px-3 py-2.5 space-y-1.5 ${
                                                selectedCountInProd > 0 ? 'bg-sky-50/30' : ''
                                              }`}
                                            >
                                              <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-extrabold text-slate-900 truncate">
                                                  {p.prd_descr}
                                                </span>
                                                <span className="text-[10px] font-bold text-slate-400 shrink-0">
                                                  {selectedCountInProd > 0
                                                    ? `${selectedCountInProd} marcado(s)`
                                                    : 'Escolha:'}
                                                </span>
                                              </div>
                                              <div className="flex flex-wrap gap-1.5">
                                                {opts.map((item, idx) => {
                                                  const checked = grp.options.some(
                                                    (o) =>
                                                      o.prd_id === item.prd_id &&
                                                      o.nome === item.nome,
                                                  )
                                                  const pillLabel =
                                                    item.size &&
                                                    item.nome
                                                      .toLowerCase()
                                                      .startsWith(p.prd_descr.toLowerCase())
                                                      ? item.size
                                                      : item.nome
                                                  return (
                                                    <button
                                                      key={`${item.prd_id}-${item.nome}-${idx}`}
                                                      type="button"
                                                      onClick={() => toggleExpandedOpt(item)}
                                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer inline-flex items-center gap-1 ${
                                                        checked
                                                          ? activeBtnCls
                                                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                                                      }`}
                                                    >
                                                      <span>
                                                        {checked ? '✓ ' : ''}
                                                        {pillLabel}
                                                      </span>
                                                      <span
                                                        className={`text-[10px] tabular-nums ${
                                                          checked ? 'opacity-90' : 'text-slate-400'
                                                        }`}
                                                      >
                                                        · {formatBRL(item.price_cents)}
                                                      </span>
                                                    </button>
                                                  )
                                                })}
                                              </div>
                                            </div>
                                          )
                                        })
                                      })()}
                                    </div>
                                  </div>
                                  )}

                                  {/* Produtos selecionados nesta etapa + limite por item + acréscimo (+R$) */}
                                  {grp.options.length > 0 && (() => {
                                    const showLimitCol =
                                      grp.allow_repeat || (grp.step_qtd || 1) > 1 || grp.max_qtd > 1
                                    const limitUnit =
                                      (grp.unit_label || '').trim() ||
                                      ((grp.step_qtd || 1) > 1 ? 'peças' : 'un')
                                    return (
                                      <div className="space-y-1.5">
                                        <div className="flex items-center justify-between text-[10px] font-extrabold uppercase text-slate-500">
                                          <span>Selecionados ({grp.options.length})</span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setComboGroups((prev) =>
                                                prev.map((g) => (g.id === grp.id ? { ...g, options: [] } : g)),
                                              )
                                            }
                                            className="text-rose-600 hover:underline cursor-pointer"
                                          >
                                            Limpar tudo
                                          </button>
                                        </div>

                                        {showLimitCol && (
                                          <p className="text-[11px] text-slate-500 leading-snug">
                                            <strong className="text-amber-700">Limite no combo:</strong>{' '}
                                            impede o cliente de pedir só um produto caro (ex.: máx.{' '}
                                            {grp.step_qtd || 1} {limitUnit}). Deixe <strong>Livre</strong>{' '}
                                            se não quiser limitar.
                                          </p>
                                        )}

                                        {/* Lista limpa de selecionados (sem scroll duplo cortando o 1º item) */}
                                        <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden">
                                          <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border-b border-slate-200/70 text-[10px] font-extrabold uppercase tracking-wide text-slate-400">
                                            <span className="flex-1">Produto</span>
                                            <div className="flex items-center gap-2 shrink-0 pr-6">
                                              {showLimitCol && (
                                                <span className="w-[82px] text-center text-amber-700">
                                                  Limite ({limitUnit})
                                                </span>
                                              )}
                                              <span className="w-[84px] text-right">Extra (+R$)</span>
                                            </div>
                                          </div>

                                          <div className="divide-y divide-slate-100">
                                            {grp.options.map((opt, oIdx) => (
                                              <div
                                                key={`${opt.prd_id}-${opt.nome}-${oIdx}`}
                                                className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-slate-50/70 transition"
                                              >
                                                <span className="text-xs font-bold text-slate-800 truncate flex-1">
                                                  {opt.nome}
                                                </span>
                                                <div className="flex items-center gap-2 shrink-0">
                                                  {showLimitCol && (
                                                    <div
                                                      className="w-[82px] flex justify-center"
                                                      title={`Quantidade máxima de ${opt.nome} que o cliente pode escolher neste combo`}
                                                    >
                                                      <input
                                                        type="number"
                                                        min={0}
                                                        max={grp.max_qtd || 99}
                                                        step={1}
                                                        value={opt.max_qtd && opt.max_qtd > 0 ? opt.max_qtd : ''}
                                                        onChange={(e) => {
                                                          const raw = Number(e.target.value)
                                                          const clamped =
                                                            Number.isNaN(raw) || raw <= 0
                                                              ? 0
                                                              : Math.min(raw, grp.max_qtd || raw)
                                                          setComboGroups((prev) =>
                                                            prev.map((g) =>
                                                              g.id === grp.id
                                                                ? {
                                                                    ...g,
                                                                    options: g.options.map((o, idx) =>
                                                                      idx === oIdx ? { ...o, max_qtd: clamped } : o,
                                                                    ),
                                                                  }
                                                                : g,
                                                            ),
                                                          )
                                                        }}
                                                        placeholder="Livre"
                                                        className={`w-16 px-1.5 py-1 rounded-md border text-center text-[11px] font-extrabold outline-none ${
                                                          opt.max_qtd && opt.max_qtd > 0
                                                            ? 'border-amber-400 bg-amber-50 text-amber-900'
                                                            : 'border-slate-200 bg-white text-slate-600'
                                                        }`}
                                                      />
                                                    </div>
                                                  )}
                                                  <div className="w-[84px] flex items-center justify-end gap-1">
                                                    <span className="text-[10px] text-slate-400 font-bold">+R$</span>
                                                  <input
                                                    value={opt.extra_cents > 0 ? centsToInput(opt.extra_cents) : ''}
                                                    onChange={(e) => {
                                                      const cents = parseReaisToCents(e.target.value || '0')
                                                      setComboGroups((prev) =>
                                                        prev.map((g) =>
                                                          g.id === grp.id
                                                            ? {
                                                                ...g,
                                                                options: g.options.map((o, idx) =>
                                                                  idx === oIdx ? { ...o, extra_cents: cents } : o,
                                                                ),
                                                              }
                                                            : g,
                                                        ),
                                                      )
                                                    }}
                                                    placeholder="0,00"
                                                    className="w-14 px-1.5 py-1 rounded-md border border-slate-200 bg-white text-[11px] font-bold text-right"
                                                  />
                                                </div>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setComboGroups((prev) =>
                                                      prev.map((g) =>
                                                        g.id === grp.id
                                                          ? { ...g, options: g.options.filter((_, idx) => idx !== oIdx) }
                                                          : g,
                                                      ),
                                                    )
                                                  }
                                                  className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                                  title="Remover produto"
                                                >
                                                  <X className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            </div>
                                            ))}
                                          </div>
                                        </div>
                                      </div>
                                    )
                                  })()}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Produtos Fixos (Opcional / Recolhível) */}
              <div className="space-y-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowFixedItems((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <span>
                    Produtos fixos do combo (opcional — {pickedItems.reduce((s, i) => s + i.qtd, 0)}{' '}
                    item(ns))
                  </span>
                  <span className="text-[11px] text-rose-600 font-extrabold">
                    {showFixedItems ? 'Ocultar' : '+ Incluir fixos'}
                  </span>
                </button>

                {showFixedItems && (
                  <>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        value={prdSearch}
                        onChange={(e) => setPrdSearch(e.target.value)}
                        placeholder="Filtrar produtos do cardápio..."
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 text-xs outline-none focus:border-rose-400"
                      />
                    </div>

                    <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {selectableProducts.map((p) => {
                        const qty =
                          pickedItems.find((i) => i.prd_id === p.prd_id)?.qtd || 0
                        return (
                          <div
                            key={p.prd_id}
                            className={`px-3 py-2 flex items-center justify-between gap-2 ${
                              qty > 0 ? 'bg-rose-50/40' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 truncate">
                                {p.prd_descr}
                              </div>
                              <div className="text-[11px] text-slate-400 tabular-nums">
                                {formatBRL(p.prd_preco)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {qty > 0 ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => updatePickedQty(p.prd_id, -1)}
                                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="w-5 text-center text-xs font-extrabold tabular-nums">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => updatePickedQty(p.prd_id, 1)}
                                    className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => updatePickedQty(p.prd_id, 1)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                                >
                                  + Incluir
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Preço Promocional & Economia */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                {isPricedBySize ? (
                  <div className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-xs font-bold text-purple-800 flex items-center justify-between gap-2">
                    <span>Preço definido pelo tamanho escolhido</span>
                    <span className="tabular-nums shrink-0">
                      A partir de {formatBRL(minPricedOptionCents)}
                    </span>
                  </div>
                ) : originalSumCents > 0 ? (
                  <div className="space-y-1.5 pb-2 border-b border-slate-200/70">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 font-semibold">
                        Soma avulsa (comprando separado):
                      </span>
                      <span className="font-extrabold text-slate-800 tabular-nums">
                        {priceBreakdown.maxTotal > priceBreakdown.minTotal
                          ? `${formatBRL(priceBreakdown.minTotal)} – ${formatBRL(priceBreakdown.maxTotal)}`
                          : formatBRL(priceBreakdown.minTotal)}
                      </span>
                    </div>
                    {priceBreakdown.lines.length > 0 && (
                      <div className="space-y-0.5">
                        {priceBreakdown.lines.map((ln, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between text-[11px] text-slate-500"
                          >
                            <span className="truncate pr-2">• {ln.label}</span>
                            <span className="tabular-nums shrink-0">
                              {ln.maxCents > ln.minCents
                                ? `${formatBRL(ln.minCents)} – ${formatBRL(ln.maxCents)}`
                                : formatBRL(ln.minCents)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {minPricedOptionCents > 0
                      ? 'Preço Base do Combo (R$) — deixe 0,00 se o preço vier dos tamanhos'
                      : 'Preço do Combo (R$) *'}
                  </label>
                  <input
                    required={minPricedOptionCents === 0}
                    value={preco}
                    onChange={(e) => setPreco(maskMoneyInput(e.target.value))}
                    placeholder="0,00"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-rose-400 outline-none text-base font-extrabold tabular-nums"
                  />
                </div>

                {originalSumCents > 0 && !isPricedBySize && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-slate-500 mr-1">
                      Aplicar desconto sobre {formatBRL(originalSumCents)}:
                    </span>
                    {[10, 15, 20, 25].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => applyDiscountPct(pct)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer transition"
                      >
                        -{pct}%
                      </button>
                    ))}
                  </div>
                )}

                {!isPricedBySize && comboPriceCents > 0 && originalSumCents > 0 && (
                  savingsCents > 0 ? (
                    <div className="px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-2">
                      <div className="leading-snug">
                        <div className="font-extrabold">✅ Cliente sai na vantagem!</div>
                        <div className="text-[11px] text-emerald-700">
                          Mais barato do que comprar os itens separados
                        </div>
                      </div>
                      <span className="font-extrabold tabular-nums shrink-0">
                        -{formatBRL(savingsCents)} ({savingsPct}% OFF)
                      </span>
                    </div>
                  ) : overchargeCents > 0 ? (
                    <div className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-2">
                      <div className="leading-snug">
                        <div className="font-extrabold">⚠️ Cliente NÃO sai na vantagem</div>
                        <div className="text-[11px] text-amber-800">
                          Está mais caro do que comprar os itens separados
                        </div>
                      </div>
                      <span className="font-extrabold tabular-nums shrink-0">
                        +{formatBRL(overchargeCents)}
                      </span>
                    </div>
                  ) : (
                    <div className="px-3 py-2.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-center justify-between gap-2">
                      <div className="leading-snug">
                        <div className="font-extrabold">⚖️ Sem vantagem no preço</div>
                        <div className="text-[11px] text-slate-500">
                          Mesmo valor de comprar os itens separados
                        </div>
                      </div>
                      <span className="font-extrabold tabular-nums shrink-0">
                        {formatBRL(0)}
                      </span>
                    </div>
                  )
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={disponivel}
                  onChange={(e) => setDisponivel(e.target.checked)}
                />
                Combo disponível no cardápio público
              </label>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saveMut.isPending}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {saveMut.isPending
                  ? 'Salvando...'
                  : editing
                    ? 'Salvar Alterações'
                    : 'Criar Combo'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
