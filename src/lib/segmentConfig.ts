export type RestaurantSegment =
  | 'hamburgueria'
  | 'pizzaria'
  | 'sushi'
  | 'acaiteria'
  | 'sorveteria'
  | 'restaurante'
  | 'misto'

export interface SegmentConfig {
  id: RestaurantSegment
  label: string
  shortLabel: string
  emoji: string
  defaultProductType: string
  defaultComboPreset: string
  // Admin Menu placeholders
  productPlaceholder: string
  descPlaceholder: string
  comboPlaceholder: string
  storeNamePlaceholder: string
  // Admin suggested categories for 1-click setup
  suggestedCategories: Array<{ name: string; emoji: string; isCombo?: boolean }>
  // Customer Storefront UI copy
  storefrontBadge: string
  searchPlaceholder: string
  combosSectionTitle: string
  primaryCtaVerb: string
}

export const SEGMENT_CONFIGS: Record<RestaurantSegment, SegmentConfig> = {
  hamburgueria: {
    id: 'hamburgueria',
    label: 'Hamburgueria',
    shortLabel: 'Hamburgueria',
    emoji: '🍔',
    defaultProductType: 'burger',
    defaultComboPreset: 'burger',
    productPlaceholder: 'Ex: Smash Burger Duplo',
    descPlaceholder:
      'Ex: Pão brioche, 2 blends 120g, queijo cheddar, bacon crocante e molho da casa...',
    comboPlaceholder: 'Ex: Combo Casal Smash',
    storeNamePlaceholder: 'Ex: Fortal Burger & Grill',
    suggestedCategories: [
      { name: 'Burgers Artesanais', emoji: '🍔' },
      { name: 'Smash Burgers', emoji: '🔥' },
      { name: 'Combos', emoji: '🎁', isCombo: true },
      { name: 'Porções & Fritas', emoji: '🍟' },
      { name: 'Sobremesas', emoji: '🍰' },
      { name: 'Bebidas', emoji: '🥤' },
    ],
    storefrontBadge: 'Hamburgueria',
    searchPlaceholder: 'Buscar hambúrgueres, combos, batatas, bebidas...',
    combosSectionTitle: 'Combos Especiais',
    primaryCtaVerb: 'Pedir Burger',
  },
  pizzaria: {
    id: 'pizzaria',
    label: 'Pizzaria',
    shortLabel: 'Pizzaria',
    emoji: '🍕',
    defaultProductType: 'pizza',
    defaultComboPreset: 'pizza',
    productPlaceholder: 'Ex: Pizza Calabresa Grande',
    descPlaceholder:
      'Ex: Molho de tomate italiano, muçarela especial, calabresa fatiada e cebola roxa...',
    comboPlaceholder: 'Ex: Combo Pizza Grande + Refri 2L',
    storeNamePlaceholder: 'Ex: Pizzaria Bella Napoli',
    suggestedCategories: [
      { name: 'Pizzas Tradicionais', emoji: '🍕' },
      { name: 'Pizzas Especiais', emoji: '⭐' },
      { name: 'Pizzas Doces', emoji: '🍫' },
      { name: 'Combos de Pizza', emoji: '🎁', isCombo: true },
      { name: 'Calzones & Entradas', emoji: '🥖' },
      { name: 'Bebidas', emoji: '🥤' },
    ],
    storefrontBadge: 'Pizzaria',
    searchPlaceholder: 'Buscar sabores de pizza, bordas, combos, bebidas...',
    combosSectionTitle: 'Combos de Pizza',
    primaryCtaVerb: 'Montar Pizza',
  },
  sushi: {
    id: 'sushi',
    label: 'Sushi / Japonês',
    shortLabel: 'Sushi & Japonês',
    emoji: '🍣',
    defaultProductType: 'sushi',
    defaultComboPreset: 'sushi',
    productPlaceholder: 'Ex: Combinado Salmão 16 peças',
    descPlaceholder: 'Ex: 8 uramakis salmão, 4 hossomakis e 4 niguiris frescos...',
    comboPlaceholder: 'Ex: Combinado Especial 24 peças + Bebida',
    storeNamePlaceholder: 'Ex: Kibo Sushi House',
    suggestedCategories: [
      { name: 'Combinados', emoji: '🍱', isCombo: true },
      { name: 'Uramakis & Hossomakis', emoji: '🍣' },
      { name: 'Temakis', emoji: '🍙' },
      { name: 'Hot Rolls', emoji: '🔥' },
      { name: 'Sashimis', emoji: '🐟' },
      { name: 'Bebidas', emoji: '🥤' },
    ],
    storefrontBadge: 'Sushi & Japonês',
    searchPlaceholder: 'Buscar sushi, temaki, hot roll, combinados...',
    combosSectionTitle: 'Combinados',
    primaryCtaVerb: 'Montar Combinado',
  },
  acaiteria: {
    id: 'acaiteria',
    label: 'Açaiteria',
    shortLabel: 'Açaiteria',
    emoji: '🍧',
    defaultProductType: 'acai',
    defaultComboPreset: 'acai',
    productPlaceholder: 'Ex: Açaí Tradicional 500ml',
    descPlaceholder:
      'Ex: Açaí cremoso batido na hora — escolha o tamanho, cremes e acompanhamentos...',
    comboPlaceholder: 'Ex: Combo Casal 2 Açaís 500ml',
    storeNamePlaceholder: 'Ex: Point do Açaí',
    suggestedCategories: [
      { name: 'Monte seu Açaí', emoji: '🍧', isCombo: true },
      { name: 'Bases & Cremes', emoji: '🍨' },
      { name: 'Acompanhamentos', emoji: '🥜' },
      { name: 'Frutas', emoji: '🍓' },
      { name: 'Caldas & Coberturas', emoji: '🍫' },
      { name: 'Adicionais', emoji: '✨' },
      { name: 'Açaí no Copo / Barca', emoji: '⛵' },
      { name: 'Bebidas & Sucos', emoji: '🥤' },
    ],
    storefrontBadge: 'Açaiteria',
    searchPlaceholder: 'Buscar açaí, tamanhos, barcas, cremes, bebidas...',
    combosSectionTitle: 'Combos de Açaí',
    primaryCtaVerb: 'Montar Açaí',
  },
  sorveteria: {
    id: 'sorveteria',
    label: 'Sorveteria',
    shortLabel: 'Sorveteria',
    emoji: '🍨',
    defaultProductType: 'sorvete',
    defaultComboPreset: 'sorvete',
    productPlaceholder: 'Ex: Sorvete de Pistache 500ml',
    descPlaceholder:
      'Ex: Sorvete artesanal cremoso feito com leite fresco — escolha tamanho, sabores e caldas...',
    comboPlaceholder: 'Ex: Combo Família 2 Potes + Calda',
    storeNamePlaceholder: 'Ex: Gelato & Sorveteria Artesanal',
    suggestedCategories: [
      { name: 'Monte seu Sorvete', emoji: '🍨', isCombo: true },
      { name: 'Sabores de Sorvete', emoji: '🍦' },
      { name: 'Caldas & Coberturas', emoji: '🍫' },
      { name: 'Acompanhamentos', emoji: '🥜' },
      { name: 'Adicionais', emoji: '✨' },
      { name: 'Milk-shakes & Picolés', emoji: '🥤' },
      { name: 'Bebidas', emoji: '💧' },
    ],
    storefrontBadge: 'Sorveteria',
    searchPlaceholder: 'Buscar sabores de sorvete, potes, milk-shakes, picolés...',
    combosSectionTitle: 'Combos de Sorvete',
    primaryCtaVerb: 'Montar Sorvete',
  },
  restaurante: {
    id: 'restaurante',
    label: 'Restaurante / Marmitaria',
    shortLabel: 'Restaurante',
    emoji: '🍛',
    defaultProductType: 'prato',
    defaultComboPreset: 'prato',
    productPlaceholder: 'Ex: Filé à Parmegiana',
    descPlaceholder: 'Ex: Acompanha arroz branco, feijão caseiro, batata frita e salada...',
    comboPlaceholder: 'Ex: Combo Almoço Executivo + Suco',
    storeNamePlaceholder: 'Ex: Restaurante Sabor da Casa',
    suggestedCategories: [
      { name: 'Monte sua Marmita', emoji: '🥡', isCombo: true },
      { name: 'Marmitas do Dia', emoji: '🍱' },
      { name: 'Pratos Executivos', emoji: '🍛' },
      { name: 'Carnes & Proteínas', emoji: '🥩' },
      { name: 'Guarnições', emoji: '🥗' },
      { name: 'Combos do Dia', emoji: '🎁', isCombo: true },
      { name: 'Bebidas', emoji: '🥤' },
    ],
    storefrontBadge: 'Restaurante',
    searchPlaceholder: 'Buscar pratos, marmitas, carnes, bebidas...',
    combosSectionTitle: 'Combos do Dia',
    primaryCtaVerb: 'Montar Prato',
  },
  misto: {
    id: 'misto',
    label: 'Misto / Vários Tipos',
    shortLabel: 'Cardápio',
    emoji: '🍽️',
    defaultProductType: 'padrao',
    defaultComboPreset: 'padrao',
    productPlaceholder: 'Ex: Nome do produto',
    descPlaceholder: 'Descreva os ingredientes e diferenciais do produto...',
    comboPlaceholder: 'Ex: Combo Especial da Casa',
    storeNamePlaceholder: 'Ex: Nome da sua loja',
    suggestedCategories: [
      { name: 'Destaques', emoji: '⭐' },
      { name: 'Combos', emoji: '🎁', isCombo: true },
      { name: 'Porções', emoji: '🍟' },
      { name: 'Sobremesas', emoji: '🍰' },
      { name: 'Bebidas', emoji: '🥤' },
    ],
    storefrontBadge: '',
    searchPlaceholder: 'Buscar no cardápio...',
    combosSectionTitle: 'Combos Especiais',
    primaryCtaVerb: 'Adicionar',
  },
}

