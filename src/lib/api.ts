const TOKEN_KEY = 'fortal_v2_token'
const USER_KEY = 'fortal_v2_user'

export interface AccessPermissions {
  view_dashboard: boolean
  manage_orders: boolean
  cancel_orders: boolean
  manage_tables: boolean
  manage_logistics: boolean
  view_menu: boolean
  edit_products: boolean
  edit_prices: boolean
  manage_coupons: boolean
  view_reports: boolean
  manage_company: boolean
  manage_settings: boolean
  manage_access: boolean
  manage_cash_register: boolean
}

export interface AuthUser {
  id: number
  cliente_id: number
  nome?: string
  username: string
  role: string
  profile_name?: string
  permissions?: AccessPermissions
  kds_sector?: string
  kds_category_ids?: number[]
  store_name: string
  store_sigla: string
}

export function hasPermission(
  user: AuthUser | null | undefined,
  perm: keyof AccessPermissions,
): boolean {
  if (!user) return false
  if (user.role === 'master') return true
  if (!user.permissions) return true
  return Boolean(user.permissions[perm])
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as AuthUser
  } catch {
    return null
  }
}

export function setAuthSession(token: string, user: AuthUser) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch(path, { ...options, headers })
  const data = await res.json().catch(() => ({}))

  if (!res.ok) {
    if (res.status === 401 && path.startsWith('/api/admin')) {
      clearAuthSession()
      window.location.href = '/admin/login'
    }
    throw new Error(data.error || `Erro HTTP ${res.status}`)
  }

  return data as T
}

export interface OrderItem {
  prd_id: number
  prd_cod?: number
  prd_descr: string
  prd_qtd: number
  prd_valor: number
  prd_obs?: string
  adicionais?: Array<{
    adc_id: number
    adc_descr: string
    adc_qtd: number
    adc_valor: number
  }>
}

export interface Order {
  pedido_num: number
  pedido_sequencial: number
  cliente_id: number
  user_id: number
  entregador_id: number | null
  total_cents: number
  desconto_cents: number
  frete_cents: number
  cupom: string
  meio_pagamento: string
  tipo_entrega: string
  dados_entrega: {
    endereco?: string
    numero?: string
    bairro?: string
    complemento?: string
    retirada_nome?: string
    retirada_telefone?: string
    agendado?: boolean
    agendamento_data?: string
    agendamento_hora?: string
    agendamento_label?: string
  } | null
  troco: string
  items: OrderItem[]
  status: number
  status_descr: string
  data_pedido: string
  rastreio: string
  nome_retirada: string | null
  customer_name: string
  customer_phone: string
  driver_name: string | null
}

export interface Driver {
  id: number
  nome: string
  celular: string | null
  status: string
  capacidade_bag?: number
  active_orders_count?: number
  active_items_count?: number
  rotas_hoje?: number
}

export interface Category {
  cat_id: number
  cat_descr: string
  cat_disponivel: number
  cat_prioridade: number
  show_img: number
  display_mode?: 'default' | 'carousel'
  is_combo_cat?: number
  cat_emoji?: string
  cat_img?: string
  prd_count: number
}

export interface Subcategory {
  sub_id: number
  sub_descr: string
  prd_count: number
}

export interface Product {
  prd_id: number
  prd_codigo: number
  prd_descr: string
  prd_obs: string | null
  prd_preco: number
  prd_preco_promo?: number
  prd_apartir: number
  prd_categoria: number
  prd_sub: number
  prd_adc_limit: number
  prd_adc_mult: number
  prd_img: string | null
  prd_show_img: number
  prd_disponivel: number
  ifood_id: string
  altera_peso: number
  peso_prd: number
  cat_descr: string | null
  sub_descr: string | null
  addon_ids: number[]
  group_ids: number[]
  tipo_produto?: 'padrao' | 'pizza' | 'burger' | 'sushi' | 'acai' | 'prato' | 'bebida' | string
  max_sabores?: number
  regra_preco_sabores?: 'maior' | 'media' | string
  qtd_step?: number
  qtd_min?: number
  unidade_label?: string
  exige_ponto_carne?: number
  config_json?: string
}

