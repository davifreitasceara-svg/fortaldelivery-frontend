import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FileClock,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { AccessPermissions, apiFetch, Category, getStoredUser, hasPermission } from '../lib/api'

interface AccessProfileDto {
  id: number
  nome: string
  descricao: string
  is_system: boolean
  permissions: AccessPermissions
  users_count: number
}

interface StoreUserDto {
  id: number
  nome: string
  username: string
  role: string
  profile_id: number | null
  profile_name: string
  ativo: number
  kds_sector?: string
  kds_category_ids?: number[]
}

interface AuditLogDto {
  id: number
  user_id: number
  username: string
  user_role: string
  module: string
  action: string
  entity_id: string
  entity_name: string
  details: string
  created_at: string
}

const DEFAULT_PERMS: AccessPermissions = {
  view_dashboard: false,
  manage_orders: true,
  cancel_orders: false,
  manage_tables: true,
  manage_logistics: false,
  view_menu: true,
  edit_products: false,
  edit_prices: false,
  manage_coupons: false,
  view_reports: false,
  manage_company: false,
  manage_settings: false,
  manage_access: false,
  manage_cash_register: false,
}

const PERM_GROUPS: Array<{
  title: string
  items: Array<{ key: keyof AccessPermissions; label: string; desc: string }>
}> = [
  {
    title: 'Operação & Atendimento',
    items: [
      { key: 'view_dashboard', label: 'Ver Dashboard', desc: 'Indicadores e faturamento do dia' },
      { key: 'manage_orders', label: 'Gerenciar Pedidos', desc: 'Aceitar, preparar, despachar e concluir pedidos' },
      { key: 'cancel_orders', label: 'Cancelar Pedidos', desc: 'Autorizado a cancelar pedidos em andamento' },
      { key: 'manage_tables', label: 'Mesas & Comandas', desc: 'Abrir, lançar rodadas e fechar mesas' },
      { key: 'manage_logistics', label: 'Logística & Entregadores', desc: 'Despacho, rotas e motoboys' },
    ],
  },
  {
    title: 'Cardápio, Preços & Descontos',
    items: [
      { key: 'view_menu', label: 'Visualizar Cardápio', desc: 'Ver produtos, categorias e combos' },
      { key: 'edit_products', label: 'Criar / Editar Produtos', desc: 'Cadastrar, pausar ou editar itens e combos' },
      { key: 'edit_prices', label: 'Alterar Preços', desc: 'Mudar valores de produtos, promoções e combos' },
      { key: 'manage_coupons', label: 'Cupons & Descontos', desc: 'Criar, editar ou excluir cupons de desconto' },
    ],
  },
  {
    title: 'Gestão, Relatórios & Sistema',
    items: [
      { key: 'view_reports', label: 'Ver Relatórios', desc: 'Vendas, clientes e histórico financeiro' },
      { key: 'manage_company', label: 'Minha Empresa & Vitrine', desc: 'Editar logo, endereço e aparência da loja' },
      { key: 'manage_settings', label: 'Configurações & Impressoras', desc: 'Horários, fretes, PIX e impressoras' },
      { key: 'manage_access', label: 'Perfis de Acesso & Logs', desc: 'Criar usuários, perfis e ver auditoria' },
      { key: 'manage_cash_register', label: 'Abrir e Fechar Caixa', desc: 'Autorizado a abrir o caixa no início do dia, lançar sangrias/suprimentos e fechar o turno' },
    ],
  },
]

const MODULE_LABELS: Record<string, string> = {
  produtos: 'Produtos',
  combos: 'Combos',
  cupons: 'Cupons',
  pedidos: 'Pedidos',
  acessos: 'Acessos',
  configuracoes: 'Configurações',
  empresa: 'Empresa',
}

