import { FormEvent, useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  MessageCircle,
  QrCode,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
} from 'lucide-react'
import { apiFetch } from '../lib/api'

interface ChatbotLogDto {
  id: number
  direction: string
  phone: string
  message: string
  status: string
  created_at: string
}

interface ChatbotConfigDto {
  cliente_id: number
  store_whatsapp: string
  enabled: boolean
  provider: 'evolution' | 'zapi' | 'meta_cloud'
  api_url: string
  instance_name: string
  has_api_token: boolean
  has_client_token: boolean
  public_base_url: string
  auto_reply_enabled: boolean
  notify_on_placed: boolean
  notify_on_prep: boolean
  notify_on_delivery: boolean
  notify_on_finished: boolean
  notify_on_canceled: boolean
  welcome_cooldown_minutes: number
  ai_enabled: boolean
  ai_provider: 'gemini' | 'groq' | 'openai'
  ai_model: string
  has_ai_api_key: boolean
  ai_instructions: string
  welcome_message: string
  closed_message: string
  msg_placed: string
  msg_prep: string
  msg_delivery: string
  msg_ready_pickup: string
  msg_finished: string
  msg_canceled: string
  webhook_path: string
  logs: ChatbotLogDto[]
}

interface Props {
  onNotify: (msg: string, type?: 'ok' | 'err') => void
}

