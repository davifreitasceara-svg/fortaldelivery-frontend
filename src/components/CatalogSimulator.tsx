import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Building2,
  Check,
  ChevronLeft,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  MapPin,
  Megaphone,
  MessageCircle,
  RotateCw,
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Ticket,
  User,
  X,
} from 'lucide-react'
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
import { formatBRL } from '../lib/format'

function resolveImg(img: string | null | undefined): string | null {
  if (!img || !img.trim()) return null
  if (img.startsWith('http://') || img.startsWith('https://') || img.startsWith('/')) {
    return img
  }
  return `/uploads/${img}`
}

export interface CatalogPhonePreviewProps {
  storeName: string
  storeSigla?: string | null
  storeLogo?: string | null
  storeBkg?: string | null
  storeBio?: string | null
  storeAddress?: string | null
  categories: Category[]
  products: Product[]
  addons: Addon[]
  groups: AddonGroup[]
  combos?: Combo[]
  coupons?: Array<{
    cupom_codigo: string
    cupom_desconto: number
  }>
  theme?: StorefrontTheme
  className?: string
}

export function CatalogPhonePreview({
  storeName,
  storeSigla,
  storeLogo,
  storeBkg,
  storeBio,
  storeAddress,
  categories,
  products,
  addons,
  groups,
  combos = [],
  coupons = [],
  theme = DEFAULT_STOREFRONT_THEME,
  className = '',
}: CatalogPhonePreviewProps) {
  const isDark = theme.surface_mode === 'dark'
  const isGrid = theme.card_layout === 'grid'
  const accent = theme.primary_color || '#bd1826'
  const cardRadius =
    theme.button_radius === 'sharp'
      ? 'rounded-lg'
      : theme.button_radius === 'pill'
        ? 'rounded-3xl'
        : 'rounded-2xl'
  const pillRadius =
    theme.button_radius === 'sharp'
      ? 'rounded-md'
      : theme.button_radius === 'pill'
        ? 'rounded-full'
        : 'rounded-xl'
  const [search, setSearch] = useState('')
  const [selectedCat, setSelectedCat] = useState<number | 'all'>('all')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [pickedAddons, setPickedAddons] = useState<number[]>([])
  const [qty, setQty] = useState(1)
  const [liveInteractive, setLiveInteractive] = useState(true)
  const [iframeTick, setIframeTick] = useState(0)

  useEffect(() => {
    if (!storeSigla || typeof BroadcastChannel === 'undefined') return
    const ch = new BroadcastChannel('fortal-live-sync')
    ch.onmessage = (ev) => {
      if (ev.data?.type === 'storefront-updated') {
        setIframeTick((t) => t + 1)
      }
    }
    return () => ch.close()
  }, [storeSigla])

  const activeCategories = useMemo(
    () =>
      categories.filter((c) => {
        if (c.cat_disponivel !== 1) return false
        if (c.is_combo_cat === 1) return true
        const name = c.cat_descr.trim()
        if (/^acompanhamentos?$/i.test(name)) {
          if (c.cat_emoji === '🥜') return false
          const catProds = products.filter((p) => p.prd_categoria === c.cat_id)
          const hasSweetItems = catProds.some((p) =>
            /(granola|paçoca|leite em pó|leite condensado|confete|ovomaltine|castanha|amendoim|farofa doce|sucrilhos|jujuba|chocoball)/i.test(
              p.prd_descr,
            ),
          )
          return !hasSweetItems
        }
        return !/^(bases?\s*(&|e)?\s*cremes?|sabores?\s*(de\s*sorvete)?|frutas?|caldas?\s*(&|e)?\s*coberturas?|coberturas?|adicionais?|toppings?)$/i.test(
          name,
        )
      }),
    [categories, products],
  )

  const visibleProducts = useMemo(() => {
    const activeCatIds = new Set(activeCategories.map((c) => c.cat_id))
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (p.prd_disponivel !== 1) return false
      try {
        if (p.config_json && JSON.parse(p.config_json)?.only_addon) return false
      } catch {
        // ignore
      }
      if (p.prd_categoria > 0 && !activeCatIds.has(p.prd_categoria)) return false
      if (selectedCat !== 'all' && p.prd_categoria !== selectedCat) return false
      if (!q) return true
      return (
        p.prd_descr.toLowerCase().includes(q) ||
        (p.prd_obs || '').toLowerCase().includes(q)
      )
    })
  }, [products, activeCategories, selectedCat, search])

  const featuredProducts = useMemo(() => {
    if (theme.show_featured === false) return []
    if (theme.featured_mode === 'manual') {
      const byId = new Map(visibleProducts.map((p) => [p.prd_id, p]))
      return (theme.featured_product_ids || [])
        .map((id) => byId.get(id))
        .filter((p): p is Product => Boolean(p))
    }
    return visibleProducts.slice(0, 6)
  }, [theme.show_featured, theme.featured_mode, theme.featured_product_ids, visibleProducts])

  const catShowImgMap = useMemo(() => {
    const m = new Map<number, boolean>()
    for (const c of categories) m.set(c.cat_id, c.show_img === 1)
    return m
  }, [categories])

  const addonMap = useMemo(() => {
    const m = new Map<number, Addon>()
    for (const a of addons) if (a.adc_is_ativo === 1) m.set(a.adc_id, a)
    return m
  }, [addons])

  const groupMap = useMemo(() => {
    const m = new Map<number, AddonGroup>()
    for (const g of groups) m.set(g.grp_id, g)
    return m
  }, [groups])

  const openProductDetail = (p: Product) => {
    setSelectedProduct(p)
    setPickedAddons([])
    setQty(1)
  }

  const simulatedTotal = useMemo(() => {
    if (!selectedProduct) return 0
    const addonsSum = pickedAddons.reduce(
      (acc, id) => acc + (addonMap.get(id)?.adc_valor || 0),
      0,
    )
    return (selectedProduct.prd_preco + addonsSum) * qty
  }, [selectedProduct, pickedAddons, qty, addonMap])

  const useRealIframe = Boolean(storeSigla && liveInteractive)

  return (
    <div className="w-full h-full flex flex-col items-center justify-center gap-2">
      {storeSigla && (
        <div className="w-full max-w-[360px] flex items-center justify-between gap-1.5 px-1 shrink-0">
          <div className="inline-flex rounded-xl bg-slate-800/90 p-0.5 border border-slate-700/80">
            <button
              type="button"
              onClick={() => setLiveInteractive(true)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition cursor-pointer ${
                liveInteractive
                  ? 'bg-emerald-500 text-slate-950 shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              📱 Interativo Real
            </button>
            <button
              type="button"
              onClick={() => setLiveInteractive(false)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold transition cursor-pointer ${
                !liveInteractive
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              🎨 Prévia Tema
            </button>
          </div>
          <div className="flex items-center gap-1">
            {useRealIframe && (
              <button
                type="button"
                onClick={() => setIframeTick((t) => t + 1)}
                title="Atualizar cardápio interativo"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 cursor-pointer transition"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}
            <a
              href={`/pedir/${storeSigla}`}
              target="_blank"
              rel="noreferrer"
              title="Abrir cardápio em nova aba"
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/80 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      )}

    <div
      className={`preview-isolated w-full max-w-[360px] h-[640px] min-h-[560px] bg-slate-950 rounded-[40px] p-2.5 shadow-2xl ring-2 ring-slate-800/80 flex flex-col mx-auto ${className}`}
    >
      {/* Notch */}
      <div className="w-28 h-5 bg-slate-950 rounded-b-2xl mx-auto -mt-0.5 mb-1 relative z-10 flex items-center justify-center shrink-0">
        <div className="w-12 h-1.5 rounded-full bg-slate-800" />
      </div>

      {/* Tela do celular */}
      <div
        className={`flex-1 rounded-[31px] overflow-hidden flex flex-col relative transition-colors ${
          isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
        }`}
      >
        {useRealIframe ? (
          <iframe
            key={`${storeSigla}-${iframeTick}`}
            src={`/pedir/${storeSigla}`}
            title={`Cardápio interativo de ${storeName}`}
            className="w-full h-full border-0 bg-white"
          />
        ) : selectedProduct ? (
          /* Tela de Detalhe do Produto no Celular */
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="relative h-40 bg-slate-200 shrink-0">
              {selectedProduct.prd_show_img !== 0 &&
              resolveImg(selectedProduct.prd_img) ? (
                <img
                  src={resolveImg(selectedProduct.prd_img)!}
                  alt={selectedProduct.prd_descr}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400">
                  <ImageIcon className="w-8 h-8" />
                </div>
              )}
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="absolute top-3 left-3 w-8 h-8 rounded-full bg-white/95 shadow-md flex items-center justify-center text-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <h4 className="font-extrabold text-base text-slate-900">
                  {selectedProduct.prd_descr}
                </h4>
                {selectedProduct.prd_obs && (
                  <p className="text-xs text-slate-500 mt-1">
                    {selectedProduct.prd_obs}
                  </p>
                )}
                <div className="mt-2 font-extrabold text-emerald-600 text-base">
                  {selectedProduct.prd_apartir === 1 && (
                    <span className="text-[10px] font-semibold text-slate-400 mr-1">
                      a partir de
                    </span>
                  )}
                  {formatBRL(selectedProduct.prd_preco)}
                </div>
              </div>

              {/* Grupos do Produto */}
              {selectedProduct.group_ids.map((gid) => {
                const grp = groupMap.get(gid)
                if (!grp) return null
                const grpAddons = grp.addon_ids
                  .map((id) => addonMap.get(id))
                  .filter((a): a is Addon => !!a)
                if (grpAddons.length === 0) return null
                return (
                  <div
                    key={gid}
                    className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-800">
                        {grp.grp_titulo}
                      </span>
                      {grp.min_qtd > 0 && (
                        <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-slate-900 text-white">
                          Obrigatório (mín. {grp.min_qtd})
                        </span>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      {grpAddons.map((a) => {
                        const picked = pickedAddons.includes(a.adc_id)
                        return (
                          <button
                            key={a.adc_id}
                            type="button"
                            onClick={() =>
                              setPickedAddons((prev) =>
                                picked
                                  ? prev.filter((x) => x !== a.adc_id)
                                  : [...prev, a.adc_id],
                              )
                            }
                            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition cursor-pointer ${
                              picked
                                ? 'bg-rose-50 text-[#bd1826] ring-1 ring-rose-200 font-bold'
                                : 'bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span>{a.adc_descr}</span>
                            <span className="flex items-center gap-1.5">
                              <span className="text-emerald-600 font-bold">
                                +{formatBRL(a.adc_valor)}
                              </span>
                              <span
                                className={`w-4 h-4 rounded-full flex items-center justify-center border ${
                                  picked
                                    ? 'bg-[#bd1826] border-[#bd1826] text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {picked && <Check className="w-2.5 h-2.5" />}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}

              {/* Adicionais avulsos */}
              {selectedProduct.addon_ids.length > 0 && (
                <div className="rounded-2xl bg-white border border-slate-200/80 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-800">
                      Adicionais
                    </span>
                    {selectedProduct.prd_adc_limit > 0 && (
                      <span className="text-[10px] text-slate-400">
                        Até {selectedProduct.prd_adc_limit}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {selectedProduct.addon_ids
                      .map((id) => addonMap.get(id))
                      .filter((a): a is Addon => !!a)
                      .map((a) => {
                        const picked = pickedAddons.includes(a.adc_id)
                        return (
                          <button
                            key={a.adc_id}
                            type="button"
                            onClick={() =>
                              setPickedAddons((prev) =>
                                picked
                                  ? prev.filter((x) => x !== a.adc_id)
                                  : [...prev, a.adc_id],
                              )
                            }
                            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition cursor-pointer ${
                              picked
                                ? 'bg-rose-50 text-[#bd1826] ring-1 ring-rose-200 font-bold'
                                : 'bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span>{a.adc_descr}</span>
                            <span className="flex items-center gap-1.5">
                              <span className="text-emerald-600 font-bold">
                                +{formatBRL(a.adc_valor)}
                              </span>
                              <span
                                className={`w-4 h-4 rounded-md flex items-center justify-center border ${
                                  picked
                                    ? 'bg-[#bd1826] border-[#bd1826] text-white'
                                    : 'border-slate-300 bg-white'
                                }`}
                              >
                                {picked && <Check className="w-2.5 h-2.5" />}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                  </div>
                </div>
              )}
            </div>

            {/* Rodapé adicionar */}
            <div className="p-3 bg-white border-t border-slate-200 flex items-center gap-2">
              <div className="flex items-center gap-2 bg-slate-100 rounded-xl px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="w-6 h-6 rounded-lg bg-white text-slate-700 font-bold cursor-pointer"
                >
                  -
                </button>
                <span className="text-xs font-extrabold w-4 text-center">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => setQty((q) => q + 1)}
                  className="w-6 h-6 rounded-lg bg-white text-slate-700 font-bold cursor-pointer"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#bd1826] to-[#e87238] text-white text-xs font-extrabold flex items-center justify-between cursor-pointer"
              >
                <span>Adicionar</span>
                <span>{formatBRL(simulatedTotal)}</span>
              </button>
            </div>
          </div>
        ) : (
          /* Tela Inicial do Cardápio no Celular (100% espelhada com o Cardápio Online real) */
          <>
            {/* 1. Capa compacta */}
            <div
              className="h-20 w-full shrink-0 relative"
              style={
                storeBkg
                  ? {
                      backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0.2), rgba(0,0,0,0.5)), url('${storeBkg}')`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }
                  : {
                      background: `linear-gradient(135deg, #171717 0%, ${accent} 100%)`,
                    }
              }
            >
              <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                <div className="h-6 px-2.5 rounded-full bg-white/95 text-slate-900 text-[10px] font-bold inline-flex items-center gap-1 shadow-sm">
                  <User className="w-3 h-3" />
                  <span>Entrar</span>
                </div>
                {theme.show_whatsapp_btn && (
                  <div className="w-6 h-6 rounded-full bg-[#25D366] text-white flex items-center justify-center shadow-sm">
                    <MessageCircle className="w-3.5 h-3.5" />
                  </div>
                )}
              </div>
            </div>

            {/* 3. Cabeçalho compacto da loja (idêntico ao StorefrontPage) */}
            <div
              className={`px-3.5 pb-2.5 border-b shrink-0 ${
                isDark ? 'bg-slate-950 border-neutral-800' : 'bg-white border-neutral-200/80'
              }`}
            >
              <div className="flex items-end justify-between -mt-6 relative z-10">
                <div
                  className={`w-12 h-12 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden shadow-md border-2 ${
                    isDark ? 'border-slate-950' : 'border-white'
                  }`}
                >
                  {storeLogo ? (
                    <img
                      src={storeLogo}
                      alt={storeName}
                      className="w-full h-full object-contain rounded-lg"
                    />
                  ) : (
                    <Building2 className="w-5 h-5" style={{ color: accent }} />
                  )}
                </div>
                <span
                  className={`mb-0.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold ${
                    isDark
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-emerald-50 text-emerald-700'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Aberto
                </span>
              </div>

              <div className="mt-1.5">
                <h4
                  className={`font-bold text-sm leading-tight truncate ${
                    isDark ? 'text-white' : 'text-neutral-900'
                  }`}
                >
                  {storeName || 'Sua Loja'}
                </h4>
                {storeBio && (
                  <p className="text-[10px] text-neutral-400 mt-0.5 line-clamp-1">
                    {storeBio}
                  </p>
                )}
                {theme.show_address && storeAddress && (
                  <div className="flex items-center gap-1 text-[10px] text-neutral-400 mt-0.5 truncate">
                    <MapPin className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{storeAddress}</span>
                  </div>
                )}
              </div>

              {theme.show_search && (
                <div className="relative mt-2">
                  <Search className="w-3 h-3 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar no cardápio..."
                    className={`w-full pl-7 pr-2.5 py-1.5 ${pillRadius} text-[11px] outline-none ${
                      isDark
                        ? 'bg-neutral-900 text-white placeholder:text-neutral-500'
                        : 'bg-neutral-100 text-neutral-800 placeholder:text-neutral-400'
                    }`}
                  />
                </div>
              )}
            </div>

            {/* Banner de Campanha Promocional (logo acima dos Cupons, idêntico ao real) */}
            {theme.banner_enabled && theme.banner_text.trim() && (
              <div className="px-3 pt-2.5 shrink-0">
                <div
                  className={`relative overflow-hidden ${pillRadius} px-3.5 py-2.5 text-white shadow-sm`}
                  style={{
                    background: `linear-gradient(125deg, #18181b 0%, #27272a 48%, ${accent} 100%)`,
                  }}
                >
                  <div
                    className="pointer-events-none absolute -right-5 -top-5 w-20 h-20 rounded-full opacity-25"
                    style={{ backgroundColor: accent }}
                  />
                  <div className="relative z-10 space-y-0.5">
                    <span
                      className="inline-block px-1.5 py-0.2 rounded text-[8px] font-extrabold uppercase tracking-wider text-white"
                      style={{ backgroundColor: accent }}
                    >
                      Promoção
                    </span>
                    <p className="text-[11px] font-bold leading-snug line-clamp-2">
                      {theme.banner_text}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Cupom estilo iFood (mostra cupom real ativo da loja) */}
            {theme.show_coupons !== false && coupons.length > 0 && (
              <div
                className={`px-3.5 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${
                  isDark
                    ? 'bg-neutral-900 border-neutral-800'
                    : 'bg-white border-neutral-100'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Ticket className="w-3.5 h-3.5 shrink-0" style={{ color: accent }} />
                  <span
                    className={`text-[11px] font-semibold truncate ${
                      isDark ? 'text-neutral-200' : 'text-neutral-800'
                    }`}
                  >
                    {(coupons[0].cupom_desconto / 100).toLocaleString('pt-BR', {
                      maximumFractionDigits: 1,
                    })}
                    % OFF · {coupons[0].cupom_codigo}
                    {coupons.length > 1 ? ` (+${coupons.length - 1})` : ''}
                  </span>
                </div>
                <span
                  className="text-[10px] font-bold shrink-0"
                  style={{ color: accent }}
                >
                  Aplicar
                </span>
              </div>
            )}

            {/* Categorias (Círculos com Foto ou Abas Clássicas) */}
            {(theme.category_style || 'circles') === 'circles' ? (() => {
              const standaloneCombos = combos.filter((c) => c.disponivel && (c.categoria_id || 0) === 0)
              const firstComboImg =
                resolveImg(theme.category_combos_img) ||
                resolveImg(standaloneCombos.find((c) => c.img)?.img) ||
                resolveImg(visibleProducts.find((p) => p.prd_img)?.prd_img)
              const items: Array<{
                key: string
                label: string
                active: boolean
                img: string | null
                emoji: string
                onClick: () => void
              }> = [
                {
                  key: 'all',
                  label: theme.category_all_label?.trim() || 'Todos',
                  active: selectedCat === 'all',
                  img: resolveImg(theme.category_all_img) || resolveImg(storeLogo),
                  emoji: '🍽️',
                  onClick: () => setSelectedCat('all'),
                },
              ]
              if (standaloneCombos.length > 0) {
                items.push({
                  key: 'combos',
                  label: theme.category_combos_label?.trim() || 'Combos',
                  active: false,
                  img: firstComboImg,
                  emoji: '🎁',
                  onClick: () => setSelectedCat('all'),
                })
              }
              for (const c of activeCategories) {
                const catThumb =
                  resolveImg(c.cat_img) ||
                  resolveImg(visibleProducts.find((p) => p.prd_categoria === c.cat_id && p.prd_img)?.prd_img) ||
                  resolveImg(combos.find((cb) => cb.categoria_id === c.cat_id && cb.img)?.img)
                items.push({
                  key: `cat-${c.cat_id}`,
                  label: c.cat_descr,
                  active: selectedCat === c.cat_id,
                  img: catThumb,
                  emoji: c.cat_emoji || '🍴',
                  onClick: () => setSelectedCat(c.cat_id),
                })
              }
              return (
                <div
                  className={`px-3.5 py-2.5 border-b shrink-0 space-y-2 ${
                    isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-neutral-200/80'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-extrabold ${
                        isDark ? 'text-white' : 'text-slate-800'
                      }`}
                    >
                      Categorias
                    </span>
                    {selectedCat !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setSelectedCat('all')}
                        className="text-[10px] font-bold cursor-pointer"
                        style={{ color: accent }}
                      >
                        Ver todas →
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {items.map((it) => (
                      <button
                        key={it.key}
                        type="button"
                        onClick={it.onClick}
                        className="flex flex-col items-center gap-1 w-[62px] shrink-0 cursor-pointer"
                      >
                        <div
                          className={`w-12 h-12 rounded-full p-[2px] transition ${
                            it.active
                              ? 'shadow-sm'
                              : isDark
                                ? 'bg-neutral-800'
                                : 'bg-slate-200'
                          }`}
                          style={
                            it.active
                              ? { background: `linear-gradient(135deg, ${accent}, #f97316)` }
                              : undefined
                          }
                        >
                          <div
                            className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center border ${
                              isDark
                                ? 'border-neutral-900 bg-neutral-800'
                                : 'border-white bg-slate-100'
                            }`}
                          >
                            {it.img ? (
                              <img
                                src={it.img}
                                alt={it.label}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <span className="text-base">{it.emoji}</span>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-[9px] leading-tight text-center line-clamp-2 w-full ${
                            it.active
                              ? 'font-extrabold'
                              : isDark
                                ? 'font-medium text-neutral-400'
                                : 'font-medium text-slate-600'
                          }`}
                          style={it.active ? { color: accent } : undefined}
                        >
                          {it.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )
            })() : (
              <div
                className={`flex gap-4 overflow-x-auto px-3.5 border-b shrink-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
                  isDark ? 'bg-neutral-900 border-neutral-800' : 'bg-white border-neutral-200/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedCat('all')}
                  style={
                    selectedCat === 'all'
                      ? { color: accent, borderBottomColor: accent }
                      : undefined
                  }
                  className={`py-2.5 text-[11px] font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                    selectedCat === 'all'
                      ? ''
                      : isDark
                        ? 'border-transparent text-neutral-400'
                        : 'border-transparent text-neutral-500'
                  }`}
                >
                  {theme.category_all_label?.trim() || 'Todos'}
                </button>
                {activeCategories.map((c) => (
                  <button
                    key={c.cat_id}
                    type="button"
                    onClick={() => setSelectedCat(c.cat_id)}
                    style={
                      selectedCat === c.cat_id
                        ? { color: accent, borderBottomColor: accent }
                        : undefined
                    }
                    className={`py-2.5 text-[11px] font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                      selectedCat === c.cat_id
                        ? ''
                        : isDark
                          ? 'border-transparent text-neutral-400'
                          : 'border-transparent text-neutral-500'
                    }`}
                  >
                    {c.cat_emoji ? `${c.cat_emoji} ` : ''}
                    {c.cat_descr}
                  </button>
                ))}
              </div>
            )}

            {/* Conteúdo Rolável: Promoções + Combos + Destaques + Cardápio limpo */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {/* Faixa Automática de Promoções na prévia */}
              {selectedCat === 'all' &&
                !search.trim() &&
                visibleProducts.some(
                  (p) => (p.prd_preco_promo || 0) > 0 && (p.prd_preco_promo || 0) < p.prd_preco,
                ) && (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span
                        className={`text-xs font-bold tracking-tight ${
                          isDark ? 'text-white' : 'text-neutral-900'
                        }`}
                      >
                        Promoções
                      </span>
                      <span className="text-[10px] font-bold text-emerald-600">
                        {
                          visibleProducts.filter(
                            (p) =>
                              (p.prd_preco_promo || 0) > 0 &&
                              (p.prd_preco_promo || 0) < p.prd_preco,
                          ).length
                        }
                      </span>
                    </div>
                    <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {visibleProducts
                        .filter(
                          (p) =>
                            (p.prd_preco_promo || 0) > 0 &&
                            (p.prd_preco_promo || 0) < p.prd_preco,
                        )
                        .map((p) => {
                          const pImg = p.prd_show_img !== 0 ? resolveImg(p.prd_img) : null
                          const promo = p.prd_preco_promo!
                          const pct = Math.round(((p.prd_preco - promo) / p.prd_preco) * 100)
                          return (
                            <button
                              key={`promo-${p.prd_id}`}
                              type="button"
                              onClick={() => openProductDetail(p)}
                              className={`w-[148px] shrink-0 snap-start ${cardRadius} border overflow-hidden text-left flex flex-col justify-between cursor-pointer ${
                                isDark
                                  ? 'bg-neutral-900 border-neutral-800'
                                  : 'bg-white border-neutral-200/80'
                              }`}
                            >
                              {pImg && (
                                <div className="relative h-20 w-full overflow-hidden bg-neutral-100">
                                  <img
                                    src={pImg}
                                    alt={p.prd_descr}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[8px] font-extrabold">
                                    -{pct}%
                                  </span>
                                </div>
                              )}
                              <div className="p-2 flex-1 flex flex-col justify-between gap-1">
                                <div
                                  className={`text-[11px] font-bold leading-tight truncate ${
                                    isDark ? 'text-white' : 'text-neutral-900'
                                  }`}
                                >
                                  {p.prd_descr}
                                </div>
                                <div className="flex items-baseline gap-1">
                                  <span className="text-xs font-extrabold text-emerald-600 tabular-nums">
                                    {formatBRL(promo)}
                                  </span>
                                  <span className="text-[9px] text-neutral-400 line-through tabular-nums">
                                    {formatBRL(p.prd_preco)}
                                  </span>
                                </div>
                              </div>
                            </button>
                          )
                        })}
                    </div>
                  </div>
                )}

              {/* Combos ativos na prévia (combos gerais) */}
              {selectedCat === 'all' &&
                !search.trim() &&
                combos.filter((c) => c.disponivel && (c.categoria_id || 0) === 0).length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span
                        className={`text-xs font-bold tracking-tight ${
                          isDark ? 'text-white' : 'text-neutral-900'
                        }`}
                      >
                        Combos
                      </span>
                      <span className="text-[10px] font-medium text-neutral-400">
                        {combos.filter((c) => c.disponivel && (c.categoria_id || 0) === 0).length}
                      </span>
                    </div>
                    <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {combos
                        .filter((c) => c.disponivel && (c.categoria_id || 0) === 0)
                        .map((c) => {
                          const ownImg = resolveImg(c.img)
                          const itemImgs = c.items
                            .map((i) => resolveImg(i.prd_img))
                            .filter((u): u is string => Boolean(u))
                          const cImg = ownImg || itemImgs[0] || null
                          const diff = Math.max(0, c.preco_original_cents - c.preco_cents)
                          const pct =
                            c.preco_original_cents > 0 && diff > 0
                              ? Math.round((diff / c.preco_original_cents) * 100)
                              : 0
                          const summary = c.items
                            .map((i) => `${i.qtd}x ${i.prd_descr}`)
                            .join(' · ')
                          return (
                            <div
                              key={c.id}
                              className={`w-[152px] shrink-0 snap-start ${cardRadius} border flex flex-col overflow-hidden ${
                                isDark
                                  ? 'bg-neutral-900 border-neutral-800'
                                  : 'bg-white border-neutral-200/80'
                              }`}
                            >
                              {cImg && (
                                <div className="relative h-20 w-full overflow-hidden bg-neutral-100 shrink-0">
                                  <img
                                    src={cImg}
                                    alt={c.nome}
                                    className="w-full h-full object-cover"
                                  />
                                  <span
                                    className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase text-white shadow-xs"
                                    style={{ backgroundColor: accent }}
                                  >
                                    {pct > 0 ? `-${pct}%` : 'Combo'}
                                  </span>
                                </div>
                              )}
                              <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
                                <div>
                                  {!cImg && (
                                    <span
                                      className="inline-block px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase text-white mb-1"
                                      style={{ backgroundColor: accent }}
                                    >
                                      {pct > 0 ? `Combo -${pct}%` : 'Combo'}
                                    </span>
                                  )}
                                  <div
                                    className={`text-[11px] font-bold leading-tight truncate ${
                                      isDark ? 'text-white' : 'text-neutral-900'
                                    }`}
                                  >
                                    {c.nome}
                                  </div>
                                  <div className="text-[9px] text-neutral-400 line-clamp-2 mt-0.5 leading-snug">
                                    {summary}
                                  </div>
                                </div>
                                <div className="flex items-baseline gap-1">
                                  <span
                                    className={`text-xs font-extrabold tabular-nums ${
                                      isDark ? 'text-emerald-400' : 'text-neutral-900'
                                    }`}
                                  >
                                    {formatBRL(c.preco_cents)}
                                  </span>
                                  {c.preco_original_cents > c.preco_cents && (
                                    <span className="text-[9px] text-neutral-400 line-through tabular-nums">
                                      {formatBRL(c.preco_original_cents)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          )
                        })}
                    </div>
                  </div>
                )}

              {/* Carrossel Destaques da Casa (editorial limpo, sem caixas vazias FO/AN) */}
              {selectedCat === 'all' && !search.trim() && featuredProducts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span
                      className={`text-xs font-bold tracking-tight ${
                        isDark ? 'text-white' : 'text-neutral-900'
                      }`}
                    >
                      {theme.featured_title || 'Destaques da Casa'}
                    </span>
                    <span className="text-[10px] font-medium text-neutral-400">
                      {theme.featured_mode === 'manual' ? 'Selecionados' : 'Mais pedidos'}
                    </span>
                  </div>

                  <div className="flex gap-2.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    {featuredProducts.map((p) => {
                      const showCatImg = catShowImgMap.get(p.prd_categoria) ?? true
                      const img = resolveImg(p.prd_img)
                      const hasImg = showCatImg && p.prd_show_img !== 0 && Boolean(img)
                      return (
                        <button
                          key={`feat-${p.prd_id}`}
                          type="button"
                          onClick={() => openProductDetail(p)}
                          className={`w-[144px] shrink-0 ${cardRadius} border overflow-hidden text-left transition cursor-pointer flex flex-col justify-between ${
                            isDark
                              ? 'bg-neutral-900 border-neutral-800'
                              : 'bg-white border-neutral-200/80'
                          }`}
                        >
                          {hasImg && (
                            <div className="h-20 w-full overflow-hidden bg-neutral-100">
                              <img
                                src={img!}
                                alt={p.prd_descr}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                            <div>
                              <div
                                className={`font-semibold text-[11px] leading-snug line-clamp-2 ${
                                  isDark ? 'text-white' : 'text-neutral-900'
                                }`}
                              >
                                {p.prd_descr}
                              </div>
                              {!hasImg && p.prd_obs && (
                                <p className="text-[10px] text-neutral-400 line-clamp-2 mt-0.5 leading-snug">
                                  {p.prd_obs}
                                </p>
                              )}
                            </div>
                            <div
                              className={`text-[11px] font-bold tabular-nums ${
                                isDark ? 'text-emerald-400' : 'text-neutral-900'
                              }`}
                            >
                              {formatBRL(p.prd_preco)}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Categorias em Faixa Carrossel ou Modo Combos */}
              {activeCategories
                .filter((cat) => selectedCat === 'all' || selectedCat === cat.cat_id)
                .filter((cat) => cat.display_mode === 'carousel' || cat.is_combo_cat === 1)
                .map((cat) => {
                  if (cat.is_combo_cat === 1) {
                    const catCombos = combos.filter(
                      (c) => c.disponivel && c.categoria_id === cat.cat_id,
                    )
                    if (catCombos.length === 0) return null
                    return (
                      <div key={`sim-cat-${cat.cat_id}`} className="space-y-2">
                        <div className="flex items-baseline justify-between">
                          <span
                            className={`text-xs font-bold tracking-tight ${
                              isDark ? 'text-white' : 'text-neutral-900'
                            }`}
                          >
                            {cat.cat_emoji ? `${cat.cat_emoji} ` : ''}
                            {cat.cat_descr}
                          </span>
                          <span className="text-[10px] font-medium text-neutral-400">
                            {catCombos.length}
                          </span>
                        </div>
                        <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          {catCombos.map((c) => {
                            const cImg =
                              resolveImg(c.img) ||
                              c.items.map((i) => resolveImg(i.prd_img)).find(Boolean) ||
                              null
                            const diff = Math.max(0, c.preco_original_cents - c.preco_cents)
                            const pct =
                              c.preco_original_cents > 0 && diff > 0
                                ? Math.round((diff / c.preco_original_cents) * 100)
                                : 0
                            return (
                              <div
                                key={c.id}
                                className={`w-[152px] shrink-0 snap-start ${cardRadius} border flex flex-col overflow-hidden ${
                                  isDark
                                    ? 'bg-neutral-900 border-neutral-800'
                                    : 'bg-white border-neutral-200/80'
                                }`}
                              >
                                {cImg && (
                                  <div className="relative h-20 w-full overflow-hidden bg-neutral-100">
                                    <img
                                      src={cImg}
                                      alt={c.nome}
                                      className="w-full h-full object-cover"
                                    />
                                    <span
                                      className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase text-white"
                                      style={{ backgroundColor: accent }}
                                    >
                                      {pct > 0 ? `-${pct}%` : 'Combo'}
                                    </span>
                                  </div>
                                )}
                                <div className="p-2 flex-1 flex flex-col justify-between gap-1">
                                  <div
                                    className={`text-[11px] font-bold truncate ${
                                      isDark ? 'text-white' : 'text-neutral-900'
                                    }`}
                                  >
                                    {c.nome}
                                  </div>
                                  <div className="text-xs font-extrabold tabular-nums">
                                    {formatBRL(c.preco_cents)}
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  }

                  const catProds = visibleProducts.filter((p) => p.prd_categoria === cat.cat_id)
                  if (catProds.length === 0) return null
                  return (
                    <div key={`sim-cat-${cat.cat_id}`} className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <span
                          className={`text-xs font-bold tracking-tight ${
                            isDark ? 'text-white' : 'text-neutral-900'
                          }`}
                        >
                          {cat.cat_descr}
                        </span>
                        <span className="text-[10px] font-medium text-neutral-400">
                          {catProds.length}
                        </span>
                      </div>
                      <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-3.5 px-3.5 snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {catProds.map((p) => {
                          const pImg = p.prd_show_img !== 0 ? resolveImg(p.prd_img) : null
                          return (
                            <button
                              key={p.prd_id}
                              type="button"
                              onClick={() => openProductDetail(p)}
                              className={`w-[148px] shrink-0 snap-start ${cardRadius} border overflow-hidden text-left flex flex-col justify-between cursor-pointer ${
                                isDark
                                  ? 'bg-neutral-900 border-neutral-800'
                                  : 'bg-white border-neutral-200/80'
                              }`}
                            >
                              {pImg && (
                                <div className="h-20 w-full overflow-hidden bg-neutral-100">
                                  <img
                                    src={pImg}
                                    alt={p.prd_descr}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                              <div className="p-2 flex-1 flex flex-col justify-between gap-1">
                                <div
                                  className={`text-[11px] font-bold leading-tight line-clamp-2 ${
                                    isDark ? 'text-white' : 'text-neutral-900'
                                  }`}
                                >
                                  {p.prd_descr}
                                </div>
                                <div
                                  className={`text-[11px] font-bold tabular-nums ${
                                    isDark ? 'text-emerald-400' : 'text-neutral-900'
                                  }`}
                                >
                                  {formatBRL(p.prd_preco)}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}

              {/* Categorias Padrão divididas por seção (idêntico ao StorefrontPage) */}
              {activeCategories
                .filter((cat) => selectedCat === 'all' || selectedCat === cat.cat_id)
                .filter((cat) => cat.display_mode !== 'carousel' && cat.is_combo_cat !== 1)
                .map((cat) => {
                  const catProds = visibleProducts.filter((p) => p.prd_categoria === cat.cat_id)
                  if (catProds.length === 0) return null
                  const showCatImg = cat.show_img !== 0
                  return (
                    <div key={`sim-std-${cat.cat_id}`} className="space-y-2">
                      <div className="flex items-baseline justify-between">
                        <span
                          className={`text-xs font-bold tracking-tight ${
                            isDark ? 'text-white' : 'text-neutral-900'
                          }`}
                        >
                          {cat.cat_emoji ? `${cat.cat_emoji} ` : ''}
                          {cat.cat_descr}
                        </span>
                        <span className="text-[10px] font-medium text-neutral-400">
                          {catProds.length}
                        </span>
                      </div>
                      <div
                        className={
                          isGrid
                            ? 'grid grid-cols-2 gap-2.5 content-start'
                            : `${cardRadius} border divide-y overflow-hidden ${
                                isDark
                                  ? 'bg-neutral-900 border-neutral-800 divide-neutral-800'
                                  : 'bg-white border-neutral-200/80 divide-neutral-100'
                              }`
                        }
                      >
                        {catProds.map((p) => {
                          const img = resolveImg(p.prd_img)
                          const hasImg = showCatImg && p.prd_show_img !== 0 && Boolean(img)
                          const hasPromo =
                            (p.prd_preco_promo || 0) > 0 &&
                            (p.prd_preco_promo || 0) < p.prd_preco
                          if (isGrid) {
                            return (
                              <button
                                key={p.prd_id}
                                type="button"
                                onClick={() => openProductDetail(p)}
                                className={`w-full ${cardRadius} border overflow-hidden text-left transition cursor-pointer flex flex-col justify-between ${
                                  isDark
                                    ? 'bg-neutral-900 border-neutral-800'
                                    : 'bg-white border-neutral-200/80'
                                }`}
                              >
                                {hasImg && (
                                  <div className="w-full h-20 overflow-hidden bg-neutral-100">
                                    <img
                                      src={img!}
                                      alt={p.prd_descr}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                )}
                                <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                                  <div>
                                    <div
                                      className={`font-semibold text-[11px] leading-snug line-clamp-2 ${
                                        isDark ? 'text-white' : 'text-neutral-900'
                                      }`}
                                    >
                                      {p.prd_descr}
                                    </div>
                                    {!hasImg && p.prd_obs && (
                                      <p className="text-[10px] text-neutral-400 line-clamp-2 mt-0.5">
                                        {p.prd_obs}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex items-baseline gap-1">
                                    <span
                                      className={`text-[11px] font-bold tabular-nums ${
                                        hasPromo
                                          ? 'text-emerald-600'
                                          : isDark
                                            ? 'text-emerald-400'
                                            : 'text-neutral-900'
                                      }`}
                                    >
                                      {formatBRL(hasPromo ? p.prd_preco_promo! : p.prd_preco)}
                                    </span>
                                    {hasPromo && (
                                      <span className="text-[9px] text-neutral-400 line-through tabular-nums">
                                        {formatBRL(p.prd_preco)}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </button>
                            )
                          }
                          return (
                            <button
                              key={p.prd_id}
                              type="button"
                              onClick={() => openProductDetail(p)}
                              className={`w-full p-3 flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                                isDark ? 'hover:bg-neutral-800/60' : 'hover:bg-neutral-50'
                              }`}
                            >
                              <div className="flex-1 min-w-0">
                                <div
                                  className={`font-semibold text-xs leading-snug line-clamp-1 ${
                                    isDark ? 'text-white' : 'text-neutral-900'
                                  }`}
                                >
                                  {p.prd_descr}
                                </div>
                                {p.prd_obs && (
                                  <p className="text-[10px] text-neutral-400 line-clamp-2 mt-0.5 leading-snug">
                                    {p.prd_obs}
                                  </p>
                                )}
                                <div className="mt-1.5 flex items-baseline gap-1.5">
                                  <span
                                    className={`text-xs font-bold tabular-nums ${
                                      hasPromo
                                        ? 'text-emerald-600'
                                        : isDark
                                          ? 'text-emerald-400'
                                          : 'text-neutral-900'
                                    }`}
                                  >
                                    {p.prd_apartir === 1 && !hasPromo ? 'A partir de ' : ''}
                                    {formatBRL(hasPromo ? p.prd_preco_promo! : p.prd_preco)}
                                  </span>
                                  {hasPromo && (
                                    <span className="text-[10px] text-neutral-400 line-through tabular-nums">
                                      {formatBRL(p.prd_preco)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              {hasImg && (
                                <div className={`w-14 h-14 ${pillRadius} overflow-hidden shrink-0`}>
                                  <img
                                    src={img!}
                                    alt={p.prd_descr}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
            </div>

            {/* Botão flutuante do WhatsApp na prévia */}
            {theme.show_whatsapp_btn && (
              <div
                title="Botão flutuante do WhatsApp"
                className="absolute right-3 bottom-12 z-20 w-10 h-10 rounded-full bg-[#25D366] text-white shadow-lg shadow-emerald-600/30 flex items-center justify-center"
              >
                <MessageCircle className="w-5 h-5" />
              </div>
            )}

            {/* Bottom bar limpa */}
            <div
              className={`px-4 py-2.5 border-t flex items-center justify-between text-[11px] shrink-0 ${
                isDark
                  ? 'bg-neutral-900 border-neutral-800 text-neutral-400'
                  : 'bg-white border-neutral-200/80 text-neutral-500'
              }`}
            >
              <span className="font-medium">Prévia interativa</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  isDark ? 'text-neutral-200' : 'text-neutral-800'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                {visibleProducts.length} itens
              </span>
            </div>
          </>
        )}
      </div>
    </div>
    </div>
  )
}

export function CatalogSimulator({
  storeName,
  categories,
  products,
  addons,
  groups,
  onClose,
}: {
  storeName: string
  categories: Category[]
  products: Product[]
  addons: Addon[]
  groups: AddonGroup[]
  onClose: () => void
}) {
  const { data: company } = useQuery({
    queryKey: ['admin-company'],
    queryFn: () =>
      apiFetch<{
        nome: string
        sigla: string
        logo: string | null
        bkg: string | null
        desc_landpage: string | null
        endereco: string | null
        numero: string | null
        bairro: string | null
      }>('/api/admin/company'),
    refetchOnMount: 'always',
  })

  const { data: serverTheme } = useQuery({
    queryKey: ['admin-company-theme'],
    queryFn: () => apiFetch<StorefrontTheme>('/api/admin/company/theme'),
    refetchOnMount: 'always',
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
    refetchOnMount: 'always',
  })

  const { data: combos = [] } = useQuery({
    queryKey: ['admin-combos'],
    queryFn: () => apiFetch<Combo[]>('/api/admin/combos'),
    refetchOnMount: 'always',
  })

  const activeCoupons = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10)
    return coupons.filter((c) => !c.cupom_data_ate || c.cupom_data_ate >= todayIso)
  }, [coupons])

  const storeAddress = [company?.endereco, company?.numero, company?.bairro]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md bg-slate-900 text-white h-full shadow-2xl flex flex-col p-5 animate-[fadeIn_0.18s_ease-out]">
        {/* Topo do painel */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#bd1826] to-[#e87238] flex items-center justify-center shadow-lg shadow-rose-500/20">
              <Smartphone className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm leading-tight">
                Simulador Ao Vivo do Cliente
              </h3>
              <p className="text-[11px] text-slate-400">
                Testa em tempo real como seu cardápio aparece no celular
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mockup do Smartphone (compartilhado com Minha Empresa) */}
        <div className="flex-1 flex items-center justify-center overflow-hidden">
          <CatalogPhonePreview
            storeName={company?.nome || storeName}
            storeSigla={company?.sigla}
            storeLogo={company?.logo}
            storeBkg={company?.bkg}
            storeBio={company?.desc_landpage}
            storeAddress={storeAddress}
            categories={categories}
            products={products}
            addons={addons}
            groups={groups}
            combos={combos}
            coupons={activeCoupons}
            theme={serverTheme ?? DEFAULT_STOREFRONT_THEME}
            className="h-full max-h-[660px]"
          />
        </div>

        <p className="text-center text-[11px] text-slate-400 mt-3">
          Qualquer edição feita ao lado reflete instantaneamente aqui.
        </p>
      </div>
    </div>
  )
}
