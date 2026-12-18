import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plug,
  RefreshCw,
  Store,
} from 'lucide-react'
import { apiFetch } from '../lib/api'

interface IfoodConfigDto {
  mode: 'centralized' | 'distributed'
  client_id: string
  has_secret: boolean
  merchant_id: string
  auto_accept: boolean
  enabled: boolean
  connected: boolean
  user_code: string | null
  verification_url: string | null
  last_poll_at: string | null
  last_error: string | null
  imported_count: number
}

interface IfoodMerchantItem {
  id: string
  name?: string
  corporateName?: string
}

interface Props {
  onNotify: (msg: string, type?: 'ok' | 'err') => void
}

export function IfoodIntegrationPanel({ onNotify }: Props) {
  const qc = useQueryClient()

  const { data: cfg, isLoading } = useQuery<IfoodConfigDto>({
    queryKey: ['ifood-config'],
    queryFn: () => apiFetch<IfoodConfigDto>('/api/admin/ifood/config'),
    refetchInterval: 15000,
  })

  const [mode, setMode] = useState<'centralized' | 'distributed'>('centralized')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [merchantId, setMerchantId] = useState('')
  const [autoAccept, setAutoAccept] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [authCode, setAuthCode] = useState('')
  const [hydrated, setHydrated] = useState(false)
  const [discoveredMerchants, setDiscoveredMerchants] = useState<IfoodMerchantItem[]>([])
  const [showClientId, setShowClientId] = useState(false)
  const [showClientSecret, setShowClientSecret] = useState(false)
  const [showMerchantId, setShowMerchantId] = useState(false)

  useEffect(() => {
    if (!cfg || hydrated) return
    setMode(cfg.mode === 'distributed' ? 'distributed' : 'centralized')
    setClientId(cfg.client_id || '')
    setMerchantId(cfg.merchant_id || '')
    setAutoAccept(Boolean(cfg.auto_accept))
    setEnabled(Boolean(cfg.enabled))
    setHydrated(true)
  }, [cfg, hydrated])

  const saveMut = useMutation({
    mutationFn: async (overrides?: Partial<{ enabled: boolean; merchant_id: string }>) =>
      apiFetch('/api/admin/ifood/config', {
        method: 'PUT',
        body: JSON.stringify({
          mode,
          client_id: clientId.trim(),
          client_secret: clientSecret.trim() || undefined,
          merchant_id: (overrides?.merchant_id ?? merchantId).trim(),
          auto_accept: autoAccept,
          enabled: overrides?.enabled ?? enabled,
        }),
      }),
    onSuccess: () => {
      setClientSecret('')
      qc.invalidateQueries({ queryKey: ['ifood-config'] })
      qc.invalidateQueries({ queryKey: ['settings'] })
      onNotify('Configurações do iFood salvas!')
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const userCodeMut = useMutation({
    mutationFn: async () => {
      // Garante que o Client ID está salvo antes de gerar o código
      await apiFetch('/api/admin/ifood/config', {
        method: 'PUT',
        body: JSON.stringify({
          mode: 'distributed',
          client_id: clientId.trim(),
          client_secret: clientSecret.trim() || undefined,
          merchant_id: merchantId.trim(),
          auto_accept: autoAccept,
          enabled,
        }),
      })
      return apiFetch<{ ok: boolean; user_code: string; verification_url: string }>(
        '/api/admin/ifood/user-code',
        { method: 'POST' },
      )
    },
    onSuccess: (res) => {
      setClientSecret('')
      qc.invalidateQueries({ queryKey: ['ifood-config'] })
      onNotify(`Código gerado: ${res.user_code}. Clique no link para autorizar no iFood!`)
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const authorizeMut = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; message: string }>('/api/admin/ifood/authorize', {
        method: 'POST',
        body: JSON.stringify({ authorization_code: authCode.trim() }),
      }),
    onSuccess: (res) => {
      setAuthCode('')
      setEnabled(true)
      qc.invalidateQueries({ queryKey: ['ifood-config'] })
      qc.invalidateQueries({ queryKey: ['settings'] })
      onNotify(res.message || 'Loja autorizada no iFood!')
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const testMut = useMutation({
    mutationFn: async () => {
      // Salva credenciais atuais primeiro antes de testar
      await apiFetch('/api/admin/ifood/config', {
        method: 'PUT',
        body: JSON.stringify({
          mode,
          client_id: clientId.trim(),
          client_secret: clientSecret.trim() || undefined,
          merchant_id: merchantId.trim(),
          auto_accept: autoAccept,
          enabled: true,
        }),
      })
      return apiFetch<{
        ok: boolean
        merchant_id: string
        merchants: IfoodMerchantItem[]
      }>('/api/admin/ifood/test', { method: 'POST' })
    },
    onSuccess: (res) => {
      setClientSecret('')
      setEnabled(true)
      const list = Array.isArray(res.merchants) ? res.merchants : []
      setDiscoveredMerchants(list)
      if (res.merchant_id) setMerchantId(res.merchant_id)
      qc.invalidateQueries({ queryKey: ['ifood-config'] })
      qc.invalidateQueries({ queryKey: ['settings'] })
      onNotify(
        list.length > 0
          ? `Conectado ao iFood! ${list.length} loja(s) encontrada(s).`
          : 'Autenticado no iFood com sucesso!',
      )
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const pollMut = useMutation({
    mutationFn: () =>
      apiFetch<{
        ok: boolean
        events_received: number
        orders_imported: number
        orders_updated: number
      }>('/api/admin/ifood/poll', { method: 'POST' }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['ifood-config'] })
      qc.invalidateQueries({ queryKey: ['orders'] })
      if (res.orders_imported > 0) {
        onNotify(`${res.orders_imported} novo(s) pedido(s) do iFood importado(s) para o painel!`)
      } else if (res.events_received > 0) {
        onNotify(`${res.events_received} evento(s) sincronizado(s) (${res.orders_updated} atualizado(s)).`)
      } else {
        onNotify('Polling concluído — nenhum pedido pendente no iFood neste momento.')
      }
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-sm font-bold text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#EA1D2C]" />
        Carregando integração iFood...
      </div>
    )
  }

  const isConnected = Boolean(cfg?.connected)

  return (
    <div className="space-y-5">
      {/* Hero Banner Oficial Temático iFood (#EA1D2C) */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#EA1D2C] via-[#D91423] to-[#9E0B16] text-white p-6 sm:p-8 shadow-xl shadow-[#EA1D2C]/20">
        <div className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-black/15 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-4 max-w-2xl">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center justify-center bg-white rounded-2xl px-4 py-2.5 shadow-lg shadow-black/15">
                <img
                  src="https://upload.wikimedia.org/wikipedia/commons/9/90/IFood_logo.svg"
                  alt="iFood"
                  className="h-8 w-auto object-contain"
                />
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 backdrop-blur-xs border border-white/20 text-[11px] font-extrabold tracking-wide">
                <Plug className="w-3.5 h-3.5" />
                API Oficial iFood Merchant v2
              </span>
            </div>

            <div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                Central de Pedidos iFood integrada ao seu caixa
              </h2>
              <p className="text-sm text-white/85 mt-1.5 leading-relaxed">
                Polling automático a cada 30 segundos, entrada direta no KDS e na impressora térmica, e sincronização de Confirmar, Preparar, Despachar e Cancelar.
              </p>
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-start lg:items-end gap-2.5">
            <div
              className={`px-4 py-3 rounded-2xl border backdrop-blur-md flex items-center gap-3 ${
                isConnected
                  ? 'bg-emerald-500/20 border-emerald-300/40 text-white'
                  : 'bg-black/25 border-white/20 text-white'
              }`}
            >
              <span
                className={`w-3 h-3 rounded-full shrink-0 ${
                  isConnected
                    ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)] animate-pulse'
                    : 'bg-amber-300'
                }`}
              />
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-white/75">
                  Status da Integração
                </div>
                <div className="text-sm font-black">
                  {isConnected ? 'Conectado & Sincronizando' : 'Aguardando Credenciais'}
                </div>
              </div>
            </div>

            {cfg && (
              <div className="text-[11px] text-white/80 font-semibold space-x-3">
                <span>Importados: <b>{cfg.imported_count}</b></span>
                {cfg.last_poll_at && <span>Último sync: <b>{cfg.last_poll_at.slice(11, 19)}</b></span>}
              </div>
            )}
          </div>
        </div>
      </section>

      {cfg?.last_error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <div className="min-w-0 break-all">
            <div className="font-extrabold">Último aviso da API iFood:</div>
            <div className="font-medium mt-0.5">{cfg.last_error}</div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Esquerda: Credenciais e Ações (7 cols) */}
        <section className="xl:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
            <div>
              <h3 className="font-extrabold text-slate-900 text-base">
                Credenciais do Aplicativo iFood
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pegue o Client ID e Client Secret em <b>developer.ifood.com.br → Meus aplicativos</b>
              </p>
            </div>

            {/* Seletor de Modo */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setMode('centralized')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  mode === 'centralized'
                    ? 'bg-[#EA1D2C] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Centralizado (C)
              </button>
              <button
                type="button"
                onClick={() => setMode('distributed')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  mode === 'distributed'
                    ? 'bg-[#EA1D2C] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Distribuído (D)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Client ID
              </label>
              <div className="relative">
                <input
                  type={showClientId ? 'text' : 'password'}
                  autoComplete="off"
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="Cole seu Client ID..."
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#EA1D2C] outline-none text-xs font-mono text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowClientId((v) => !v)}
                  title={showClientId ? 'Ocultar Client ID' : 'Mostrar Client ID'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showClientId ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Client Secret {cfg?.has_secret && <span className="text-emerald-600 normal-case">(salvo)</span>}
              </label>
              <div className="relative">
                <input
                  type={showClientSecret ? 'text' : 'password'}
                  autoComplete="off"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder={cfg?.has_secret ? '•••••••••••• (deixe vazio para manter)' : 'Cole seu Client Secret...'}
                  className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#EA1D2C] outline-none text-xs font-mono text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowClientSecret((v) => !v)}
                  title={showClientSecret ? 'Ocultar Client Secret' : 'Mostrar Client Secret'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showClientSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Merchant ID (UUID da Loja — opcional, preenchido ao testar conexão)
            </label>
            <div className="relative">
              <input
                type={showMerchantId ? 'text' : 'password'}
                autoComplete="off"
                value={merchantId}
                onChange={(e) => setMerchantId(e.target.value)}
                placeholder="Cole o Merchant ID ou clique em Testar Conexão..."
                className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#EA1D2C] outline-none text-xs font-mono text-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowMerchantId((v) => !v)}
                title={showMerchantId ? 'Ocultar Merchant ID' : 'Mostrar Merchant ID'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showMerchantId ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Fluxo Extra para Modo Distribuído (D) */}
          {mode === 'distributed' && (
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-amber-600" />
                  Autorização da Loja (App Distribuído)
                </div>
                <button
                  type="button"
                  disabled={!clientId.trim() || userCodeMut.isPending}
                  onClick={() => userCodeMut.mutate()}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-[11px] font-extrabold cursor-pointer transition"
                >
                  {userCodeMut.isPending ? 'Gerando...' : '1. Gerar Código de Vínculo'}
                </button>
              </div>

              {cfg?.user_code && (
                <div className="p-3 rounded-xl bg-white border border-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase text-slate-400">Código gerado</div>
                    <div className="text-base font-black font-mono text-slate-900 tracking-wider">
                      {cfg.user_code}
                    </div>
                  </div>
                  {cfg.verification_url && (
                    <a
                      href={cfg.verification_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-2 rounded-xl bg-[#EA1D2C] hover:bg-[#c81623] text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                    >
                      Abrir Portal iFood e Autorizar
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={authCode}
                  onChange={(e) => setAuthCode(e.target.value)}
                  placeholder="2. Cole aqui o código de autorização retornado pelo Portal iFood..."
                  className="flex-1 px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-mono outline-none focus:border-[#EA1D2C]"
                />
                <button
                  type="button"
                  disabled={!authCode.trim() || authorizeMut.isPending}
                  onClick={() => authorizeMut.mutate()}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer transition"
                >
                  {authorizeMut.isPending ? 'Autorizando...' : '2. Concluir Autorização'}
                </button>
              </div>
            </div>
          )}

          {/* Opções de Automação */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <div className="text-xs font-extrabold text-slate-900">Polling Automático (30s)</div>
                <div className="text-[11px] text-slate-500">Busca novos pedidos automaticamente</div>
              </div>
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#EA1D2C]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <div>
                <div className="text-xs font-extrabold text-slate-900">Aceite Automático</div>
                <div className="text-[11px] text-slate-500">Confirma pedidos no iFood ao chegar</div>
              </div>
              <input
                type="checkbox"
                checked={autoAccept}
                onChange={(e) => setAutoAccept(e.target.checked)}
                className="w-4 h-4 accent-[#EA1D2C]"
              />
            </label>
          </div>

          {/* Lojas descobertas no teste de conexão */}
          {discoveredMerchants.length > 0 && (
            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <div className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Lojas encontradas na sua conta iFood (clique para selecionar):
              </div>
              <div className="space-y-1.5">
                {discoveredMerchants.map((m) => {
                  const selected = merchantId.trim() === m.id
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMerchantId(m.id)
                        saveMut.mutate({ merchant_id: m.id, enabled: true })
                      }}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 transition cursor-pointer ${
                        selected
                          ? 'bg-white border-emerald-500 ring-2 ring-emerald-200'
                          : 'bg-white/80 border-emerald-200 hover:bg-white'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <Store className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 truncate">
                            {m.name || m.corporateName || 'Loja iFood'}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500 truncate">
                            {m.id.length > 8 ? `••••••••-••••-••••-${m.id.slice(-6)}` : '••••••••'}
                          </div>
                        </div>
                      </div>
                      {selected && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold inline-flex items-center gap-1 shrink-0">
                          <Check className="w-3 h-3" /> Selecionada
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Botões de Ação */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={testMut.isPending || !clientId.trim()}
                onClick={() => testMut.mutate()}
                className="px-4 py-2.5 rounded-xl bg-[#EA1D2C] hover:bg-[#c81623] disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition shadow-sm"
              >
                {testMut.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plug className="w-3.5 h-3.5" />
                )}
                Testar Conexão & Buscar Lojas
              </button>

              <button
                type="button"
                disabled={pollMut.isPending || !clientId.trim()}
                onClick={() => pollMut.mutate()}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-800 text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${pollMut.isPending ? 'animate-spin' : ''}`} />
                Buscar Pedidos Agora
              </button>
            </div>

            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => saveMut.mutate(undefined)}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition"
            >
              {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Salvar Configurações
            </button>
          </div>
        </section>

        {/* Direita: Guia Rápido de Teste Sandbox (5 cols) */}
        <aside className="xl:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-4">
          <h3 className="font-extrabold text-slate-900 text-sm uppercase tracking-wider flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#EA1D2C]" />
            Como testar no iFood Developer agora
          </h3>

          <div className="space-y-3">
            {[
              {
                step: '01',
                title: 'Pegue as chaves do App Teste (C)',
                desc: 'Em developer.ifood.com.br → Meus aplicativos → clique em "Teste (C)" (Centralizado) → aba Credenciais e copie Client ID e Client Secret.',
              },
              {
                step: '02',
                title: 'Clique em "Testar Conexão & Buscar Lojas"',
                desc: 'O sistema autentica na API oficial do iFood, encontra sua Loja de Teste automaticamente e ativa o polling de 30s.',
              },
              {
                step: '03',
                title: 'Dispare um Pedido de Teste',
                desc: 'No portal iFood, vá em "Pedidos de teste" e crie um pedido. Em até 30s (ou clicando em "Buscar Pedidos Agora"), ele cai na tela Pedidos + KDS!',
              },
              {
                step: '04',
                title: 'Teste Confirmar, Despachar e Cancelar',
                desc: 'Ao clicar em "Iniciar Preparo", "Despachar" ou "Cancelar" no FortalDelivery, o status atualiza automaticamente lá no portal do iFood.',
              },
            ].map((item) => (
              <div
                key={item.step}
                className="flex items-start gap-3.5 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-100"
              >
                <span className="w-8 h-8 rounded-xl bg-[#EA1D2C] text-white text-xs font-black flex items-center justify-center shrink-0 shadow-xs shadow-[#EA1D2C]/25">
                  {item.step}
                </span>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">{item.title}</div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}