export function ChatbotPanel({ onNotify }: Props) {
  const qc = useQueryClient()
  const { data: cfg, isLoading } = useQuery<ChatbotConfigDto>({
    queryKey: ['chatbot-config'],
    queryFn: () => apiFetch<ChatbotConfigDto>('/api/admin/chatbot/config'),
  })

  const [storeWhatsapp, setStoreWhatsapp] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [provider, setProvider] = useState<'evolution' | 'zapi' | 'meta_cloud'>('evolution')
  const [apiUrl, setApiUrl] = useState('')
  const [instanceName, setInstanceName] = useState('')
  const [apiToken, setApiToken] = useState('')
  const [clientToken, setClientToken] = useState('')
  const [publicBaseUrl, setPublicBaseUrl] = useState('http://localhost:5173')
  const [autoReply, setAutoReply] = useState(true)
  const [notifyPlaced, setNotifyPlaced] = useState(true)
  const [notifyPrep, setNotifyPrep] = useState(true)
  const [notifyDelivery, setNotifyDelivery] = useState(true)
  const [notifyFinished, setNotifyFinished] = useState(true)
  const [notifyCanceled, setNotifyCanceled] = useState(true)
  const [welcomeCooldown, setWelcomeCooldown] = useState(240)
  const [aiEnabled, setAiEnabled] = useState(false)
  const [aiProvider, setAiProvider] = useState<'gemini' | 'groq' | 'openai'>('gemini')
  const [aiModel, setAiModel] = useState('gemini-2.5-flash')
  const [aiApiKey, setAiApiKey] = useState('')
  const [showAiKey, setShowAiKey] = useState(false)
  const [aiInstructions, setAiInstructions] = useState('')
  const [welcomeMsg, setWelcomeMsg] = useState('')
  const [closedMsg, setClosedMsg] = useState('')
  const [msgPlaced, setMsgPlaced] = useState('')
  const [msgPrep, setMsgPrep] = useState('')
  const [msgDelivery, setMsgDelivery] = useState('')
  const [msgReadyPickup, setMsgReadyPickup] = useState('')
  const [msgFinished, setMsgFinished] = useState('')
  const [msgCanceled, setMsgCanceled] = useState('')
  const [msgTab, setMsgTab] = useState<'atendimento' | 'status'>('status')
  const [hydrated, setHydrated] = useState(false)

  const [showTok, setShowTok] = useState(false)
  const [showCTok, setShowCTok] = useState(false)
  const [copiedWebhook, setCopiedWebhook] = useState(false)
  const [showAdvancedApi, setShowAdvancedApi] = useState(false)
  const [qrCodeBase64, setQrCodeBase64] = useState<string | null>(null)
  const [waConnectedOverride, setWaConnectedOverride] = useState<boolean | null>(null)

  const { data: waStatus, isLoading: isLoadingWaStatus, refetch: refetchWaStatus } = useQuery<{
    connected: boolean
    state: string
  }>({
    queryKey: ['chatbot-wa-status'],
    queryFn: () => apiFetch('/api/admin/chatbot/status'),
    refetchOnMount: 'always',
    staleTime: 0,
    refetchInterval: qrCodeBase64 ? 4000 : 15000,
  })

  const waConnected = waStatus ? Boolean(waStatus.connected) : Boolean(waConnectedOverride)

  useEffect(() => {
    if (waStatus?.connected) {
      setWaConnectedOverride(true)
      setQrCodeBase64(null)
    } else if (waStatus && !waStatus.connected) {
      setWaConnectedOverride(false)
    }
  }, [waStatus])

  const qrMut = useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; connected: boolean; qrcode_base64: string | null }>(
        '/api/admin/chatbot/qrcode',
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      if (res.connected) {
        setWaConnectedOverride(true)
        setQrCodeBase64(null)
        qc.invalidateQueries({ queryKey: ['chatbot-wa-status'] })
        onNotify('Seu WhatsApp já está conectado e pronto para enviar mensagens!')
      } else if (res.qrcode_base64) {
        setQrCodeBase64(res.qrcode_base64)
        onNotify('Escaneie o QR Code abaixo no WhatsApp do seu celular!')
      } else {
        onNotify('Não foi possível gerar o QR Code agora. Tente novamente em 3 segundos.', 'err')
      }
      qc.invalidateQueries({ queryKey: ['chatbot-config'] })
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  // Teste real de envio
  const [testPhone, setTestPhone] = useState('')

  // Simulador ao vivo
  const [simInput, setSimInput] = useState('')
  const [simMessages, setSimMessages] = useState<Array<{ from: 'user' | 'bot'; text: string }>>([
    {
      from: 'bot',
      text: 'Olá! Teste o robô aqui mesmo: digite "Oi", "1" (cardápio), "2" (como está meu pedido), "3" (horário/endereço) ou "4" (falar com atendente).',
    },
  ])

  useEffect(() => {
    if (!cfg || hydrated) return
    setStoreWhatsapp(cfg.store_whatsapp || '')
    setEnabled(cfg.enabled)
    setProvider(cfg.provider || 'evolution')
    setApiUrl(cfg.api_url || '')
    setInstanceName(cfg.instance_name || '')
    setPublicBaseUrl(cfg.public_base_url || window.location.origin)
    setAutoReply(cfg.auto_reply_enabled)
    setNotifyPlaced(cfg.notify_on_placed)
    setNotifyPrep(cfg.notify_on_prep)
    setNotifyDelivery(cfg.notify_on_delivery)
    setNotifyFinished(cfg.notify_on_finished)
    setNotifyCanceled(cfg.notify_on_canceled)
    setWelcomeCooldown(cfg.welcome_cooldown_minutes ?? 240)
    setAiEnabled(Boolean(cfg.ai_enabled))
    setAiProvider((cfg.ai_provider as 'gemini' | 'groq' | 'openai') || 'gemini')
    setAiModel(cfg.ai_model || 'gemini-2.5-flash')
    setAiInstructions(cfg.ai_instructions || '')
    setWelcomeMsg(cfg.welcome_message || '')
    setClosedMsg(cfg.closed_message || '')
    setMsgPlaced(cfg.msg_placed || '')
    setMsgPrep(cfg.msg_prep || '')
    setMsgDelivery(cfg.msg_delivery || '')
    setMsgReadyPickup(cfg.msg_ready_pickup || '')
    setMsgFinished(cfg.msg_finished || '')
    setMsgCanceled(cfg.msg_canceled || '')
    setHydrated(true)
  }, [cfg, hydrated])

  const saveMut = useMutation({
    mutationFn: (overrideEnabled?: boolean) =>
      apiFetch('/api/admin/chatbot/config', {
        method: 'PUT',
        body: JSON.stringify({
          store_whatsapp: storeWhatsapp.trim(),
          enabled: typeof overrideEnabled === 'boolean' ? overrideEnabled : enabled,
          provider,
          api_url: apiUrl.trim(),
          instance_name: instanceName.trim(),
          api_token: apiToken.trim() || undefined,
          client_token: clientToken.trim() || undefined,
          public_base_url: publicBaseUrl.trim(),
          auto_reply_enabled: autoReply,
          notify_on_placed: notifyPlaced,
          notify_on_prep: notifyPrep,
          notify_on_delivery: notifyDelivery,
          notify_on_finished: notifyFinished,
          notify_on_canceled: notifyCanceled,
          welcome_cooldown_minutes: welcomeCooldown,
          ai_enabled: aiEnabled,
          ai_provider: aiProvider,
          ai_model: aiModel.trim(),
          ai_api_key: aiApiKey.trim() || undefined,
          ai_instructions: aiInstructions,
          welcome_message: welcomeMsg,
          closed_message: closedMsg,
          msg_placed: msgPlaced,
          msg_prep: msgPrep,
          msg_delivery: msgDelivery,
          msg_ready_pickup: msgReadyPickup,
          msg_finished: msgFinished,
          msg_canceled: msgCanceled,
        }),
      }),
    onSuccess: (_, overrideEnabled) => {
      setApiToken('')
      setClientToken('')
      setAiApiKey('')
      qc.invalidateQueries({ queryKey: ['chatbot-config'] })
      if (typeof overrideEnabled === 'boolean') {
        onNotify(
          overrideEnabled
            ? 'Chatbot WhatsApp ATIVADO!'
            : 'Chatbot WhatsApp DESATIVADO — ele não vai mais responder mensagens.',
        )
      } else {
        onNotify('Configurações do Chatbot WhatsApp salvas!')
      }
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const testSendMut = useMutation({
    mutationFn: async () => {
      return apiFetch<{ ok: boolean; message: string }>('/api/admin/chatbot/test-send', {
        method: 'POST',
        body: JSON.stringify({ phone: testPhone.trim() }),
      })
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['chatbot-config'] })
      onNotify(res.message || 'Mensagem de teste enviada!')
    },
    onError: (e: Error) => onNotify(e.message, 'err'),
  })

  const simMut = useMutation({
    mutationFn: (text: string) =>
      apiFetch<{ ok: boolean; reply: string }>('/api/admin/chatbot/simulate', {
        method: 'POST',
        body: JSON.stringify({ message: text, phone: testPhone.trim() || '85999999999' }),
      }),
    onSuccess: (res) => {
      setSimMessages((prev) => [...prev, { from: 'bot', text: res.reply }])
    },
  })

  const handleSimulateSubmit = (e: FormEvent) => {
    e.preventDefault()
    const txt = simInput.trim()
    if (!txt || simMut.isPending) return
    setSimMessages((prev) => [...prev, { from: 'user', text: txt }])
    setSimInput('')
    simMut.mutate(txt)
  }

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-sm font-bold text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
        Carregando Chatbot WhatsApp...
      </div>
    )
  }

  const fullWebhookUrl = `${(publicBaseUrl || window.location.origin).replace(/\/$/, '')}${cfg?.webhook_path || ''}`

  return (
    <div className="space-y-5">
      {/* Banner Topo */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-teal-900 text-white p-6 sm:p-7 shadow-lg shadow-emerald-600/20">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-[11px] font-extrabold">
              <Bot className="w-3.5 h-3.5" />
              Atendimento Automático & Notificações WhatsApp
            </div>
            <h2 className="text-2xl font-black tracking-tight">
              Chatbot WhatsApp integrado ao seu Cardápio e Pedidos
            </h2>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
              Responde automaticamente clientes com link do cardápio, horário, endereço e rastreio do pedido — e envia avisos no WhatsApp a cada mudança de status!
            </p>
          </div>

          <label className="shrink-0 px-4 py-3 rounded-2xl bg-black/20 border border-white/20 flex items-center gap-3 cursor-pointer">
            <span
              className={`w-3 h-3 rounded-full ${
                enabled ? 'bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,0.9)] animate-pulse' : 'bg-slate-400'
              }`}
            />
            <div>
              <div className="text-[10px] font-extrabold uppercase text-white/75">Chatbot</div>
              <div className="text-sm font-black">{enabled ? 'Ativado' : 'Desativado'}</div>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              disabled={saveMut.isPending}
              onChange={(e) => {
                const next = e.target.checked
                setEnabled(next)
                saveMut.mutate(next)
              }}
              className="w-4 h-4 accent-emerald-400 ml-2 cursor-pointer"
            />
          </label>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Esquerda: Conexão Direta com QR Code (7 cols) */}
        <section className="xl:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
          {/* Bloco Principal: Conectar WhatsApp com 1 Clique (QR Code direto aqui!) */}
          <div
            className={`p-5 rounded-2xl border space-y-4 ${
              waConnected
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  {waConnected ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      WhatsApp Conectado e Funcionando!
                    </>
                  ) : (
                    <>
                      <QrCode className="w-5 h-5 text-emerald-600" />
                      Conectar WhatsApp da Loja
                    </>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  {isLoadingWaStatus && !waStatus
                    ? 'Verificando conexão com seu WhatsApp...'
                    : waConnected
                      ? 'Seu celular está pareado. Já pode testar enviando "Oi", "1", "2" ou "3" no seu WhatsApp!'
                      : 'Clique no botão ao lado e escaneie o QR Code com o WhatsApp do seu celular (Aparelhos conectados → Conectar aparelho).'}
                </p>
              </div>

              {isLoadingWaStatus && !waStatus ? (
                <div className="px-4 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-bold inline-flex items-center gap-2 shrink-0">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Verificando...
                </div>
              ) : !waConnected ? (
                <button
                  type="button"
                  disabled={qrMut.isPending}
                  onClick={() => qrMut.mutate()}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer shadow-sm transition shrink-0"
                >
                  {qrMut.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <QrCode className="w-4 h-4" />
                  )}
                  {qrCodeBase64 ? 'Atualizar QR Code' : 'Mostrar QR Code'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => refetchWaStatus()}
                  className="px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-emerald-700 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Conectado
                </button>
              )}
            </div>

            {qrCodeBase64 && !waConnected && (
              <div className="flex flex-col sm:flex-row items-center gap-5 pt-2 border-t border-slate-200/80">
                <div className="p-3 rounded-2xl bg-white border border-slate-200 shadow-sm shrink-0">
                  <img
                    src={qrCodeBase64}
                    alt="QR Code WhatsApp"
                    className="w-52 h-52 object-contain"
                  />
                </div>
                <div className="space-y-2 text-xs text-slate-700">
                  <div className="font-extrabold text-slate-900">Como escanear:</div>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] leading-relaxed">
                    <li>Abra o <b>WhatsApp</b> no seu celular.</li>
                    <li>Toque nos 3 pontinhos (ou Ajustes) → <b>Aparelhos conectados</b>.</li>
                    <li>Toque em <b>Conectar um aparelho</b> e aponte a câmera para este QR Code.</li>
                  </ol>
                  <div className="text-[11px] font-bold text-emerald-700 pt-1">
                    ⏳ Aguardando leitura... assim que conectar, esta caixa fica verde automaticamente!
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* WhatsApp Oficial do Restaurante (para cliente enviar resumo do pedido) */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-slate-900">
                📱 WhatsApp do Restaurante (receber resumo dos pedidos)
              </label>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Usado no Cardápio
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Número que aparece para o cliente clicar em <b>"Enviar Resumo do Pedido no WhatsApp"</b> após finalizar a compra.
            </p>
            <input
              value={storeWhatsapp}
              onChange={(e) => setStoreWhatsapp(e.target.value)}
              placeholder="Ex: (85) 99405-7055"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 text-xs font-mono outline-none"
            />
          </div>

          {/* Envio de Teste Rápido */}
          <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5">
            <div className="text-xs font-extrabold text-slate-900">
              Testar envio real no seu WhatsApp
            </div>
            <div className="flex items-center gap-2">
              <input
                value={testPhone}
                onChange={(e) => setTestPhone(e.target.value)}
                placeholder="Digite seu WhatsApp com DDD (ex: 85994057055)"
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                disabled={!testPhone.trim() || testSendMut.isPending}
                onClick={() => testSendMut.mutate()}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {testSendMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Enviar Teste
              </button>
            </div>
          </div>

          {/* Inteligência Artificial — Atendente Conversacional Real */}
          <div className={`p-4 rounded-2xl border-2 space-y-3.5 transition ${aiEnabled ? 'border-violet-300 bg-violet-50/40' : 'border-slate-200 bg-slate-50/60'}`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-slate-900">
                    🧠 Atendente com Inteligência Artificial (Chat Real)
                  </span>
                  {aiEnabled && cfg?.has_ai_api_key && (
                    <span className="px-2 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-extrabold">
                      IA Ativa
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Conversa de verdade com o cliente sem depender de palavras-chave: lê automaticamente seu cardápio real, preços, horários e pedidos do cliente!
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-extrabold text-slate-800 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={aiEnabled}
                  onChange={(e) => setAiEnabled(e.target.checked)}
                  className="w-4 h-4 accent-violet-600"
                />
                {aiEnabled ? 'IA Ligada' : 'Ativar IA'}
              </label>
            </div>

            {aiEnabled && (
              <div className="space-y-3 pt-2 border-t border-violet-200/70">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                      Motor de IA
                    </label>
                    <select
                      value={aiProvider}
                      onChange={(e) => {
                        const p = e.target.value as 'gemini' | 'groq' | 'openai'
                        setAiProvider(p)
                        if (p === 'gemini') setAiModel('gemini-2.5-flash')
                        else if (p === 'groq') setAiModel('llama-3.3-70b-versatile')
                        else setAiModel('gpt-4o-mini')
                      }}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-violet-500"
                    >
                      <option value="gemini">Google Gemini (Grátis · Recomendado)</option>
                      <option value="groq">Groq Llama 3.3 (Grátis · Ultra rápido)</option>
                      <option value="openai">OpenAI (ChatGPT gpt-4o-mini)</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                      Chave da API (API Key){' '}
                      {cfg?.has_ai_api_key && (
                        <span className="text-emerald-600 normal-case">(salva)</span>
                      )}
                    </label>
                    <div className="relative">
                      <input
                        type={showAiKey ? 'text' : 'password'}
                        autoComplete="off"
                        value={aiApiKey}
                        onChange={(e) => setAiApiKey(e.target.value)}
                        placeholder={
                          cfg?.has_ai_api_key
                            ? '•••••••••••• (deixe vazio para manter)'
                            : aiProvider === 'gemini'
                              ? 'Cole sua chave grátis do aistudio.google.com/apikey'
                              : aiProvider === 'groq'
                                ? 'Cole sua chave grátis do console.groq.com/keys'
                                : 'Cole sua chave da OpenAI (sk-...)'
                        }
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-violet-500 outline-none text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAiKey((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showAiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                    Como o atendente deve falar (personalidade e regras)
                  </label>
                  <textarea
                    rows={3}
                    value={aiInstructions}
                    onChange={(e) => setAiInstructions(e.target.value)}
                    placeholder="Ex: Seja simpático, fale de forma curta como no WhatsApp, nunca invente preços..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs leading-relaxed outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Gatilhos Automáticos */}
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold uppercase text-slate-500">
              O que o robô faz automaticamente
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { label: '🤖 Responder clientes no WhatsApp', val: autoReply, set: setAutoReply },
                { label: '🎉 Avisar Pedido Recebido', val: notifyPlaced, set: setNotifyPlaced },
                { label: '👨‍🍳 Avisar Pedido em Preparo', val: notifyPrep, set: setNotifyPrep },
                { label: '🛵 Avisar Saiu p/ Entrega / Pronto', val: notifyDelivery, set: setNotifyDelivery },
                { label: '✅ Avisar Pedido Entregue / Finalizado', val: notifyFinished, set: setNotifyFinished },
                { label: '❌ Avisar Pedido Cancelado', val: notifyCanceled, set: setNotifyCanceled },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={item.val}
                    onChange={(e) => item.set(e.target.checked)}
                    className="w-4 h-4 accent-emerald-600"
                  />
                </label>
              ))}
            </div>

            {/* Controle Anti-spam da mensagem de boas-vindas */}
            <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  🛡️ Anti-spam: quando enviar as boas-vindas
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Evita que o robô fique mandando o menu a cada mensagem na mesma conversa. Comandos (1, 2, 3, Cardápio) sempre funcionam.
                </p>
              </div>
              <select
                value={welcomeCooldown}
                onChange={(e) => setWelcomeCooldown(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 outline-none focus:border-emerald-500 shrink-0"
              >
                <option value={30}>1x a cada 30 minutos</option>
                <option value={60}>1x a cada 1 hora</option>
                <option value={240}>1x a cada 4 horas (Recomendado)</option>
                <option value={720}>1x a cada 12 horas</option>
                <option value={1440}>1x por dia (24 horas)</option>
                <option value={-1}>Só por palavra-chave (Menu / Cardápio / 1 / 2 / 3)</option>
              </select>
            </div>
          </div>

          {/* Configurações Avançadas da API (colapsado por padrão para não poluir) */}
          <div className="pt-1 border-t border-slate-100 space-y-3">
            <button
              type="button"
              onClick={() => setShowAdvancedApi((v) => !v)}
              className="text-xs font-extrabold text-slate-500 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              {showAdvancedApi ? 'Ocultar configurações avançadas da API' : 'Configurações avançadas da API (Evolution / Z-API / Meta)'}
            </button>

            {showAdvancedApi && (
              <div className="space-y-4 pt-2">
                <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                  {(
                    [
                      { id: 'evolution', label: 'Evolution API' },
                      { id: 'zapi', label: 'Z-API' },
                      { id: 'meta_cloud', label: 'Meta Oficial' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setProvider(p.id)}
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                        provider === p.id
                          ? 'bg-emerald-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {provider !== 'meta_cloud' && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                        URL da API
                      </label>
                      <input
                        value={apiUrl}
                        onChange={(e) => setApiUrl(e.target.value)}
                        placeholder="http://localhost:8080"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 outline-none text-xs font-mono"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                      {provider === 'evolution'
                        ? 'Nome da Instância'
                        : provider === 'zapi'
                          ? 'Instance ID'
                          : 'Phone Number ID (Meta)'}
                    </label>
                    <input
                      value={instanceName}
                      onChange={(e) => setInstanceName(e.target.value)}
                      placeholder="fortal-whatsapp"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 outline-none text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                      API Key / Token{' '}
                      {cfg?.has_api_token && <span className="text-emerald-600 normal-case">(salvo)</span>}
                    </label>
                    <div className="relative">
                      <input
                        type={showTok ? 'text' : 'password'}
                        autoComplete="off"
                        value={apiToken}
                        onChange={(e) => setApiToken(e.target.value)}
                        placeholder={cfg?.has_api_token ? '•••••••••••• (deixe vazio para manter)' : 'Cole o token...'}
                        className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 outline-none text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTok((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showTok ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {provider === 'zapi' && (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                        Client-Token (Z-API){' '}
                        {cfg?.has_client_token && <span className="text-emerald-600 normal-case">(salvo)</span>}
                      </label>
                      <div className="relative">
                        <input
                          type={showCTok ? 'text' : 'password'}
                          autoComplete="off"
                          value={clientToken}
                          onChange={(e) => setClientToken(e.target.value)}
                          placeholder="Opcional (segurança Z-API)"
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 outline-none text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCTok((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showCTok ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1 sm:col-span-2">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-500">
                      Domínio do Cardápio (sem /pedir)
                    </label>
                    <input
                      value={publicBaseUrl}
                      onChange={(e) => setPublicBaseUrl(e.target.value)}
                      placeholder="http://localhost:5173"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-500 outline-none text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">
                    URL do Webhook
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-[11px] font-mono text-slate-700 truncate">
                      {fullWebhookUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(fullWebhookUrl)
                        setCopiedWebhook(true)
                        setTimeout(() => setCopiedWebhook(false), 2000)
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedWebhook ? 'Copiado!' : 'Copiar'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              disabled={saveMut.isPending}
              onClick={() => saveMut.mutate(undefined)}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              Salvar Configurações
            </button>
          </div>
        </section>

        {/* Direita: Simulador Ao Vivo do Chatbot (5 cols) */}
        <aside className="xl:col-span-5 flex flex-col gap-5">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-emerald-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-black">Simulador do Chatbot ao Vivo</div>
                  <div className="text-[10px] text-emerald-100">Testa as respostas reais da sua loja</div>
                </div>
              </div>
              <Sparkles className="w-4 h-4 text-emerald-200" />
            </div>

            <div className="p-4 bg-[#efeae2] min-h-[290px] max-h-[360px] overflow-y-auto space-y-2.5">
              {simMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.from === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] px-3.5 py-2 rounded-2xl text-xs whitespace-pre-wrap leading-relaxed shadow-2xs ${
                      m.from === 'user'
                        ? 'bg-[#d9fdd3] text-slate-900 rounded-tr-sm'
                        : 'bg-white text-slate-800 rounded-tl-sm'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {simMut.isPending && (
                <div className="text-[11px] font-bold text-slate-500">Digitando...</div>
              )}
            </div>

            <div className="px-3 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-1.5">
              {['Oi', '1', '2', '3', '4'].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => {
                    setSimMessages((prev) => [...prev, { from: 'user', text: quick }])
                    simMut.mutate(quick)
                  }}
                  className="px-2.5 py-1 rounded-full bg-white border border-slate-200 hover:border-emerald-400 text-[11px] font-bold text-slate-700 cursor-pointer"
                >
                  {quick === '1'
                    ? '1 · Cardápio'
                    : quick === '2'
                      ? '2 · Meu pedido'
                      : quick === '3'
                        ? '3 · Horário'
                        : quick === '4'
                          ? '4 · Atendente'
                          : 'Oi'}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleSimulateSubmit}
              className="p-3 bg-white border-t border-slate-100 flex items-center gap-2"
            >
              <input
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Digite uma mensagem como cliente..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={!simInput.trim() || simMut.isPending}
                className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Logs Recentes */}
          {cfg && cfg.logs.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-2.5">
              <div className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                Últimas mensagens ({cfg.logs.length})
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                {cfg.logs.map((l) => (
                  <div key={l.id} className="py-2 text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-700">
                        {l.direction === 'in' ? '⬅️ Recebida' : '➡️ Enviada'} · {l.phone}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          l.status === 'failed'
                            ? 'bg-rose-50 text-rose-600'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {l.created_at}
                      </span>
                    </div>
                    <p className="text-slate-500 line-clamp-2">{l.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Card Separado e Amplo: Mensagens & Respostas do Chatbot */}
      <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="font-extrabold text-slate-900 text-base">
              Mensagens & Respostas Automáticas
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Personalize cada texto enviado pelo robô. Variáveis disponíveis:{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{loja}'}</code>{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{cardapio}'}</code>{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{horario}'}</code>{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{cliente}'}</code>{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{pedido}'}</code>{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{total}'}</code>{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{entregador}'}</code>{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">{'{link}'}</code>
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => setMsgTab('atendimento')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                msgTab === 'atendimento'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              👋 Atendimento (Boas-vindas)
            </button>
            <button
              type="button"
              onClick={() => setMsgTab('status')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                msgTab === 'status'
                  ? 'bg-slate-900 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              📦 Avisos de Status do Pedido
            </button>
          </div>
        </div>

        {msgTab === 'atendimento' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold text-slate-900">
                  👋 Mensagem de Boas-vindas (Loja Aberta)
                </label>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                  Quando o cliente chamar
                </span>
              </div>
              <textarea
                rows={7}
                value={welcomeMsg}
                onChange={(e) => setWelcomeMsg(e.target.value)}
                className="w-full px-3.5 py-3 rounded-xl border border-slate-200 bg-white text-xs leading-relaxed outline-none focus:border-emerald-500"
              />
            </div>

            <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold text-slate-900">
                  🕒 Mensagem de Loja Fechada
                </label>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                  Fora do expediente
                </span>
              </div>
              <textarea
                rows={7}
                value={closedMsg}
                onChange={(e) => setClosedMsg(e.target.value)}
                className="w-full px-3.5 py-3 rounded-xl border border-slate-200 bg-white text-xs leading-relaxed outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[
              {
                title: '🎉 Pedido Recebido',
                enabledFlag: notifyPlaced,
                onToggle: setNotifyPlaced,
                value: msgPlaced,
                onChange: setMsgPlaced,
              },
              {
                title: '👨‍🍳 Pedido em Preparo',
                enabledFlag: notifyPrep,
                onToggle: setNotifyPrep,
                value: msgPrep,
                onChange: setMsgPrep,
              },
              {
                title: '🛵 Saiu para Entrega (Em Rota)',
                enabledFlag: notifyDelivery,
                onToggle: setNotifyDelivery,
                value: msgDelivery,
                onChange: setMsgDelivery,
              },
              {
                title: '🏪 Pronto para Retirada (Balcão)',
                enabledFlag: notifyDelivery,
                onToggle: setNotifyDelivery,
                value: msgReadyPickup,
                onChange: setMsgReadyPickup,
              },
              {
                title: '✅ Pedido Entregue / Finalizado',
                enabledFlag: notifyFinished,
                onToggle: setNotifyFinished,
                value: msgFinished,
                onChange: setMsgFinished,
              },
              {
                title: '❌ Pedido Cancelado',
                enabledFlag: notifyCanceled,
                onToggle: setNotifyCanceled,
                value: msgCanceled,
                onChange: setMsgCanceled,
              },
            ].map((item) => (
              <div
                key={item.title}
                className={`p-4 rounded-2xl border space-y-2 transition ${
                  item.enabledFlag
                    ? 'border-slate-200 bg-slate-50/60'
                    : 'border-slate-200/70 bg-slate-50/30 opacity-60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-slate-900">
                    {item.title}
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={item.enabledFlag}
                      onChange={(e) => item.onToggle(e.target.checked)}
                      className="w-3.5 h-3.5 accent-emerald-600"
                    />
                    {item.enabledFlag ? 'Ativo' : 'Pausado'}
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={item.value}
                  onChange={(e) => item.onChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs leading-relaxed outline-none focus:border-emerald-500"
                />
              </div>
            ))}
          </div>
        )}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={saveMut.isPending}
            onClick={() => saveMut.mutate()}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            {saveMut.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            Salvar Mensagens
          </button>
        </div>
      </section>
    </div>
  )
}
