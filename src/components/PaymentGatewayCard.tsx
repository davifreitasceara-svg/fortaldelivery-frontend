import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Check,
  CheckCircle2,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Plug,
  ShieldCheck,
} from 'lucide-react'
import { apiFetch } from '../lib/api'

interface GatewayConfigDto {
  policy: 'mandatory' | 'optional' | 'presencial_only'
  active_provider: 'none' | 'mercadopago' | 'pagseguro'
  sandbox_mode: boolean
  accept_online_pix: boolean
  accept_online_card: boolean
  mp_public_key: string
  has_mp_token: boolean
  has_ps_token: boolean
  ps_public_key: string
  require_customer_password: boolean
}

interface Props {
  onNotify: (msg: string, type?: 'ok' | 'err') => void
}

export function PaymentGatewayCard({ onNotify }: Props) {
  const qc = useQueryClient()
  const { data: cfg } = useQuery<GatewayConfigDto>({
    queryKey: ['payment-gateway-config'],
    queryFn: () => apiFetch<GatewayConfigDto>('/api/admin/payment-gateway/config'),
  })

  const [policy, setPolicy] = useState<'mandatory' | 'optional' | 'presencial_only'>('optional')
  const [provider, setProvider] = useState<'none' | 'mercadopago' | 'pagseguro'>('none')
  const [sandboxMode, setSandboxMode] = useState(true)
  const [onlinePix, setOnlinePix] = useState(true)
  const [onlineCard, setOnlineCard] = useState(true)
  const [mpPublicKey, setMpPublicKey] = useState('')
  const [mpAccessToken, setMpAccessToken] = useState('')
  const [psToken, setPsToken] = useState('')
  const [hydrated, setHydrated] = useState(false)

  const [showMpPub, setShowMpPub] = useState(false)
  const [showMpTok, setShowMpTok] = useState(false)
  const [showPsTok, setShowPsTok] = useState(false)
  const [testedAccount, setTestedAccount] = useState<string | null>(null)

  useEffect(() => {
    if (!cfg || hydrated) return
    setPolicy(cfg.policy || 'optional')
    setProvider(cfg.active_provider || 'none')
    setSandboxMode(cfg.sandbox_mode !== false)
    setOnlinePix(cfg.accept_online_pix !== false)
    setOnlineCard(cfg.accept_online_card !== false)
    setMpPublicKey(cfg.mp_public_key || '')
    setHydrated(true)
  }, [cfg, hydrated])

  const savePayload = () => ({
    policy,
    active_provider: provider,
    sandbox_mode: sandboxMode,
    accept_online_pix: onlinePix,
    accept_online_card: onlineCard,
    mp_public_key: mpPublicKey.trim(),
    mp_access_token: mpAccessToken.trim() || undefined,
    ps_token: psToken.trim() || undefined,
  })

  const saveMut = useMutation({
    mutationFn: () =>
      apiFetch('/api/admin/payment-gateway/config', {
        method: 'PUT',
        body: JSON.stringify(savePayload()),
      }),
    onSuccess: () => {
      setMpAccessToken('')
      setPsToken('')
      qc.invalidateQueries({ queryKey: ['payment-gateway-config'] })
      onNotify('Regras de pagamento online e gateway salvas!')
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const testMut = useMutation({
    mutationFn: async () => {
      await apiFetch('/api/admin/payment-gateway/config', {
        method: 'PUT',
        body: JSON.stringify(savePayload()),
      })
      return apiFetch<{ ok: boolean; account_label?: string; message?: string }>(
        '/api/admin/payment-gateway/test',
        { method: 'POST' },
      )
    },
    onSuccess: (res) => {
      setMpAccessToken('')
      setPsToken('')
      setTestedAccount(res.account_label || 'Conectado')
      qc.invalidateQueries({ queryKey: ['payment-gateway-config'] })
      onNotify(res.message || 'Gateway validado com sucesso!')
    },
    onError: (e: Error) => {
      setTestedAccount(null)
      onNotify(e.message, 'err')
    },
  })

  return (
    <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-extrabold text-slate-900 text-base">
              Pagamento Online (Mercado Pago & PagSeguro)
            </h2>
            <p className="text-xs text-slate-500">
              Defina se o cliente é obrigado a pagar no ato do pedido e receba via PIX automático ou Cartão online
            </p>
          </div>
        </div>
        {testedAccount && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {testedAccount}
          </span>
        )}
      </div>

      {/* 1. Regra de Obrigatoriedade no Checkout */}
      <div className="space-y-2">
        <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-slate-400" />
          Regra de cobrança no cardápio online
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {(
            [
              {
                id: 'optional',
                title: '🔓 Cliente escolhe',
                desc: 'Pode pagar online agora OU na entrega / retirada',
              },
              {
                id: 'mandatory',
                title: '🔒 Obrigatório pagar agora',
                desc: 'Cliente só finaliza pagando online (PIX ou Cartão)',
              },
              {
                id: 'presencial_only',
                title: '🛵 Somente na entrega / balcão',
                desc: 'Desativa pagamento online no ato do pedido',
              },
            ] as const
          ).map((opt) => {
            const active = policy === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPolicy(opt.id)}
                className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-white text-slate-800'
                }`}
              >
                <div className="text-xs font-extrabold">{opt.title}</div>
                <div className={`text-[11px] mt-0.5 leading-snug ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                  {opt.desc}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. Escolha do Gateway */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            Provedor de Pagamento Online
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            {(
              [
                { id: 'none', label: 'Chave PIX Manual' },
                { id: 'mercadopago', label: '💙 Mercado Pago' },
                { id: 'pagseguro', label: '💚 PagSeguro / PagBank' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setProvider(p.id)
                  setTestedAccount(null)
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  provider === p.id
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {provider !== 'none' && (
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-4">
            {/* Ambiente + Meios Online */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlinePix}
                    onChange={(e) => setOnlinePix(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  ⚡ PIX Online (confirmação automática)
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlineCard}
                    onChange={(e) => setOnlineCard(e.target.checked)}
                    className="w-4 h-4 accent-sky-600"
                  />
                  <CreditCard className="w-3.5 h-3.5 text-sky-600" />
                  Cartão Online (Crédito / Débito)
                </label>
              </div>

              <div className="inline-flex rounded-lg bg-white p-0.5 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setSandboxMode(true)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold cursor-pointer ${
                    sandboxMode ? 'bg-amber-500 text-white' : 'text-slate-500'
                  }`}
                >
                  Sandbox (Testes)
                </button>
                <button
                  type="button"
                  onClick={() => setSandboxMode(false)}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-extrabold cursor-pointer ${
                    !sandboxMode ? 'bg-emerald-600 text-white' : 'text-slate-500'
                  }`}
                >
                  Produção
                </button>
              </div>
            </div>

            {provider === 'mercadopago' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                    Access Token {cfg?.has_mp_token && <span className="text-emerald-600 normal-case">(salvo)</span>}
                  </label>
                  <div className="relative">
                    <input
                      type={showMpTok ? 'text' : 'password'}
                      autoComplete="off"
                      value={mpAccessToken}
                      onChange={(e) => setMpAccessToken(e.target.value)}
                      placeholder={
                        cfg?.has_mp_token
                          ? '•••••••••••• (deixe vazio para manter)'
                          : 'APP_USR-... ou TEST-...'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMpTok((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showMpTok ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                    Public Key (opcional)
                  </label>
                  <div className="relative">
                    <input
                      type={showMpPub ? 'text' : 'password'}
                      autoComplete="off"
                      value={mpPublicKey}
                      onChange={(e) => setMpPublicKey(e.target.value)}
                      placeholder="APP_USR-... ou TEST-..."
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMpPub((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showMpPub ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {provider === 'pagseguro' && (
              <div className="space-y-1">
                <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                  Token PagSeguro / PagBank{' '}
                  {cfg?.has_ps_token && <span className="text-emerald-600 normal-case">(salvo)</span>}
                </label>
                <div className="relative">
                  <input
                    type={showPsTok ? 'text' : 'password'}
                    autoComplete="off"
                    value={psToken}
                    onChange={(e) => setPsToken(e.target.value)}
                    placeholder={
                      cfg?.has_ps_token
                        ? '•••••••••••• (deixe vazio para manter)'
                        : 'Cole o Token da conta PagBank (Sandbox ou Produção)...'
                    }
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPsTok((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPsTok ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
        {provider !== 'none' ? (
          <button
            type="button"
            disabled={testMut.isPending}
            onClick={() => testMut.mutate()}
            className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition"
          >
            {testMut.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plug className="w-3.5 h-3.5" />
            )}
            Testar Conexão {provider === 'mercadopago' ? 'Mercado Pago' : 'PagSeguro'}
          </button>
        ) : (
          <span className="text-[11px] text-slate-400 font-semibold">
            Usando Chave PIX manual (sem gateway automático).
          </span>
        )}

        <button
          type="button"
          disabled={saveMut.isPending}
          onClick={() => saveMut.mutate()}
          className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition"
        >
          {saveMut.isPending ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          Salvar Pagamento Online
        </button>
      </div>
    </section>
  )
}