const ACTION_BADGE: Record<string, { label: string; cls: string }> = {
  criar: { label: 'Criou', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  editar: { label: 'Editou', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  alterar_preco: { label: 'Alterou Preço', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  excluir: { label: 'Excluiu', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  cancelar: { label: 'Cancelou', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  login: { label: 'Login', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
}

export function AccessControlPage() {
  const qc = useQueryClient()
  const currentUser = getStoredUser()
  const canManageAccess = hasPermission(currentUser, 'manage_access')
  const [tab, setTab] = useState<'users' | 'profiles' | 'logs'>(
    canManageAccess ? 'users' : 'logs',
  )
  const [toast, setToast] = useState<{ msg: string; type: 'ok' | 'err' } | null>(null)

  const notify = (msg: string, type: 'ok' | 'err' = 'ok') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 3500)
  }

  // Queries
  const { data: profiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['access-profiles'],
    queryFn: () => apiFetch<AccessProfileDto[]>('/api/admin/access/profiles'),
    enabled: canManageAccess,
  })

  const { data: users = [], isLoading: loadingUsers } = useQuery({
    queryKey: ['access-users'],
    queryFn: () => apiFetch<StoreUserDto[]>('/api/admin/access/users'),
    enabled: canManageAccess,
  })

  const { data: categories = [] } = useQuery({
    queryKey: ['access-kds-categories'],
    queryFn: () => apiFetch<Category[]>('/api/admin/categories'),
    enabled: canManageAccess,
  })

  const [logModule, setLogModule] = useState('all')
  const [logSearch, setLogSearch] = useState('')
  const {
    data: logs = [],
    isLoading: loadingLogs,
    refetch: refetchLogs,
  } = useQuery({
    queryKey: ['audit-logs', logModule, logSearch],
    queryFn: () => {
      const qs = new URLSearchParams({ limit: '200' })
      if (logModule !== 'all') qs.set('module', logModule)
      if (logSearch.trim()) qs.set('q', logSearch.trim())
      return apiFetch<AuditLogDto[]>(`/api/admin/audit-logs?${qs.toString()}`)
    },
    enabled: tab === 'logs',
  })

  // User modal state
  const [userModalOpen, setUserModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<StoreUserDto | null>(null)
  const [uNome, setUNome] = useState('')
  const [uUsername, setUUsername] = useState('')
  const [uPassword, setUPassword] = useState('')
  const [showUPassword, setShowUPassword] = useState(true)
  const [uProfileId, setUProfileId] = useState<number | ''>('')
  const [uAtivo, setUAtivo] = useState(1)
  const [uKdsSector, setUKdsSector] = useState<string>('')
  const [uKdsCatIds, setUKdsCatIds] = useState<number[]>([])

  const openNewUser = () => {
    setEditingUser(null)
    setUNome('')
    setUUsername('')
    setUPassword('')
    const sellerProfile = profiles.find((p) => p.nome.toLowerCase().includes('vendedor'))
    setUProfileId(sellerProfile ? sellerProfile.id : '')
    setUAtivo(1)
    setUKdsSector('')
    setUKdsCatIds([])
    setUserModalOpen(true)
  }

  const openEditUser = (u: StoreUserDto) => {
    setEditingUser(u)
    setUNome(u.nome)
    setUUsername(u.username)
    setUPassword('')
    setUProfileId(u.profile_id ?? '')
    setUAtivo(u.ativo)
    setUKdsSector(u.kds_sector || '')
    setUKdsCatIds(u.kds_category_ids || [])
    setUserModalOpen(true)
  }

  const saveUserMut = useMutation({
    mutationFn: () => {
      if (editingUser) {
        return apiFetch(`/api/admin/access/users/${editingUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            nome: uNome.trim(),
            username: uUsername.trim(),
            password: uPassword.trim() || null,
            profile_id: uProfileId === '' ? null : Number(uProfileId),
            ativo: uAtivo,
            kds_sector: uKdsSector,
            kds_category_ids: uKdsSector === 'categorias' ? uKdsCatIds : [],
          }),
        })
      }
      return apiFetch('/api/admin/access/users', {
        method: 'POST',
        body: JSON.stringify({
          nome: uNome.trim(),
          username: uUsername.trim(),
          password: uPassword.trim(),
          profile_id: uProfileId === '' ? null : Number(uProfileId),
          kds_sector: uKdsSector,
          kds_category_ids: uKdsSector === 'categorias' ? uKdsCatIds : [],
        }),
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['access-users'] })
      qc.invalidateQueries({ queryKey: ['access-profiles'] })
      qc.invalidateQueries({ queryKey: ['audit-logs'] })
      setUserModalOpen(false)
      notify(editingUser ? 'Usuário atualizado com sucesso!' : 'Usuário criado com sucesso!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const deleteUserMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/access/users/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['access-users'] })
      qc.invalidateQueries({ queryKey: ['access-profiles'] })
      qc.invalidateQueries({ queryKey: ['audit-logs'] })
      notify('Usuário removido!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  // Profile modal state
  const [profileModalOpen, setProfileModalOpen] = useState(false)
  const [editingProfile, setEditingProfile] = useState<AccessProfileDto | null>(null)
  const [pNome, setPNome] = useState('')
  const [pDesc, setPDesc] = useState('')
  const [pPerms, setPPerms] = useState<AccessPermissions>(DEFAULT_PERMS)

  const openNewProfile = () => {
    setEditingProfile(null)
    setPNome('')
    setPDesc('')
    setPPerms({ ...DEFAULT_PERMS })
    setProfileModalOpen(true)
  }

  const openEditProfile = (p: AccessProfileDto) => {
    setEditingProfile(p)
    setPNome(p.nome)
    setPDesc(p.descricao)
    setPPerms({ ...DEFAULT_PERMS, ...p.permissions })
    setProfileModalOpen(true)
  }

  const saveProfileMut = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({
        nome: pNome.trim(),
        descricao: pDesc.trim(),
        permissions: pPerms,
      })
      return editingProfile
        ? apiFetch(`/api/admin/access/profiles/${editingProfile.id}`, { method: 'PUT', body })
        : apiFetch('/api/admin/access/profiles', { method: 'POST', body })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['access-profiles'] })
      qc.invalidateQueries({ queryKey: ['access-users'] })
      qc.invalidateQueries({ queryKey: ['audit-logs'] })
      setProfileModalOpen(false)
      notify(editingProfile ? 'Perfil atualizado!' : 'Perfil de acesso criado!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const deleteProfileMut = useMutation({
    mutationFn: (id: number) =>
      apiFetch(`/api/admin/access/profiles/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['access-profiles'] })
      qc.invalidateQueries({ queryKey: ['audit-logs'] })
      notify('Perfil excluído!')
    },
    onError: (e: Error) => notify(e.message, 'err'),
  })

  const countEnabledPerms = (perms: AccessPermissions) =>
    Object.values(perms).filter(Boolean).length

  return (
    <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto space-y-5">
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2 px-4 py-3 rounded-2xl shadow-xl text-xs font-bold text-white border ${
            toast.type === 'ok'
              ? 'bg-slate-900 border-slate-700'
              : 'bg-rose-600 border-rose-500'
          }`}
        >
          <Check className="w-4 h-4 text-emerald-400" />
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#bd1826]" />
            Perfis de Acesso & Auditoria
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Defina o que cada colaborador pode acessar ou alterar (preços, descontos, pedidos) e acompanhe o registro completo de ações.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-slate-200/70 p-1 border border-slate-200">
          {(
            [
              ...(canManageAccess
                ? [
                    { id: 'users' as const, label: 'Usuários', icon: Users, count: users.length },
                    { id: 'profiles' as const, label: 'Perfis de Acesso', icon: Shield, count: profiles.length },
                  ]
                : []),
              { id: 'logs' as const, label: 'Registro de Logs', icon: FileClock },
            ]
          ).map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#bd1826]' : 'text-slate-400'}`} />
                <span>{t.label}</span>
                {'count' in t && (
                  <span
                    className={`px-1.5 py-0.2 rounded-md text-[10px] tabular-nums ${
                      active ? 'bg-slate-900 text-white' : 'bg-slate-300/60 text-slate-600'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* ================= TAB 1: USUÁRIOS DA LOJA ================= */}
      {tab === 'users' && (
        <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-sm text-slate-900">Usuários com Login no Painel</h2>
              <p className="text-xs text-slate-500">
                Cada pessoa entra com seu próprio login e senha. Tudo o que ela alterar fica registrado com nome e hora nos logs.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewUser}
              className="px-4 py-2.5 rounded-xl bg-[#bd1826] hover:bg-[#9f121f] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Novo Usuário
            </button>
          </div>

          {loadingUsers ? (
            <div className="py-12 text-center text-xs text-slate-400">Carregando usuários...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {users.map((u) => (
                <div
                  key={u.id}
                  className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 transition ${
                    u.ativo
                      ? 'bg-white border-slate-200'
                      : 'bg-slate-50 border-slate-200/70 opacity-65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-rose-50 border border-rose-200/70 text-[#bd1826] text-xs font-extrabold flex items-center justify-center shrink-0">
                        {(u.nome || u.username).charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-slate-900 truncate">
                          {u.nome}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate">
                          @{u.username}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        u.ativo
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {u.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
                        <Shield className="w-3 h-3 text-[#bd1826]" />
                        {u.profile_name}
                      </span>
                      {u.kds_sector && (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-extrabold">
                          📺{' '}
                          {u.kds_sector === 'cozinha'
                            ? 'Setor: Cozinha'
                            : u.kds_sector === 'bebidas'
                              ? 'Setor: Bebidas'
                              : `Setor: ${(u.kds_category_ids || []).length} cat.`}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditUser(u)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remover o usuário "${u.nome}"?`)) {
                            deleteUserMut.mutate(u.id)
                          }
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                        title="Remover usuário"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ================= TAB 2: PERFIS DE ACESSO ================= */}
      {tab === 'profiles' && (
        <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-sm text-slate-900">Perfis & Permissões</h2>
              <p className="text-xs text-slate-500">
                Personalize cada perfil escolhendo exatamente o que pode ou não ser feito (ex.: Vendedor sem permissão de alterar preços ou dar descontos).
              </p>
            </div>
            <button
              type="button"
              onClick={openNewProfile}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Novo Perfil
            </button>
          </div>

          {loadingProfiles ? (
            <div className="py-12 text-center text-xs text-slate-400">Carregando perfis...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profiles.map((p) => {
                const enabledCount = countEnabledPerms(p.permissions)
                const totalPerms = Object.keys(DEFAULT_PERMS).length
                return (
                  <div
                    key={p.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                            <span>{p.nome}</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {p.users_count} usuário(s)
                            </span>
                          </div>
                          {p.descricao && (
                            <p className="text-xs text-slate-500 mt-0.5">{p.descricao}</p>
                          )}
                        </div>
                        <span className="text-[11px] font-extrabold text-[#bd1826] bg-rose-50 border border-rose-200/70 px-2 py-0.5 rounded-lg shrink-0">
                          {enabledCount}/{totalPerms}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {PERM_GROUPS.flatMap((g) => g.items).map((item) => {
                          const ok = Boolean(p.permissions[item.key])
                          return (
                            <span
                              key={item.key}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                                ok
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                  : 'bg-slate-50 text-slate-400 border-slate-200/60 line-through'
                              }`}
                            >
                              {item.label}
                            </span>
                          )
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => openEditProfile(p)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar Permissões
                      </button>
                      {!p.is_system && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Excluir o perfil "${p.nome}"?`)) {
                              deleteProfileMut.mutate(p.id)
                            }
                          }}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          title="Excluir perfil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* ================= TAB 3: REGISTRO DE LOGS ================= */}
      {tab === 'logs' && (
        <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Buscar por usuário, produto, cupom..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-xs font-medium outline-none focus:border-[#bd1826]"
                />
              </div>
              <div className="inline-flex flex-wrap gap-1">
                {[
                  { id: 'all', label: 'Todos' },
                  { id: 'produtos', label: 'Produtos' },
                  { id: 'combos', label: 'Combos' },
                  { id: 'cupons', label: 'Cupons' },
                  { id: 'acessos', label: 'Acessos' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLogModule(m.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      logModule === m.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => refetchLogs()}
              className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Atualizar
            </button>
          </div>

          {loadingLogs ? (
            <div className="py-12 text-center text-xs text-slate-400">Carregando registros...</div>
          ) : logs.length === 0 ? (
            <div className="py-14 text-center space-y-1">
              <FileClock className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-700">Nenhum registro encontrado</div>
              <p className="text-xs text-slate-400">
                Alterações em produtos, preços, combos, cupons e acessos aparecem aqui automaticamente.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/80">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Quem fez</th>
                    <th className="px-4 py-3">Módulo</th>
                    <th className="px-4 py-3">Ação</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Detalhes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {logs.map((l) => {
                    const badge = ACTION_BADGE[l.action] || {
                      label: l.action,
                      cls: 'bg-slate-100 text-slate-700 border-slate-200',
                    }
                    return (
                      <tr key={l.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400" />
                            {l.created_at}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-900">@{l.username}</div>
                          <div className="text-[10px] text-slate-500">{l.user_role}</div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-bold text-slate-700">
                          {MODULE_LABELS[l.module] || l.module}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-800 max-w-[200px] truncate">
                          {l.entity_name || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{l.details}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* ================= MODAL: USUÁRIO ================= */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-slate-900">
                {editingUser ? 'Editar Usuário' : 'Novo Usuário da Loja'}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                  Nome Completo *
                </label>
                <input
                  value={uNome}
                  onChange={(e) => setUNome(e.target.value)}
                  placeholder="Ex: Maria Souza"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#bd1826]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                  Login de Acesso *
                </label>
                <input
                  value={uUsername}
                  onChange={(e) => setUUsername(e.target.value)}
                  placeholder="Ex: maria.caixa"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono outline-none focus:border-[#bd1826]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                  {editingUser ? 'Nova Senha (deixe vazio para manter)' : 'Senha *'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showUPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={uPassword}
                    onChange={(e) => setUPassword(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#bd1826]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUPassword((v) => !v)}
                    title={showUPassword ? 'Ocultar senha' : 'Exibir senha'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showUPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                  Perfil de Acesso *
                </label>
                <select
                  value={uProfileId}
                  onChange={(e) =>
                    setUProfileId(e.target.value === '' ? '' : Number(e.target.value))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold outline-none focus:border-[#bd1826]"
                >
                  <option value="">Administrador (Acesso Total)</option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                  Setor de Produção / Tablet KDS (Opcional)
                </label>
                <select
                  value={uKdsSector}
                  onChange={(e) => setUKdsSector(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold outline-none focus:border-[#bd1826]"
                >
                  <option value="">Todos os setores (visão completa)</option>
                  <option value="cozinha">🍳 Cozinha / Preparo (só comidas, sem bebidas)</option>
                  <option value="bebidas">🍹 Bar / Bebidas (só bebidas, inclusive de combos)</option>
                  <option value="categorias">🎯 Categorias específicas (ex.: só Pizzas)</option>
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Ideal para tablets na cozinha/bar: o usuário já abre no modo KDS vendo somente os itens do seu setor.
                </p>
              </div>
              {uKdsSector === 'categorias' && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    Escolha as categorias deste setor:
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {categories.map((cat) => {
                      const active = uKdsCatIds.includes(cat.cat_id)
                      return (
                        <button
                          key={cat.cat_id}
                          type="button"
                          onClick={() =>
                            setUKdsCatIds((prev) =>
                              prev.includes(cat.cat_id)
                                ? prev.filter((id) => id !== cat.cat_id)
                                : [...prev, cat.cat_id],
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                            active
                              ? 'bg-[#bd1826] text-white border-[#bd1826]'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {cat.cat_descr}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
              {editingUser && (
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={uAtivo === 1}
                    onChange={(e) => setUAtivo(e.target.checked ? 1 : 0)}
                    className="w-4 h-4 accent-[#bd1826]"
                  />
                  Usuário ativo (pode fazer login)
                </label>
              )}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saveUserMut.isPending}
                onClick={() => saveUserMut.mutate()}
                className="px-4 py-2 rounded-xl bg-[#bd1826] hover:bg-[#9f121f] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {saveUserMut.isPending ? 'Salvando...' : 'Salvar Usuário'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: PERFIL DE ACESSO ================= */}
      {profileModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h3 className="font-extrabold text-sm text-slate-900">
                {editingProfile ? `Editar Perfil: ${editingProfile.nome}` : 'Novo Perfil de Acesso'}
              </h3>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Nome do Perfil *
                  </label>
                  <input
                    value={pNome}
                    onChange={(e) => setPNome(e.target.value)}
                    placeholder="Ex: Vendedor, Caixa, Supervisor"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold outline-none focus:border-[#bd1826]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">
                    Descrição
                  </label>
                  <input
                    value={pDesc}
                    onChange={(e) => setPDesc(e.target.value)}
                    placeholder="Breve resumo do que este perfil faz"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-[#bd1826]"
                  />
                </div>
              </div>

              {PERM_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    {group.title}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {group.items.map((item) => {
                      const checked = Boolean(pPerms[item.key])
                      return (
                        <label
                          key={item.key}
                          className={`p-3 rounded-xl border flex items-start justify-between gap-2 cursor-pointer transition ${
                            checked
                              ? 'bg-emerald-50/60 border-emerald-300'
                              : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100/70'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-extrabold text-slate-900">
                              {item.label}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setPPerms((prev) => ({ ...prev, [item.key]: e.target.checked }))
                            }
                            className="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
                          />
                        </label>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saveProfileMut.isPending}
                onClick={() => saveProfileMut.mutate()}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {saveProfileMut.isPending ? 'Salvando...' : 'Salvar Perfil'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
