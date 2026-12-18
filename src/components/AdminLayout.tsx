import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowRight,
  Bike,
  Building2,
  CalendarRange,
  Check,
  ChevronDown,
  Command,
  Contact,
  Copy,
  ExternalLink,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Sun,
  Tag,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react'
import { apiFetch, AuthUser, clearAuthSession, getStoredUser, getToken, hasPermission, setAuthSession } from '../lib/api'
import { formatBRL } from '../lib/format'

interface NavItem {
  to: string
  label: string
  sub: string
  keywords: string
  icon: typeof LayoutDashboard
  external?: boolean
  badge?: number
}

export function AdminLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const storedUser = getStoredUser()
  const { data: liveUser } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<AuthUser>('/api/auth/me'),
    enabled: Boolean(getToken()),
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
    retry: false,
  })
  const user = liveUser ?? storedUser
  useEffect(() => {
    const tk = getToken()
    if (liveUser && tk) {
      setAuthSession(tk, liveUser)
    }
  }, [liveUser])
  const isMaster = user?.role === 'master'

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem('fortal_sidebar_collapsed') === '1',
  )
  const [darkMode, setDarkMode] = useState<boolean>(
    () => localStorage.getItem('fortal_admin_theme') === 'dark',
  )
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const [cmdQuery, setCmdQuery] = useState('')
  const [copiedMenu, setCopiedMenu] = useState(false)

  const profileRef = useRef<HTMLDivElement>(null)
  const cmdInputRef = useRef<HTMLInputElement>(null)

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev
      localStorage.setItem('fortal_admin_theme', next ? 'dark' : 'light')
      return next
    })
  }

  useEffect(() => {
    document.documentElement.classList.toggle('admin-dark', darkMode)
    return () => {
      document.documentElement.classList.remove('admin-dark')
    }
  }, [darkMode])

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      localStorage.setItem('fortal_sidebar_collapsed', next ? '1' : '0')
      return next
    })
  }

  useEffect(() => {
    setMobileMenuOpen(false)
    setProfileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((v) => !v)
        setCmdQuery('')
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        toggleSidebar()
      }
      if (e.key === 'Escape') {
        setProfileOpen(false)
        setCmdOpen(false)
        setMobileMenuOpen(false)
      }
    }
    document.addEventListener('click', onDocClick)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onDocClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  useEffect(() => {
    if (cmdOpen) {
      setTimeout(() => cmdInputRef.current?.focus(), 30)
    }
  }, [cmdOpen])

  const { data: headerStats } = useQuery({
    queryKey: ['header-stats'],
    queryFn: () =>
      apiFetch<{ total_cents: number; qtd: number }>('/api/admin/header-stats'),
    enabled: !isMaster,
    refetchInterval: 30000,
  })

  const { data: companyInfo } = useQuery({
    queryKey: ['admin-company'],
    queryFn: () =>
      apiFetch<{ nome: string; logo: string | null }>('/api/admin/company'),
    enabled: !isMaster,
  })

  const storeLogoUrl = companyInfo?.logo
    ? companyInfo.logo.startsWith('http') || companyInfo.logo.startsWith('/')
      ? companyInfo.logo
      : `/uploads/${companyInfo.logo}`
    : null

  const qc = useQueryClient()

  // Controle obrigatório de Caixa do Dia (não bloqueia super-admin master)
  const [quickOpenBalance, setQuickOpenBalance] = useState('0,00')
  const [quickOpenNotes, setQuickOpenNotes] = useState('')
  const [quickOpenBusy, setQuickOpenBusy] = useState(false)
  const [quickOpenErr, setQuickOpenErr] = useState('')

  const { data: cashGateData, refetch: refetchCashGate } = useQuery<{
    open_session: { id: number; opened_at: string; opened_by: string } | null
    closed_today_session: { id: number; closed_at?: string | null; closed_by?: string } | null
    can_open_today: boolean
    user_can_manage: boolean
  }>({
    queryKey: ['admin-cash-register'],
    queryFn: () => apiFetch('/api/admin/cash-register/current'),
    enabled: !isMaster,
    refetchInterval: 30000,
  })

  const handleQuickOpenCash = async (e: React.FormEvent) => {
    e.preventDefault()
    setQuickOpenBusy(true)
    setQuickOpenErr('')
    try {
      const digits = quickOpenBalance.replace(/\D/g, '')
      await apiFetch('/api/admin/cash-register/open', {
        method: 'POST',
        body: JSON.stringify({
          opening_balance_cents: digits ? Number(digits) : 0,
          opening_notes: quickOpenNotes.trim(),
        }),
      })
      setQuickOpenBalance('0,00')
      setQuickOpenNotes('')
      await qc.invalidateQueries({ queryKey: ['admin-cash-register'] })
    } catch (err) {
      setQuickOpenErr(err instanceof Error ? err.message : 'Erro ao abrir caixa')
    } finally {
      setQuickOpenBusy(false)
    }
  }

  const handleLogout = () => {
    clearAuthSession()
    qc.clear()
    navigate('/admin/login')
  }

  const copyStorefrontLink = async () => {
    if (!user?.store_sigla) return
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/pedir/${user.store_sigla}`,
      )
      setCopiedMenu(true)
      setTimeout(() => setCopiedMenu(false), 2000)
    } catch {
      // ignore
    }
  }

  const navGroups = useMemo(() => {
    if (isMaster) {
      return [
        {
          title: 'Administração',
          items: [
            {
              to: '/admin/clientes',
              label: 'Gestão de Clientes',
              sub: 'Lojas cadastradas, planos e acessos',
              keywords: 'clientes lojas master admin',
              icon: ShieldCheck,
            },
          ] as NavItem[],
        },
      ]
    }

    return [
      {
        title: 'Operação',
        items: [
          ...(hasPermission(user, 'view_dashboard')
            ? [
                {
                  to: '/admin/dashboard',
                  label: 'Dashboard',
                  sub: 'Indicadores, faturamento e mapa de vendas',
                  keywords: 'dashboard inicio resumo kpis grafico',
                  icon: LayoutDashboard,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_orders')
            ? [
                {
                  to: '/admin/pedidos',
                  label: 'Pedidos',
                  sub: 'Fila em tempo real, cozinha e entregas',
                  keywords: 'pedidos fila cozinha atendimento',
                  icon: ShoppingBag,
                  badge: headerStats?.qtd ?? 0,
                },
                {
                  to: '/admin/balcao',
                  label: 'Pedido Balcão',
                  sub: 'Cardápio rápido com atendente e senha',
                  keywords: 'balcao caixa atendente retirada venda',
                  icon: Receipt,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_cash_register') || hasPermission(user, 'view_reports')
            ? [
                {
                  to: '/admin/caixa',
                  label: 'Fechamento de Caixa',
                  sub: 'Abertura diária, sangrias, suprimentos e conferência',
                  keywords: 'caixa fechamento abertura sangria suprimento gaveta turno',
                  icon: Wallet,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_logistics')
            ? [
                {
                  to: '/admin/logistica',
                  label: 'Logística',
                  sub: 'Corridas, motoboys e acertos',
                  keywords: 'logistica entregas motoboys acertos',
                  icon: Bike,
                },
              ]
            : []),
        ] as NavItem[],
      },
      {
        title: 'Catálogo & Cadastros',
        items: [
          ...(hasPermission(user, 'view_menu') ||
          hasPermission(user, 'edit_products') ||
          hasPermission(user, 'edit_prices')
            ? [
                {
                  to: '/admin/cardapio',
                  label: 'Cardápio',
                  sub: 'Produtos, categorias, adicionais e grupos',
                  keywords: 'produtos cardapio categorias adicionais menu',
                  icon: Package,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_coupons')
            ? [
                {
                  to: '/admin/cupons',
                  label: 'Cupons',
                  sub: 'Códigos promocionais e descontos',
                  keywords: 'cupons desconto promocao',
                  icon: Tag,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_logistics')
            ? [
                {
                  to: '/admin/entregadores',
                  label: 'Entregadores',
                  sub: 'Equipe de entrega e status',
                  keywords: 'entregadores motoboy equipe',
                  icon: Bike,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_tables')
            ? [
                {
                  to: '/admin/mesas',
                  label: 'Mesas',
                  sub: 'Placas QR Code e salão',
                  keywords: 'mesas qr code salao',
                  icon: UtensilsCrossed,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_access') || hasPermission(user, 'manage_settings')
            ? [
                {
                  to: '/admin/vendedores',
                  label: 'Atendentes',
                  sub: 'Vendedores, links e identificação no balcão',
                  keywords: 'vendedores atendentes equipe whatsapp',
                  icon: Users,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_company')
            ? [
                {
                  to: '/admin/empresa',
                  label: 'Minha Empresa',
                  sub: 'Logo, endereço, dados e acesso',
                  keywords: 'empresa loja endereco logo',
                  icon: Building2,
                },
              ]
            : []),
        ] as NavItem[],
      },
      {
        title: 'Financeiro & Relatórios',
        items: [
          ...(hasPermission(user, 'view_reports')
            ? [
                {
                  to: '/admin/relatorios/vendas',
                  label: 'Vendas',
                  sub: 'Faturamento por período e Excel',
                  keywords: 'vendas faturamento financeiro relatorio',
                  icon: CalendarRange,
                },
                {
                  to: '/admin/relatorios/ultimas-vendas',
                  label: 'Reativação',
                  sub: 'Últimas compras e campanhas WhatsApp',
                  keywords: 'ultimas vendas reativacao crm whatsapp',
                  icon: History,
                },
                {
                  to: '/admin/relatorios/clientes',
                  label: 'Clientes',
                  sub: 'Base de clientes, VIPs e endereços',
                  keywords: 'clientes base contatos vip',
                  icon: Contact,
                },
              ]
            : []),
        ] as NavItem[],
      },
      {
        title: 'Sistema',
        items: [
          ...(hasPermission(user, 'manage_access') || hasPermission(user, 'view_reports')
            ? [
                {
                  to: '/admin/acessos',
                  label: 'Acessos & Logs',
                  sub: 'Perfis de acesso, usuários e auditoria',
                  keywords: 'acessos perfis permissoes usuarios logs auditoria seguranca',
                  icon: ShieldCheck,
                },
              ]
            : []),
          ...(hasPermission(user, 'manage_settings')
            ? [
                {
                  to: '/admin/configuracoes',
                  label: 'Configurações',
                  sub: 'Horários, fretes, PIX, impressora e iFood',
                  keywords: 'configuracoes horarios frete pix impressora ifood',
                  icon: Settings,
                },
              ]
            : []),
        ] as NavItem[],
      },
    ].filter((g) => g.items.length > 0)
  }, [isMaster, headerStats?.qtd, user])

  const allCommands = useMemo(
    () => navGroups.flatMap((g) => g.items),
    [navGroups],
  )

  const filteredCommands = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase()
    if (!q) return allCommands
    return allCommands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.sub.toLowerCase().includes(q) ||
        c.keywords.includes(q),
    )
  }, [allCommands, cmdQuery])

  const currentPage = useMemo(() => {
    const match = allCommands.find(
      (item) => !item.external && location.pathname.startsWith(item.to),
    )
    return match || { label: 'Painel', sub: user?.store_name || 'Fortal Delivery' }
  }, [allCommands, location.pathname, user?.store_name])

  const initials = (user?.store_name || user?.username || 'FD')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()

  const renderSidebarLinks = (collapsed: boolean) => (
    <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {navGroups.map((group) => (
        <div key={group.title} className="space-y-1">
          {!collapsed && (
            <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {group.title}
            </div>
          )}
          {group.items.map((item) => {
            const Icon = item.icon
            if (item.external) {
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  target="_blank"
                  title={collapsed ? item.label : undefined}
                  className={`group flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'
                    } py-2.5 rounded-xl text-[13px] font-semibold text-slate-600 hover:text-slate-950 hover:bg-slate-100/80 transition`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-[18px] h-[18px] text-rose-600 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </div>
                  {!collapsed && (
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 shrink-0" />
                  )}
                </Link>
              )
            }

            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `group relative flex items-center ${collapsed ? 'justify-center px-2' : 'justify-between px-3'
                  } py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 ${isActive
                    ? 'bg-rose-50 text-rose-700 font-bold shadow-[inset_0_0_0_1px_rgba(225,29,72,0.14)]'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/80'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-[18px] h-[18px] shrink-0 transition ${isActive
                          ? 'text-rose-600'
                          : 'text-slate-400 group-hover:text-slate-700'
                          }`}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </div>
                    {!collapsed && item.badge !== undefined && item.badge > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white tabular-nums">
                        {item.badge}
                      </span>
                    )}
                    {collapsed && item.badge !== undefined && item.badge > 0 && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600 ring-2 ring-white" />
                    )}
                  </>
                )}
              </NavLink>
            )
          })}
        </div>
      ))}
    </div>
  )

  return (
    <div className="admin-shell min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white border-r border-slate-200/80 sticky top-0 h-screen transition-all duration-200 z-30 ${sidebarCollapsed ? 'w-[76px]' : 'w-[256px]'
          }`}
      >
        {/* Brand Header */}
        <div
          className={`h-16 px-4 border-b border-slate-100 flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'
            } gap-2 shrink-0`}
        >
          <Link
            to={isMaster ? '/admin/clientes' : '/admin/dashboard'}
            className="flex items-center gap-2 min-w-0"
          >
            <img
              src="/assets/img/fortaldelivery/logo_new.png"
              alt="FortalDelivery"
              className="h-9 w-9 object-contain shrink-0"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0 flex flex-col justify-center">
                <img
                  src="/assets/img/fortaldelivery/logo_color.png"
                  alt="FortalDelivery"
                  className="h-5 w-auto object-contain object-left"
                />
                <div className="text-[10px] font-semibold text-slate-400 truncate mt-0.5">
                  {user?.store_name || 'Painel Gestor'}
                </div>
              </div>
            )}
          </Link>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="Recolher menu (Ctrl+B)"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        {renderSidebarLinks(sidebarCollapsed)}

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-100 space-y-2 shrink-0">
          {sidebarCollapsed ? (
            <>
              <button
                type="button"
                onClick={toggleSidebar}
                title="Expandir menu (Ctrl+B)"
                className="w-full py-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
              <a
                href="https://braincargo.com.br"
                target="_blank"
                rel="noreferrer"
                title="Tecnologia mantida pela BrainCargo"
                className="w-full py-1.5 rounded-xl hover:bg-slate-100 flex items-center justify-center opacity-80 hover:opacity-100 transition"
              >
                <img
                  src="/assets/img/braincargo-icon.png"
                  alt="BrainCargo"
                  className="w-6 h-6 object-contain"
                />
              </a>
            </>
          ) : (
            <>
              {!isMaster && user?.store_sigla && (
                <Link
                  to={`/pedir/${user.store_sigla}`}
                  target="_blank"
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/70 transition group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                      <Store className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-800 truncate">
                        Cardápio Online
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        /pedir/{user.store_sigla}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 shrink-0" />
                </Link>
              )}

              <a
                href="https://braincargo.com.br"
                target="_blank"
                rel="noreferrer"
                title="Tecnologia mantida pela BrainCargo"
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-slate-50 transition group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center shrink-0 p-1">
                    <img
                      src="/assets/img/braincargo-icon.png"
                      alt="BrainCargo"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      Tecnologia por
                    </div>
                    <div className="text-[11px] font-extrabold text-slate-700 group-hover:text-slate-900 truncate">
                      BrainCargo
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-3 h-3 text-slate-300 group-hover:text-slate-500 shrink-0 transition" />
              </a>
            </>
          )}
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-slate-950/40 backdrop-blur-xs flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[280px] max-w-[85vw] bg-white h-full shadow-2xl flex flex-col anim-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <img
                  src="/assets/img/fortaldelivery/logo_new.png"
                  alt="FortalDelivery"
                  className="h-9 w-9 object-contain shrink-0"
                />
                <div className="min-w-0">
                  <img
                    src="/assets/img/fortaldelivery/logo_color.png"
                    alt="FortalDelivery"
                    className="h-5 w-auto object-contain object-left"
                  />
                  <div className="text-[10px] text-slate-400 truncate max-w-[150px] mt-0.5">
                    {user?.store_name || 'Painel'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks(false)}
            <div className="p-3 border-t border-slate-100">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sair da conta
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Minimalist Sticky Topbar */}
        <header className="sticky top-0 z-20 h-16 bg-white/85 backdrop-blur-xl border-b border-slate-200/75 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="lg:hidden w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center justify-center shadow-2xs cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              title={sidebarCollapsed ? 'Expandir menu (Ctrl+B)' : 'Recolher menu (Ctrl+B)'}
              className="hidden lg:flex w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 items-center justify-center shadow-2xs cursor-pointer shrink-0 transition"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-extrabold text-slate-900 leading-tight truncate">
                {currentPage.label}
              </h1>
              <p className="hidden sm:block text-[11px] text-slate-400 truncate">
                {currentPage.sub}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {!isMaster && (
              <>
                {/* Live Today Sales Pill (somente perfis com acesso ao Dashboard/Relatórios) */}
                {(hasPermission(user, 'view_dashboard') || hasPermission(user, 'view_reports')) && (
                  <Link
                    to="/admin/dashboard"
                    className="hidden xl:inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-emerald-50/80 hover:bg-emerald-50 border border-emerald-200/70 transition"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="text-[11px] font-semibold text-emerald-800">
                      Hoje:
                    </span>
                    <span className="text-xs font-extrabold text-emerald-900 tabular-nums">
                      {formatBRL(headerStats?.total_cents ?? 0)}
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700/80">
                      ({headerStats?.qtd ?? 0})
                    </span>
                  </Link>
                )}

                {/* Quick Search Trigger */}
                <button
                  type="button"
                  onClick={() => {
                    setCmdOpen(true)
                    setCmdQuery('')
                  }}
                  title="Busca rápida (Ctrl+K)"
                  className="hidden md:inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100/80 hover:bg-slate-100 border border-slate-200/70 text-slate-500 hover:text-slate-800 text-xs font-medium transition cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Buscar...</span>
                  <kbd className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-400">
                    <Command className="w-2.5 h-2.5" />K
                  </kbd>
                </button>

                {user?.store_sigla && (
                  <Link
                    to="/admin/balcao"
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs shadow-rose-600/20 transition"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    <span>Novo Balcão</span>
                  </Link>
                )}
              </>
            )}

            {/* Theme Toggle (Claro / Escuro) */}
            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
              aria-label={darkMode ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
              className="w-9 h-9 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/80 text-slate-600 hover:text-slate-900 flex items-center justify-center transition cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* User Profile Dropdown */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200/80 transition cursor-pointer"
              >
                {storeLogoUrl ? (
                  <img
                    src={storeLogoUrl}
                    alt={companyInfo?.nome || user?.store_name || 'Loja'}
                    className="w-7 h-7 rounded-lg object-cover bg-white border border-slate-200/70 shrink-0"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-600 to-orange-500 text-white text-[11px] font-extrabold flex items-center justify-center">
                    {initials}
                  </div>
                )}
                <span className="hidden sm:inline text-xs font-bold text-slate-700 max-w-[100px] truncate">
                  {user?.username || 'Loja'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${profileOpen ? 'rotate-180' : ''
                    }`}
                />
              </button>

              {profileOpen && (
                <div className="anim-fade-in absolute right-0 mt-2 w-60 bg-white rounded-2xl shadow-xl shadow-slate-900/10 border border-slate-200/80 p-1.5 z-50 space-y-0.5">
                  <div className="px-3 py-2.5 border-b border-slate-100 mb-1 flex items-center gap-2.5">
                    {storeLogoUrl ? (
                      <img
                        src={storeLogoUrl}
                        alt={companyInfo?.nome || user?.store_name || 'Loja'}
                        className="w-9 h-9 rounded-xl object-cover bg-white border border-slate-200/80 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-600 to-orange-500 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {companyInfo?.nome || user?.store_name || 'Administrador'}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        @{user?.username}
                        {user?.store_sigla ? ` · /${user.store_sigla}` : ''}
                      </div>
                    </div>
                  </div>

                  {!isMaster && (
                    <>
                      <button
                        type="button"
                        onClick={() => navigate('/admin/empresa')}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Store className="w-4 h-4 text-slate-400" />
                        Minha Empresa
                      </button>

                      {user?.store_sigla && (
                        <button
                          type="button"
                          onClick={copyStorefrontLink}
                          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          {copiedMenu ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-600" />
                              <span className="text-emerald-700">Link Copiado!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4 text-slate-400" />
                              Copiar Link do Cardápio
                            </>
                          )}
                        </button>
                      )}
                    </>
                  )}

                  <div className="pt-1 mt-1 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer transition"
                    >
                      <LogOut className="w-4 h-4" />
                      Sair do Sistema
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main
          key={location.pathname}
          className="flex-1 min-w-0 pb-20 lg:pb-6 anim-fade-in"
        >
          {(() => {
            if (isMaster) return <Outlet />
            const path = location.pathname
            const isRouteAllowed = () => {
              if (path.startsWith('/admin/caixa'))
                return hasPermission(user, 'manage_cash_register') || hasPermission(user, 'view_reports')
              if (path.startsWith('/admin/dashboard')) return hasPermission(user, 'view_dashboard')
              if (path.startsWith('/admin/pedidos') || path.startsWith('/admin/balcao'))
                return hasPermission(user, 'manage_orders')
              if (path.startsWith('/admin/logistica') || path.startsWith('/admin/entregadores'))
                return hasPermission(user, 'manage_logistics')
              if (path.startsWith('/admin/cardapio'))
                return (
                  hasPermission(user, 'view_menu') ||
                  hasPermission(user, 'edit_products') ||
                  hasPermission(user, 'edit_prices')
                )
              if (path.startsWith('/admin/cupons')) return hasPermission(user, 'manage_coupons')
              if (path.startsWith('/admin/mesas')) return hasPermission(user, 'manage_tables')
              if (path.startsWith('/admin/vendedores'))
                return hasPermission(user, 'manage_access') || hasPermission(user, 'manage_settings')
              if (path.startsWith('/admin/empresa')) return hasPermission(user, 'manage_company')
              if (path.startsWith('/admin/relatorios')) return hasPermission(user, 'view_reports')
              if (path.startsWith('/admin/acessos'))
                return hasPermission(user, 'manage_access') || hasPermission(user, 'view_reports')
              if (path.startsWith('/admin/configuracoes')) return hasPermission(user, 'manage_settings')
              return true
            }
            if (isRouteAllowed()) {
              const cashLocked =
                !isMaster &&
                Boolean(cashGateData) &&
                !cashGateData?.open_session &&
                !path.startsWith('/admin/caixa') &&
                !path.startsWith('/admin/acessos')

              const canOpenNow = Boolean(
                cashGateData?.can_open_today &&
                  (cashGateData?.user_can_manage || hasPermission(user, 'manage_cash_register')),
              )

              return (
                <>
                  <Outlet />
                  {cashLocked && (
                    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
                      <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4 border border-slate-200">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                            <Lock className="w-6 h-6" />
                          </div>
                          <div>
                            <div className="text-[10px] font-black uppercase tracking-wider text-amber-600">
                              Bloqueio Operacional Diário
                            </div>
                            <h2 className="text-base font-black text-slate-900">
                              {cashGateData?.closed_today_session
                                ? 'Caixa de hoje já foi encerrado'
                                : 'Caixa do dia ainda não foi aberto'}
                            </h2>
                          </div>
                        </div>

                        {cashGateData?.closed_today_session ? (
                          <div className="space-y-3">
                            <p className="text-xs text-slate-600 leading-relaxed">
                              O fechamento de caixa de hoje já foi concluído por{' '}
                              <b>{cashGateData.closed_today_session.closed_by || 'operador'}</b>. Por segurança, nenhuma operação pode ser realizada até a abertura do caixa no início do próximo dia.
                            </p>
                            <div className="flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => navigate('/admin/caixa')}
                                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                              >
                                Ver Comprovante de Fechamento
                              </button>
                              <button
                                type="button"
                                onClick={handleLogout}
                                className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold cursor-pointer"
                              >
                                Sair da conta
                              </button>
                            </div>
                          </div>
                        ) : canOpenNow ? (
                          <form onSubmit={handleQuickOpenCash} className="space-y-3">
                            <p className="text-xs text-slate-600 leading-relaxed">
                              É obrigatório abrir o caixa no início do dia para liberar os pedidos, mesas e operações do sistema.
                            </p>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Fundo de troco inicial (R$)
                              </label>
                              <input
                                autoFocus
                                value={quickOpenBalance}
                                onChange={(e) => {
                                  const d = e.target.value.replace(/\D/g, '')
                                  setQuickOpenBalance(
                                    d
                                      ? (Number(d) / 100).toLocaleString('pt-BR', {
                                          minimumFractionDigits: 2,
                                          maximumFractionDigits: 2,
                                        })
                                      : '',
                                  )
                                }}
                                placeholder="0,00"
                                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 text-base font-black outline-none tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-bold text-slate-700 mb-1">
                                Observação (opcional)
                              </label>
                              <input
                                value={quickOpenNotes}
                                onChange={(e) => setQuickOpenNotes(e.target.value)}
                                placeholder="Ex: Abertura do dia..."
                                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs outline-none"
                              />
                            </div>
                            {quickOpenErr && (
                              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-600">
                                {quickOpenErr}
                              </div>
                            )}
                            <button
                              type="submit"
                              disabled={quickOpenBusy}
                              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold cursor-pointer shadow-md disabled:opacity-60 transition"
                            >
                              {quickOpenBusy ? 'Abrindo caixa...' : 'Abrir Caixa e Liberar Sistema'}
                            </button>
                          </form>
                        ) : (
                          <div className="space-y-3">
                            <p className="text-xs text-slate-600 leading-relaxed">
                              Nenhuma ação no sistema pode ser feita enquanto o caixa de hoje estiver fechado. Peça ao <b>Administrador</b>, <b>Gerente</b> ou <b>Financeiro</b> para abrir o caixa do dia.
                            </p>
                            <div className="flex flex-col gap-2">
                              <button
                                type="button"
                                onClick={() => void refetchCashGate()}
                                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                              >
                                Verificar se o caixa já foi aberto
                              </button>
                              <button
                                type="button"
                                onClick={handleLogout}
                                className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-bold cursor-pointer"
                              >
                                Trocar de usuário / Sair
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )
            }
            const firstAllowed = allCommands.find((c) => !c.external)?.to
            if (path.startsWith('/admin/dashboard') && firstAllowed && firstAllowed !== path) {
              setTimeout(() => navigate(firstAllowed, { replace: true }), 0)
              return null
            }
            return (
              <div className="p-6 sm:p-10 max-w-lg mx-auto mt-10">
                <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
                  <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#bd1826] flex items-center justify-center mx-auto">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    Acesso Restrito
                  </h2>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Seu perfil (<strong>{user?.profile_name || 'Operador'}</strong>) não tem permissão para acessar esta tela.
                  </p>
                  {firstAllowed && (
                    <button
                      type="button"
                      onClick={() => navigate(firstAllowed)}
                      className="mt-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                    >
                      Ir para área liberada
                    </button>
                  )}
                </div>
              </div>
            )
          })()}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      {!isMaster && (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xl border-t border-slate-200/80 px-2 py-1.5 flex items-center justify-around">
          <NavLink
            to="/admin/pedidos"
            className={({ isActive }) =>
              `relative flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-bold transition ${isActive ? 'text-rose-600' : 'text-slate-500'
              }`
            }
          >
            <ShoppingBag className="w-5 h-5" />
            <span>Pedidos</span>
            {(headerStats?.qtd ?? 0) > 0 && (
              <span className="absolute -top-0.5 right-1 px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[9px] font-extrabold">
                {headerStats!.qtd}
              </span>
            )}
          </NavLink>

          <NavLink
            to="/admin/dashboard"
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-bold transition ${isActive ? 'text-rose-600' : 'text-slate-500'
              }`
            }
          >
            <TrendingUp className="w-5 h-5" />
            <span>Resumo</span>
          </NavLink>

          <NavLink
            to="/admin/cardapio"
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-bold transition ${isActive ? 'text-rose-600' : 'text-slate-500'
              }`
            }
          >
            <Package className="w-5 h-5" />
            <span>Cardápio</span>
          </NavLink>

          {user?.store_sigla && (
            <Link
              to="/admin/balcao"
              className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-bold text-slate-500"
            >
              <Receipt className="w-5 h-5 text-rose-600" />
              <span>Balcão</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-bold text-slate-500 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span>Mais</span>
          </button>
        </nav>
      )}

      {/* Command Palette Modal (Ctrl+K) */}
      {cmdOpen && !isMaster && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-start justify-center pt-20 p-4"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden anim-fade-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-100">
              <Search className="w-4 h-4 text-rose-600 shrink-0" />
              <input
                ref={cmdInputRef}
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredCommands[0]) {
                    const target = filteredCommands[0]
                    if (target.external) {
                      window.open(target.to, '_blank')
                    } else {
                      navigate(target.to)
                    }
                    setCmdOpen(false)
                  }
                }}
                placeholder="Ir para tela... (ex: pedidos, cardápio, vendas, pix)"
                className="flex-1 text-sm outline-none text-slate-800 placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-0.5">
              {filteredCommands.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Nenhuma tela encontrada para &ldquo;{cmdQuery}&rdquo;.
                </div>
              ) : (
                filteredCommands.map((item) => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.to}
                      type="button"
                      onClick={() => {
                        if (item.external) {
                          window.open(item.to, '_blank')
                        } else {
                          navigate(item.to)
                        }
                        setCmdOpen(false)
                      }}
                      className="group w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl hover:bg-slate-50 text-left transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 group-hover:bg-rose-50 text-slate-500 group-hover:text-rose-600 flex items-center justify-center shrink-0 transition">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {item.label}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {item.sub}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-rose-600 transition shrink-0" />
                    </button>
                  )
                })
              )}
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[10px] font-semibold text-slate-400">
              <span>Enter para abrir · Esc para fechar</span>
              <span>Ctrl+B recolhe o menu</span>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