const SPECIFIC_SEGMENTS: RestaurantSegment[] = [
  'hamburgueria',
  'pizzaria',
  'sushi',
  'acaiteria',
  'sorveteria',
  'restaurante',
]

export function parseSegments(raw?: string | null): RestaurantSegment[] {
  const txt = (raw || 'misto').trim().toLowerCase()
  if (!txt || txt === 'misto') return ['misto']
  const seen: RestaurantSegment[] = []
  for (const part of txt.split(',')) {
    const clean = part.trim() as RestaurantSegment
    if (SPECIFIC_SEGMENTS.includes(clean) && !seen.includes(clean)) {
      seen.push(clean)
    }
  }
  return seen.length > 0 ? seen : ['misto']
}

export function hasSegment(raw: string | null | undefined, seg: RestaurantSegment): boolean {
  return parseSegments(raw).includes(seg)
}

export function getSegmentConfig(raw?: string | null): SegmentConfig {
  const list = parseSegments(raw)
  if (list.length === 1) {
    return SEGMENT_CONFIGS[list[0]] || SEGMENT_CONFIGS.misto
  }
  const primary = SEGMENT_CONFIGS[list[0]] || SEGMENT_CONFIGS.misto
  const configs = list.map((id) => SEGMENT_CONFIGS[id]).filter(Boolean)
  const seenCats = new Set<string>()
  const mergedCats: Array<{ name: string; emoji: string; isCombo?: boolean }> = []
  for (const cfg of configs) {
    for (const c of cfg.suggestedCategories) {
      const k = c.name.toLowerCase()
      if (!seenCats.has(k)) {
        seenCats.add(k)
        mergedCats.push(c)
      }
    }
  }
  return {
    ...primary,
    label: configs.map((c) => c.shortLabel).join(' + '),
    shortLabel: configs.map((c) => c.shortLabel).join(' & '),
    storefrontBadge: configs.map((c) => c.storefrontBadge || c.shortLabel).join(' • '),
    suggestedCategories: mergedCats,
  }
}