export interface LoyaltyConfig {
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

export interface SectorPrinter {
  id: number
  nome: string
  printer_name: string
  modo: 'completa' | 'categoria' | 'ambas'
  categoria_ids: number[]
  largura_mm: number
  vias: number
  auto_print: boolean
  ativo: boolean
}

export interface Addon {
  adc_id: number
  adc_cod: number
  adc_descr: string
  adc_detalhes: string | null
  adc_valor: number
  adc_comentario: string | null
  adc_is_ativo: number
  ifood_id: string | null
  prd_count: number
}

export interface AddonGroup {
  grp_id: number
  grp_titulo: string
  grp_identificador: string
  addon_ids: number[]
  is_qtd: number
  min_qtd: number
  prd_count: number
}

export interface StorefrontTheme {
  primary_color: string
  surface_mode: 'light' | 'dark'
  card_layout: 'list' | 'grid'
  category_style?: 'circles' | 'tabs'
  category_all_img?: string
  category_combos_img?: string
  category_all_label?: string
  category_combos_label?: string
  button_radius: 'rounded' | 'sharp' | 'pill'
  banner_enabled: boolean
  banner_text: string
  show_search: boolean
  show_address: boolean
  show_whatsapp_btn: boolean
  show_coupons: boolean
  show_featured: boolean
  featured_title: string
  featured_mode: 'auto' | 'manual'
  featured_product_ids: number[]
  // Personalização da Tela de Status do Pedido
  status_use_brand_color?: boolean
  status_accent_color?: string
  status_secondary_color?: string
  status_surface_mode?: 'light' | 'dark'
  status_header_style?: 'gradient' | 'solid' | 'minimal'
  status_show_logo?: boolean
  status_greeting?: string
  status_msg_pending?: string
  status_msg_preparing?: string
  status_msg_delivery?: string
  status_msg_finished?: string
}

export const DEFAULT_STOREFRONT_THEME: StorefrontTheme = {
  primary_color: '#bd1826',
  surface_mode: 'light',
  card_layout: 'list',
  category_style: 'circles',
  category_all_img: '',
  category_combos_img: '',
  category_all_label: '',
  category_combos_label: '',
  button_radius: 'rounded',
  banner_enabled: false,
  banner_text: '',
  show_search: true,
  show_address: true,
  show_whatsapp_btn: true,
  show_coupons: true,
  show_featured: true,
  featured_title: 'Destaques da Casa',
  featured_mode: 'auto',
  featured_product_ids: [],
  status_use_brand_color: true,
  status_accent_color: '',
  status_secondary_color: '',
  status_surface_mode: 'light',
  status_header_style: 'gradient',
  status_show_logo: true,
  status_greeting: 'Olá, {nome}!',
  status_msg_pending: '',
  status_msg_preparing: '',
  status_msg_delivery: '',
  status_msg_finished: '',
}

export interface ComboItem {
  prd_id: number
  prd_descr: string
  prd_preco: number
  prd_img: string | null
  qtd: number
}

export interface ComboGroupOption {
  prd_id: number
  nome: string
  extra_cents: number
  max_qtd?: number
}

export interface ComboGroup {
  id: string
  kind?: 'produtos' | 'bebida' | 'sorvete' | string
  titulo: string
  min_qtd: number
  max_qtd: number
  step_qtd?: number
  unit_label?: string
  fraction_mode?: boolean
  allow_repeat: boolean
  options: ComboGroupOption[]
}

export interface Combo {
  id: number
  categoria_id?: number
  nome: string
  descricao: string
  img: string
  preco_cents: number
  preco_original_cents: number
  disponivel: boolean
  prioridade: number
  combo_tipo?: string
  items: ComboItem[]
  groups?: ComboGroup[]
}

export interface StorefrontPaymentConfig {
  aceita_pix: boolean
  aceita_cartao: boolean
  aceita_dinheiro: boolean
  chave_pix: string
  nome_beneficiario: string
  enable_picpay: boolean
  picpay: string
  formas_pagamento?: Record<
    string,
    {
      habilitado?: boolean
      delivery?: boolean
      retirada?: boolean
      uber?: boolean
      momento?: 'online' | 'presencial'
    }
  >
  gateway?: {
    policy: 'mandatory' | 'optional' | 'presencial_only'
    active_provider: 'none' | 'mercadopago' | 'pagseguro'
    sandbox_mode: boolean
    accept_online_pix: boolean
    accept_online_card: boolean
    require_customer_password?: boolean
  }
}

export interface StorefrontGift {
  id: number
  nome: string
  descricao: string
  valor_minimo_cents: number
  ativo: boolean
}

export interface Storefront {
  theme?: StorefrontTheme
  loyalty?: LoyaltyConfig
  payments?: StorefrontPaymentConfig
  gifts?: StorefrontGift[]
  rating_avg?: number
  rating_count?: number
  coupons?: Array<{
    cupom_codigo: string
    percent_bps: number
    valid_until: string | null
  }>
  store: {
    id: number
    nome: string
    sigla: string
    whatsapp: string
    endereco_completo: string
    logo: string
    bkg?: string
    desc_landpage?: string
    segmento?: string | null
    tempo_balcao: string
    tempo_entrega: string
    enable_balcao: boolean
    enable_entrega: boolean
    enable_uber?: boolean
    enable_agendamento?: boolean
    pedido_minimo_valor_cents?: number
    pedido_minimo_qtd?: number
    default_fee_cents: number
    tipo_frete?: string
    taxa_fixa_cents?: number
    frete_gratis_acima_cents?: number
    distancia_max_km?: number
    cidade?: string
    estado?: string
    lat?: string
    lng?: string
  }
  is_open: boolean
  business_hours?: Array<{
    day_index: number
    day_name: string
    enabled: boolean
    open: string
    close: string
    is_today: boolean
  }>
  next_open_label?: string | null
  today_hours_label?: string
  sellers?: Array<{
    vend_id: number
    vend_nome: string
  }>
  neighborhoods: Array<{
    bairro_id: number
    bairro: string
    valor_cents: number
  }>
  km_ranges?: Array<{
    km_min: number
    km_max: number
    valor_cents: number
    gratis_acima_cents: number
  }>
  areas?: Array<{
    id: number
    nome: string
    tipo?: string
    coordenadas?: string | null
    valor_cents: number
    raio: number
  }>
  categories: Array<{
    cat_id: number
    cat_descr: string
    cat_prioridade: number
    show_img?: number
    display_mode?: 'default' | 'carousel'
    is_combo_cat?: number
    cat_emoji?: string
    cat_img?: string
  }>
  products: Array<{
    prd_id: number
    prd_codigo: number
    prd_descr: string
    prd_obs: string
    prd_preco: number
    prd_preco_promo?: number
    prd_apartir?: number
    prd_categoria: number
    prd_img: string
    tipo_produto?: string
    max_sabores?: number
    regra_preco_sabores?: string
    qtd_step?: number
    qtd_min?: number
    unidade_label?: string
    exige_ponto_carne?: number
    config_json?: string
    addons: Array<{
      adc_id: number
      adc_descr: string
      adc_valor: number
    }>
    groups?: Array<{
      grp_id: number
      grp_titulo: string
      is_qtd: number
      min_qtd: number
      addons: Array<{
        adc_id: number
        adc_descr: string
        adc_valor: number
      }>
    }>
  }>
  combos?: Combo[]
}

export interface TrackOrderData {
  pedido_num: number
  pedido_sequencial: number
  rastreio: string
  status: number
  status_descr: string
  store_name: string
  store_logo?: string
  store_whatsapp: string
  pix_key?: string
  pix_beneficiario?: string
  picpay_link?: string
  gateway_provider?: string
  online_payment?: {
    provider: string
    method: string
    external_id: string
    status: string
    amount_cents: number
    qr_code?: string | null
    qr_code_base64?: string | null
    checkout_url?: string | null
  } | null
  customer_name: string
  tipo_entrega: string
  meio_pagamento: string
  total_cents: number
  frete_cents: number
  desconto_cents: number
  dados_entrega: {
    endereco?: string
    numero?: string
    bairro?: string
    complemento?: string
    retirada_nome?: string
    retirada_telefone?: string
    agendado?: boolean
    agendamento_data?: string
    agendamento_hora?: string
    agendamento_label?: string
  } | null
  items: OrderItem[]
  data_pedido: string
  driver_name?: string
  driver_vehicle?: string
  driver_plate?: string
  events: Array<{
    status: number
    status_descr: string
    data_evento: string
  }>
  theme?: StorefrontTheme
}