export interface ProductSmartBadge {
  emoji: string
  text: string
  tone: 'amber' | 'sky' | 'purple' | 'rose' | 'emerald' | 'slate'
}

export function getProductSmartBadges(p: {
  tipo_produto?: string
  max_sabores?: number
  qtd_step?: number
  unidade_label?: string
  exige_ponto_carne?: number
  config_json?: string
}): ProductSmartBadge[] {
  const badges: ProductSmartBadge[] = []
  const tipo = (p.tipo_produto || 'padrao').toLowerCase()

  let sizeLabels: string[] = []
  try {
    if (p.config_json) {
      const parsed = JSON.parse(p.config_json)
      if (Array.isArray(parsed.size_variants) && parsed.size_variants.length > 0) {
        sizeLabels = parsed.size_variants
          .map((sv: { label?: string }) => String(sv?.label || '').trim())
          .filter(Boolean)
      } else if (
        (tipo === 'bebida' || tipo === 'acai' || tipo === 'sorvete') &&
        Array.isArray(parsed.single_options) &&
        parsed.single_options.length > 0
      ) {
        sizeLabels = parsed.single_options
          .map((s: unknown) => String(s || '').trim())
          .filter(Boolean)
      }
    }
  } catch {
    // ignore
  }

  if (tipo === 'pizza') {
    if ((p.max_sabores || 1) > 1) {
      badges.push({
        emoji: '🍕',
        text: `Até ${p.max_sabores} sabores`,
        tone: 'amber',
      })
    }
    if (p.unidade_label) {
      badges.push({ emoji: '', text: p.unidade_label, tone: 'slate' })
    }
  } else if (tipo === 'sushi') {
    if ((p.qtd_step || 1) > 1) {
      badges.push({
        emoji: '🍣',
        text: `De ${p.qtd_step} em ${p.qtd_step} ${p.unidade_label || 'peças'}`,
        tone: 'sky',
      })
    } else if (sizeLabels.length > 0) {
      const preview =
        sizeLabels.length <= 3
          ? sizeLabels.join(' • ')
          : `${sizeLabels.slice(0, 2).join(' • ')} +${sizeLabels.length - 2}`
      badges.push({ emoji: '🍙', text: preview, tone: 'sky' })
    } else if (p.unidade_label) {
      badges.push({ emoji: '🍣', text: p.unidade_label, tone: 'sky' })
    }
  } else if (tipo === 'acai') {
    if (sizeLabels.length > 0) {
      const preview =
        sizeLabels.length <= 3
          ? sizeLabels.join(' • ')
          : `${sizeLabels.slice(0, 2).join(' • ')} +${sizeLabels.length - 2}`
      badges.push({ emoji: '🍧', text: preview, tone: 'purple' })
    } else if (p.unidade_label) {
      badges.push({ emoji: '🍧', text: p.unidade_label, tone: 'purple' })
    }
  } else if (tipo === 'sorvete') {
    if (sizeLabels.length > 0) {
      const preview =
        sizeLabels.length <= 3
          ? sizeLabels.join(' • ')
          : `${sizeLabels.slice(0, 2).join(' • ')} +${sizeLabels.length - 2}`
      badges.push({ emoji: '🍨', text: preview, tone: 'rose' })
    }
    if ((p.max_sabores || 1) > 1) {
      badges.push({
        emoji: '',
        text: `Até ${p.max_sabores} sabores`,
        tone: 'purple',
      })
    }
  } else if (tipo === 'burger') {
    if (p.exige_ponto_carne === 1) {
      badges.push({ emoji: '🥩', text: 'Ponto da carne', tone: 'rose' })
    }
  } else if (tipo === 'bebida') {
    if (sizeLabels.length > 0) {
      const preview =
        sizeLabels.length <= 3
          ? sizeLabels.join(' • ')
          : `${sizeLabels.slice(0, 2).join(' • ')} +${sizeLabels.length - 2}`
      badges.push({ emoji: '🥤', text: preview, tone: 'sky' })
    }
  } else if (tipo === 'prato' && p.unidade_label) {
    badges.push({ emoji: '🍛', text: p.unidade_label, tone: 'emerald' })
  }

  return badges
}

export function getProductActionLabel(p: {
  tipo_produto?: string
  max_sabores?: number
  qtd_step?: number
  unidade_label?: string
}): string {
  const tipo = (p.tipo_produto || 'padrao').toLowerCase()
  if (tipo === 'pizza' && (p.max_sabores || 1) > 1) return 'Montar Pizza'
  if (tipo === 'acai') return 'Montar Açaí'
  if (tipo === 'sorvete') return 'Montar Sorvete'
  if (tipo === 'sushi' && (p.qtd_step || 1) > 1) return 'Escolher Peças'
  return 'Adicionar'
}
